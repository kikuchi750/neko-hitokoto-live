// The dog's voice: finds single barks in the microphone signal (short loud
// bursts the classifier confirms as barking) and describes a bout of them by
// what the research on barks measured: how fast they follow each other, how
// rough or clear they sound, and how high. Growls, whines and howls have no
// such shape and come from the classifier alone. No DOM here.
import { HOP, RATE, WIN, median, pitchIn } from "./voice.js";

const MIN_HZ = 90; // large dogs bark far lower than a cat calls
const MAX_HZ = 1600;
const TAU_MAX = Math.ceil(RATE / MIN_HZ);
const TAU_MIN = Math.floor(RATE / MAX_HZ);
const HISTORY = RATE * 8;
const NEED = WIN + TAU_MAX + 1;

/**
 * Decides from the classifier scores heard around one burst whether a dog
 * barked. All inputs are the highest score of each kind, 0..1.
 */
export function judgeBark({ bark, dog, human, cry = 0, cat = 0 }) {
  const no = { dog: false, confidence: 0, bark, dogScore: dog, human, cry, catScore: cat };
  if (bark < 0.15 && !(dog >= 0.4 && bark >= 0.05)) return no;
  // A crying baby and an angry cat can sound like barking to the classifier,
  // but then score at least as high for what they are.
  if (cry > Math.max(0.15, bark * 0.8) || cat > Math.max(0.3, bark)) return no;
  // People shout at a barking dog; speech alone only raises the bar.
  if (human > 0.5 && bark < 0.3) return no;
  return { ...no, dog: true, confidence: Math.min(1, Math.max(bark, dog * 0.6) * 1.6) };
}

/**
 * Describes the barks of one bout. barks: [{ start, end (ms), tonal 0..1, hz }]
 * in order. `interval` is the usual time from the start of one bark to the
 * start of the next, `tonal` the share of each bark that had a clear pitch.
 */
export function describeBout(barks) {
  const gaps = [];
  for (let i = 1; i < barks.length; i++) gaps.push(barks[i].start - barks[i - 1].start);
  const pitched = barks.filter((b) => b.hz).map((b) => b.hz);
  return {
    count: barks.length,
    interval: gaps.length ? median(gaps) / 1000 : null,
    tonal: barks.reduce((sum, b) => sum + b.tonal, 0) / barks.length,
    hz: pitched.length ? median(pitched) : null,
  };
}

export class DogVoice {
  constructor() {
    this.buf = new Float32Array(HISTORY);
    this.n = 0;
    this.analysed = 0;
    this.clock = 0;
    this.floor = null; // background level in dB
    this.levels = []; // level of the last frames, for the background
    this.windows = []; // recent classifier results { t, scores }
    this.open = null; // burst still growing
    this.bursts = []; // bursts waiting for a classifier result
    this.barks = []; // confirmed barks of the last seconds
    this.sustained = {};
    this.lastEvent = {};
  }

  timeOf(index) {
    return this.clock - ((this.n - index) / RATE) * 1000;
  }

  /** Adds a block of 16 kHz samples that ended at time `t` (ms). */
  push(pcm, t) {
    for (let i = 0; i < pcm.length; i++) this.buf[(this.n + i) % HISTORY] = pcm[i];
    this.n += pcm.length;
    this.clock = t;
    const frame = new Float32Array(NEED);
    while (this.analysed + NEED <= this.n) {
      let energy = 0;
      for (let j = 0; j < NEED; j++) {
        frame[j] = this.buf[(this.analysed + j) % HISTORY];
        if (j < WIN) energy += frame[j] * frame[j];
      }
      const db = 10 * Math.log10(energy / WIN + 1e-10);
      // The background is the quiet part of the last two seconds: a dog that
      // keeps barking, or a noisy street, must not hide the single barks.
      this.levels.push(db);
      if (this.levels.length > 100) this.levels.shift();
      const sorted = [...this.levels].sort((p, q) => p - q);
      this.floor = sorted[Math.floor(sorted.length * 0.2)];
      const loud = db > this.floor + 10;
      const p = loud ? pitchIn(frame, 0, TAU_MIN, TAU_MAX) : null;
      const clear = !!p && p.clarity > 0.65 && p.hz >= MIN_HZ * 1.05 && p.hz <= MAX_HZ * 0.95;
      this.addFrame({ at: this.analysed, db, loud, hz: clear ? p.hz : 0 });
      this.analysed += HOP;
    }
  }

  addFrame(f) {
    if (f.loud) {
      if (!this.open) this.open = { start: f.at, end: f.at, frames: 0, hz: [], peak: -200 };
      const b = this.open;
      b.end = f.at + HOP;
      b.frames++;
      b.peak = Math.max(b.peak, f.db);
      if (f.hz) b.hz.push(f.hz);
      b.gap = 0;
    } else if (this.open && ++this.open.gap > 2) this.close();
    // Longer than this is not one bark (a howl, a whine, a vacuum cleaner).
    if (this.open && this.open.end - this.open.start > RATE * 0.9) {
      this.open.long = true;
      this.close();
    }
  }
  close() {
    const b = this.open;
    this.open = null;
    const length = (b.end - b.start) / RATE;
    if (!b.long && length >= 0.06) this.bursts.push(b);
  }

  /**
   * Adds classifier scores for the window that ended at `t` and returns the
   * vocal events that are now certain enough to report.
   */
  score(scores, t) {
    this.windows.push({ t, scores });
    while (this.windows.length && this.windows[0].t < t - 6000) this.windows.shift();
    const events = [];
    const s = (name) => scores[name] || 0;
    const talk = Math.max(s("Speech"), s("Music"), s("Television"));

    // ---- barks: loud bursts confirmed by the classifier ----
    const keep = [];
    let added = 0;
    let confidence = 0;
    for (const b of this.bursts) {
      const start = this.timeOf(b.start);
      const end = this.timeOf(b.end);
      if (t < end + 50 && t - end < 900) {
        keep.push(b);
        continue;
      }
      const seen = this.windows.filter((w) => w.t >= start + 100 && w.t <= end + 900);
      const top = (name) => Math.max(0, ...seen.map((w) => w.scores[name] || 0));
      const verdict = judgeBark({
        bark: Math.max(top("Bark"), top("Bow-wow"), top("Yip")),
        dog: top("Dog"),
        human: Math.max(top("Speech"), top("Music"), top("Television")),
        cry: Math.max(top("Baby cry, infant cry"), top("Crying, sobbing")),
        cat: Math.max(top("Meow"), top("Hiss"), top("Caterwaul")),
      });
      const tonal = b.hz.length / b.frames;
      const bark = { start, end, tonal, hz: b.hz.length >= 2 ? median(b.hz) : null };
      this.onBurst?.({ ...bark, ...verdict });
      if (!verdict.dog) continue;
      this.barks.push(bark);
      added++;
      confidence = Math.max(confidence, verdict.confidence);
    }
    this.bursts = keep;
    this.barks = this.barks.filter((b) => b.end > t - 8000);
    if (added) {
      // The bout: the barks up to now with less than two seconds between them.
      let from = this.barks.length - 1;
      while (from > 0 && this.barks[from].start - this.barks[from - 1].end < 2000) from--;
      const bout = this.barks.slice(from);
      events.push({ kind: "bark", t, confidence, ...describeBout(bout) });
    }

    // ---- sounds the classifier names by itself, once they have lasted ----
    const dogish = s("Dog") + s("Canidae, dogs, wolves") + s("Domestic animals, pets");
    const steady = [
      ["growl", s("Growling") * (dogish + s("Animal") > 0.1 ? 1 : 0.5), 0.2, 500, 5000],
      ["whine", s("Whimper (dog)"), 0.2, 400, 5000],
      ["howl", s("Howl") * (dogish > 0.1 ? 1 : 0.5), 0.25, 600, 6000],
    ];
    for (const [kind, value, threshold, hold, again] of steady) {
      const state = this.sustained[kind];
      if (value >= threshold && talk < 0.45) {
        const st = state || (this.sustained[kind] = { since: t, told: -1e9 });
        st.last = t;
        st.peak = Math.max(st.peak || 0, value);
        if (t - st.since >= hold && t - st.told >= again) {
          st.told = t;
          events.push({
            kind,
            t,
            duration: (t - st.since + 975) / 1000,
            confidence: Math.min(1, st.peak * 1.8),
          });
        }
      } else if (state && t - state.last > 1300) delete this.sustained[kind];
    }

    for (const e of events) this.lastEvent[e.kind] = e.t;
    return events;
  }
}
