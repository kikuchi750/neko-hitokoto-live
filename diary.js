// The record kept on this device: what was read, what the person tried and
// how the animal took it, and the breaths counted while it slept. Only
// numbers and the names of signs are kept. No picture and no sound is stored,
// and nothing is sent anywhere.
import { today } from "./self.js";

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
};

export class Diary {
  static MOST = 600; // entries kept; the oldest readings go first

  constructor(store, key = "hitokoto-diary") {
    this.store = store;
    this.key = key;
    this.entries = store.get(key) || [];
  }

  /**
   * entry: { kind, pet, ... }
   *   reading   { state, band, signs: [ids] }
   *   exchange  { reply, result, facts: [ids], said, state }
   *   breath    { rate }
   *   feedback  { state, right }   right: "ok", "unsure" or the state the person named
   * Returns the entry as kept, for `update`.
   */
  add(entry, t = Date.now()) {
    const kept = { t, ...entry };
    this.entries.push(kept);
    while (this.entries.length > Diary.MOST) {
      const i = this.entries.findIndex((e) => e.kind === "reading");
      this.entries.splice(i < 0 ? 0 : i, 1);
    }
    this.store.set(this.key, this.entries);
    return kept;
  }

  /** Adds to an entry of this visit (what the person said about an exchange). */
  update(entry, more) {
    Object.assign(entry, more);
    this.store.set(this.key, this.entries);
  }

  list(pet, kind) {
    return this.entries.filter((e) => e.pet === pet && (!kind || e.kind === kind));
  }

  /** The last `days` days that have readings: [{ day, total, counts: { state: n } }], newest first. */
  days(pet, days = 7) {
    const byDay = new Map();
    for (const e of this.list(pet, "reading")) {
      const day = today(new Date(e.t));
      const row = byDay.get(day) || { day, total: 0, counts: {} };
      row.total++;
      row.counts[e.state] = (row.counts[e.state] || 0) + 1;
      byDay.set(day, row);
    }
    return [...byDay.values()].sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, days);
  }

  /**
   * The breaths counted while asleep, and what the newest count says:
   * { series: [{ t, rate }], usual, last, level, text }
   *   level "ok" | "check" | "soon"
   * The line at 30 a minute follows the home-monitoring studies of healthy
   * cats and dogs; a rise above the animal's own usual is the earlier sign.
   */
  breaths(pet) {
    const series = this.list(pet, "breath").map((e) => ({ t: e.t, rate: e.rate }));
    if (!series.length) return { series, usual: null, last: null, level: "ok", text: "" };
    const last = series.at(-1).rate;
    const earlier = series.slice(0, -1).map((s) => s.rate);
    const usual = earlier.length >= 5 ? median(earlier) : null;
    const previous = series.at(-2);
    let level = "ok";
    let text = earlier.length ? "記録した回数は、これまでと同じくらいでした。" : "記録しました。同じ時間帯に続けると、ふだんの回数が分かります。";
    if (last >= 30 && previous?.rate >= 30) {
      level = "soon";
      text = "30回以上が続いています。早めに動物病院で相談してください。";
    } else if (last >= 30) {
      level = "check";
      text = "30回以上でした。ぐっすり眠っているときに、もう一度数えてください。";
    } else if (usual !== null && last >= usual * 1.25 && last - usual >= 4) {
      level = "check";
      text = `ふだん（1分に約${usual}回）より多めでした。続くようなら、動物病院で相談してください。`;
    }
    return { series, usual, last, level, text };
  }

  clear() {
    this.entries = [];
    this.store.remove(this.key);
  }
}
