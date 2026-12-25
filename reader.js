// Looks at the animal with the small neural networks: the joints of its body
// and the landmarks on its face. This file does the cropping and bookkeeping
// on the page; the networks run in the nets.js worker.
const SIZE = { points: 384, pose: 256 };

function square(size) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  return canvas.getContext("2d", { willReadFrequently: true });
}

/**
 * Draws a square part of the source over the whole canvas. The square is
 * given by its middle, its side and how far it is turned (radians, clockwise
 * on screen): the picture is turned back by that much, so a head lying on its
 * side comes out upright. Parts outside the source stay black. The whole
 * source is drawn through a transform, because Safari draws nothing at all
 * when asked for a piece that reaches outside the source.
 */
function drawSquare(g, source, sq) {
  const size = g.canvas.width;
  const k = size / sq.side;
  const cos = Math.cos(sq.angle || 0);
  const sin = Math.sin(sq.angle || 0);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = "#000";
  g.fillRect(0, 0, size, size);
  g.setTransform(
    k * cos,
    -k * sin,
    k * sin,
    k * cos,
    size / 2 - k * (cos * sq.cx + sin * sq.cy),
    size / 2 - k * (-sin * sq.cx + cos * sq.cy),
  );
  g.drawImage(source, 0, 0);
  g.setTransform(1, 0, 0, 1, 0, 0);
}

/** A spot of the canvas (0..1 across and down) -> the spot of the source. */
function fromSquare(sq, u, v) {
  const x = (u - 0.5) * sq.side;
  const y = (v - 0.5) * sq.side;
  const cos = Math.cos(sq.angle || 0);
  const sin = Math.sin(sq.angle || 0);
  return { x: sq.cx + x * cos - y * sin, y: sq.cy + x * sin + y * cos };
}

/** The square around the middle of `area`, `by` times its longer side. */
const around = (area, by) => ({
  cx: area.x + area.w / 2,
  cy: area.y + area.h / 2,
  side: Math.max(area.w, area.h) * by,
  angle: 0,
});

/** `sq` made `by` times larger and moved by (dx, dy) of its side, in its own axes. */
function shifted(sq, by, dx = 0, dy = 0) {
  const cos = Math.cos(sq.angle || 0);
  const sin = Math.sin(sq.angle || 0);
  return {
    cx: sq.cx + (dx * cos - dy * sin) * sq.side,
    cy: sq.cy + (dx * sin + dy * cos) * sq.side,
    side: sq.side * by,
    angle: sq.angle || 0,
  };
}

// The 17 joints the body network knows, in its order. Left and right are the
// animal's own.
export const JOINTS = [
  "eyeL", "eyeR", "nose", "neck", "tail",
  "shoulderL", "elbowL", "pawFL",
  "shoulderR", "elbowR", "pawFR",
  "hipL", "kneeL", "pawBL",
  "hipR", "kneeR", "pawBR",
];

/**
 * Where the face is, from the eyes and the nose the body network found: a
 * square around it, turned the way the head is turned. Null when the head
 * was not found surely enough or is too small.
 *
 * `fit` says how the square lies around the eyes, in eye distances (measured
 * on photographs, see tests/eval/face.mjs): its middle `up` above the line of
 * the eyes, its side `side` long.
 */
export function faceFromJoints(joints, fit = { up: 0.31, side: 3.3 }, least = 0.5) {
  const { eyeL, eyeR, nose } = joints;
  if (Math.min(eyeL.score, eyeR.score, nose.score) < least) return null;
  const gap = Math.hypot(eyeL.x - eyeR.x, eyeL.y - eyeR.y);
  if (!(gap >= 6)) return null;
  // The animal's left eye is on the right of an upright face.
  const across = { x: (eyeL.x - eyeR.x) / gap, y: (eyeL.y - eyeR.y) / gap };
  let down = { x: -across.y, y: across.x };
  const middle = { x: (eyeL.x + eyeR.x) / 2, y: (eyeL.y + eyeR.y) / 2 };
  if ((nose.x - middle.x) * down.x + (nose.y - middle.y) * down.y < 0)
    down = { x: -down.x, y: -down.y };
  return {
    cx: middle.x - down.x * gap * fit.up,
    cy: middle.y - down.y * gap * fit.up,
    side: gap * fit.side,
    // How far the head is turned from upright: 0 when the nose is straight
    // below the eyes.
    angle: Math.atan2(-down.x, down.y),
    gap,
  };
}

/**
 * Whether the face gets this look. After a look at the face, the body has
 * the worker for as long as that look took: a face network that needs
 * seconds (on a phone's processor) then takes at most half of the time, and
 * one that is fast is run on every look.
 * now, end (when the last look at the face finished), took (how long it took): ms.
 */
export const faceTurn = (now, end = -Infinity, took = 0) => now - end >= took;

/** ms from one look at the face to the next, when one look takes `took` ms. */
export const faceEvery = (took = 0) => Math.max(400, 2 * took + 250);

export class Reader {
  constructor() {
    this.worker = null;
    this.jobs = new Map();
    this.count = 0;
    this.canvas = {};
    this.loaded = {}; // network -> "webgpu" | "wasm"
    this.frame = null;
  }

  /**
   * Starts the runtime. files: { loader, wasm (Uint8Array), gpu (allowed?) }.
   * Resolves to whether the graphics chip can be used.
   */
  start(base, files, signal) {
    const worker = new Worker(base + "nets.js");
    this.worker = worker;
    const fail = (error) => {
      for (const job of this.jobs.values()) job.reject(error);
      this.jobs.clear();
      this.stop();
    };
    signal?.addEventListener("abort", () => fail(new Error("aborted")));
    worker.onerror = (e) => fail(new Error(e.message || "the network worker failed"));
    worker.onmessage = ({ data }) => {
      const job = this.jobs.get(data.id);
      this.jobs.delete(data.id);
      if (data.error) job?.reject(new Error(data.error));
      else job?.resolve(data);
    };
    return this.send({ init: true, base, ...files }, [files.wasm.buffer]).then((r) => r.gpu);
  }

  send(message, transfer = []) {
    return new Promise((resolve, reject) => {
      if (!this.worker) return reject(new Error("stopped"));
      const id = ++this.count;
      this.jobs.set(id, { resolve, reject });
      this.worker.postMessage({ id, ...message }, transfer);
    });
  }

  /** Hands one network ("points" or "pose") to the worker. */
  async load(kind, bytes, gpu = true) {
    const { accelerator } = await this.send({ load: kind, bytes, gpu }, [bytes.buffer]);
    this.loaded[kind] = accelerator;
    return accelerator;
  }
  has(kind) {
    return !!this.loaded[kind];
  }

  ask(kind, g) {
    const size = g.canvas.width;
    const rgba = g.getImageData(0, 0, size, size).data;
    return this.send({ kind, rgba }, [rgba.buffer]);
  }
  sheet(kind) {
    return (this.canvas[kind] ??= square(SIZE[kind]));
  }

  /**
   * A video keeps moving while the networks run; every pass of one reading
   * must see the same instant. Returns the still picture to read from.
   */
  freeze(source, sw, sh) {
    if (source.tagName !== "VIDEO") return source;
    const frame = (this.frame ??= document.createElement("canvas"));
    if (frame.width !== sw || frame.height !== sh) {
      frame.width = sw;
      frame.height = sh;
    }
    frame.getContext("2d").drawImage(source, 0, 0);
    return frame;
  }

  /** The landmarks of the face inside the square `crop`, in source pixels. */
  async landmarks(source, crop, count) {
    drawSquare(this.sheet("points"), source, crop);
    const { values, ms } = await this.ask("points", this.sheet("points"));
    const points = [];
    for (let i = 0; i < count * 2; i += 2) points.push(fromSquare(crop, values[i], values[i + 1]));
    return { points, ms };
  }

  /**
   * One reading of the face. `where`: the square around the face
   * (faceFromJoints). `count`: landmarks the network answers with (48 for
   * cats, 46 for dogs).
   *
   * The landmark network always answers, face or not. It is asked twice with
   * two different crops: on a real face both answers land on the same spots
   * of the picture, on anything else they follow the crop. `apart` is their
   * mean distance in pixels; `points` their average.
   */
  async face(source, sw, sh, where, count) {
    source = this.freeze(source, sw, sh);
    const a = await this.landmarks(source, shifted(where, 1.2), count);
    const b = await this.landmarks(source, shifted(where, 1.44, 0.07, -0.05), count);
    let apart = 0;
    const points = a.points.map((p, i) => {
      const q = b.points[i];
      apart += Math.hypot(p.x - q.x, p.y - q.y);
      return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    });
    return { square: where, points, apart: apart / count, ms: a.ms + b.ms };
  }

  /**
   * The joints of the body inside `area` (the animal's box, source pixels):
   * { joints: { name: { x, y, score } }, ms }.
   */
  async pose(source, sw, sh, area) {
    const region = around(area, 1.25);
    drawSquare(this.sheet("pose"), this.freeze(source, sw, sh), region);
    const { values, ms } = await this.ask("pose", this.sheet("pose"));
    const joints = {};
    JOINTS.forEach((name, i) => {
      joints[name] = { ...fromSquare(region, values[i * 3], values[i * 3 + 1]), score: values[i * 3 + 2] };
    });
    return { joints, ms };
  }

  stop() {
    this.worker?.terminate();
    this.worker = null;
    for (const job of this.jobs.values()) job.reject(new Error("stopped"));
    this.jobs.clear();
    this.loaded = {};
  }
}
