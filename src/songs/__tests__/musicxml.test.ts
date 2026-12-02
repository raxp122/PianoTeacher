// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { parseMusicXml, unzipMxl } from '../musicxml';

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>Prova</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>2</divisions><time><beats>3</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
      <direction><sound tempo="120"/></direction>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff>
        <notations><technical><fingering>5</fingering></technical></notations></note>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff></note>
      <note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff></note>
      <note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff><tie type="start"/></note>
      <backup><duration>6</duration></backup>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>6</duration><voice>5</voice><staff>2</staff></note>
    </measure>
    <measure number="2">
      <note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff><tie type="stop"/></note>
      <note><rest/><duration>4</duration><voice>1</voice><staff>1</staff></note>
      <backup><duration>6</duration></backup>
      <note><pitch><step>G</step><octave>2</octave></pitch><duration>6</duration><voice>5</voice><staff>2</staff></note>
    </measure>
  </part>
</score-partwise>`;

/** Minimal zip writer (stored or deflated) for the test. */
async function zip(files: Record<string, string>, deflate: boolean): Promise<ArrayBuffer> {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = enc.encode(content);
    const data = deflate ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()) : raw;
    const nameB = enc.encode(name);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(8, deflate ? 8 : 0, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, raw.length, true); lh.setUint16(26, nameB.length, true);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(10, deflate ? 8 : 0, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, raw.length, true); ch.setUint16(28, nameB.length, true); ch.setUint32(42, offset, true);
    chunks.push(new Uint8Array(lh.buffer), nameB, data);
    central.push(new Uint8Array(ch.buffer), nameB);
    offset += 30 + nameB.length + data.length;
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, Object.keys(files).length, true); end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let p = 0;
  for (const c of all) { out.set(c, p); p += c.length; }
  return out.buffer;
}

describe('MusicXML import', () => {
  it('reads hands, chords, ties, fingering, tempo and bars', () => {
    const s = parseMusicXml(XML, 'x', 'fallback');
    expect(s.title).toBe('Prova');
    expect(s.bpm).toBe(120);
    expect(s.timeSignature).toEqual([3, 4]);
    expect(s.bars.map((b) => +b.toFixed(2))).toEqual([0, 1.5]);
    const fmt = s.notes.map((n) => `${n.pitch}${n.hand}@${n.time.toFixed(2)}/${(n.duration / 0.95).toFixed(2)}${n.finger ? 'f' + n.finger : ''}`);
    expect(fmt).toEqual([
      '48L@0.00/1.50', '72R@0.00/0.50f5', '64R@0.50/0.50', '67R@0.50/0.50',
      '66R@1.00/1.00', // F#4 tied across the bar line: 2 quarters
      '43L@1.50/1.50',
    ]);
  });

  it('unzips .mxl files (stored and deflated)', async () => {
    const container = '<container><rootfiles><rootfile full-path="score/main.xml"/></rootfiles></container>';
    for (const deflate of [false, true]) {
      const data = await zip({ 'META-INF/container.xml': container, 'score/main.xml': XML }, deflate);
      expect(parseMusicXml(await unzipMxl(data), 'x', 'f').notes).toHaveLength(6);
    }
  });

  it('rejects non-scores', () => {
    expect(() => parseMusicXml('<html/>', 'x', 'f')).toThrow();
  });
});
