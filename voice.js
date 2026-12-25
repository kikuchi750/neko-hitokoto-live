// Turns the microphone signal and the classifier scores into vocal events:
// what kind of sound the cat made, how long it was, how high, and whether the
// pitch rose or fell. No DOM here, so the same code runs in tests.
export const RATE = 16000;
export const HOP = 320; // 20 ms between pitch estimates
export const WIN = 480; // 30 ms analysis window
const MIN_HZ = 160;
const MAX_HZ = 1600;
const TAU_MAX = Math.ceil(RATE / MIN_HZ);
const TAU_MIN = Math.floor(RATE / MAX_HZ);
const HISTORY = RATE * 8;

/**
 * Pitch of one frame by the YIN method. `x` must hold WIN + TAU_MAX samples
 * from `start`. Returns { hz, clarity } with clarity 0..1, or null if silent.
 */
export function pitch(x, start = 0) {
  return pitchIn(x, start, TAU_MIN, TAU_MAX);
}

/**
 * The same for any range of periods (in samples): `x` must hold
 * WIN + tauMax + 1 samples from `start`.
 */
export function pitchIn(x, start, tauMin, tauMax) {
  const TAU_MIN = tauMin;
  const TAU_MAX = tauMax;
  const d = new Float32Array(TAU_MAX + 1);
  for (let tau = 1; tau <= TAU_MAX; tau++) {
    let sum = 0;
    for (let j = 0; j < WIN; j++) {
      const diff = x[start + j] - x[start + j + tau];
      sum += diff * diff;
    }
    d[tau] = sum;
  }
  let running = 0;
  let best = -1;
  let bestValue = Infinity;
  const cmnd = new Float32Array(TAU_MAX + 1);
  cmnd[0] = 1;
  for (let tau = 1; tau <= TAU_MAX; tau++) {
    running += d[tau];
    cmnd[tau] = running ? (d[tau] * tau) / running : 1;
  }
  for (let tau = TAU_MIN; tau < TAU_MAX; tau++) {
    const v = cmnd[tau];
    if (v < bestValue) {
      bestValue = v;
      best = tau;
    }
    // The first clear dip is the period; later dips are its multiples.
    if (v < 0.15 && v <= cmnd[tau + 1]) {
      best = tau;
      bestValue = v;
      break;
    }
  }
  if (best < 0) return null;
  const a = cmnd[best - 1];
  const b = cmnd[best];
  const c = cmnd[best + 1];
  const curve = a - 2 * b + c;
  const tau = curve > 1e-9 ? best + (a - c) / (2 * curve) : best;
  return { hz: RATE / tau, clarity: Math.max(0, 1 - bestValue) };
}

export const median = (list) => {
  if (!list.length) return 0;
  const s = [...list].sort((p, q) => p - q);
  return s[Math.floor(s.length / 2)];
};
const semitones = (from, to) => 12 * Math.log2(to / from);

/**
 * Puts back the frames where the tracker slipped an octave: the end of a meow
 * often breaks into a rough voice that measures as half the pitch.
 */
export function fixOctaves(hz) {
  const mid = median(hz);
  return hz.map((v) =>
    v > mid * 0.4 && v < mid * 0.6 ? v * 2 : v > mid * 1.7 && v < mid * 2.4 ? v / 2 : v,
  );
}

/** Describes the melody of a run of pitch values (Hz). */
export function contour(hz) {
  if (hz.length < 4) return { slope: 0, shape: "flat" };
  const third = Math.max(1, Math.floor(hz.length / 3));
  const head = median(hz.slice(0, third));
  const middle = median(hz.slice(third, hz.length - third));
  const tail = median(hz.slice(-third));
  const slope = semitones(head, tail);
  const bump = semitones(Math.max(head, tail), middle);
  let shape = "flat";
  if (bump > 2 && Math.abs(slope) < 2.5) shape = "arch";
  else if (slope > 1.5) shape = "rising";
  else if (slope < -1.5) shape = "falling";
  return { slope, shape };
}

/**
 * Decides from the classifier scores heard during one voiced call whether a
 * cat made it. All inputs are the highest score of each kind, 0..1.
 */
export function judgeCall({ meow, caterwaul, cat, human, cry }) {
  const call = Math.max(meow, caterwaul);
  const scores = { meow, caterwaul, catScore: cat, human, cry };
  const no = { cat: false, yowl: false, confidence: 0, ...scores };
  if (call < 0.12 && !(cat >= 0.5 && call >= 0.045)) return no;
  // People talk to their cat while it calls, so speech alone does not rule a
  // call out; it only raises the bar.
  if (human > 0.45 && call < 0.25) return no;
  // A crying baby sounds like a meow to the classifier, but then scores about
  // as high for crying as for a cat.
  if (cry > Math.max(0.15, call * 0.8)) return no;
  return {
    cat: true,
    yowl: caterwaul > Math.max(0.25, meow),
    confidence: Math.min(1, Math.max(call, cat * 0.6) * 1.6),
    ...scores,
  };
}

export class VoiceAnalyzer {
  /** usualHz: this cat's usual pitch on earlier days, when known (self.js Usual). */
  constructor(usualHz = 0) {
    this.usualHz = usualHz;
    this.buf = new Float32Array(HISTORY);
    this.n = 0; // samples received in total
    this.analysed = 0; // next sample index to analyse
    this.clock = 0; // time in ms of the newest sample
    this.frames = []; // { at (sample index), db, hz, voiced }
    this.floor = null; // background level in dB, follows the room
    this.windows = []; // recent classifier results { t, scores }
    this.open = null; // voiced run still growing
    this.runs = []; // voiced runs waiting for a classifier result
    this.meows = []; // recent meows, for repetition and this cat's usual pitch
    this.pitchLog = []; // median pitch of every meow of the session
    this.sustained = {}; // kind -> { since, last, told }
    this.lastEvent = {};
    this.rejectedAt = -1e9; // end of the last call judged not to be a cat
  }

  /** Time in ms of a sample index. */
  timeOf(index) {
    return this.clock - ((this.n - index) / RATE) * 1000;
  }
  sample(i) {
    return this.buf[i % HISTORY];
  }

  /** Adds a block of 16 kHz samples that ended at time `t` (ms). */
  push(pcm, t) {
    for (let i = 0; i < pcm.length; i++) this.buf[(this.n + i) % HISTORY] = pcm[i];
    this.n += pcm.length;
    this.clock = t;
    const frame = new Float32Array(WIN + TAU_MAX + 1);
    while (this.analysed + WIN + TAU_MAX + 1 <= this.n) {
      let energy = 0;
      for (let j = 0; j < frame.length; j++) {
        frame[j] = this.sample(this.analysed + j);
        if (j < WIN) energy += frame[j] * frame[j];
      }
      const db = 10 * Math.log10(energy / WIN + 1e-10);
      // The floor drops quickly to quiet and rises slowly, so a long call
      // does not become the new background.
      if (this.floor === null) this.floor = db;
      else this.floor += db < this.floor ? (db - this.floor) * 0.2 : 0.02;
      const p = db > this.floor + 9 ? pitch(frame) : null;
      const voiced =
        !!p && p.clarity > 0.7 && p.hz >= MIN_HZ * 1.05 && p.hz <= MAX_HZ * 0.95;
      this.addFrame({ at: this.analysed, db, hz: voiced ? p.hz : 0, voiced });
      this.analysed += HOP;
    }
  }

  addFrame(f) {
    this.frames.push(f);
    if (this.frames.length > 400) this.frames.shift();
    const gapLimit = 8; // 160 ms without a clear pitch may sit inside one call
    if (f.voiced) {
      if (!this.open) this.open = { start: f.at, end: f.at, hz: [], db: [] };
      this.open.end = f.at + HOP;
      this.open.hz.push(f.hz);
      this.open.db.push(f.db);
      this.open.gap = 0;
    } else if (this.open && ++this.open.gap > gapLimit) {
      // Shorter than a fifth of a second is a fragment, not a call.
      if (this.open.end - this.open.start >= RATE * 0.2) this.runs.push(this.open);
      this.open = null;
    }
    // A very long call is reported while it is still going on.
    if (this.open && this.open.end - this.open.start > RATE * 2.5) {
      this.runs.push(this.open);
      this.open = null;
    }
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

    // ---- meows: voiced runs confirmed by the classifier ----
    const keep = [];
    for (const run of this.runs) {
      const start = this.timeOf(run.start);
      const end = this.timeOf(run.end);
      if (t < end + 50 && t - end < 900) {
        keep.push(run); // Wait for a window that has heard the whole call.
        continue;
      }
      // Only windows whose newest sound is this call: a window that ends
      // later also holds whatever followed (often a person answering).
      const seen = this.windows.filter((w) => w.t >= start + 200 && w.t <= end + 350);
      const top = (name) => Math.max(0, ...seen.map((w) => w.scores[name] || 0));
      const verdict = judgeCall({
        meow: top("Meow"),
        caterwaul: top("Caterwaul"),
        cat: top("Cat"),
        human: Math.max(top("Speech"), top("Music"), top("Television")),
        cry: Math.max(top("Baby cry, infant cry"), top("Crying, sobbing")),
      });
      const duration = (run.end - run.start) / RATE;
      const pitches = fixOctaves(run.hz);
      const hz = median(pitches);
      const { slope, shape } = contour(pitches);
      this.onRun?.({ start, end, duration, hz, slope, shape, ...verdict });
      if (!verdict.cat) continue;
      const loud = Math.max(...run.db) - this.floor;
      // What is known from earlier days counts before this session's few calls.
      const usual = this.usualHz || (this.pitchLog.length >= 3 ? median(this.pitchLog) : 0);
      this.pitchLog.push(hz);
      if (this.pitchLog.length > 40) this.pitchLog.shift();
      this.meows = this.meows.filter((m) => m > end - 8000);
      this.meows.push(end);
      events.push({
        kind: duration >= 0.8 && verdict.yowl ? "yowl" : "meow",
        t: end,
        duration,
        hz,
        slope,
        shape,
        loud,
        repeat: this.meows.length,
        // Semitones above (+) or below (-) this cat's usual pitch so far.
        versusUsual: usual ? semitones(usual, hz) : null,
        confidence: verdict.confidence,
      });
    }
    this.runs = keep;

    // ---- a clear meow that the pitch tracker missed (noise, distance) ----
    const heard = judgeCall({
      meow: s("Meow"),
      caterwaul: s("Caterwaul"),
      cat: s("Cat"),
      human: talk,
      cry: Math.max(s("Baby cry, infant cry"), s("Crying, sobbing")),
    });
    if (
      heard.cat &&
      s("Meow") >= 0.3 &&
      talk < 0.3 &&
      !this.open &&
      !this.runs.length &&
      !events.length &&
      t - (this.lastEvent.meow || -1e9) > 1500 &&
      this.meows.every((m) => m < t - 1200)
    ) {
      this.meows = this.meows.filter((m) => m > t - 8000);
      this.meows.push(t);
      events.push({
        kind: "meow",
        t,
        duration: null,
        hz: null,
        slope: null,
        shape: null,
        loud: null,
        repeat: this.meows.length,
        versusUsual: null,
        confidence: Math.min(1, s("Meow") * 1.4),
      });
    }

    // ---- sounds without a clear pitch: reported once they have lasted ----
    const steady = [
      ["purr", s("Purr"), 0.22, 900, 12000],
      ["hiss", s("Hiss"), 0.2, 0, 2500],
      ["growl", s("Growling") * (s("Cat") + s("Animal") > 0.1 ? 1 : 0.5), 0.2, 500, 5000],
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
