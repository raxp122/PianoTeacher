import { sortNotes, type Hand, type Song, type SongNote } from './types';

/**
 * MusicXML (score-partwise) → Song. Reads the piano part's two staves as
 * the two hands, measures, time signature, tempo, chords, ties and
 * fingering. Compressed .mxl files are unzipped with DecompressionStream.
 */
const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const child = (el: Element, name: string) => Array.from(el.children).find((c) => c.localName === name) ?? null;
const children = (el: Element, name: string) => Array.from(el.children).filter((c) => c.localName === name);
const text = (el: Element | null, name: string) => (el ? child(el, name)?.textContent?.trim() ?? null : null);

export function parseMusicXml(xml: string, id: string, fallbackTitle: string): Song {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const root = doc.documentElement;
  if (!root || root.localName !== 'score-partwise') throw new Error('Not a partwise MusicXML score');
  const title =
    text(child(root, 'work'), 'work-title') || text(root, 'movement-title') || fallbackTitle;
  const parts = children(root, 'part');
  if (!parts.length) throw new Error('No parts');

  let bpm = 0;
  let timeSig: [number, number] = [4, 4];
  const notes: SongNote[] = [];
  const barQ: number[] = []; // bar starts in quarter notes (from the first part)
  const pedalQ: { q: number; down: boolean }[] = [];

  parts.forEach((part, pi) => {
    let divisions = 1;
    let posQ = 0; // cursor in quarters
    const lastStartByVoice = new Map<string, number>();
    const openTies = new Map<number, SongNote & { q0: number; dq: number }>();
    for (const measure of children(part, 'measure')) {
      if (pi === 0) barQ.push(posQ);
      let measureLen = 0;
      let cursor = 0; // within measure, quarters
      for (const el of Array.from(measure.children)) {
        const name = el.localName;
        if (name === 'attributes') {
          const d = text(el, 'divisions');
          if (d) divisions = Number(d) || 1;
          const time = child(el, 'time');
          if (time && pi === 0 && barQ.length === 1) {
            const b = Number(text(time, 'beats'));
            const bt = Number(text(time, 'beat-type'));
            if (b && bt) timeSig = [b, bt];
          }
        } else if (name === 'direction' || name === 'sound') {
          const sound = name === 'sound' ? el : child(el, 'sound');
          const tempo = sound?.getAttribute('tempo');
          if (tempo && !bpm) bpm = Math.round(Number(tempo));
          const pedal = el.querySelector('pedal');
          const ty = pedal?.getAttribute('type');
          if (ty === 'start' || ty === 'stop' || ty === 'change') {
            const q = posQ + cursor;
            if (ty === 'change') { pedalQ.push({ q: q - 0.01, down: false }, { q, down: true }); }
            else pedalQ.push({ q, down: ty === 'start' });
          }
        } else if (name === 'backup') {
          cursor -= Number(text(el, 'duration') ?? 0) / divisions;
        } else if (name === 'forward') {
          cursor += Number(text(el, 'duration') ?? 0) / divisions;
          measureLen = Math.max(measureLen, cursor);
        } else if (name === 'note') {
          if (child(el, 'grace')) continue;
          const dq = Number(text(el, 'duration') ?? 0) / divisions;
          const voice = text(el, 'voice') ?? '1';
          const isChord = !!child(el, 'chord');
          const start = isChord ? lastStartByVoice.get(voice) ?? cursor : cursor;
          if (!isChord) {
            lastStartByVoice.set(voice, cursor);
            cursor += dq;
            measureLen = Math.max(measureLen, cursor);
          }
          const pitchEl = child(el, 'pitch');
          if (!pitchEl || child(el, 'rest')) continue;
          const midi = (Number(text(pitchEl, 'octave')) + 1) * 12 + STEP[text(pitchEl, 'step') ?? 'C'] + Number(text(pitchEl, 'alter') ?? 0);
          const staff = Number(text(el, 'staff') ?? 1);
          const hand: Hand = parts.length > 1 ? (pi === 0 ? 'R' : 'L') : staff >= 2 ? 'L' : 'R';
          const ties = children(el, 'tie').map((t) => t.getAttribute('type'));
          const fingerTxt = el.querySelector('notations technical fingering')?.textContent?.trim();
          const q0 = posQ + start;
          const tied = openTies.get(midi);
          if (ties.includes('stop') && tied) {
            tied.dq += dq;
            if (!ties.includes('start')) openTies.delete(midi);
            continue;
          }
          const n = { pitch: midi, time: 0, duration: 0, velocity: 80, hand, track: pi, q0, dq, finger: fingerTxt ? Number(fingerTxt) || undefined : undefined };
          notes.push(n);
          if (ties.includes('start')) openTies.set(midi, n);
        }
      }
      posQ += measureLen;
    }
  });

  if (!notes.length) throw new Error('No notes');
  const tempo = bpm || 100;
  const spq = 60 / tempo;
  const out: SongNote[] = notes.map((n) => {
    const x = n as SongNote & { q0: number; dq: number };
    return { pitch: x.pitch, time: x.q0 * spq, duration: Math.max(0.05, x.dq * spq * 0.95), velocity: x.velocity, hand: x.hand, track: x.track, finger: x.finger };
  });
  sortNotes(out);
  const duration = Math.max(...out.map((n) => n.time + n.duration / 0.95));
  return {
    id,
    title,
    level: 0,
    source: 'import',
    notes: out,
    pedal: pedalQ.sort((a, b) => a.q - b.q).map((p) => ({ time: Math.max(0, p.q) * spq, down: p.down })),
    bars: barQ.map((q) => q * spq),
    duration,
    bpm: tempo,
    timeSignature: timeSig,
  };
}

/** Extract the score XML from a compressed .mxl (zip) file. */
export async function unzipMxl(data: ArrayBuffer): Promise<string> {
  const view = new DataView(data);
  const bytes = new Uint8Array(data);
  // Find the end-of-central-directory record.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not a zip file');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const entries: { name: string; method: number; size: number; offset: number }[] = [];
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const offset = view.getUint32(p + 42, true);
    entries.push({ name: dec.decode(bytes.subarray(p + 46, p + 46 + nameLen)), method, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  const read = async (e: (typeof entries)[number]) => {
    const lh = e.offset;
    const start = lh + 30 + view.getUint16(lh + 26, true) + view.getUint16(lh + 28, true);
    const raw = bytes.slice(start, start + e.size);
    if (e.method === 0) return dec.decode(raw);
    const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).text();
  };
  const container = entries.find((e) => e.name === 'META-INF/container.xml');
  let target = entries.find((e) => !e.name.startsWith('META-INF') && /\.(xml|musicxml)$/i.test(e.name));
  if (container) {
    const m = /full-path="([^"]+)"/.exec(await read(container));
    target = entries.find((e) => e.name === m?.[1]) ?? target;
  }
  if (!target) throw new Error('No score in .mxl');
  return read(target);
}
