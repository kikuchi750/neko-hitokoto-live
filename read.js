// Turns the signs that hold right now into a reading. What each sign means
// for a cat or a dog is in cat.js and dog.js; `strength` there is how well a
// sign is supported by published research:
//   強 several independent studies or a validated scale agree
//   中 one or two studies, a review or a clinical guideline
//   弱 descriptive, expert opinion, or the meaning depends on the situation
// Weights say how strongly a sign points to a state. No sign decides alone.

export const PARTS = {
  voice: "声",
  ears: "耳",
  eyes: "目",
  mouth: "口",
  tail: "しっぽ",
  posture: "姿勢",
  action: "動き",
  breath: "息",
  scene: "場面",
};

/** Shorthand for one entry of a book's SIGNS. */
export const sign = (part, label, strength, means, extra = {}) => ({
  part,
  label,
  strength,
  means,
  ...extra,
});

/**
 * book: what one kind of animal's signs mean
 *   { STATES, SIGNS, ALERTS, loud: [sign ids], missing: [parts], painParts,
 *     line(state, has, lines), extra({ present, has, alert, alerts }) }
 * Returns read(signs, tune) for that animal.
 *
 * signs: [{ id, confidence 0..1, source "auto" | "pick", detail }]
 * tune: what has been learned about this one animal (self.js Tuning):
 *   { signId: { state: factor } }. A factor never lowers what a sign says
 *   about an unpleasant state, whatever is stored.
 * The reading: the state the signs point to (or none), how sure, the signs
 * for and against it, alerts, and what to do.
 */
export function makeReader(book) {
  const { STATES } = book;
  const NEGATIVE = Object.keys(STATES).filter((id) => !STATES[id].good);
  return (signs, tune = null) => read(signs, book, NEGATIVE, tune);
}

/** How much a sign counts for a state, for this animal. */
export function factor(tune, sign, state, good) {
  const f = tune?.[sign]?.[state] ?? 1;
  return good ? f : Math.max(1, f);
}

function read(signs, { STATES, SIGNS, ALERTS, ...book }, NEGATIVE, tune) {
  const present = signs.filter((x) => SIGNS[x.id]);
  const has = (id) => present.some((x) => x.id === id);
  const totals = {};
  for (const id in STATES) totals[id] = { behaviour: 0, scene: 0, parts: new Set() };
  for (const sign of present) {
    const def = SIGNS[sign.id];
    for (const [state, weight] of Object.entries(def.means)) {
      const amount =
        weight * (sign.confidence ?? 1) * factor(tune, sign.id, state, STATES[state].good);
      if (def.part === "scene") totals[state].scene += amount;
      else {
        totals[state].behaviour += amount;
        totals[state].parts.add(def.part);
      }
    }
  }
  // The place and time say nothing about the cat by themselves: they can at
  // most double what its behaviour already shows.
  const score = (id) =>
    totals[id].behaviour + Math.min(totals[id].scene, totals[id].behaviour);
  const ranked = Object.keys(STATES).sort((a, b) => score(b) - score(a));
  let top = ranked[0];
  const worst = NEGATIVE.slice().sort((a, b) => score(b) - score(a))[0];
  // People and software miss discomfort far more often than they miss
  // contentment, so a clear negative reading wins a close call.
  if (STATES[top].good && score(worst) >= 2.5 && score(top) - score(worst) < 1.5)
    top = worst;
  const second = ranked.find((id) => id !== top);
  const total = score(top);
  const parts = totals[top].parts;

  let band = "none";
  if (total >= 1.5) {
    band =
      parts.size >= 2 && total >= 4 && total - score(second) >= 1
        ? "strong"
        : "maybe";
  }
  const state = band === "none" ? null : top;

  const describe = (sign) => ({
    id: sign.id,
    part: SIGNS[sign.id].part,
    label: SIGNS[sign.id].label,
    strength: SIGNS[sign.id].strength,
    note: SIGNS[sign.id].note || "",
    source: sign.source || "auto",
    detail: sign.detail || "",
  });
  const evidence = [];
  const other = [];
  for (const sign of present) {
    const def = SIGNS[sign.id];
    if (state && def.means[state]) evidence.push(describe(sign));
    else if (!state || Object.keys(def.means).length) other.push(describe(sign));
  }

  // A second, unwelcome reading the person should not overlook.
  let caution = null;
  if (state && worst !== state && score(worst) >= 1.5 && STATES[state].good)
    caution = { state: worst, label: STATES[worst].label };

  // ---- alerts: independent of the reading above ----
  const alerts = [];
  const alert = (id) => {
    if (!alerts.some((a) => a.id === id)) alerts.push({ id, ...ALERTS[id] });
  };
  for (const sign of present) {
    const kind = SIGNS[sign.id].alert;
    if (kind) alert(kind);
  }
  const painSigns = present.filter((x) => SIGNS[x.id].pain);
  const painParts = new Set(painSigns.map((x) => SIGNS[x.id].part));
  const loud = book.loud.some(has);
  if (
    !alerts.some((a) => a.id === "pain") &&
    ((painParts.size >= (book.painParts ?? 3) && !loud) || (has("growl") && painParts.has("posture")))
  )
    alert("pain");
  book.extra?.({ present, has, alert, alerts, loud });
  const order = { now: 0, today: 1, soon: 2, check: 3 };
  alerts.sort((a, b) => order[a.level] - order[b.level]);

  // ---- the line the animal "says" ----
  const line = state ? book.line(state, has, STATES[state].lines) : "";

  const seen = new Set(present.map((x) => SIGNS[x.id].part));
  const missing = book.missing.filter(
    (part) => !seen.has(part),
  );

  return {
    state,
    band,
    // Every state's total, for choosing what to ask next (ask.js).
    scores: Object.fromEntries(Object.keys(STATES).map((id) => [id, score(id)])),
    tuned: !!tune && present.some((x) => tune[x.id]),
    label: state ? STATES[state].label : "",
    good: state ? STATES[state].good : null,
    line,
    evidence,
    other,
    caution,
    alerts,
    advice: state ? STATES[state].advice : [],
    missing,
    voiceOnly: state !== null && parts.size === 1 && parts.has("voice"),
  };
}
