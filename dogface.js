// Turns the 46 landmarks of a dog's face into the one measurement that holds
// up across breeds: how far the mouth is open.
//
// Ears are not read here: they differ too much from breed to breed (pricked,
// folded, hanging), and the landmark network is at its least exact on them.
// Eyes are not read either: the lid points are not exact enough on a dog to
// tell a narrowed eye from an open one. Both are left to the person watching.
//
// Landmark numbers (DogFLW scheme), "left" meaning left in the picture:
//   left eye 18 outer corner, 16 inner corner; right eye 17 inner, 19 outer
//   nose 32; upper lip 38; lower lip 45; chin 42

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const length = (a) => Math.hypot(a.x, a.y);

// Limits found by measuring photographs of dogs with the mouth shut, panting
// and yawning (see tests/dogface.test.js for the measured examples).
export const LIMITS = {
  spread: 0.07, // two crops must agree this closely (in eye distances)
  turn: 0.35, // nose this far off centre: head turned too far
  eyes: 24, // eye distance in pixels below which the face is too small
  mouthOpen: 0.3, // lip gap / eye distance
};

/**
 * Measurements of one face. `apart` is the mean distance in pixels between
 * the answers for two different crops (see faces.js).
 */
export function measure(points, apart = 0) {
  const left = mid(points[16], points[18]);
  const right = mid(points[17], points[19]);
  const eyes = length(sub(right, left));
  if (!(eyes > 0)) return null;
  const across = { x: (right.x - left.x) / eyes, y: (right.y - left.y) / eyes };
  let down = { x: -across.y, y: across.x };
  const nose = points[32];
  if (dot(sub(nose, left), down) < 0) down = { x: -down.x, y: -down.y };
  const result = {
    eyes,
    spread: apart / eyes,
    turn: dot(sub(nose, mid(left, right)), across) / eyes,
    mouth: Math.max(0, dot(sub(points[45], points[38]), down)) / eyes,
  };
  result.trusted =
    eyes >= LIMITS.eyes &&
    result.spread < LIMITS.spread &&
    Math.abs(result.turn) < LIMITS.turn;
  return result;
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
};

/**
 * Follows the face over time. `add(measurement, t)` with a trusted
 * measurement (or null when no face could be read) returns the signs that
 * hold now: [{ id, confidence, detail, since }].
 */
export class DogFaceTrack {
  constructor() {
    // How long a measurement counts, in ms. Longer where the face is only
    // looked at every few seconds (main.js sets it).
    this.span = 2500;
    this.recent = [];
    this.mouthSince = null;
  }

  add(m, t) {
    this.recent = this.recent.filter((r) => r.t > t - this.span);
    if (!m?.trusted) {
      // The face was lost: an open mouth is no longer being watched.
      if (!this.recent.length) this.mouthSince = null;
      return this.signs(t);
    }
    this.recent.push({ ...m, t });
    if (m.mouth >= LIMITS.mouthOpen) this.mouthSince ??= t;
    else this.mouthSince = null;
    return this.signs(t);
  }

  signs(t) {
    const now = this.recent.filter((r) => r.t > t - this.span);
    if (!now.length || this.mouthSince === null) return [];
    const mouth = median(now.map((r) => r.mouth));
    if (mouth < LIMITS.mouthOpen) return [];
    return [
      {
        id: "mouth-open",
        // One reading can be a fluke; two that agree count fully.
        confidence: now.length >= 2 ? 1 : 0.6,
        detail: `開き具合 ${mouth.toFixed(2)}`,
        since: this.mouthSince,
      },
    ];
  }
}
