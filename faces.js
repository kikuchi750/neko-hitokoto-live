// Finds the cat's face in a picture and the 48 landmarks on it. This file does
// the cropping and bookkeeping on the page; the networks run in the face.js
// worker.
const BOX = 224;
const POINTS = 384;

function square(size) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  return canvas.getContext("2d", { willReadFrequently: true });
}

/**
 * Draws `region` of the source stretched over the whole canvas. Parts of the
 * region outside the source stay black (Safari draws nothing at all when
 * asked for pixels outside the source).
 */
function drawRegion(g, source, sw, sh, region) {
  const size = g.canvas.width;
  g.fillStyle = "#000";
  g.fillRect(0, 0, size, size);
  const x0 = Math.max(0, region.x);
  const y0 = Math.max(0, region.y);
  const x1 = Math.min(sw, region.x + region.w);
  const y1 = Math.min(sh, region.y + region.h);
  if (x1 - x0 < 2 || y1 - y0 < 2) return false;
  const kx = size / region.w;
  const ky = size / region.h;
  g.drawImage(
    source,
    x0,
    y0,
    x1 - x0,
    y1 - y0,
    (x0 - region.x) * kx,
    (y0 - region.y) * ky,
    (x1 - x0) * kx,
    (y1 - y0) * ky,
  );
  return true;
}

const grow = (b, by, dx = 0, dy = 0) => ({
  x: b.x - b.w * by + b.w * dx,
  y: b.y - b.h * by + b.h * dy,
  w: b.w * (1 + 2 * by),
  h: b.h * (1 + 2 * by),
});

export class FaceReader {
  /** `count`: landmarks the network answers with (48 for cats, 46 for dogs). */
  constructor(count = 48) {
    this.count_ = count;
    this.worker = null;
    this.jobs = new Map();
    this.count = 0;
    this.small = square(BOX);
    this.large = square(POINTS);
    this.busy = false;
  }

  /**
   * files: { loader, wasm, box, points, gpu } with the middle three as
   * Uint8Array. Resolves to what runs each network: "webgpu" or "wasm".
   */
  start(base, files, signal) {
    return new Promise((resolve, reject) => {
      const worker = new Worker(base + "face.js");
      this.worker = worker;
      const fail = (error) => {
        this.stop();
        reject(error);
      };
      signal?.addEventListener("abort", () => fail(new Error("aborted")));
      worker.onerror = (e) => fail(new Error(e.message || "face worker failed"));
      worker.onmessage = ({ data }) => {
        if (data.ready) return resolve(data.accelerators);
        if (data.id === undefined) return fail(new Error(data.error));
        const job = this.jobs.get(data.id);
        this.jobs.delete(data.id);
        if (data.error) job?.reject(new Error(data.error));
        else job?.resolve(data);
      };
      // The three large files move to the worker instead of being copied.
      worker.postMessage({ init: true, base, ...files }, [
        files.wasm.buffer,
        files.box.buffer,
        files.points.buffer,
      ]);
    });
  }

  ask(kind, g) {
    const size = g.canvas.width;
    const rgba = g.getImageData(0, 0, size, size).data;
    return new Promise((resolve, reject) => {
      if (!this.worker) return reject(new Error("stopped"));
      const id = ++this.count;
      this.jobs.set(id, { resolve, reject });
      this.worker.postMessage({ id, kind, rgba }, [rgba.buffer]);
    });
  }

  /** Where the face is inside `area` (the cat), in source pixels. */
  async locate(source, sw, sh, area) {
    const side = Math.max(area.w, area.h) * 1.1;
    const region = {
      x: area.x + area.w / 2 - side / 2,
      y: area.y + area.h / 2 - side / 2,
      w: side,
      h: side,
    };
    if (!drawRegion(this.small, source, sw, sh, region)) return null;
    const { values, ms } = await this.ask("box", this.small);
    // Two opposite corners; which one comes first is not fixed.
    const x0 = Math.min(values[0], values[2]);
    const x1 = Math.max(values[0], values[2]);
    const y0 = Math.min(values[1], values[3]);
    const y1 = Math.max(values[1], values[3]);
    if (!(x1 - x0 > 0.03 && y1 - y0 > 0.03)) return null;
    return {
      box: {
        x: region.x + x0 * side,
        y: region.y + y0 * side,
        w: (x1 - x0) * side,
        h: (y1 - y0) * side,
      },
      ms,
    };
  }

  /** The landmarks of the face inside `crop`, in source pixels. */
  async landmarks(source, sw, sh, crop) {
    if (!drawRegion(this.large, source, sw, sh, crop)) return null;
    const { values, ms } = await this.ask("points", this.large);
    const points = [];
    for (let i = 0; i < this.count_ * 2; i += 2)
      points.push({
        x: crop.x + values[i] * crop.w,
        y: crop.y + values[i + 1] * crop.h,
      });
    return { points, ms };
  }

  /**
   * One reading of the face inside `area` (the cat's box, source pixels).
   * Returns null when the previous reading is still running.
   *
   * The landmark network always answers, face or not. It is asked twice with
   * two different crops: on a real face both answers land on the same spots
   * of the picture, on anything else they follow the crop. `apart` is their
   * mean distance in pixels; `points` their average.
   */
  async read(source, sw, sh, area) {
    if (this.busy || !this.worker) return null;
    this.busy = true;
    try {
      // All three passes must see the same instant, even on slow phones.
      if (source.tagName === "VIDEO") {
        const frame = this.frame ??= document.createElement("canvas");
        if (frame.width !== sw || frame.height !== sh) {
          frame.width = sw;
          frame.height = sh;
        }
        frame.getContext("2d").drawImage(source, 0, 0);
        source = frame;
      }
      const found = await this.locate(source, sw, sh, area);
      if (!found) return { points: null, ms: 0 };
      const { box } = found;
      const a = await this.landmarks(source, sw, sh, grow(box, 0.1));
      const b = await this.landmarks(source, sw, sh, grow(box, 0.22, 0.07, -0.05));
      if (!a || !b) return { points: null, ms: found.ms };
      let apart = 0;
      const points = a.points.map((p, i) => {
        const q = b.points[i];
        apart += Math.hypot(p.x - q.x, p.y - q.y);
        return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      });
      return { box, points, apart: apart / this.count_, ms: found.ms + a.ms + b.ms };
    } finally {
      this.busy = false;
    }
  }

  stop() {
    this.worker?.terminate();
    this.worker = null;
    for (const job of this.jobs.values()) job.reject(new Error("stopped"));
    this.jobs.clear();
  }
}
