// AudioWorklet: converts the microphone to 16 kHz mono and posts 100 ms blocks.
// A low-pass filter runs before the rate change so that high sounds do not fold
// down into the range the classifier listens to.
const OUT_RATE = 16000;
const BLOCK = 1600;
const TAPS = 63;
const HALF = 31;
const RING = 8192;

class Mic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / OUT_RATE;
    const cutoff = Math.min(0.5, 0.45 / this.step);
    this.h = new Float32Array(TAPS);
    if (this.step <= 1) this.h[HALF] = 1;
    else {
      let sum = 0;
      for (let n = 0; n < TAPS; n++) {
        const x = n - HALF;
        const sinc =
          x === 0
            ? 2 * cutoff
            : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x);
        const hamming = 0.54 - 0.46 * Math.cos((2 * Math.PI * n) / (TAPS - 1));
        sum += this.h[n] = sinc * hamming;
      }
      for (let n = 0; n < TAPS; n++) this.h[n] /= sum;
    }
    this.ring = new Float32Array(RING);
    this.written = 0;
    this.next = HALF;
    this.out = new Float32Array(BLOCK);
    this.n = 0;
  }
  fir(center) {
    let acc = 0;
    for (let k = 0; k < TAPS; k++)
      acc += this.h[k] * this.ring[(center - HALF + k) % RING];
    return acc;
  }
  process(inputs) {
    const channels = inputs[0];
    if (!channels || !channels.length) return true;
    const a = channels[0];
    const b = channels[1];
    for (let i = 0; i < a.length; i++)
      this.ring[this.written++ % RING] = b ? (a[i] + b[i]) / 2 : a[i];
    while (this.next + 1 + HALF < this.written) {
      const i0 = Math.floor(this.next);
      const frac = this.next - i0;
      this.out[this.n++] =
        frac < 1e-6
          ? this.fir(i0)
          : this.fir(i0) * (1 - frac) + this.fir(i0 + 1) * frac;
      this.next += this.step;
      if (this.n === BLOCK) {
        this.port.postMessage(this.out, [this.out.buffer]);
        this.out = new Float32Array(BLOCK);
        this.n = 0;
      }
    }
    if (this.written > 1e9) {
      // Keep the counters small without changing their position in the ring.
      const shift = Math.floor((this.written - RING) / RING) * RING;
      this.written -= shift;
      this.next -= shift;
    }
    return true;
  }
}
registerProcessor("mic", Mic);
