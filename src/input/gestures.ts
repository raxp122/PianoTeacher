/**
 * Counts quick repeated taps (on the same key) and reports the gesture once
 * the taps stop: `onGesture(pitch, 2)` for a double tap, 3 for a triple…
 */
export class TapCounter {
  private pitch = -1;
  private count = 0;
  private last = -Infinity;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private onGesture: (pitch: number, count: number) => void, private gapMs = 380) {}

  tap(pitch: number, now = performance.now()) {
    if (pitch !== this.pitch || now - this.last > this.gapMs) this.count = 0;
    this.pitch = pitch;
    this.count++;
    this.last = now;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      const c = this.count;
      this.count = 0;
      this.onGesture(this.pitch, c);
    }, this.gapMs);
  }

  cancel() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.count = 0;
  }
}

/** Piano command keys (88-key range): top C and bottom A. */
export const KEY_PLAY_PAUSE = 108;
export const KEY_RESTART = 21;
