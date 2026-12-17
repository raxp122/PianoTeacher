import { analyzeSignal } from './analyze';

self.onmessage = (e: MessageEvent<{ samples: Float32Array; sr: number }>) => {
  try {
    const r = analyzeSignal(e.data.samples, e.data.sr);
    (self as unknown as Worker).postMessage({ ok: true, result: r });
  } catch (err) {
    (self as unknown as Worker).postMessage({ ok: false, error: String(err) });
  }
};
