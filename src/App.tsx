import { useEffect, useState } from 'react';
import { synth } from './audio/synth';
import { useT } from './i18n';
import { inputBus } from './input/bus';
import { attachComputerKeyboard } from './input/computerKeyboard';
import { midi } from './input/midi';
import { settings } from './state/settings';
import { useMidi } from './state/useMidi';
import { FreePlay } from './ui/FreePlay';
import { Library } from './ui/Library';
import { Player } from './ui/Player';
import { SettingsPage } from './ui/SettingsPage';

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
  useEffect(() => {
    // Try to connect silently: Chrome only prompts the first time.
    void midi.connect();
    const unlock = () => synth.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
  }, []);
  useEffect(() => midi.setOutput(s.midiOutputId), [s.midiOutputId]);
  useEffect(() => synth.setVolume(s.volume), [s.volume]);
  useEffect(
    () =>
      inputBus.subscribe((e) => {
        // Pointer and computer keyboard always make sound (there's no piano behind them).
        const echo = settings.get().echoInput || e.source !== 'midi';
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
  if (m.status === 'unsupported' || !m.supported)
    return <span className="chip warn" title={t('midiUnsupportedHelp')}><span className="dot" />{t('midiUnsupported')}</span>;
  if (m.status === 'denied') return <span className="chip warn"><span className="dot" />{t('midiDenied')}</span>;
  if (m.status !== 'ready')
    return <button className="btn" onClick={() => void midi.connect()}>{t('midiConnect')}</button>;
  if (m.inputs.length === 0) return <span className="chip"><span className="dot" />{t('midiNoDevice')}</span>;
  return <span className="chip on" title={m.inputs.map((i) => i.name).join(', ')}><span className="dot" />{t('midiConnected')}</span>;
}

export function App() {
  useServices();
  const t = useT();
  const [route, go] = useRoute();
  const tabs: [Route, string][] = [
    ['library', t('navLibrary')],
    ['free', t('navFree')],
    ['settings', t('navSettings')],
  ];
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><div className="brand-dot" /><span>PianoTeacher</span></div>
        <nav className="nav">
          {tabs.map(([r, label]) => (
            <button key={r} aria-current={route === r || (r === 'library' && route.startsWith('play/'))} onClick={() => go(r)}>{label}</button>
          ))}
        </nav>
        <div className="spacer" />
        <MidiChip />
      </header>
      <main className="page">
        {route === 'library' && <Library open={(id) => go(`play/${encodeURIComponent(id)}`)} />}
        {route.startsWith('play/') && <Player songId={decodeURIComponent(route.slice(5))} back={() => go('library')} />}
        {route === 'free' && <FreePlay />}
        {route === 'settings' && <SettingsPage />}
      </main>
    </div>
  );
}
