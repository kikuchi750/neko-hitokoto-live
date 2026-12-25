// Turns the joints of the body (from the body network) into numbers that
// describe the posture, and those into the name of a posture. Pure arithmetic:
// the app uses it on the camera picture, tests/eval/posture.mjs uses it to
// fit and to measure the small model in posture-model.js.

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (...ps) => ({
  x: ps.reduce((s, p) => s + p.x, 0) / ps.length,
  y: ps.reduce((s, p) => s + p.y, 0) / ps.length,
});
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const EPS = 1e-6;

/** What one leg is doing. `size` makes lengths comparable between pictures. */
function leg(root, joint, paw, size) {
  const upper = dist(root, joint);
  const lower = dist(joint, paw);
  return {
    length: (upper + lower) / size,
    drop: (paw.y - root.y) / size, // how far the paw is below where the leg starts
    reach: Math.abs(paw.x - root.x) / size,
    straight: dist(root, paw) / (upper + lower + EPS), // 1 = not bent at all
    score: Math.min(root.score, joint.score, paw.score),
  };
}

export const FEATURES = [
  "aspect", // box wider than tall (>0) or taller than wide (<0)
  "spineLength", // neck to tail root; short when seen from the front or curled
  "spineSlope", // +1 neck straight above the tail root, -1 straight below it
  "headUp", // nose above (+) or below (-) the neck
  "headForward", // nose beyond the neck, away from the tail
  "headFlip", // nose below the eyes (+) or above them (-, head upside down)
  "eyeLevel", // +1 eyes level and the right way round, -1 upside down
  "eyeGap", // distance between the eyes; large = face close and frontal
  "headTop", // where the nose is in the box: 0 top, 1 bottom
  "frontLength", "frontDrop", "frontReach", "frontStraight", "frontScore",
  "backLength", "backDrop", "backReach", "backStraight", "backScore",
  "pawsBelow", // paws below (+) or above (-) the line of the back
  "pawsWide", // how far the paws are spread sideways
  "pawsTall", // how far the paws are spread up and down
  "stance", // front paws to back paws, along the body
  "tuck", // paws close to the middle of the body
  "headScore", "neckScore", "tailScore",
];

/**
 * joints: { name: { x, y, score } } in picture pixels (reader.js JOINTS);
 * box: the animal's box { x, y, w, h } in the same pixels.
 * Mirror images give the same numbers.
 */
export function features(joints, box) {
  const J = joints;
  const size = Math.sqrt(box.w * box.h) + EPS;
  const eyes = mid(J.eyeL, J.eyeR);
  const eyeGap = dist(J.eyeL, J.eyeR);
  const spine = dist(J.neck, J.tail);
  // Which way the animal points along the picture's width (+1 = head right).
  const way = Math.sign(J.neck.x - J.tail.x) || 1;
  const front = [leg(J.shoulderL, J.elbowL, J.pawFL, size), leg(J.shoulderR, J.elbowR, J.pawFR, size)];
  const back = [leg(J.hipL, J.kneeL, J.pawBL, size), leg(J.hipR, J.kneeR, J.pawBR, size)];
  const mean = (legs, key) => (legs[0][key] + legs[1][key]) / 2;
  const paws = [J.pawFL, J.pawFR, J.pawBL, J.pawBR];
  const frontPaws = mid(J.pawFL, J.pawFR);
  const backPaws = mid(J.pawBL, J.pawBR);
  const middle = mid(J.neck, J.tail);
  const xs = paws.map((p) => p.x);
  const ys = paws.map((p) => p.y);
  const values = {
    aspect: Math.log(box.w / box.h),
    spineLength: spine / size,
    spineSlope: (J.tail.y - J.neck.y) / (spine + EPS),
    headUp: (J.neck.y - J.nose.y) / size,
    headForward: ((J.nose.x - J.neck.x) * way) / size,
    headFlip: clamp((J.nose.y - eyes.y) / (eyeGap + EPS), -3, 3),
    eyeLevel: (J.eyeL.x - J.eyeR.x) / (eyeGap + EPS),
    eyeGap: eyeGap / size,
    headTop: clamp((J.nose.y - box.y) / box.h, -0.5, 1.5),
    frontLength: mean(front, "length"),
    frontDrop: mean(front, "drop"),
    frontReach: mean(front, "reach"),
    frontStraight: mean(front, "straight"),
    frontScore: mean(front, "score"),
    backLength: mean(back, "length"),
    backDrop: mean(back, "drop"),
    backReach: mean(back, "reach"),
    backStraight: mean(back, "straight"),
    backScore: mean(back, "score"),
    pawsBelow: (mid(...paws).y - middle.y) / size,
    pawsWide: (Math.max(...xs) - Math.min(...xs)) / size,
    pawsTall: (Math.max(...ys) - Math.min(...ys)) / size,
    stance: ((frontPaws.x - backPaws.x) * way) / size,
    tuck: dist(mid(...paws), middle) / size,
    headScore: Math.min(J.eyeL.score, J.eyeR.score, J.nose.score),
    neckScore: J.neck.score,
    tailScore: J.tail.score,
  };
  return FEATURES.map((name) => values[name]);
}

/**
 * model: { labels, mean, scale, hidden?: { weights, bias }, weights (one row
 * per label), bias }. With `hidden`, the numbers pass through one layer of
 * units first, which lets postures be told apart by more than straight lines.
 * Returns the chance of every label, e.g. { sitting: 0.7, standing: 0.2, ... }.
 */
export function chances(values, model) {
  let z = values.map((v, i) => (v - model.mean[i]) / model.scale[i]);
  if (model.hidden) {
    const from = z;
    z = model.hidden.weights.map((row, a) =>
      Math.tanh(row.reduce((s, w, i) => s + w * from[i], model.hidden.bias[a])),
    );
  }
  const scores = model.weights.map((row, k) => row.reduce((s, w, i) => s + w * z[i], model.bias[k]));
  const top = Math.max(...scores);
  const e = scores.map((s) => Math.exp(s - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return Object.fromEntries(model.labels.map((label, k) => [label, e[k] / sum]));
}

/**
 * Follows the posture over time and turns it into signs.
 *
 * model: the fitted model for this animal (posture-cat.js, posture-dog.js)
 * names: { label: { id: sign id, least: chance from which it is said } }
 *
 * One look can be wrong, so the chances of the last looks are averaged, and a
 * posture is only named when that average is high: measured on photographs,
 * the names are right about nine times in ten at the limits in pets.js, and
 * the rest of the time nothing is said.
 */
export class PostureTrack {
  constructor(model, names) {
    this.model = model;
    this.names = names;
    this.recent = []; // { t, chances }
  }

  /** joints, box: one look (reader.js pose); null when the body was not read. */
  add(joints, box, t) {
    this.recent = this.recent.filter((r) => r.t > t - 3000).slice(-5);
    if (joints) {
      const all = Object.values(joints);
      // A body the network could not make out at all says nothing.
      if (all.reduce((s, j) => s + j.score, 0) / all.length >= 0.3)
        this.recent.push({ t, chances: chances(features(joints, box), this.model) });
    }
    if (this.recent.length < 2) return [];
    let best = null;
    for (const label of this.model.labels) {
      const chance = this.recent.reduce((s, r) => s + r.chances[label], 0) / this.recent.length;
      if (!best || chance > best.chance) best = { label, chance };
    }
    const name = this.names[best.label];
    if (!name || best.chance < name.least) return [];
    return [{ id: name.id, confidence: Math.min(1, best.chance), detail: "体の関節の位置から" }];
  }
}
