import { synth } from './synth';

/** Free-running metronome with a look-ahead scheduler (sample-accurate clicks). */
export class Metronome {
  bpm = 80;
  beatsPerBar = 4;
  subdivide = false;
  private timer = 0;
  private nextTime = 0;
  private count = 0;
  onTick?: (beat: number) => void;

  get running() {
    return this.timer !== 0;
  }

  start() {
    if (this.running) return;
    synth.unlock();
    this.count = 0;
    this.nextTime = synth.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = 0;
  }

  private schedule() {
    const spb = 60 / this.bpm;
    while (this.nextTime < synth.currentTime + 0.12) {
      const beat = this.count % this.beatsPerBar;
      synth.click(beat === 0 ? 0 : 1, this.nextTime);
      if (this.subdivide) synth.click(2, this.nextTime + spb / 2);
      const delay = Math.max(0, (this.nextTime - synth.currentTime) * 1000);
      window.setTimeout(() => this.onTick?.(beat), delay);
      this.nextTime += spb;
      this.count++;
    }
  }
}
