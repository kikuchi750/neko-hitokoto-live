class Mic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(Math.round(sampleRate / 10));
    this.i = 0;
  }
  process(inputs) {
    const pcm = inputs[0]?.[0];
    if (pcm)
      for (const x of pcm) {
        this.buffer[this.i++] = x;
        if (this.i === this.buffer.length) {
          this.port.postMessage({ pcm: this.buffer, time: currentTime });
          this.i = 0;
        }
      }
    return true;
  }
}
registerProcessor("mic", Mic);
