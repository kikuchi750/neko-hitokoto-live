// What the app remembers about one animal, on this device only: how it
// usually looks and sounds (Usual), and what its person has corrected
// (Tuning). Numbers only; no picture and no sound is ever kept.

/**
 * A place to keep small objects. Uses the browser's storage when there is
 * one; in private browsing, or when it is full, it remembers for this visit.
 */
export function keep(storage = globalThis.localStorage) {
  const memory = new Map();
  return {
    get(key) {
      try {
        const text = storage.getItem(key);
        return text ? JSON.parse(text) : (memory.get(key) ?? null);
      } catch {
        return memory.get(key) ?? null;
      }
    },
    set(key, value) {
      memory.set(key, value);
      try {
        storage.setItem(key, JSON.stringify(value));
      } catch {
        // Kept in memory only.
      }
    },
    remove(key) {
      memory.delete(key);
      try {
        storage.removeItem(key);
      } catch {
        // Nothing stored.
      }
    },
    /** Whether what is kept outlasts this visit. */
    get lasting() {
      try {
        storage.setItem("hitokoto-probe", "1");
        storage.removeItem("hitokoto-probe");
        return true;
      } catch {
        return false;
      }
    },
  };
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
};
export const today = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/**
 * How this animal usually measures: the angle of its ears, how open its eyes
 * are, how high its voice is. One number per day and measure is kept (the
 * day's median); the usual value is the median of the days.
 *
 * It only counts once it has been seen on three different days. One bad day,
 * or one session with a frightened animal, must not become "normal".
 */
export class Usual {
  static DAYS = 3; // days needed before the usual value is used
  static SAMPLES = 20; // measurements needed for a day to count
  static KEPT = 30; // days remembered

  constructor(store, key) {
    this.store = store;
    this.key = key;
    this.session = {}; // measure -> values of this session
    this.data = store.get(key) || {}; // measure -> { day: [median, samples] }
  }

  note(name, value) {
    if (Number.isFinite(value)) (this.session[name] ??= []).push(value);
  }

  /**
   * Writes the session's medians into today's entry. Call when a session ends.
   * least: { measure: measurements needed } for measures that come seldom
   * (a cat calls far less often than its face is measured).
   */
  commit(day = today(), least = {}) {
    let changed = false;
    for (const [name, values] of Object.entries(this.session)) {
      if (values.length < (least[name] ?? Usual.SAMPLES)) continue;
      const days = (this.data[name] ??= {});
      const [m, n] = days[day] || [0, 0];
      // Several sessions on one day: weighted by how much each one saw.
      days[day] = [+((m * n + median(values) * values.length) / (n + values.length)).toFixed(3), n + values.length];
      for (const old of Object.keys(days).sort().slice(0, -Usual.KEPT)) delete days[old];
      changed = true;
    }
    this.session = {};
    if (changed) this.store.set(this.key, this.data);
  }

  days(name) {
    return Object.keys(this.data[name] || {}).length;
  }

  /** The usual value of a measure, or null while it is not known well enough. */
  value(name) {
    const days = Object.values(this.data[name] || {});
    return days.length >= Usual.DAYS ? median(days.map(([m]) => m)) : null;
  }

  clear() {
    this.data = {};
    this.session = {};
    this.store.remove(this.key);
  }
}

/**
 * What the person has corrected. When they say a reading was right, the
 * signs behind it count a little more for that state; when they say it was
 * something else, the signs that point to the right state count more, and the
 * signs behind a wrong *pleasant* reading count less.
 *
 * What a sign says about discomfort, fear, anger or pain is never lowered:
 * owners tend to rate their animals as better off than they are, and missing
 * discomfort costs more than a false alarm.
 */
export class Tuning {
  static UP = 0.15;
  static DOWN = 0.15;
  static MOST = 2;
  static LEAST = 0.5;

  constructor(store, key) {
    this.store = store;
    this.key = key;
    this.data = store.get(key) || { factors: {}, agreed: 0, corrected: 0 };
  }

  /** { signId: { state: factor } }, as read.js takes it. */
  get factors() {
    return this.data.factors;
  }
  get count() {
    return this.data.agreed + this.data.corrected;
  }

  move(sign, state, by) {
    const row = (this.data.factors[sign] ??= {});
    const next = Math.min(Tuning.MOST, Math.max(Tuning.LEAST, (row[state] ?? 1) + by));
    row[state] = +next.toFixed(2);
  }

  /** The person says the reading was right. */
  agree(reading) {
    if (!reading.state) return;
    for (const e of reading.evidence) this.move(e.id, reading.state, Tuning.UP / 3);
    this.data.agreed++;
    this.store.set(this.key, this.data);
  }

  /**
   * The person says the animal was in state `right` instead.
   * book: { STATES, SIGNS }; signs: the signs that held.
   */
  correct(reading, signs, right, book) {
    if (!book.STATES[right] || right === reading.state) return;
    for (const sign of signs)
      if (book.SIGNS[sign.id]?.means[right]) this.move(sign.id, right, Tuning.UP);
    if (reading.state && book.STATES[reading.state].good)
      for (const e of reading.evidence) this.move(e.id, reading.state, -Tuning.DOWN);
    this.data.corrected++;
    this.store.set(this.key, this.data);
  }

  clear() {
    this.data = { factors: {}, agreed: 0, corrected: 0 };
    this.store.remove(this.key);
  }
}
