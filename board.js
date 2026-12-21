// The signs that hold right now. Each observer writes to its own channel
// (voice, face, body, picked by the person, breath count); signs fade when
// they are not seen again.
export class SignBoard {
  constructor() {
    this.entries = new Map(); // "channel:id" -> sign
  }

  /** Adds or refreshes one sign. `life` is how long it holds, in ms. */
  put(channel, sign, t, life) {
    this.entries.set(channel + ":" + sign.id, {
      ...sign,
      channel,
      source: channel === "pick" ? "pick" : "auto",
      until: t + life,
    });
  }

  /** Makes `signs` the only signs of the channel. */
  replace(channel, signs, t, life) {
    this.clear(channel);
    for (const sign of signs) this.put(channel, sign, t, life);
  }

  remove(channel, id) {
    this.entries.delete(channel + ":" + id);
  }

  clear(channel) {
    for (const [key, sign] of this.entries)
      if (!channel || sign.channel === channel) this.entries.delete(key);
  }

  has(channel, id) {
    return this.entries.has(channel + ":" + id);
  }

  /** Signs still holding at time t; a picked sign wins over the same automatic one. */
  active(t) {
    const byId = new Map();
    for (const [key, sign] of this.entries) {
      if (sign.until <= t) {
        this.entries.delete(key);
        continue;
      }
      const known = byId.get(sign.id);
      if (!known || sign.source === "pick") byId.set(sign.id, sign);
    }
    return [...byId.values()];
  }
}
