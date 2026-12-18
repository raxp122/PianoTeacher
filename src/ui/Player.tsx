import { ProgressChart } from './ProgressChart';
import { TakeView } from './TakeView';
import { coachTips, type Tip } from '../practice/coach';
import { estimateDifficulty } from '../songs/difficulty';
import { midi } from '../input/midi';
import { VoiceSelect } from './PianoVoicePicker';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { autoPedal, playSongNote, silenceAll } from '../audio/playback';
import { synth } from '../audio/synth';
import { useT } from '../i18n';
import { displayTitle } from '../songs/types';
import { inputBus } from '../input/bus';
import { mic } from '../input/mic';
import { getKeyboardBases, setKeyboardBase, setKeyboardResolver } from '../input/computerKeyboard';
import { PracticeEngine, type PracticeOptions, type RunSummary } from '../practice/engine';
import { FallingNotesScene } from '../practice/scene';
import { SheetScene } from '../practice/sheet';
import { EngravedScore } from './EngravedScore';
import { thru } from '../audio/thru';
import { noteReviewDone, noteTwoHands } from '../state/milestones';
import { ChordChip, useBackingTrack } from './BackingTrack';
import { audioRateAt } from '../audio/align';
import { songToMusicXml } from '../songs/toMusicXml';
import { withSuggestedFingering } from '../practice/fingering';
import { barAt, songRange, type Song } from '../songs/types';
import { arrangementLevel, arrangementSource, attachRecording, createLevelArrangement, detachRecording, getStored, loadSong, setAudioLevel, setRecordingOffset, updateImported, type StoredSong } from '../state/library';
import { practicePrefs, recordRun, songHistory } from '../state/practice';
import { settings } from '../state/settings';
import { setSongPlaying } from '../state/wakeLock';
import { Row, Seg, Switch } from './controls';
import { FEATURES } from '../features';
import { emitDone } from '../path/events';
import { Stage } from './Stage';
import { openNewSight, sightPrefs } from './SightPage';
import { parseSightId } from '../songs/sight';
import { MicHeard } from './MicHeard';
import { fitHands, type FitResult } from '../songs/handFit';
import { KEY_PLAY_PAUSE, KEY_RESTART, TapCounter } from '../input/gestures';
import { launchStep, usePathCurrent, usePathNext } from './pathFlow';
import { shelfOf, useImportedSongs } from '../state/library';
import { builtinSongs } from '../songs/library';
import { parseTechId, techId } from '../songs/technique';
import { TrackEditor } from './TrackEditor';
import { addPassages, CLEAN_ACC, finishReview, passagesFrom, REVIEW_PASSES, SLIP_ACC } from '../practice/review';
import { activeReview, reviewStore, setActiveReview, useReviewNonce } from '../state/review';

const ARR_DESC = ['arrLevel1', 'arrLevel2', 'arrLevel3', 'arrLevel4', 'arrLevel5'] as const;
const AUDIO_DESC = ['audioLevel1', 'audioLevel2', 'audioLevel3', 'audioLevel4', 'audioLevel5'] as const;

export function Player({ songId, back }: { songId: string; back: () => void }) {
  const t = useT();
  const [song, setSong] = useState<Song | null | undefined>(undefined);
  const [stored, setStored] = useState<StoredSong | undefined>();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    void loadSong(songId).then((s) => alive && setSong(s));
    void getStored(songId).then((s) => alive && setStored(s));
    return () => { alive = false; };
  }, [songId, version]);
  // A review lasts while this song stays open: opening it again later from the library is normal practice.
  useEffect(() => () => {
    const id = activeReview();
    if (id && reviewStore.get().cards[id]?.songId === songId) setActiveReview(null);
  }, [songId]);
  const reviewNonce = useReviewNonce();

  const { suggestFingering, adaptHands, reachL, reachR } = settings.use();
  const fit = useMemo(() => (song && adaptHands ? fitHands(song, { L: reachL, R: reachR }) : null), [song, adaptHands, reachL, reachR]);
  const shown = useMemo(() => {
    const base = fit?.song ?? song;
    return base && suggestFingering ? withSuggestedFingering(base) : base;
  }, [song, fit, suggestFingering]);

  if (song === undefined || shown === undefined) return <div className="container muted">{t('loading')}</div>;
  if (song === null) return <div className="container"><p>{t('notFound')}</p><button className="btn" onClick={back}>← {t('back')}</button></div>;
  return (
    <PlayerInner key={`${song.id}:${version}:${reviewNonce}:${suggestFingering}:${fit?.moved ?? -1}:${fit?.tooWide.length ?? -1}`} song={shown!} fit={fit} stored={stored} back={back}
      onReimport={async (o) => { await updateImported(song.id, { options: o }); setVersion((v) => v + 1); }}
      onAudioLevel={async (l) => { await setAudioLevel(song.id, l); setVersion((v) => v + 1); }}
      onRecording={() => setVersion((v) => v + 1)} />
  );
}

function PlayerInner({ song, fit, stored, back, onReimport, onAudioLevel, onRecording }: {
  song: Song;
  fit: FitResult | null;
  stored?: StoredSong;
  back: () => void;
  onReimport: (o: StoredSong['options']) => Promise<void>;
  onAudioLevel: (level: number) => Promise<void>;
  onRecording: () => void;
}) {
  const t = useT();
  const s = settings.use();
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const actions = useRef({ toggle: () => {}, restart: () => {}, next: () => {}, summaryOpen: false });
  const [lastErrors, setLastErrors] = useState<Record<number, number>>({});
  const [showOpts, setShowOpts] = useState(false);
  // Open the options panel towards the side with room (the button moves when the toolbar wraps).
  const [optsLeft, setOptsLeft] = useState(0);
  const [showTracks, setShowTracks] = useState(false);
  const [recBusy, setRecBusy] = useState(false);
  const [recErr, setRecErr] = useState(false);
  const [recOffset, setRecOffset] = useState(song.backing?.offset ?? 0);
  const recInput = useRef<HTMLInputElement>(null);
  const linkRecording = async (file: File) => {
    setRecBusy(true); setRecErr(false);
    try { await attachRecording(song.id, file); onRecording(); } catch { setRecErr(true); } finally { setRecBusy(false); }
  };
  // Nudge the recording: applied at once (the backing track reads the map live) and saved.
  const nudgeRecording = (d: number) => {
    if (!song.backing) return;
    const v = Math.round((song.backing.offset + d) * 1000) / 1000;
    song.backing.offset = v;
    setRecOffset(v);
    void setRecordingOffset(song.id, v);
  };
  const beatLen = song.backing ? audioRateAt(song.backing, 0) * 60 / song.bpm : 60 / song.bpm;
  const [loopFlash, setLoopFlash] = useState<string | null>(null);
  const [arrLevel, setArrLevel] = useState<number | null>(null);
  const [arrBusy, setArrBusy] = useState(false);
  const [showTake, setShowTake] = useState(false);
  const history = songHistory.use()[song.id] ?? [];
  const handName = (h: 'L' | 'R') => (h === 'L' ? t('coachLeft') : t('coachRight'));
  const barsText = (b: number[] = []) => b.map((x) => x + 1).join(', ');
  const tipText = (tip: Tip) => t(`coach_${tip.id}` as 'coach_hesitate')
    .replace('{hand}', tip.hand ? handName(tip.hand) : '')
    .replace('{ms}', String(tip.ms ?? ''))
    .replace('{bars}', barsText(tip.bars));
  const actionText = (tip: Tip) => {
    const a = tip.action!;
    if (a.kind === 'loop') return a.end - a.start > 1 ? `⟲ ${t('bars')} ${a.start + 1}–${a.end}` : `⟲ ${t('bar')} ${a.start + 1}`;
    if (a.kind === 'hand') return t('coachHandAlone').replace('{hand}', handName(a.hand));
    return t('coachSlower');
  };
  const applyTip = (tip: Tip) => {
    const a = tip.action!;
    setSummary(null);
    if (a.kind === 'loop') set({ loop: { start: a.start, end: a.end } });
    else if (a.kind === 'hand') set({ hands: a.hand });
    else set({ speed: Math.max(engine.opts.minSpeed, Math.round((engine.opts.speed - 0.1) * 100) / 100) });
    engine.start();
    rerender();
  };
  const diff = useMemo(() => (parseSightId(song.id) || parseTechId(song.id) ? null : estimateDifficulty(song)), [song]);
  // Arrangements: after a great run propose the next level (then the original), after a bad one an easier level.
  const arrInfo = useMemo(() => {
    const src = arrangementSource(song.id);
    if (src === song.id) return null;
    const lvl = arrangementLevel(song.id);
    // Versions from the older arranger count as level 2–4.
    const legacy: Record<string, number> = { melody: 1, melodyBass: 2, melodyChords: 3, simplified: 4 };
    const cur = lvl ?? legacy[/^arr-([a-zA-Z]+)-/.exec(song.id)?.[1] ?? ''] ?? 3;
    return { src, level: cur, next: cur >= 5 ? 'original' as const : cur + 1 };
  }, [song.id]);
  const suggestLevel = arrInfo ? Math.max(1, arrInfo.level - 1) : Math.max(1, Math.min(4, (diff?.level ?? 3) - 1));
  const chosenLevel = arrLevel ?? suggestLevel;
  const makeLevel = async (level: number) => {
    setArrBusy(true);
    try {
      const srcId = arrangementSource(song.id);
      const srcTitle = srcId === song.id ? song.title : (await getStored(srcId))?.title ?? song.title.split(' · ')[0];
      const id = await createLevelArrangement(srcId, level, `${displayTitle(srcTitle, s.lang)} · ${t('arrLevelName')} ${level}`, s.reachL);
      silenceAll();
      setShowOpts(false);
      setSummary(null);
      if (id) location.hash = `#/play/${encodeURIComponent(id)}`;
    } finally { setArrBusy(false); }
  };
  const [feedback, setFeedback] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);
  const flash = (text: string, tone: 'ok' | 'warn') => setFeedback({ text, tone });

  // Review of a difficult passage (opened from the review list): loop on it, count clean passes.
  const review = useRef<{ id: string; clean: number; slipped: boolean } | null>(null);
  const [reviewAdded, setReviewAdded] = useState(0);
  const [reviewInfo, setReviewInfo] = useState<{ start: number; end: number; clean: number; slipped: boolean } | null>(null);
  const engine = useMemo(() => {
    const prefs = practicePrefs.get();
    const rid = activeReview();
    const card = rid ? reviewStore.get().cards[rid] : undefined;
    if (card && card.songId === song.id && card.end <= song.bars.length) {
      review.current = { id: card.id, clean: 0, slipped: false };
      practicePrefs.set({ hands: card.hands });
      return new PracticeEngine(song, { ...prefs, hands: card.hands, loop: { start: card.start, end: card.end } });
    }
    review.current = null;
    return new PracticeEngine(song, { ...prefs, loop: null });
  }, [song]);
  useBackingTrack(song, engine);
  useEffect(() => {
    const r = review.current;
    const card = r ? reviewStore.get().cards[r.id] : undefined;
    if (card) setReviewInfo({ start: card.start, end: card.end, clean: 0, slipped: false });
  }, [engine]);

  // Handy for debugging from the browser console.
  (window as unknown as { __ptEngine?: PracticeEngine }).__ptEngine = engine;

  // Engine callbacks (re-bound each render is fine; they read fresh state).
  engine.events = {
    onAutoNote: playSongNote,
    onAutoPedal: autoPedal,
    onBeat: (b, delay) => synth.click(b.level, delay > 0 ? synth.currentTime + delay : 0),
    onChordRejected: () => flash(t('chordRejected'), 'warn'),
    onPedal: (ok) => flash(ok ? t('pedalOk') : t('pedalMissed'), ok ? 'ok' : 'warn'),
    onDynamics: (d) => {
      if (d > 22) flash(t('dynSofter'), 'warn');
      else if (d < -22) flash(t('dynLouder'), 'warn');
    },
    onChange: () => scheduleRender(),
    onFinish: (sum) => {
      silenceAll();
      if (engine.opts.mode === 'listen') return;
      recordRun(song.id, sum, true);
      if (engine.opts.hands === 'both' && sum.accuracy >= 0.8 && song.notes.some((n) => n.hand === 'L') && song.notes.some((n) => n.hand === 'R')) noteTwoHands(song.id);
      const sp = parseSightId(song.id);
      if (sp) {
        emitDone({ kind: 'sight', level: sp.level, hands: sp.hands, mode: engine.opts.mode, accuracy: sum.accuracy });
      }
      emitDone({
        kind: 'song', songId: song.id, hands: engine.opts.hands, mode: engine.opts.mode, speed: sum.speed, accuracy: sum.accuracy,
        pedal: sum.pedal ? sum.pedal.ok / Math.max(1, sum.pedal.ok + sum.pedal.missed) : null,
      });
      setLastErrors(sum.errorsByBar);
      // Passages with mistakes go into the spaced review (not for generated exercises).
      if (!sp && !parseTechId(song.id) && song.bars.length > 2) {
        const ps = passagesFrom(sum.errorsByBar);
        setReviewAdded(ps.length);
        if (ps.length) reviewStore.set({ cards: addPassages(reviewStore.get().cards, song.id, song.title, engine.opts.hands, ps, Date.now()) });
      }
      setSummary(sum);
      if (sum.nextSpeed !== sum.speed) practicePrefs.set({ speed: sum.nextSpeed });
    },
    onLoop: (sum) => {
      recordRun(song.id, sum, false);
      setLastErrors(sum.errorsByBar);
      const r = review.current;
      const card = r ? reviewStore.get().cards[r.id] : undefined;
      const l = engine.opts.loop;
      if (r && card && l && l.start === card.start && l.end === card.end && engine.opts.mode !== 'listen') {
        if (sum.accuracy >= CLEAN_ACC) r.clean++;
        else if (sum.accuracy < SLIP_ACC) r.slipped = true;
        if (r.clean >= REVIEW_PASSES) {
          const res = finishReview(reviewStore.get().cards, r.id, r.slipped, Date.now());
          reviewStore.set({ cards: res.cards });
          noteReviewDone();
          review.current = null;
          setActiveReview(null);
          setReviewInfo(null);
          setLoopFlash(res.learned ? t('reviewLearned') : t('reviewDone').replace('{n}', String(res.days)));
          return;
        }
        setReviewInfo({ start: card.start, end: card.end, clean: r.clean, slipped: r.slipped });
      }
      if (sum.nextSpeed !== sum.speed) {
        practicePrefs.set({ speed: sum.nextSpeed });
        setLoopFlash(`${Math.round(sum.accuracy * 100)}% → ${Math.round(sum.nextSpeed * 100)}%`);
      } else setLoopFlash(`${Math.round(sum.accuracy * 100)}%`);
    },
  };

  const pending = useRef(false);
  const scheduleRender = useCallback(() => {
    if (pending.current) return;
    pending.current = true;
    requestAnimationFrame(() => { pending.current = false; rerender(); });
  }, []);

  const scene = useMemo(
    () => new FallingNotesScene(engine, () => ({
      naming: settings.get().naming,
      labels: settings.get().showKeyLabels,
      pedalDown: inputBus.pedalDown,
      pedalText: [t('pedalDown'), t('pedalUp')],
    })),
    [engine],
  );

  // Main loop.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let wasPlaying = false;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      engine.update(dt);
      if (engine.playing !== wasPlaying) { wasPlaying = engine.playing; setSongPlaying(wasPlaying); }
      acc += dt;
      if (engine.playing && acc > 0.2) { acc = 0; rerender(); }
    };
    raf = requestAnimationFrame(loop);
    // Commands from the piano: top C = play/pause, bottom A twice = restart,
    // and on the end-of-song summary: any key twice = again, three times = next.
    const has = (pitch: number) => engine.song.notes.some((n) => n.pitch === pitch);
    const cmdPlay = !has(KEY_PLAY_PAUSE);
    const cmdRestart = !has(KEY_RESTART);
    const taps = new TapCounter((pitch, count) => {
      const a = actions.current;
      if (pitch === KEY_RESTART && cmdRestart) { if (count >= 2) a.restart(); return; }
      if (!a.summaryOpen) return;
      if (count === 2) a.restart();
      else if (count >= 3) a.next();
    });
    const isCommand = (pitch: number) => settings.get().pianoCommands && ((pitch === KEY_PLAY_PAUSE && cmdPlay) || (pitch === KEY_RESTART && cmdRestart));
    // App in the middle (Local Control off): decide what each key sounds on the piano.
    const easyOn = () => thru.active && settings.get().thruPlay === 'easy' && engine.opts.mode !== 'listen' && !actions.current.summaryOpen;
    thru.setRoute((pitch) => {
      const mode = settings.get().thruPlay;
      if (engine.opts.mode === 'listen' || actions.current.summaryOpen || mode === 'normal') return [pitch];
      if (isCommand(pitch)) return [];
      if (mode === 'guard') return engine.guardAllows(pitch) ? [pitch] : [];
      return engine.easyTargets();
    });
    // Easy play: the key you press stands for the notes it sounds.
    const easyHeld = new Map<number, number[]>();
    const feed = (pitch: number, age: number, velocity: number | undefined) => {
      if (!engine.playing) {
        if (engine.startOnNote(pitch, performance.now(), age, velocity)) { setSummary(null); setSongPlaying(true); }
      } else engine.noteOn(pitch, performance.now(), age, velocity);
    };
    const off = inputBus.subscribe((e) => {
      if (e.source === 'midi' && (e.type === 'noteon' || e.type === 'noteoff') && (easyOn() || easyHeld.has(e.pitch)) && !isCommand(e.pitch)) {
        const age = Math.max(0, performance.now() - e.time + settings.get().inputLatencyMs);
        if (e.type === 'noteon') {
          const targets = thru.soundedFor(e.pitch) ?? [];
          easyHeld.set(e.pitch, targets);
          for (const p of targets) feed(p, age, e.velocity);
        } else {
          for (const p of easyHeld.get(e.pitch) ?? []) engine.noteOff(p);
          easyHeld.delete(e.pitch);
        }
        return;
      }
      if (e.type === 'noteon' && e.source !== 'pointer' && settings.get().pianoCommands) {
        if (e.pitch === KEY_PLAY_PAUSE && cmdPlay) { actions.current.toggle(); return; }
        if ((e.pitch === KEY_RESTART && cmdRestart) || actions.current.summaryOpen) { taps.tap(e.pitch); return; }
      }
      const age = Math.max(0, performance.now() - e.time + settings.get().inputLatencyMs);
      // Velocity is only meaningful from a real MIDI keyboard.
      if (e.type === 'noteon' && !engine.playing) {
        if (engine.startOnNote(e.pitch, performance.now(), age, e.source === 'midi' ? e.velocity : undefined)) {
          setSummary(null);
          setSongPlaying(true);
        }
      } else if (e.type === 'noteon') engine.noteOn(e.pitch, performance.now(), age, e.source === 'midi' ? e.velocity : undefined);
      else if (e.type === 'pedal') engine.pedal(e.down, age);
      else if (e.type === 'noteoff') engine.noteOff(e.pitch);
    });
    return () => { cancelAnimationFrame(raf); off(); thru.setRoute(null); taps.cancel(); silenceAll(); setSongPlaying(false); };
  }, [engine]);

  // Computer keyboard: centre its 1½ octaves on the song, and let each key
  // play the expected note(s) with the same name in whatever octave.
  useEffect(() => {
    const prev = getKeyboardBases();
    const centre = (hand: 'L' | 'R', fallback: number) => {
      const ps = song.notes.filter((n) => n.hand === hand).map((n) => n.pitch).sort((x, y) => x - y);
      return (ps[Math.floor(ps.length / 2)] ?? fallback) - 8;
    };
    setKeyboardBase('L', centre('L', 48 + 8));
    setKeyboardBase('R', centre('R', 60 + 8));
    setKeyboardResolver((raw, zone) => {
      if (!settings.get().keyboardFollow) return [];
      const exp = engine.expectedWithHands().filter((n) => n.pitch % 12 === raw % 12);
      // Each zone plays its own hand; if that hand has nothing here (e.g. you
      // practise one hand only) the other hand's notes are fine too.
      const same = exp.filter((n) => n.hand === zone);
      return (same.length ? same : exp).map((n) => n.pitch);
    });
    return () => { setKeyboardResolver(null); setKeyboardBase('L', prev.L); setKeyboardBase('R', prev.R); };
  }, [engine, song]);

  // Guided microphone detection: tell the mic what we expect and what the app itself plays.
  useEffect(() => {
    mic.setContext({
      expected: () => engine.expectedNow(),
      ignore: () => {
        const expected = new Set(engine.expectedNow());
        const sounding = new Set<number>();
        for (const p of scene.autoKeys().keys()) if (!expected.has(p)) sounding.add(p);
        return sounding;
      },
    });
    return () => mic.clearContext();
  }, [engine]);

  useEffect(() => {
    if (!feedback) return;
    const id = setTimeout(() => setFeedback(null), 900);
    return () => clearTimeout(id);
  }, [feedback]);

  useEffect(() => {
    if (!loopFlash) return;
    const id = setTimeout(() => setLoopFlash(null), 1800);
    return () => clearTimeout(id);
  }, [loopFlash]);

  const set = (patch: Partial<PracticeOptions>) => {
    engine.setOptions(patch);
    const { loop: _l, ...rest } = patch;
    void _l;
    if (Object.keys(rest).length) practicePrefs.set(rest);
    if (!engine.playing) silenceAll();
    rerender();
  };

  const toggle = () => {
    setSummary(null);
    if (engine.playing) { engine.pause(); silenceAll(); }
    else engine.start();
    rerender();
  };
  // "Next": the following guided-path step when the song was opened from the
  // path, otherwise a new melody / the next key / the next song in the library.
  const pathNext = usePathNext();
  const pathCur = usePathCurrent();
  const imported = useImportedSongs();
  const nextTarget = useMemo((): (() => void) | null => {
    const goR = (r: string) => { location.hash = `#/${r}`; };
    if (pathNext) {
      return () => {
        const before = location.hash;
        launchStep(pathNext, goR);
        if (location.hash === before) { engine.setOptions(practicePrefs.get()); restart(); }
      };
    }
    // Inside the guided path you move on only once the step is done.
    if (pathCur && !pathCur.done) return null;
    const sp = parseSightId(song.id);
    if (sp) return () => openNewSight(goR, { level: sp.level, hands: sp.hands, bars: sp.bars, bpm: sp.bpm });
    const tp = parseTechId(song.id);
    if (tp) return () => goR(`play/${encodeURIComponent(techId({ ...tp, root: (tp.root + 7) % 12 }))}`);
    // Imported songs: the next one in the same library section.
    const sh = stored ? shelfOf(stored) : null;
    const ids = stored ? (imported ?? []).filter((x) => shelfOf(x) === sh).map((x) => x.id) : builtinSongs().map((x) => x.id);
    const i = ids.indexOf(song.id);
    if (i < 0 || ids.length < 2) return null;
    const nextId = ids[(i + 1) % ids.length];
    return () => goR(`play/${encodeURIComponent(nextId)}`);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathNext, pathCur?.done, imported, song.id, stored]);
  const goNext = () => { setSummary(null); silenceAll(); nextTarget?.(); };

  const restart = () => { setSummary(null); silenceAll(); engine.restart(); rerender(); };
  actions.current = { toggle, restart, next: () => (nextTarget ? goNext() : restart()), summaryOpen: !!summary };
  const seekBar = (bar: number) => {
    const b = Math.max(0, Math.min(song.bars.length - 1, bar));
    silenceAll();
    engine.seek(song.bars[b]);
    rerender();
  };

  // Keyboard shortcuts.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'SELECT') return;
      if (e.code === 'Enter') { e.preventDefault(); toggle(); }
      else if (e.code === 'Backspace') { e.preventDefault(); restart(); }
      else if (e.code === 'ArrowLeft' && !e.shiftKey) seekBar(barAt(song, Math.max(0, engine.time)) - 1);
      else if (e.code === 'ArrowRight' && !e.shiftKey) seekBar(barAt(song, Math.max(0, engine.time)) + 1);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  const sheet = useMemo(() => new SheetScene(engine), [engine]);
  const view = s.playerView;
  const scoreXml = useMemo(() => {
    if (view !== 'score') return '';
    return stored?.musicxml && !stored.editorDoc ? stored.musicxml : songToMusicXml(song);
  }, [view, song, stored]);
  const range = useMemo(() => songRange(song), [song]);
  const o = engine.opts;
  const curBar = barAt(song, Math.max(0, engine.time));

  const loopToggle = () => {
    if (o.loop) set({ loop: null });
    else set({ loop: { start: curBar, end: Math.min(song.bars.length, curBar + 2) } });
  };

  const worstBars = summary
    ? Object.entries(summary.errorsByBar).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([b]) => Number(b)).sort((a, b) => a - b)
    : [];

  const statusText = (() => {
    if (feedback) return feedback.text;
    if (reviewInfo && o.loop && o.loop.start === reviewInfo.start && o.loop.end === reviewInfo.end) {
      return `${t('reviewTitle')} · ${t('bars')} ${reviewInfo.start + 1}${reviewInfo.end - reviewInfo.start > 1 ? `–${reviewInfo.end}` : ''} · ${t('reviewClean').replace('{n}', String(reviewInfo.clean)).replace('{m}', String(REVIEW_PASSES))}${loopFlash ? ` · ${loopFlash}` : ''}`;
    }
    if (loopFlash) return `${t('loop')} · ${loopFlash}`;
    if (o.loop) return `${t('loop')} · ${t('bars')} ${o.loop.start + 1}–${o.loop.end}`;
    return null;
  })();

  return (
    <div className="player">
      <div className="toolbar">
        <button className="btn ghost icon" onClick={back} aria-label={t('back')}>←</button>
        <div className="title" title={song.title}>{displayTitle(song.title, s.lang)}</div>
        <div className="sep hide-sm" />
        <button className="btn primary play-btn" onClick={toggle}>{engine.playing ? `❚❚ ${t('pause')}` : `▶ ${t('play')}`}</button>
        <button className="btn icon" onClick={restart} title={t('restart')} aria-label={t('restart')}>↺</button>
        <div className="sep hide-sm" />
        <Seg value={o.mode} onChange={(v) => set({ mode: v })}
          options={[['wait', t('modeWait')], ['rhythm', t('modeRhythm')], ['listen', t('modeListen')]]} />
        <Seg value={o.hands} onChange={(v) => set({ hands: v })}
          options={[['L', <span key="l" style={{ color: 'var(--left)' }}>{s.lang === 'it' ? 'Sx' : 'L'}</span>], ['both', t('handBoth')], ['R', <span key="r" style={{ color: 'var(--accent)' }}>{s.lang === 'it' ? 'Dx' : 'R'}</span>]]} />
        <div className="speed" title={t('speed')}>
          <span className="muted small hide-sm">{t('speed')}</span>
          <input type="range" aria-label={t('speed')} min={0.25} max={1.5} step={0.05} value={o.speed} onChange={(e) => set({ speed: Number(e.target.value) })} />
          <b>{Math.round(o.speed * 100)}%</b>
        </div>
        <button className="btn icon" title={t('viewToggle')} aria-label={t('viewToggle')}
          onClick={() => settings.set({ playerView: view === 'falling' ? 'sheet' : view === 'sheet' ? 'score' : 'falling' })}
          style={view !== 'falling' ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}>
          {view === 'falling' ? '▥' : view === 'sheet' ? '𝄞' : '🎼'}
        </button>
        <button className="btn icon" aria-pressed={o.metronome !== 'off'} title={t('metronome')} aria-label={t('metronome')}
          onClick={() => set({ metronome: o.metronome === 'off' ? 'beat' : 'off' })}
          style={o.metronome !== 'off' ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 3h6l4 18H5L9 3z" /><path d="M12 15l5-8" />
          </svg>
        </button>
        <button className="btn" aria-pressed={!!o.loop} onClick={loopToggle} style={o.loop ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}>
          ⟲ {o.loop ? t('loopOff') : t('loopSet')}
        </button>
        <div className="spacer" />
        {stored && !stored.musicxml && !stored.editorDoc && <button className="btn" onClick={() => setShowTracks(true)}>{t('trackEditor')}</button>}
        {song.id.startsWith('sight:') && (
          <button className="btn primary" onClick={() => {
            const sp = parseSightId(song.id);
            openNewSight((r) => { location.hash = `#/${r}`; }, sp ? { level: sp.level, hands: sp.hands, bars: sp.bars, bpm: sp.bpm } : sightPrefs.get());
          }}>↻ {t('sightNew')}</button>
        )}
        <button className="btn" onClick={() => { location.hash = `#/editor/${encodeURIComponent(song.id)}`; }} title={t('editorOpenHelp')}>✎ {t('edit')}</button>
        <div className="popover-wrap">
          <button className="btn" onClick={(e) => {
            // Right-aligned to the button when possible, always inside the window.
            const r = e.currentTarget.getBoundingClientRect();
            const w = Math.min(330, window.innerWidth - 24);
            const x = Math.max(12, Math.min(r.right - w, window.innerWidth - 12 - w));
            setOptsLeft(x - r.left);
            setShowOpts((v) => !v);
          }} aria-expanded={showOpts}>⚙ {t('options')}</button>
          {showOpts && (
            <div className="popover" style={{ left: optsLeft, right: 'auto' }}>
              <Row label={t('metronome')}>
                <Seg value={o.metronome} onChange={(v) => set({ metronome: v })} options={[['off', 'Off'], ['beat', t('metroBeat')], ['sub', t('metroSub')]]} />
              </Row>
              {o.metronome !== 'off' && (
                <Row label={t('countIn')}>
                  <Switch checked={o.countIn} onChange={(v) => set({ countIn: v })} />
                </Row>
              )}
              <Row label={t('pedal')} help={song.pedal.length ? t('pedalTip') : t('pedalNone')}>
                <Seg value={!song.pedal.length || (!o.pedalCheck && !o.pedalAuto) ? 'off' : o.pedalCheck ? 'you' : 'auto'}
                  onChange={(v) => {
                    if (!song.pedal.length) return;
                    set({ pedalCheck: v === 'you', pedalAuto: v !== 'off' });
                    if (v !== 'auto') autoPedal(false);
                    else if (engine.playing) autoPedal(engine.expectedPedal());
                  }}
                  options={[['auto', t('pedalAutoOpt')], ['you', t('pedalYouOpt')], ['off', t('pedalOffOpt')]]} />
              </Row>
              {midi.hasOutput && s.playbackTarget !== 'app' && (
                <Row label={t('pianoVoice')}>
                  <VoiceSelect compact />
                </Row>
              )}
              <Row label={t('dynamics')} help={t('dynamicsHelp')}>
                <Switch checked={o.dynamics} onChange={(v) => set({ dynamics: v })} />
              </Row>
              <Row label={t('adaptHands')} help={
                !s.adaptHands ? t('adaptHandsHelp')
                  : fit && (fit.moved || fit.tooWide.length)
                    ? <>{fit.moved > 0 && `${t('adaptMoved').replace('{n}', String(fit.moved))} `}{fit.tooWide.length > 0 && <b>{t('adaptTooWide').replace('{bars}', fit.tooWide.slice(0, 8).map((b) => b + 1).join(', ') + (fit.tooWide.length > 8 ? '…' : ''))}</b>}</>
                    : t('adaptFits')}>
                <Switch checked={s.adaptHands} onChange={(v) => settings.set({ adaptHands: v })} />
              </Row>
              <Row label={t('suggestFingering')} help={t('suggestFingeringHelp')}>
                <Switch checked={s.suggestFingering} onChange={(v) => settings.set({ suggestFingering: v })} />
              </Row>
              <Row label={t('autoTempo')} help={t('autoTempoHelp')}>
                <Switch checked={o.autoTempo} onChange={(v) => set({ autoTempo: v })} />
              </Row>
              <Row label={<>{t('flow')} <b>{o.flowMs} ms</b></>} help={t('flowHelp')}>
                <input type="range" min={0} max={800} step={50} value={o.flowMs} onChange={(e) => set({ flowMs: Number(e.target.value) })} />
              </Row>
              {s.thru && s.midiOutputId ? (
                <Row label={t('thruPlay')} help={t('thruPlayHelp')}>
                  <Seg value={s.thruPlay} onChange={(v) => settings.set({ thruPlay: v })} options={[['normal', t('thruNormal')], ['guard', t('thruGuard')], ['easy', t('thruEasy')]]} />
                </Row>
              ) : (
                <p className="muted small" style={{ margin: '4px 0' }}>{t('thruOffHint')}</p>
              )}
              <Row label={t('otherHand')}>
                <Seg value={o.otherHand} onChange={(v) => set({ otherHand: v })} options={[['auto', t('otherAuto')], ['mute', t('otherMute')]]} />
              </Row>
              <Row label={t('chordMode')}>
                <Seg value={o.chordMode} onChange={(v) => set({ chordMode: v })} options={[['together', t('chordTogether')], ['any', t('chordAny')]]} />
              </Row>
              {o.chordMode === 'together' && (
                <Row label={<>{t('chordTolerance')} <b>{o.chordToleranceMs} ms</b></>}>
                  <input type="range" min={60} max={600} step={20} value={o.chordToleranceMs} onChange={(e) => set({ chordToleranceMs: Number(e.target.value) })} />
                </Row>
              )}
              <Row label={t('stopOnError')}>
                <Switch checked={o.stopOnError} onChange={(v) => set({ stopOnError: v })} />
              </Row>
              <Row label={<>{t('hitWindow')} <b>±{o.hitWindowMs} ms</b></>}>
                <input type="range" min={80} max={400} step={20} value={o.hitWindowMs} onChange={(e) => set({ hitWindowMs: Number(e.target.value) })} />
              </Row>
              {diff && (
                <Row label={<>{t('difficulty')} <b>{diff.level}/5</b></>} help={t('difficultyHelp')}>
                  <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {diff.hardest.slice(0, 4).map((b) => (
                      <button key={b} className="btn small" title={t('hardestBars')} onClick={() => { setShowOpts(false); set({ loop: { start: b, end: b + 1 } }); seekBar(b); }}>{t('bar')} {b + 1}</button>
                    ))}
                  </span>
                </Row>
              )}
              {song.audio && (
                <>
                  <Row label={t('audioLevel')} help={t('audioLevelHelp')}>
                    <Seg value={stored?.audio?.level ?? 2} onChange={(v) => void onAudioLevel(v)} options={[1, 2, 3, 4, 5].map((l) => [l, String(l)] as [number, string])} />
                  </Row>
                  <div className="row muted small"><span><b>{t('arrLevelName')} {stored?.audio?.level ?? 2}</b>: {t(AUDIO_DESC[(stored?.audio?.level ?? 2) - 1])}</span></div>
                  <Row label={<>{t('backingVolume')} <b>{Math.round(s.backingVolume * 100)}%</b></>} help={t('backingVolumeHelp')}>
                    <input type="range" min={0} max={1} step={0.05} value={s.backingVolume} onChange={(e) => settings.set({ backingVolume: Number(e.target.value) })} />
                  </Row>
                </>
              )}
              {stored && !song.audio && (
                <>
                  <Row label={t('recTitle')} help={recErr ? t('recError') : song.backing ? t('recLinkedHelp') : t('recHelp')}>
                    <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <input ref={recInput} type="file" hidden accept=".mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac,.webm,audio/*"
                        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void linkRecording(f); }} />
                      <button className="btn small" disabled={recBusy} onClick={() => recInput.current?.click()}>
                        {recBusy ? t('recBusy') : song.backing ? t('recReplace') : t('recLink')}
                      </button>
                      {song.backing && !recBusy && (
                        <button className="btn small" onClick={() => void detachRecording(song.id).then(onRecording)}>{t('recRemove')}</button>
                      )}
                    </span>
                  </Row>
                  {song.backing && (
                    <>
                      <Row label={<>{t('recAlign')} <b>{recOffset >= 0 ? '+' : ''}{recOffset.toFixed(2)} s</b></>} help={t('recAlignHelp')}>
                        <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <button className="btn small" title={t('recBeatEarlier')} onClick={() => nudgeRecording(-beatLen)}>−1 {t('recBeat')}</button>
                          <button className="btn small" onClick={() => nudgeRecording(-0.05)}>−0,05</button>
                          <button className="btn small" onClick={() => nudgeRecording(0.05)}>+0,05</button>
                          <button className="btn small" title={t('recBeatLater')} onClick={() => nudgeRecording(beatLen)}>+1 {t('recBeat')}</button>
                        </span>
                      </Row>
                      <Row label={<>{t('backingVolume')} <b>{Math.round(s.backingVolume * 100)}%</b></>} help={t('backingVolumeHelp')}>
                        <input type="range" min={0} max={1} step={0.05} value={s.backingVolume} onChange={(e) => settings.set({ backingVolume: Number(e.target.value) })} />
                      </Row>
                    </>
                  )}
                </>
              )}
              {!parseSightId(song.id) && !parseTechId(song.id) && !song.audio && (
                <Row label={t('arrTitle')} help={t('arrLevelHelp')}>
                  <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <Seg value={chosenLevel} onChange={(v) => setArrLevel(v)} options={[1, 2, 3, 4, 5].map((l) => [l, String(l)] as [number, string])} />
                    <button className="btn small primary" disabled={arrBusy} onClick={() => void makeLevel(chosenLevel)}>{t('arrCreate')}</button>
                  </span>
                </Row>
              )}
              {!parseSightId(song.id) && !parseTechId(song.id) && !song.audio && (
                <div className="row muted small"><span><b>{t('arrLevelName')} {chosenLevel}</b>: {t(ARR_DESC[chosenLevel - 1])}</span></div>
              )}
              <Row label={t('scoreView')} help={t('scoreHelp')}>
                <button className="btn small" onClick={() => { location.hash = `#/score/${encodeURIComponent(song.id)}`; }}>𝄞 {t('scoreOpen')}</button>
              </Row>
              <div className="row muted small">{t('shortcuts')}</div>
            </div>
          )}
        </div>
      </div>

      <Timeline song={song} engine={engine} errors={lastErrors} onSeek={seekBar}
        onLoop={(a, b) => set({ loop: { start: a, end: b } })} />

      <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex' }}>
        {statusText && <div className="status"><span className={`chip ${feedback?.tone === 'warn' ? 'warn' : 'on'}`}><span className="dot" />{statusText}</span></div>}
        {!statusText && !engine.playing && !summary && (
          <div className="status"><span className="chip">{o.mode === 'listen' ? t('modeListenHelp') : t('startByPlaying')}</span></div>
        )}
        {view === 'score' ? (
          <div className="escore-wrap">
            <EngravedScore song={song} engine={engine} xml={scoreXml} onSeekBar={seekBar}
              onLoopBar={(b) => { set({ loop: { start: b, end: b + 1 } }); seekBar(b); }} />
            <div className="escore-keys">
              <Stage range={range} scene={scene} naming={s.naming} labels={s.showKeyLabels} keyboardFraction={1} />
            </div>
          </div>
        ) : (
          <Stage range={range} scene={view === 'sheet' ? sheet : scene} naming={s.naming} labels={s.showKeyLabels} keyboardFraction={view === 'sheet' ? 0.22 : 0.28} />
        )}
        {song.audio && <ChordChip song={song} engine={engine} />}
        {FEATURES.mic && <MicHeard />}
        {summary && (
          <div className="overlay">
            <div className="modal">
              <h3>{t('resultTitle')}</h3>
              <div className="big-score">{Math.round(summary.accuracy * 100)}%</div>
              <div className="muted small">{t('accuracy')} · {t('speed')} {Math.round(summary.speed * 100)}%</div>
              <div className="stat-row">
                <div className="stat"><b style={{ color: 'var(--ok)' }}>{summary.hits}</b><span>{t('hits')}</span></div>
                <div className="stat"><b>{summary.missed}</b><span>{t('missed')}</span></div>
                <div className="stat"><b style={{ color: summary.wrong ? 'var(--bad)' : undefined }}>{summary.wrong}</b><span>{t('wrong')}</span></div>
              </div>
              {summary.timingMs !== null && <p className="small muted">{t('timing')}: <b>{Math.round(summary.timingMs)} ms</b></p>}
              {summary.pedal && (
                <p className="small">{t('pedal')}: <b>{summary.pedal.ok}/{summary.pedal.ok + summary.pedal.missed}</b> {t('pedalChangesOk')}</p>
              )}
              {summary.dynamics !== null && <p className="small">{t('dynamics')}: <b>{Math.round(summary.dynamics * 100)}%</b> {t('dynamicsOkShare')}</p>}
              {summary.nextSpeed !== summary.speed && (
                <p className="small">{summary.nextSpeed > summary.speed ? t('nextSpeedUp') : t('nextSpeedDown')}: <b>{Math.round(summary.nextSpeed * 100)}%</b></p>
              )}
              {worstBars.length > 0 && (
                <p className="small">{t('hardBars')}: <b>{worstBars.map((b) => b + 1).join(', ')}</b></p>
              )}
              {arrInfo && summary.accuracy >= 0.95 && (
                <p className="small">{t('arrNextLevel')} {arrInfo.next === 'original'
                  ? <button className="btn small primary" onClick={() => { silenceAll(); setSummary(null); location.hash = `#/play/${encodeURIComponent(arrInfo.src)}`; }}>{t('arrOriginal')} ▶</button>
                  : <button className="btn small primary" disabled={arrBusy} onClick={() => void makeLevel(arrInfo.next as number)}>{t('arrLevelName')} {arrInfo.next} ▶</button>}</p>
              )}
              {summary.accuracy < 0.7 && !parseSightId(song.id) && !parseTechId(song.id) && !(arrInfo && arrInfo.level <= 1) && (
                <p className="small">{t('arrTooHard')} <button className="btn small" disabled={arrBusy} onClick={() => void makeLevel(suggestLevel)}>{t('arrLevelName')} {suggestLevel}</button>{suggestLevel > 1 && <> <button className="btn small ghost" disabled={arrBusy} onClick={() => void makeLevel(1)}>{t('arrLevelName')} 1</button></>}</p>
              )}
              {summary.mode !== 'listen' && (() => {
                const tips = coachTips(song, summary.take, { mode: summary.mode, hands: o.hands });
                if (!tips.length) return null;
                return (
                  <div className="coach">
                    <div className="small"><b>🎓 {t('coachTitle')}</b></div>
                    <ul>
                      {tips.map((tip, k) => (
                        <li key={k} className="small">
                          <span>{tipText(tip)}</span>
                          {tip.action && <button className="btn small" onClick={() => applyTip(tip)}>{actionText(tip)}</button>}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })()}
              {summary.mode !== 'listen' && (
                <p className="small"><button className="btn small" onClick={() => setShowTake(true)}>🔍 {t('takeOpen')}</button></p>
              )}
              <ProgressChart runs={history} />
              {reviewAdded > 0 && <p className="small muted">{t('reviewAdded').replace('{n}', String(reviewAdded))}</p>}
              {pathCur && pathCur.step.kind === 'song' && pathCur.step.songId === song.id && (
                <p className="small" style={{ color: pathCur.done ? 'var(--ok)' : undefined }}>
                  {pathCur.done
                    ? `✓ ${t('pathStepDone')}`
                    : <>{t('pathStepRuns').replace('{n}', String(pathCur.count)).replace('{reps}', String(pathCur.reps))} · {t('pathStepNeed').replace('{acc}', String(Math.round(pathCur.step.minAcc * 100)))}{pathCur.step.minSpeed ? ` · ${t('speed')} ≥ ${Math.round(pathCur.step.minSpeed * 100)}%` : ''}</>}
                </p>
              )}
              {s.pianoCommands && <p className="small muted">{t('summaryTapHint')}</p>}
              <div className="modal-actions">
                {worstBars.length > 0 && (
                  <button className="btn" onClick={() => {
                    setSummary(null);
                    set({ loop: { start: Math.max(0, worstBars[0] - 0), end: Math.min(song.bars.length, worstBars[worstBars.length - 1] + 1) } });
                    engine.start();
                    rerender();
                  }}>{t('practiceThese')}</button>
                )}
                <button className="btn" onClick={() => setSummary(null)}>{t('close')}</button>
                <button className={`btn ${nextTarget ? '' : 'primary'}`} onClick={restart}>{t('again')}</button>
                {nextTarget && <button className="btn primary" onClick={goNext} title={pathNext ? t('nextPathHint') : undefined}>{t('next')} ▶</button>}
              </div>
            </div>
          </div>
        )}
      </div>
      {showTake && summary && summary.mode !== 'listen' && (
        <TakeView song={song} take={summary.take} hands={o.hands} speed={summary.speed} mode={summary.mode} onClose={() => setShowTake(false)} />
      )}
      {showTracks && stored && (
        <TrackEditor stored={stored} onClose={() => setShowTracks(false)} onSave={(opts) => { setShowTracks(false); void onReimport(opts); }} />
      )}
    </div>
  );
}

/** Bar strip: click to jump, drag across bars to set an A-B loop. Shows error heat. */
function Timeline({ song, engine, errors, onSeek, onLoop }: {
  song: Song;
  engine: PracticeEngine;
  errors: Record<number, number>;
  onSeek: (bar: number) => void;
  onLoop: (start: number, end: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<[number, number] | null>(null);
  const n = song.bars.length;
  const barFromX = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.max(0, Math.min(n - 1, Math.floor(((clientX - r.left) / r.width) * n)));
  };
  const loop = engine.opts.loop;
  const sel = drag ? [Math.min(...drag), Math.max(...drag) + 1] : loop ? [loop.start, loop.end] : null;
  // Map time to a position consistent with bar cells (bars can have different lengths).
  const cur = barAt(song, Math.max(0, engine.time));
  const barStart = song.bars[cur];
  const barEnd = song.bars[cur + 1] ?? song.duration;
  const frac = barEnd > barStart ? (Math.max(0, engine.time) - barStart) / (barEnd - barStart) : 0;
  const headPct = engine.time <= 0 ? 0 : ((cur + Math.min(1, frac)) / n) * 100;
  return (
    <div
      ref={ref}
      className="timeline"
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        const b = barFromX(e.clientX);
        setDrag([b, b]);
      }}
      onPointerMove={(e) => drag && setDrag([drag[0], barFromX(e.clientX)])}
      onPointerUp={() => {
        if (!drag) return;
        const [a, b] = drag;
        setDrag(null);
        if (a === b) onSeek(a);
        else onLoop(Math.min(a, b), Math.max(a, b) + 1);
      }}
    >
      <div className="bars">
        {song.bars.map((_, i) => {
          const err = errors[i] ?? 0;
          const cls = sel && i >= sel[0] && i < sel[1] ? 'sel' : err >= 3 ? 'err2' : err > 0 ? 'err1' : '';
          return <div key={i} className={cls} />;
        })}
      </div>
      <div className="head" style={{ left: `${headPct}%` }} />
    </div>
  );
}
