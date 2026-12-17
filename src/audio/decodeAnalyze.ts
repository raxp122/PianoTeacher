import type { AudioAnalysis } from './analyze';

export const ANALYSIS_SR = 11025;

/** Decode a recording and bring it to mono 11 kHz (enough for chords and beats). */
export async function decodeMono(data: ArrayBuffer): Promise<{ samples: Float32Array; duration: number }> {
  const Ctx = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const probe = new Ctx(1, 1, 44100);
  const buf = await probe.decodeAudioData(data.slice(0));
  const len = Math.ceil(buf.duration * ANALYSIS_SR);
  const ctx = new Ctx(1, len, ANALYSIS_SR);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  const out = await ctx.startRendering();
  return { samples: out.getChannelData(0), duration: buf.duration };
}

/** Analyse off the main thread (falls back to the main thread where workers fail). */
export async function analyzeRecording(data: ArrayBuffer): Promise<AudioAnalysis> {
  const { samples } = await decodeMono(data);
  try {
    const w = new Worker(new URL('./analyzeWorker.ts', import.meta.url), { type: 'module' });
    return await new Promise<AudioAnalysis>((resolve, reject) => {
      w.onmessage = (e: MessageEvent<{ ok: boolean; result?: AudioAnalysis; error?: string }>) => {
        w.terminate();
        if (e.data.ok && e.data.result) resolve(e.data.result); else reject(new Error(e.data.error));
      };
      w.onerror = (e) => { w.terminate(); reject(e); };
      w.postMessage({ samples, sr: ANALYSIS_SR }, [samples.buffer]);
    });
  } catch {
    const { analyzeSignal } = await import('./analyze');
    return analyzeSignal(samples, ANALYSIS_SR);
  }
}
