// Follows the animal's box from the object detector: is exactly one of them
// in the picture, is it keeping still, is a food bowl next to it.
/**
 * The animals among what the detector saw, largest first. The detector calls
 * small fluffy dogs cats and some cats dogs, and the person has already said
 * which of the two is in front of the camera, so both names count; one animal
 * reported under both names is counted once.
 */
export function animals(objects) {
  const found = objects
    .filter((o) => o.name === "cat" || o.name === "dog")
    .sort((a, b) => b.w * b.h - a.w * a.h);
  return found.filter((o, i) =>
    found.slice(0, i).every((bigger) => {
      const w = Math.min(o.x + o.w, bigger.x + bigger.w) - Math.max(o.x, bigger.x);
      const h = Math.min(o.y + o.h, bigger.y + bigger.h) - Math.max(o.y, bigger.y);
      return w <= 0 || h <= 0 || w * h < 0.5 * o.w * o.h;
    }),
  );
}

const centre = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

export class BodyTrack {
  constructor() {
    this.frames = []; // { t, box } while exactly one is visible
    this.bowl = 0; // consecutive looks with a bowl next to it
    this.seen = -1e9; // last look with exactly one
  }

  /**
   * objects: what the detector saw, boxes as fractions of the picture.
   * Returns { cats, box, signs: [{ id, confidence, detail }] }. The detector
   * misses the animal in single looks now and then, so `cats` only leaves 1
   * after a second without it.
   */
  add(objects, t) {
    const cats = animals(objects);
    if (cats.length !== 1) {
      if (t - this.seen < 1000) return { cats: 1, box: null, signs: [] };
      this.frames = [];
      this.bowl = 0;
      return { cats: cats.length, box: null, signs: [] };
    }
    this.seen = t;
    const box = cats[0];
    this.frames = this.frames.filter((f) => f.t > t - 6000);
    this.frames.push({ t, box });
    const signs = [];

    // Still: for five seconds the box neither moved nor changed size. A
    // moving camera can hide stillness but cannot fake it.
    const first = this.frames[0];
    if (t - first.t >= 5000 && this.frames.length >= 10) {
      const here = centre(box);
      const still = this.frames.every((f) => {
        const c = centre(f.box);
        return (
          Math.hypot(c.x - here.x, c.y - here.y) < 0.06 * Math.max(box.w, box.h) &&
          Math.abs(f.box.w * f.box.h - box.w * box.h) < 0.15 * box.w * box.h
        );
      });
      if (still) signs.push({ id: "still", confidence: 1, detail: "5秒以上" });
    }

    const near = objects.some((o) => {
      if (o.name !== "bowl") return false;
      const a = centre(o);
      const b = centre(box);
      return (
        Math.abs(a.x - b.x) < box.w / 2 + o.w &&
        Math.abs(a.y - b.y) < box.h / 2 + o.h
      );
    });
    this.bowl = near ? this.bowl + 1 : 0;
    if (this.bowl >= 3)
      signs.push({ id: "scene-food", confidence: 0.6, detail: "食器が近くに映っている" });
    return { cats: 1, box, signs };
  }
}
