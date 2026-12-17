import { TodayBar, TodayPage } from './ui/today';
import { resetVoiceCache } from './audio/pianoVoices';
import { thru } from './audio/thru';
import { MilestoneToast } from './ui/Milestones';
import { UpdateBanner } from './ui/UpdateBanner';
import { DictationTrainer } from './ui/DictationTrainer';
import { useEffect, useState } from 'react';
import { endPathFlow } from './ui/pathFlow';
import { synth } from './audio/synth';
import { useT } from './i18n';
import { inputBus } from './input/bus';
import { attachComputerKeyboard } from './input/computerKeyboard';
import { mic } from './input/mic';
import { midi } from './input/midi';
import { FEATURES } from './features';
import { settings } from './state/settings';
import { startWakeLockManager } from './state/wakeLock';
import { startActivityTracker } from './state/activity';
import { Progress } from './ui/Progress';
import { PathPage } from './ui/PathPage';
import { ProfileMenu } from './ui/ProfileMenu';
import './path/progress';
import { useMic } from './state/useMic';
import { useMidi } from './state/useMidi';
import { FreePlay } from './ui/FreePlay';
import { Library } from './ui/Library';
import { Player } from './ui/Player';
import { Exercises } from './ui/Exercises';
import { ReadingTrainer } from './ui/ReadingTrainer';
import { TheoryTrainer } from './ui/TheoryTrainer';
import { TechniquePage } from './ui/TechniquePage';
import { KeysPage } from './ui/KeysPage';
import { RhythmTrainer } from './ui/RhythmTrainer';
import { SightPage } from './ui/SightPage';
import { Editor } from './ui/Editor';
import { SettingsPage } from './ui/SettingsPage';
import { ScorePage } from './ui/ScorePage';

type Route = string;

function useRoute(): [Route, (r: Route) => void] {
  const read = () => location.hash.replace('#/', '') || 'library';
  const [route, setRoute] = useState<Route>(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return [route, (r) => { location.hash = `#/${r}`; }];
}

/** Wire global services: computer keyboard, app synth echo, MIDI output. */
function useServices() {
  const s = settings.use();
  useEffect(() => attachComputerKeyboard(), []);
  useEffect(() => startWakeLockManager(), []);
  useEffect(() => startActivityTracker(), []);
  useEffect(() => {
    // Try to connect silently: Chrome only prompts the first time.
    void midi.connect();
    const unlock = () => synth.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
  }, []);
  useEffect(() => {
    // Give the keys back to the old piano before switching output.
    thru.disable();
    midi.setOutput(s.midiOutputId);
    resetVoiceCache();
  }, [s.midiOutputId]);
  // App in the middle: on while wanted and a piano output is there; always restored on the way out.
  const m = useMidi();
  useEffect(() => {
    if (s.thru && s.midiOutputId && m.status === 'ready' && m.outputs.some((o) => o.id === s.midiOutputId)) thru.enable();
    else thru.disable();
  }, [s.thru, s.midiOutputId, m.status, m.outputs]);
  useEffect(() => {
    const restore = () => thru.disable();
    window.addEventListener('pagehide', restore);
    window.addEventListener('beforeunload', restore);
    return () => { window.removeEventListener('pagehide', restore); window.removeEventListener('beforeunload', restore); restore(); };
  }, []);
  useEffect(() => synth.setVolume(s.volume), [s.volume]);
  useEffect(
    () => mic.setConfig({ mode: s.micMode, sensitivity: s.micSensitivity, latencyMs: s.micLatencyMs }),
    [s.micMode, s.micSensitivity, s.micLatencyMs],
  );
  useEffect(
    () =>
      inputBus.subscribe((e) => {
        // Pointer and computer keyboard always make sound (there's no piano behind them);
        // the microphone never does (it would hear itself).
        const echo = e.source === 'midi' ? settings.get().echoInput : e.source !== 'mic';
        if (e.type === 'pedal') synth.setSustain(e.down);
        else if (!echo) return;
        else if (e.type === 'noteon') synth.noteOn(e.pitch, e.velocity);
        else if (e.type === 'noteoff') synth.noteOff(e.pitch);
      }),
    [],
  );
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = s.theme === 'auto' ? '' : s.theme;
    if (s.theme === 'auto') delete root.dataset.theme;
    root.dataset.accent = s.accent;
    root.lang = s.lang;
  }, [s.theme, s.accent, s.lang]);
}

function MidiChip() {
  const t = useT();
  const m = useMidi();
  // On phones only the coloured dot is shown; the text stays in the tooltip and for screen readers.
  const chip = (cls: string, text: string, title = text) => (
    <span className={`chip midi-chip ${cls}`} title={title} aria-label={text} role="status"><span className="dot" /><span className="chip-text">{text}</span></span>
  );
  if (m.status === 'unsupported' || !m.supported) return chip('warn', t('midiUnsupported'), t('midiUnsupportedHelp'));
  if (m.status === 'denied') return chip('warn', t('midiDenied'));
  if (m.status !== 'ready')
    return <button className="btn" onClick={() => void midi.connect()}>{t('midiConnect')}</button>;
  if (m.inputs.length === 0) return chip('', t('midiNoDevice'));
  return chip('on', t('midiConnected'), m.inputs.map((i) => i.name).join(', '));
}

function MicButton() {
  const t = useT();
  const m = useMic();
  const on = m.status === 'on' || m.status === 'calibrating';
  const label =
    m.status === 'calibrating' ? t('micCalibrating')
    : m.status === 'denied' ? t('micDenied')
    : m.status === 'starting' ? '…'
    : t('mic');
  return (
    <button className={`btn mic-btn ${on ? 'on' : ''}`} title={on ? t('micStop') : t('micStart')}
      onClick={() => (mic.active ? mic.stop() : void mic.start())}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
      <span className="hide-sm">{label}</span>
      {on && <span className="meter"><i style={{ width: `${Math.round(m.level * 100)}%` }} /><b style={{ left: `${Math.round(m.gate * 100)}%` }} /></span>}
    </button>
  );
}

export function App() {
  useServices();
  const t = useT();
  const [route, go] = useRoute();
  const tabs: [Route, string][] = [
    ['library', t('navLibrary')],
    ['path', t('navPath')],
    ['exercises', t('navExercises')],
    ['progress', t('navProgress')],
    ['free', t('navFree')],
    ['settings', t('navSettings')],
  ];
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><div className="brand-dot" /><span>PianoTeacher</span></div>
        <nav className="nav">
          {tabs.map(([r, label]) => (
            <button key={r} aria-current={route === r || (r === 'library' && (route.startsWith('play/') || route.startsWith('editor/') || route.startsWith('score/'))) || (r === 'exercises' && route.startsWith('exercises/'))} onClick={() => { endPathFlow(); go(r); }}>{label}</button>
          ))}
        </nav>
        <div className="spacer" />
        {FEATURES.mic && <MicButton />}
        <MidiChip />
        <ProfileMenu />
      </header>
      <TodayBar />
      <MilestoneToast />
      <UpdateBanner />
      <main className="page">
        {route === 'library' && <Library open={(id) => go(`play/${encodeURIComponent(id)}`)} edit={(id) => go(`editor/${encodeURIComponent(id)}`)} />}
        {route.startsWith('score/') && <ScorePage key={route} songId={decodeURIComponent(route.slice(6))} back={() => go(`play/${route.slice(6)}`)} />}
        {route.startsWith('play/') && <Player songId={decodeURIComponent(route.slice(5))} back={() => go('library')} />}
        {route === 'exercises' && <Exercises open={(id) => go(`exercises/${id}`)} />}
        {route === 'exercises/technique' && <TechniquePage go={go} />}
        {route === 'exercises/keys' && <KeysPage go={go} />}
        {route === 'exercises/sight' && <SightPage go={go} />}
        {route === 'exercises/rhythm' && <RhythmTrainer back={() => go('exercises')} />}
        {route === 'exercises/dictation' && <DictationTrainer back={() => go('exercises')} />}
        {route === 'exercises/reading' && <ReadingTrainer back={() => go('exercises')} />}
        {route === 'exercises/intervals' && <TheoryTrainer key={route} kind="intervals" back={() => go('exercises')} />}
        {route === 'exercises/chords' && <TheoryTrainer key={route} kind="chords" back={() => go('exercises')} />}
        {route === 'exercises/ear-intervals' && <TheoryTrainer key={route} kind="intervals" forceMode="ear" back={() => go('exercises')} />}
        {route === 'exercises/ear-chords' && <TheoryTrainer key={route} kind="chords" forceMode="ear" back={() => go('exercises')} />}
        {route.startsWith('editor/') && <Editor key={route} songId={decodeURIComponent(route.slice(7))} go={go} />}
        {route === 'path' && <PathPage go={go} />}
        {route === 'today' && <TodayPage />}
        {route === 'progress' && <Progress open={(id) => go(`play/${encodeURIComponent(id)}`)} />}
        {route === 'free' && <FreePlay />}
        {route === 'settings' && <SettingsPage />}
      </main>
    </div>
  );
}
