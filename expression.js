// Turns the 48 face landmarks into a few plain measurements (how far the ears
// lean outward, how open the eyes and the mouth are) and those into signs.
//
// Landmark numbers (CatFLW scheme), "left" meaning left in the picture:
//   left eye 4 outer corner, 5 inner corner, 38 upper lid, 3 lower lid
//   right eye 8 outer corner, 9 inner corner, 39 upper lid, 1 lower lid
//   left ear 22 outer base, 24 tip, 26 inner base
//   right ear 27 inner base, 29 tip, 31 outer base
//   nose 12, 13 upper edge; 17 under the nose (upper lip); 0 lower lip

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const length = (a) => Math.hypot(a.x, a.y);

// Limits found by measuring photographs of relaxed, squinting, sleeping and
// hissing cats (see tests/expression.test.js for the measured examples).
export const LIMITS = {
  spread: 0.07, // two crops must agree this closely (in eye distances)
  turn: 0.3, // nose this far off centre: head turned too far to compare sides
  eyes: 24, // eye distance in pixels below which the face is too small
  earsUp: 30, // degrees of outward lean up to which ears count as upright
  earsOut: 40, // from here they count as turned sideways
  eyeClosed: 0.15, // lid gap / eye width
  eyeNarrow: 0.3,
  eyeWide: 0.45,
  mouthOpen: 0.3, // lip gap / eye distance
};

/**
 * Measurements of one face. `apart` is the mean distance in pixels between
 * the answers for two different crops (see reader.js).
 */
export function measure(points, apart = 0) {
  const left = mid(points[4], points[5]);
  const right = mid(points[8], points[9]);
  const eyes = length(sub(right, left));
  if (!(eyes > 0)) return null;
  // Axes of the face: `across` from eye to eye, `down` towards the nose.
  const across = { x: (right.x - left.x) / eyes, y: (right.y - left.y) / eyes };
  let down = { x: -across.y, y: across.x };
  const nose = mid(points[12], points[13]);
  if (dot(sub(nose, left), down) < 0) down = { x: -down.x, y: -down.y };

  const eye = (upper, lower, outer, inner) =>
    Math.abs(dot(sub(points[lower], points[upper]), down)) /
    length(sub(points[outer], points[inner]));
  const ear = (base1, base2, tip, outward) => {
    const lean = sub(points[tip], mid(points[base1], points[base2]));
    return (
      (Math.atan2(dot(lean, across) * outward, -dot(lean, down)) * 180) /
      Math.PI
    );
  };
  const result = {
    eyes,
    spread: apart / eyes,
    turn: dot(sub(nose, mid(left, right)), across) / eyes,
    eyeLeft: eye(38, 3, 4, 5),
    eyeRight: eye(39, 1, 8, 9),
    earLeft: ear(22, 26, 24, -1),
    earRight: ear(27, 31, 29, 1),
    mouth: dot(sub(points[0], points[17]), down) / eyes,
  };
  result.eye = (result.eyeLeft + result.eyeRight) / 2;
  result.ear = (result.earLeft + result.earRight) / 2;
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

// What the limits above assume of a cat at ease: ears leaning out by about
// twenty degrees, eyes open to about 0.38 of their width.
const TYPICAL = { ear: 20, eye: 0.38 };

/**
 * The limits for one cat, given how it usually measures (self.js Usual):
 * { ear, eye }, either one null while not known. A cat whose ears always
 * lean far out (folded ears) or whose eyes are always narrow would otherwise
 * read as uneasy all day. The shift is bounded, so that a cat that was
 * unwell on every day it was watched still reads as unwell.
 */
export function limitsFor({ ear = null, eye = null } = {}) {
  const limits = { ...LIMITS, personal: false };
  if (ear !== null) {
    const shift = Math.min(25, Math.max(-8, ear - TYPICAL.ear));
    if (Math.abs(shift) >= 4) {
      limits.earsUp += shift;
      limits.earsOut += shift;
      limits.personal = true;
    }
  }
  if (eye !== null) {
    const scale = Math.min(1.25, Math.max(0.85, eye / TYPICAL.eye));
    if (Math.abs(scale - 1) >= 0.08) {
      limits.eyeNarrow *= scale;
      limits.eyeWide *= scale;
      limits.personal = true;
    }
  }
  return limits;
}

/**
 * Follows the face over time. `add(measurement, t)` with a trusted
 * measurement (or null when no face could be read) returns the signs that
 * hold now: [{ id, confidence, detail }].
 */
export class FaceTrack {
  /** usual: how this cat usually measures ({ ear, eye }), when known. */
  constructor(usual) {
    this.limits = limitsFor(usual);
    // How long a measurement counts, in ms. Longer where the face is only
    // looked at every few seconds (main.js sets it).
    this.span = 2500;
    this.recent = []; // trusted measurements of the last seconds
    this.narrowSince = null; // start of the current eye narrowing
    this.blinkAt = -1e9;
    this.mouthSince = null;
  }

  add(m, t) {
    this.recent = this.recent.filter((r) => r.t > t - this.span);
    if (!m?.trusted) {
      this.narrowSince = this.mouthSince = null;
      return this.recent.length ? this.signs(t) : [];
    }
    const before = this.recent.at(-1);
    this.recent.push({ ...m, t });

    // Slow blink: the eyes narrow or close for a moment (0.3 to 4 seconds)
    // and open again, on a face that was being watched the whole time.
    const LIMITS = this.limits;
    const narrow = m.eye < LIMITS.eyeNarrow;
    if (narrow && this.narrowSince === null && before && before.eye >= LIMITS.eyeNarrow)
      this.narrowSince = t;
    if (!narrow) {
      if (this.narrowSince !== null) {
        const held = t - this.narrowSince;
        if (held >= 300 && held <= 4000) this.blinkAt = t;
      }
      this.narrowSince = null;
    }
    if (narrow && this.narrowSince !== null && t - this.narrowSince > 4000)
      this.narrowSince = null; // Simply narrowed, not a blink.

    if (m.mouth >= LIMITS.mouthOpen) this.mouthSince ??= t;
    else this.mouthSince = null;
    return this.signs(t);
  }

  signs(t) {
    const LIMITS = this.limits;
    const now = this.recent.filter((r) => r.t > t - this.span);
    if (!now.length) return [];
    // One reading can be a fluke; two that agree count fully.
    const confidence = now.length >= 2 ? 1 : 0.6;
    const ear = median(now.map((r) => r.ear));
    const outer = Math.max(
      median(now.map((r) => r.earLeft)),
      median(now.map((r) => r.earRight)),
    );
    const eye = median(now.map((r) => r.eye));
    const signs = [];
    const say = (id, detail, c = confidence) =>
      signs.push({ id, confidence: c, detail });

    if (ear >= LIMITS.earsOut) say("ears-side", `外向きに約${Math.round(ear)}度`);
    else if (ear <= LIMITS.earsUp && outer < LIMITS.earsOut)
      say("ears-forward", `外向きに約${Math.round(ear)}度`);
    else say("ears-apart", `外向きに約${Math.round(ear)}度`, confidence * 0.7);

    const open = `開き具合 ${eye.toFixed(2)}`;
    if (t - this.blinkAt < 5000) say("slow-blink", "細めてから開いた");
    else if (eye < LIMITS.eyeClosed) say("eyes-closed", open);
    else if (eye < LIMITS.eyeNarrow) say("eyes-soft", open);
    else if (eye >= LIMITS.eyeWide) say("eyes-wide", open);

    if (this.mouthSince !== null)
      signs.push({
        id: "mouth-open",
        confidence,
        detail: `開いて${Math.max(0, (t - this.mouthSince) / 1000).toFixed(0)}秒`,
        since: this.mouthSince,
      });
    return signs;
  }
}
