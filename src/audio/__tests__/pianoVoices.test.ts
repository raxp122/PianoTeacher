import { afterEach, describe, expect, it, vi } from 'vitest';
import { midi } from '../../input/midi';
import { settings } from '../../state/settings';
import { APP_CHANNEL, appChannel, PANEL_VOICE, resetVoiceCache } from '../pianoVoices';

describe('piano voice for the app parts', () => {
  afterEach(() => { vi.restoreAllMocks(); settings.set({ pianoVoice: PANEL_VOICE }); resetVoiceCache(); });

  it('uses channel 1 and sends nothing with the panel voice', () => {
    vi.spyOn(midi, 'hasOutput', 'get').mockReturnValue(true);
    const pc = vi.spyOn(midi, 'programChange').mockImplementation(() => {});
    settings.set({ pianoVoice: PANEL_VOICE });
    expect(appChannel()).toBe(0);
    expect(pc).not.toHaveBeenCalled();
  });

  it('switches to channel 2 and sends program + volume once', () => {
    vi.spyOn(midi, 'hasOutput', 'get').mockReturnValue(true);
    const pc = vi.spyOn(midi, 'programChange').mockImplementation(() => {});
    const cc = vi.spyOn(midi, 'sendCC').mockImplementation(() => {});
    settings.set({ pianoVoice: 6, pianoVoiceVol: 90 });
    expect(appChannel()).toBe(APP_CHANNEL);
    expect(appChannel()).toBe(APP_CHANNEL);
    expect(pc).toHaveBeenCalledTimes(1);
    expect(pc).toHaveBeenCalledWith(6, APP_CHANNEL);
    expect(cc).toHaveBeenCalledWith(7, 90, APP_CHANNEL);
    settings.set({ pianoVoice: 48 });
    appChannel();
    expect(pc).toHaveBeenLastCalledWith(48, APP_CHANNEL);
  });

  it('falls back to channel 1 without an output', () => {
    vi.spyOn(midi, 'hasOutput', 'get').mockReturnValue(false);
    settings.set({ pianoVoice: 6 });
    expect(appChannel()).toBe(0);
  });
});
