// Chooses the one question whose answer would change the reading most.
// The app cannot see a tail or tell a loaf from a crouch; the person can, at
// a glance. Each animal's book lists the questions (QUESTIONS); every answer
// is a sign, so answering is the same as picking it from the sign sheet.
import { factor } from "./read.js";

// How sharply the totals of a reading turn into chances of each state.
const HEAT = 1.5;
// A sign that points to a state with weight w is taken to be seen in that
// state this often; a sign that does not point to it, seldom.
const SELDOM = 0.04;
const PER_WEIGHT = 0.2;

function chances(scores) {
  const ids = Object.keys(scores);
  const top = Math.max(...ids.map((id) => scores[id]));
  const e = ids.map((id) => Math.exp((scores[id] - top) / HEAT));
  const sum = e.reduce((a, b) => a + b, 0);
  return Object.fromEntries(ids.map((id, i) => [id, e[i] / sum]));
}

const doubt = (p) => -Object.values(p).reduce((s, v) => s + (v > 0 ? v * Math.log(v) : 0), 0);

/**
 * How much surer the reading gets, on average, once the question is answered
 * (0 = the answer would tell nothing).
 */
function gain(question, book, now, tune) {
  const states = Object.keys(now);
  const answers = [...question.options.map(([id]) => id), null]; // null: none of these
  // How likely each answer is in each state.
  const likely = {};
  for (const state of states) {
    const row = question.options.map(([id]) => {
      const weight = book.SIGNS[id].means[state] || 0;
      return SELDOM + PER_WEIGHT * weight * factor(tune, id, state, book.STATES[state].good);
    });
    const sum = row.reduce((a, b) => a + b, 0);
    const scale = sum > 0.9 ? 0.9 / sum : 1;
    likely[state] = [...row.map((v) => v * scale), 1 - Math.min(0.9, sum)];
  }
  let after = 0;
  answers.forEach((_, a) => {
    const chance = states.reduce((s, state) => s + now[state] * likely[state][a], 0);
    if (chance <= 0) return;
    const then = Object.fromEntries(states.map((state) => [state, (now[state] * likely[state][a]) / chance]));
    after += chance * doubt(then);
  });
  return doubt(now) - after;
}

/**
 * book: { STATES, SIGNS, QUESTIONS }; reading: what the book's reader made of
 * `signs` (the signs that hold now); skip: ids of questions answered or put
 * off a moment ago.
 * Returns { id, text, options: [{ id, label }], when, gain } or null;
 * `when`: the signs the question follows from, if it is asked because of any.
 */
export function nextQuestion(book, reading, signs, skip = new Set(), tune = null) {
  const here = new Set(signs.map((x) => x.id));
  const auto = new Set(signs.filter((x) => x.source !== "pick").map((x) => x.id));
  const picked = new Set(signs.filter((x) => x.source === "pick").map((x) => book.SIGNS[x.id]?.part));
  const now = chances(reading.scores);
  const known = Object.values(reading.scores).some((v) => v > 0);
  let best = null;
  for (const question of book.QUESTIONS || []) {
    if (skip.has(question.id)) continue;
    const ids = question.options.map(([id]) => id);
    if (question.when && !question.when.some((id) => here.has(id))) continue;
    if (question.unless?.some((id) => auto.has(id))) continue;
    // Already told: one of the answers, or another sign of the same part.
    if (ids.some((id) => here.has(id) || picked.has(book.SIGNS[id].part))) continue;
    // The place and time only count on top of what the animal itself shows.
    if (!known && ids.every((id) => book.SIGNS[id].part === "scene")) continue;
    const worth = gain(question, book, now, tune);
    if (worth <= 0.02) continue;
    // A question that follows from what is seen right now comes before the
    // general ones, whatever those would tell.
    const follows = !!question.when;
    if (best && (best.follows > follows || (best.follows === follows && best.gain >= worth))) continue;
    best = {
      id: question.id,
      text: question.text,
      options: question.options.map(([id, label]) => ({ id, label })),
      when: question.when || null,
      gain: worth,
      follows,
    };
  }
  return best;
}
