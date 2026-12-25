// The screen: collects the signs from voice, face, body and the person
// watching, shows what they point to, asks about what it cannot see, and
// watches what the animal does when the person answers it.
import { nextQuestion } from "./ask.js";
import { BodyTrack } from "./body.js";
import { SignBoard } from "./board.js";
import { breathChart } from "./chart.js";
import { Diary } from "./diary.js";
import { PETS } from "./pets.js";
import { PostureTrack } from "./posture.js";
import { PARTS } from "./read.js";
import { faceFromJoints } from "./reader.js";
import { ENOUGH, REPLIES, SAID, WAIT, Watch, compare, suggest, tally } from "./reply.js";
import { Tuning, Usual, keep } from "./self.js";
import { Session, diagnostics } from "./session.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== ""));
  return node;
};
/** A button that does `act` when pressed. */
const button = (text, className, act) => {
  const node = el("button", { type: "button", className, textContent: text });
  node.onclick = act;
  return node;
};
/** Writes a text only when it differs, so that a screen reader is not told it twice. */
function say(id, text) {
  const node = $(id);
  if (node.textContent !== text) node.textContent = text;
}

const PICK_LIFE = 120000;
// The animal counts as gone once it has not been found for this long.
const LOST = 1200;
// Its box takes up this much of the picture (root of the area) or more: too near.
const NEAR = 0.92;
const BREATH_LIFE = 600000;

// ---- what is kept on this device: the choice of animal, the record, and what
// has been learned about each animal. Numbers and names of signs only. ----
const storage = (() => {
  try {
    return localStorage;
  } catch {
    return null; // No storage (private browsing).
  }
})();
const store = keep(storage);
const diary = new Diary(store);
const minds = {};
/** What is remembered about one animal: how it usually measures, and what was corrected. */
const mind = (id) =>
  (minds[id] ??= {
    usual: new Usual(store, "hitokoto-usual-" + id),
    tuning: new Tuning(store, "hitokoto-tuning-" + id),
  });

// ---- which animal is read: chosen on the first screen, remembered ----
const stored = (() => {
  try {
    return storage.getItem("pet");
  } catch {
    return null;
  }
})();
let pet = PETS[params.get("pet")] || PETS[stored] || PETS.cat;

const board = new SignBoard();
let voice, body, face, posture; // observers, renewed on every start
let usual, tuning; // what is remembered about the animal being read
let cats = 0;
let size = null; // how large the animal is in the picture (root of its box's area)
let seenSince = null; // since when exactly one animal has been in the picture
let lastSeen = -1e9; // when it was last found there
let nets = "loading"; // the body and face networks (session.js bodyState)
let netsLoaded = 0; // how much of them has arrived, 0..1
let lastCall = -1e9; // last time the animal was heard calling
let look = null; // the newest look at its head: { t, facing, ear, narrow }
let seenFace = null; // the last look at its face: { t, trusted, points, ear, narrow }
let heard = { call: null, warn: null, speech: -1e9 }; // since the last observation
let recent = []; // the observations of the last seconds (reply.js Watch)
let shown = null; // the reading on screen
let waiting = { key: "", count: 0 };
let ticker = 0;
let turn = null; // the one thing the app asks or watches right now
let quietUntil = 0; // no new question before this time
const skip = new Map(); // question id -> time until which it is not asked again
const judged = new Map(); // state -> when its reading was last put to the person
let logged = { state: null, t: -1e9 }; // the reading last written to the record
let offline = false; // the app's own files are kept for opening without a network

// ---- what the app senses, shown as three small lights ----
function sense(name, state, label) {
  const node = $("sense-" + name);
  node.dataset.state = state;
  if (label) say("sense-" + name, label);
}
function status(text) {
  say("status", text);
}

const FAILURES = {
  NotAllowedError: "カメラとマイクを許可してから、もう一度お試しください。",
  NotFoundError: "カメラが見つかりません。",
  NotReadableError:
    "ほかのアプリでカメラやマイクを使用していないか確認してください。",
  unsupported:
    "このブラウザではカメラを使えません。SafariまたはChromeの最新版で開いてください。",
  download:
    "読み取りに必要なデータを取得できませんでした。通信環境を確認して、もう一度お試しください。",
  models: "読み取りの準備に失敗しました。もう一度お試しください。",
  camera: "カメラを開始できませんでした。もう一度お試しください。",
  file: "この動画は再生できませんでした。",
  interrupted: "カメラまたはマイクが中断されました。",
};
const NOTICES = {
  "audio-paused": "音の解析が止まっています。タップして再開",
  "no-audio": "マイクを使えないため、声は読めません。表情とサインの選択は使えます。",
  "no-vision": "映像の解析を使えないため、声とサインの選択だけで読みます。",
};

const session = new Session($("camera"), {
  status: (text) => status(text),
  progress(fraction) {
    $("loading").hidden = fraction === null;
    if (fraction !== null) {
      $("loading").value = fraction;
      status(`読み取りの準備中… ${Math.round(fraction * 100)}%`);
    }
  },
  level() {},
  block: (pcm, t) => voice.push(pcm, t),
  scores({ scores, t }) {
    const now = performance.now();
    sense("voice", "on");
    // The person's own voice: a spoken reply is watched from this moment.
    if ((scores.Speech || 0) >= 0.4) heard.speech = now;
    for (const event of voice.score(scores, t)) {
      const { group, ids, detail, life, calling } = pet.heard(event);
      if (calling) lastCall = now;
      if (ids.includes("hiss")) heard.warn = "hiss";
      else if (ids.includes("growl")) heard.warn = "growl";
      // A run of rough barks is an alarm, not an answer.
      else if (calling && !ids.includes("bark-fast-rough")) heard.call = event.kind;
      if (event.kind === "meow" && event.hz) usual.note("pitch", event.hz);
      const signs = ids.map((id) => ({ id, confidence: event.confidence ?? 1, detail }));
      // The newest call replaces the one before; other sounds add up.
      if (group) board.replace(group, signs, now, life);
      else for (const sign of signs) board.put("voice", sign, now, life);
    }
  },
  notice(kind) {
    $("notice").hidden = !kind;
    $("notice").textContent = NOTICES[kind] || "";
    $("notice").dataset.kind = kind || "";
    if (kind === "no-audio") sense("voice", "off");
    if (kind === "no-vision") {
      sense("body", "off");
      sense("face", "off", "顔");
    }
  },
  frame({ t, objects }) {
    const now = performance.now();
    const seen = body.add(objects, t);
    if (seen.cats === 1) {
      seenSince ??= now;
      lastSeen = now;
      if (seen.box) size = Math.sqrt(seen.box.w * seen.box.h);
    }
    // The detector misses the animal in a look now and then: it only counts
    // as gone after a moment without it.
    const lost = now - lastSeen > LOST;
    cats = lost ? seen.cats : 1;
    if (lost) size = seenSince = null;
    board.replace("body", seen.signs, now, 1500);
    sense("body", lost ? "wait" : "on");
    status(!lost ? "" : cats ? "1匹だけ映してください" : pet.text.searching);
    if (lost) drawMarks(null);
  },
  bodyState(state, fraction) {
    nets = state;
    if (state === "loading") {
      netsLoaded = fraction || 0;
      sense("face", "wait", `顔 ${Math.round(netsLoaded * 100)}%`);
    } else sense("face", state === "ready" || state === "body" ? "wait" : "off", "顔");
  },
  body({ t, view, box, joints, points, measure, faceEvery }) {
    const now = performance.now();
    board.replace("posture", posture.add(joints, box, t), now, 3000);
    // Where the face network is slow, the face is left out of most looks
    // (`measure` undefined, session.js readBody): what was read last then
    // stands until the next look at it.
    if (measure !== undefined) {
      const trusted = !!measure?.trusted;
      // Once the animal is out of the picture, what was read of its face
      // fades as fast as anywhere.
      const lasts = joints ? 2.2 * faceEvery : 0;
      face.span = Math.max(2500, lasts);
      const signs = face.add(measure, t);
      for (const sign of signs)
        if (sign.id === "mouth-open")
          // Open for a while and not calling: worth a look at the breathing.
          sign.long =
            t - sign.since >= pet.face.longMouth &&
            now - lastCall > 4000 &&
            (!pet.face.longNeedsStill || board.has("body", "still"));
      board.replace("face", signs, now, Math.max(3000, lasts));
      if (trusted)
        for (const [name, value] of Object.entries(pet.face.usual?.(measure) || {}))
          usual.note(name, value);
      if (nets === "ready") sense("face", trusted ? "on" : "wait", "顔");
      seenFace = {
        t: now,
        trusted,
        points: trusted ? points : null,
        ear: trusted && Number.isFinite(measure.ear) ? measure.ear : null,
        narrow:
          trusted && Number.isFinite(measure.eye) ? measure.eye < face.limits.eyeNarrow : null,
      };
    }
    const fresh = seenFace && now - seenFace.t <= Math.max(600, 1.2 * faceEvery) ? seenFace : null;
    const head = joints && faceFromJoints(joints, pet.face.fit);
    look = joints && {
      t: now,
      // Facing the camera: its face could be read. Turned away: the body
      // network found no eyes and nose. Anything between is not known.
      facing: head ? (fresh?.trusted ? true : null) : false,
      ear: fresh?.ear ?? null,
      narrow: fresh?.narrow ?? null,
    };
    // Nothing is drawn over an animal that is gone, or so near that the
    // networks see only a part of it. The dots on the face are those of a
    // look just made: the animal moves on.
    const dots = seenFace?.points && now - seenFace.t < 1000 ? seenFace.points : null;
    if (cats === 1 && !tooNear()) drawMarks(dots, view, joints);
    else drawMarks(null);
  },
  ended(code, error) {
    clearInterval(ticker);
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    // A cat calls far less often than its face is measured.
    usual.commit(undefined, { pitch: 5 });
    board.clear();
    shown = null;
    setTurn(null);
    drawMarks(null);
    stopBreath();
    $("loading").hidden = $("notice").hidden = true;
    $("live").hidden = true;
    $("home").hidden = false;
    const text = FAILURES[error?.name] || FAILURES[code] || "";
    $("error").textContent = text;
    $("detail").textContent =
      text && error ? `詳細: ${code} / ${error.name}: ${error.message}` : "";
    $("copy").hidden = !text;
  },
});

/** The animal fills the picture: too near for its body and face to be read. */
const tooNear = () => cats === 1 && size !== null && size > NEAR;

// ---- drawn over the picture, so the person sees what is read: the body as
// lines between its joints, the face as dots ----
const BONES = [
  ["eyeL", "eyeR"], ["eyeL", "nose"], ["eyeR", "nose"], ["nose", "neck"], ["neck", "tail"],
  ["neck", "shoulderL"], ["shoulderL", "elbowL"], ["elbowL", "pawFL"],
  ["neck", "shoulderR"], ["shoulderR", "elbowR"], ["elbowR", "pawFR"],
  ["tail", "hipL"], ["hipL", "kneeL"], ["kneeL", "pawBL"],
  ["tail", "hipR"], ["hipR", "kneeR"], ["kneeR", "pawBR"],
];
function drawMarks(points, view, joints) {
  const canvas = $("marks");
  const scale = devicePixelRatio || 1;
  const width = Math.round(canvas.clientWidth * scale);
  const height = Math.round(canvas.clientHeight * scale);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const g = canvas.getContext("2d");
  g.clearRect(0, 0, width, height);
  if (!view) return;
  const at = (p) => [((p.x - view.x) / view.w) * width, ((p.y - view.y) / view.h) * height];
  g.fillStyle = g.strokeStyle = getComputedStyle(canvas).getPropertyValue("--mark");
  if (joints) {
    // Only the joints the network is fairly sure of, and that lie in the
    // picture: a leg out of sight is placed by guessing.
    const inside = (p) =>
      p.x >= view.x && p.x <= view.x + view.w && p.y >= view.y && p.y <= view.y + view.h;
    const sure = (name) => joints[name].score >= 0.5 && inside(joints[name]);
    g.globalAlpha = 0.55;
    g.lineWidth = 2 * scale;
    g.lineCap = "round";
    g.beginPath();
    for (const [a, b] of BONES)
      if (sure(a) && sure(b)) {
        g.moveTo(...at(joints[a]));
        g.lineTo(...at(joints[b]));
      }
    g.stroke();
    g.globalAlpha = 1;
  }
  if (points)
    for (const i of pet.face.shown) {
      g.beginPath();
      g.arc(...at(points[i]), 2.5 * scale, 0, 7);
      g.fill();
    }
}

// ---- the reading ----
const BANDS = { strong: "サインがそろっています", maybe: "かもしれない", none: "" };
const keyOf = (reading) =>
  [reading.state, reading.band, reading.alerts.map((a) => a.id)].join();

function observation(reading) {
  const animal = pet.id === "cat" ? "猫" : "犬";
  const first = reading.other.find(e => e.part === "voice") ||
    reading.other.find(e => e.part !== "scene" && e.id !== "still");
  if (first && pet.id === "dog") return first.part === "voice" ? "声が聞こえました" : "サインを見つけました";
  if (first) return PARTS[first.part] + "・" + first.label;
  if (reading.other.some(e => e.id === "still")) return "じっとしています";
  if ($("sense-body").dataset.state === "off") return "映像の解析はお休み中";
  if (cats > 1) return "複数の動物が映っています";
  if (!cats) return pet.text.searching;
  if ($("sense-face").dataset.state === "on") return "顔が見えています";
  return animal + "を見つけました";
}

function hintFor(reading, signs) {
  const has = (id) => signs.some((x) => x.id === id);
  const counted = signs.some((x) => pet.book.SIGNS[x.id].part === "breath");
  if (pet.asleep(has) && !counted)
    return "眠っているようです。「呼吸」で1分あたりの回数を数えてみませんか。";
  const near = "近すぎるようです。少し離れて、顔と体を一緒に映してください。";
  if (reading.band === "none") {
    if ($("sense-body").dataset.state === "off")
      return "声と「サイン」で読み取れます。";
    if (cats > 1) return "1匹だけが映るようにしてください。";
    if (tooNear()) return near;
    if (!cats && !signs.length) return "少し離れて、明るい場所で顔と体を一緒に映してください。";
    if (cats && nets === "loading") return "体と顔の読み取りを準備中です。しっぽや場面は「サイン」から追加できます。";
    if (cats && nets === "off") return "体と顔の解析が使えません。「サイン」で耳や姿勢を教えてください。";
    // The face network failed and the body one works: asking for the face
    // to be shown would lead nowhere.
    if (cats && nets === "body-only" && !signs.some((s) => s.channel === "posture"))
      return "顔の解析が使えません。体全体を映すと姿勢を読みます。耳や目は「サイン」で教えてください。";
    if (cats && $("sense-face").dataset.state !== "on" && !signs.some(s => s.channel === "face" || s.channel === "posture"))
      return "顔を正面から少し大きく、体全体も入るように映してください。";
    if (pet.text.resting && has("still") && !has("mouth-open") && !counted)
      return pet.text.resting;
    return signs.length
      ? "質問に答えるか、「サイン」でしっぽや場面を加えると、気持ちを絞り込めます。"
      : pet.text.empty;
  }
  if (reading.voiceOnly) return tooNear() ? near : pet.text.voiceOnly;
  if (reading.band === "maybe" && reading.missing.length)
    return `${reading.missing.map((part) => PARTS[part]).join("・")}が分かると、もっと確かになります。`;
  if (reading.good && !reading.caution && !reading.alerts.length)
    return "「返す」で、いまの様子に合う返し方を試せます。";
  return "";
}

function show(reading, signs) {
  const title = reading.label || observation(reading);
  const key = keyOf(reading);
  shown = {
    reading,
    signs,
    title,
    key,
    // Since when this reading has been on screen.
    since: shown?.key === key ? shown.since : performance.now(),
  };
  $("reading").dataset.band = reading.band;
  say("band", BANDS[reading.band]);
  say("state", title);
  say("words", reading.line ? `「${reading.line}」` : "");
  $("caution").hidden = !reading.caution;
  say("caution", reading.caution ? `ただし「${reading.caution.label}」のサインもあります` : "");
  // Without a reading, the signs that were seen are still shown.
  const listed = (
    reading.state ? reading.evidence : reading.other.filter(e => title !== PARTS[e.part] + "・" + e.label)
  ).slice(0, 5);
  const chips = listed.map((e) => e.id + e.source).join();
  if ($("chips").dataset.key !== chips) {
    $("chips").dataset.key = chips;
    $("chips").replaceChildren(
      ...listed.map((e) => {
        const chip = el("li", {}, el("b", { textContent: PARTS[e.part] }), e.label);
        chip.dataset.source = e.source;
        return chip;
      }),
    );
  }
  say("hint", hintFor(reading, signs));
  const alert = reading.alerts[0];
  $("alert").hidden = !alert;
  if (alert) {
    $("alert").dataset.level = alert.level;
    say("alert", `${alert.title}（くわしく）`);
  }
}

function tick() {
  const now = performance.now();
  updatePicked();
  const signs = board.active(now);
  const reading = pet.book.read(signs, tuning.factors);
  const key = keyOf(reading);
  // A reading has to hold for two looks before it replaces the one on
  // screen, so the words do not flicker.
  if (!shown || key === shown.key) show(reading, signs);
  else {
    waiting = key === waiting.key ? { key, count: waiting.count + 1 } : { key, count: 1 };
    if (waiting.count >= 2) show(reading, signs);
  }
  observe(now);
  record(now);
  takeTurn(now);
}

/** One observation of the animal, for whoever is watching its reaction. */
function observe(now) {
  const head = look && now - look.t < 1500 ? look : null;
  const o = {
    t: now,
    seen: cats === 1,
    size: cats === 1 ? size : null,
    facing: head ? head.facing : null,
    ear: head ? head.ear : null,
    narrow: head ? head.narrow : null,
    call: heard.call,
    warn: heard.warn,
  };
  heard.call = heard.warn = null;
  recent = recent.filter((r) => r.t > now - 12000);
  recent.push(o);
  if (turn?.kind !== "watch") return;
  if (turn.watch.listening && heard.speech >= turn.watch.start) turn.watch.speech(heard.speech);
  turn.watch.add(o);
}

/** A reading that has held for a while goes into the record. */
function record(now) {
  const { reading, signs, since } = shown;
  if (!reading.state || now - since < 5000) return;
  if (logged.state === reading.state && now - logged.t < 120000) return;
  logged = { state: reading.state, t: now };
  diary.add({
    kind: "reading",
    pet: pet.id,
    state: reading.state,
    band: reading.band,
    signs: signs.map((x) => x.id),
  });
}

// ---- the turn: one question, the reply being watched, or what came of it ----
const line = (text, className = "turn-text") => el("p", { className, textContent: text });
const answers = (...buttons) => el("div", { className: "answers" }, ...buttons);

const TURNS = {
  question: ({ question }) => [
    line(question.text, "turn-title"),
    answers(
      ...question.options.map((o) => button(o.label, "answer", () => answer(question, o.id))),
      button("どれでもない・わからない", "answer quiet", () => answer(question, null)),
    ),
  ],
  judge: ({ reading, signs }) => [
    line(`「${reading.label}」という読み取りは、合っていますか？`, "turn-title"),
    answers(
      button("合っている", "answer", () => agree(reading)),
      button("ちがう", "answer", () => openCorrect(reading, signs)),
      button("わからない", "answer quiet", () => rest(4000)),
    ),
  ],
  watch: ({ reply }) => [
    line(reply.label, "turn-title"),
    el(
      "p",
      { className: "turn-text" },
      el("span", { id: "watch-what" }),
      // The seconds run down four times a second: not for a screen reader.
      el("span", { id: "watch-left", ariaHidden: "true" }),
    ),
    el("progress", { id: "watch-bar", max: 1, value: 0, ariaHidden: "true" }),
    answers(button("やめる", "answer quiet", () => rest(2000))),
  ],
  result({ reply, result }) {
    const note = line(result.note);
    if (result.kind === "stop") note.dataset.level = "stop";
    return [
      line(reply.id === "wait" ? "見守ったあいだ" : `返したあと（${reply.label}）`, "turn-title"),
      result.facts.length
        ? el("ul", { className: "turn-facts" }, ...result.facts.map((f) => el("li", { textContent: f.text })))
        : null,
      result.unheard ? line("声は聞き取れませんでしたが、そのまま見ました。") : null,
      note,
      line("あなたから見て、どうでしたか？", "turn-ask"),
      answers(
        ...Object.entries(SAID).map(([id, { label }]) =>
          button(label, id === "unsure" ? "answer quiet" : "answer", () => said(id)),
        ),
      ),
    ];
  },
  note: ({ text }) => [line(text)],
};

function setTurn(next) {
  turn = next;
  $("turn").hidden = !turn;
  $("hint").hidden = !!turn;
  $("turn").replaceChildren(...(turn ? TURNS[turn.kind](turn).filter(Boolean) : []));
}
/** Says one thing for a few seconds. */
function tell(text) {
  setTurn({ kind: "note", text, until: performance.now() + 5000 });
}
/** Clears the turn and asks nothing new for a moment. */
function rest(ms) {
  quietUntil = performance.now() + ms;
  setTurn(null);
}

/**
 * The person is with the animal: it has been in the picture for a while, or
 * (out of the picture, or without a camera) what it does is being read.
 */
function attending(now) {
  if (seenSince !== null) return now - seenSince > 4000;
  if (!session.visionOk) return shown.signs.length > 0;
  return !!shown.reading.state && now - shown.since > 4000;
}

function takeTurn(now) {
  if (turn?.kind === "watch") return keepWatching(now);
  if (turn?.until) {
    if (now < turn.until) return; // What came of a reply stays until it is answered.
    setTurn(null);
  }
  const { reading, signs } = shown;
  const has = (id) => signs.some((x) => x.id === id);
  // What is asked stays long enough to be read and answered, also when the
  // animal walks out of the picture: a card must not vanish under a finger.
  // A sign that calls for the vet comes before any asking.
  if (turn?.kind === "question") {
    const { question, since } = turn;
    const told = question.options.some((o) => has(o.id));
    const stale = question.when && !question.when.some(has);
    const open = !told && !reading.alerts.length && now - since < (stale ? 6000 : 20000);
    if (open) return;
    // Left unanswered: not asked again for a while.
    if (!told && !stale) skip.set(question.id, now + 90000);
    rest(told || stale ? 4000 : 30000);
  }
  if (turn?.kind === "judge") {
    const same = reading.state === turn.reading.state;
    if (!reading.alerts.length && now - turn.since < (same ? 20000 : 6000)) return;
    rest(4000);
  }
  if (now < quietUntil || document.querySelector("dialog[open]")) return;
  if (reading.alerts.length || pet.asleep(has)) return;
  if (attending(now) && reading.band !== "strong") {
    const skipped = new Set([...skip].filter(([, until]) => until > now).map(([id]) => id));
    const question = nextQuestion(pet.book, reading, signs, skipped, tuning.factors);
    if (question) return setTurn({ kind: "question", question, since: now });
  }
  // A reading that has held for a while is put to the person, now and then.
  if (
    reading.state &&
    now - shown.since > 8000 &&
    now - (judged.get(reading.state) ?? -1e9) > 300000
  ) {
    judged.set(reading.state, now);
    setTurn({ kind: "judge", reading, signs, since: now });
  }
}

/** An answer is a sign the person picked; "none of these" only stops the asking. */
function answer(question, id) {
  const now = performance.now();
  if (id) {
    board.put("pick", { id, confidence: 1 }, now, PICK_LIFE);
    updatePicked();
  }
  skip.set(question.id, now + PICK_LIFE);
  // One question at a time: the next one waits until this answer has been read.
  rest(12000);
}

// ---- answering the reading: right or wrong ----
function agree(reading) {
  tuning.agree(reading);
  judged.set(reading.state, performance.now());
  diary.add({ kind: "feedback", pet: pet.id, state: reading.state, right: "ok" });
  tell("ありがとうございます。この子の読み方に生かします。");
}
function openCorrect(reading, signs) {
  const choose = (right) => {
    if (right) tuning.correct(reading, signs, right, pet.book);
    judged.set(reading.state, performance.now());
    diary.add({ kind: "feedback", pet: pet.id, state: reading.state, right: right || "unsure" });
    for (const id of ["correct", "why"]) if ($(id).open) $(id).close();
    tell(right ? "覚えました。次から、この子の読み方に生かします。" : "分かりました。そのままにします。");
  };
  $("correct-body").replaceChildren(
    ...Object.entries(pet.book.STATES)
      .filter(([id]) => id !== reading.state)
      .map(([id, state]) => button(state.label, "pick", () => choose(id))),
    button("わからない", "pick", () => choose(null)),
  );
  openSheet("correct");
}

// ---- replies: the person answers the animal, the app watches what it does ----
/** How far the comparison of a reply with doing nothing has come, as a sentence. */
function standing(counts, id) {
  if (id === "wait") return `「なにもせず見守る」は、これまでに${counts.wait?.tried || 0}回です。`;
  return `この子では、${compare(counts, id).text}。`;
}

function replyCard(reply, counts) {
  return el(
    "div",
    { className: "verdict reply" },
    reply.grade ? el("span", { className: "tag", textContent: `根拠 ${reply.grade}` }) : null,
    el("strong", { textContent: reply.label }),
    reply.how.length > 1
      ? el("ol", {}, ...reply.how.map((text) => el("li", { textContent: text })))
      : el("p", { textContent: reply.how[0] }),
    el("small", { textContent: reply.basis[pet.id] || reply.basis }),
    el("small", { className: "score", textContent: standing(counts, reply.id) }),
    button(
      reply.id === "wait" ? `見守る（${reply.watch}秒）` : `やってみる（${reply.watch}秒 見ます）`,
      "cta",
      () => startWatch(reply),
    ),
  );
}

function buildReplies() {
  const { reading, signs } = shown || { reading: pet.book.read([]), signs: [] };
  const has = (id) => signs.some((x) => x.id === id);
  const counts = tally(diary.list(pet.id));
  const tried = Object.fromEntries(Object.entries(counts).map(([id, row]) => [id, row.tried]));
  const offer = suggest(pet.id, pet.book, reading, signs, pet.asleep(has), tried);
  const nodes = [];
  if (offer.stop) {
    // Which signs hold the replies back, so that the advice does not seem to
    // come from nowhere next to a pleasant reading.
    const found = offer.because.map((id) => {
      const sign = pet.book.SIGNS[id];
      return `${PARTS[sign.part]}「${sign.label}」`;
    });
    nodes.push(
      el(
        "div",
        { className: "verdict" },
        el("strong", { textContent: offer.stop }),
        el("p", {
          textContent:
            "いやがる・こわがる・怒る・不調のサインがあるあいだは、返し方を出しません。追わずに距離をとり、落ち着くのを待ちます。",
        }),
        found.length ? el("small", { textContent: `いま見えているサイン：${found.join("、")}` }) : null,
      ),
    );
  }
  else if (offer.rest)
    nodes.push(
      el(
        "div",
        { className: "verdict" },
        el("strong", { textContent: offer.rest }),
        "眠っているあいだは、呼吸の回数を数えられます。",
      ),
      button("呼吸を数える", "ghost wide", () => {
        $("reply").close();
        openSheet("breath");
      }),
    );
  else {
    const [first, ...others] = offer.replies;
    nodes.push(
      el("h3", {
        textContent: reading.state ? `いまの読み取り（${reading.label}）に合う返し方` : "まず試せる返し方",
      }),
    );
    if (first) nodes.push(replyCard(first, counts));
    if (others.length)
      nodes.push(
        el(
          "details",
          {},
          el("summary", { textContent: `ほかの返し方（${others.length}）` }),
          ...others.map((reply) => replyCard(reply, counts)),
        ),
      );
    nodes.push(el("h3", { textContent: "比べるための回" }), replyCard(WAIT, counts));
  }
  $("reply-body").replaceChildren(...nodes);
}

function startWatch(reply) {
  $("reply").close();
  if (!session.running) return;
  const now = performance.now();
  setTurn({
    kind: "watch",
    reply,
    watch: new Watch(reply, now, recent),
    state: shown?.reading.state || null,
  });
  keepWatching(now);
}

function keepWatching(now) {
  const { watch, reply } = turn;
  const left = watch.left(now);
  if (left <= 0) {
    const result = watch.result();
    // Written down at once; what the person saw is added when they say it.
    const entry = diary.add({
      kind: "exchange",
      pet: pet.id,
      reply: reply.id,
      result: result.kind,
      facts: result.facts.map((f) => f.id),
      said: null,
      state: turn.state,
    });
    return setTurn({ kind: "result", reply, result, entry, until: now + 60000 });
  }
  say(
    "watch-what",
    watch.listening
      ? "声をかけてください。聞こえたら、見はじめます。"
      : reply.id === "wait"
        ? "なにもせずに、見ています。"
        : "反応を見ています。",
  );
  say("watch-left", watch.listening ? "" : `あと${Math.ceil(left)}秒`);
  $("watch-bar").value = watch.listening ? 0 : 1 - left / reply.watch;
}

/** What the person saw themselves, added to the exchange just recorded. */
function said(id) {
  const { reply, entry } = turn;
  diary.update(entry, { said: id });
  tell(`記録しました。${standing(tally(diary.list(pet.id)), reply.id)}`);
}

// ---- sheet: signs picked by the person ----
const PICK_ORDER = ["tail", "posture", "action", "ears", "eyes", "mouth", "voice", "scene"];
function buildSigns() {
  const groups = $("sign-groups");
  groups.replaceChildren();
  for (const part of PICK_ORDER) {
    const list = el("div", { className: "picks" });
    for (const [id, sign] of Object.entries(pet.book.SIGNS)) {
      if (sign.part !== part || !sign.pick) continue;
      const pick = el(
        "button",
        { className: "pick", type: "button" },
        el("span", { textContent: sign.label }),
        el("span", { className: "grade", textContent: `根拠 ${sign.strength}` }),
        sign.note ? el("small", { textContent: sign.note }) : null,
      );
      pick.dataset.sign = id;
      if (sign.alert) pick.dataset.urgent = "";
      pick.setAttribute("aria-pressed", "false");
      pick.onclick = () => {
        const now = performance.now();
        const on = pick.getAttribute("aria-pressed") !== "true";
        if (on) board.put("pick", { id, confidence: 1 }, now, PICK_LIFE);
        else board.remove("pick", id);
        pick.setAttribute("aria-pressed", String(on));
        updatePicked();
      };
      list.append(pick);
    }
    if (list.children.length) groups.append(el("h3", { textContent: PARTS[part] }), list);
  }
}
function pickedIds() {
  return board
    .active(performance.now())
    .filter((sign) => sign.source === "pick")
    .map((sign) => sign.id);
}
function updatePicked() {
  const count = pickedIds().length;
  $("picked").hidden = !count;
  say("picked", String(count));
}
function syncSigns() {
  const picked = new Set(pickedIds());
  for (const pick of document.querySelectorAll("#sign-groups .pick"))
    pick.setAttribute("aria-pressed", String(picked.has(pick.dataset.sign)));
}

// ---- sheet: why ----
const SOURCE = { auto: "自動", pick: "選択" };
function fact(e) {
  return el(
    "li",
    {},
    el("span", { className: "tag", textContent: `${SOURCE[e.source]}・根拠 ${e.strength}` }),
    el("b", { textContent: PARTS[e.part] }),
    e.label,
    e.detail || e.note
      ? el("small", { textContent: [e.detail, e.note].filter(Boolean).join("　") })
      : null,
  );
}
function buildWhy() {
  const { reading, signs } = shown || { reading: pet.book.read([]), signs: [] };
  const verdict = el(
    "div",
    { className: "verdict" },
    el("small", { textContent: "いまの読み取り" }),
    el("strong", {
      textContent: reading.state
        ? `${reading.label}（${BANDS[reading.band]}）`
        : shown?.title || pet.text.searching,
    }),
    reading.line ? `「${reading.line}」` : "サインが2つ以上そろうと、読み取りが確かになります。",
  );
  const nodes = [verdict];
  if (reading.state)
    nodes.push(
      el(
        "div",
        { className: "judge" },
        button("合っている", "answer", () => {
          $("why").close();
          agree(reading);
        }),
        button("ちがう", "answer", () => openCorrect(reading, signs)),
      ),
    );
  for (const alert of reading.alerts)
    nodes.push(
      el("h3", { textContent: "受診の目安" }),
      el("div", { className: "verdict" }, el("strong", { textContent: alert.title }), alert.text),
    );
  if (reading.evidence.length)
    nodes.push(
      el("h3", { textContent: "根拠になったサイン" }),
      el("ul", { className: "facts" }, ...reading.evidence.map(fact)),
    );
  if (reading.other.length)
    nodes.push(
      el("h3", { textContent: "ほかに見えているサイン" }),
      el("ul", { className: "facts" }, ...reading.other.map(fact)),
    );
  if (reading.missing.length)
    nodes.push(
      el("h3", { textContent: "まだ分かっていない部位" }),
      el("p", {
        className: "lead",
        textContent: `${reading.missing.map((part) => PARTS[part]).join("・")}。${pet.text.missing}`,
      }),
    );
  if (reading.advice.length)
    nodes.push(
      el("h3", { textContent: "どう返すとよいか" }),
      el("ul", {}, ...reading.advice.map((text) => el("li", { textContent: text }))),
      button("返し方を試す", "ghost wide", () => {
        $("why").close();
        buildReplies();
        openSheet("reply");
      }),
    );
  const own = [
    reading.tuned ? "これまでの答え合わせをもとに、サインの重みをこの子に合わせています。" : "",
    face?.limits?.personal ? "耳と目の基準を、この子のふだんの様子に合わせています。" : "",
  ].filter(Boolean);
  if (own.length)
    nodes.push(
      el("h3", { textContent: "この子に合わせた読み方" }),
      el("ul", {}, ...own.map((text) => el("li", { textContent: text }))),
    );
  nodes.push(
    el("h3", { textContent: "読み取りの限界" }),
    el(
      "ul",
      {},
      ...[
        pet.text.limit,
        "サインが見えないことは、痛みや不調がない証拠にはなりません。",
        "診断ではありません。病気かどうかは分かりません。心配なときは動物病院に相談してください。",
      ].map((text) => el("li", { textContent: text })),
    ),
  );
  $("why-body").replaceChildren(...nodes);
}

// ---- sheet: breaths per minute ----
const breath = { taps: [], timer: 0, rest: 0 };
function stopBreath() {
  clearInterval(breath.timer);
  clearTimeout(breath.rest);
  breath.taps = [];
  breath.timer = 0;
  $("tap").disabled = false;
  $("tap-count").textContent = "0";
  $("tap-label").textContent = "押して開始";
}
function finishBreath() {
  const { taps } = breath;
  const span = taps.at(-1) - taps[0];
  const rate = taps.length >= 4 && span > 8000 ? Math.round(((taps.length - 1) / span) * 60000) : 0;
  stopBreath();
  // Someone tapping in rhythm taps once more after the end: that tap must
  // not start a new count and wipe the result.
  $("tap").disabled = true;
  $("tap-label").textContent = "おわり";
  breath.rest = setTimeout(() => {
    $("tap").disabled = false;
    $("tap-label").textContent = "もう一度数える";
  }, 3000);
  const result = $("breath-result");
  if (!rate || rate < 6 || rate > 120) {
    result.textContent = "うまく数えられませんでした。胸が上がるたびに1回ずつ押して、もう一度お試しください。";
    return;
  }
  const fast = rate >= 30;
  board.remove("breath", fast ? "breath-ok" : "breath-fast");
  board.put(
    "breath",
    { id: fast ? "breath-fast" : "breath-ok", confidence: 1, detail: `1分あたり約${rate}回` },
    performance.now(),
    BREATH_LIFE,
  );
  diary.add({ kind: "breath", pet: pet.id, rate });
  // What the count says next to the ones before it.
  const { text } = diary.breaths(pet.id);
  result.replaceChildren(
    el("b", { textContent: `1分あたり約${rate}回` }),
    el("br"),
    ...(fast ? [] : ["眠っているときなら、正常の範囲（30回未満）です。", el("br")]),
    text,
  );
}
$("tap").onclick = () => {
  const now = performance.now();
  if (!breath.taps.length) {
    $("breath-result").textContent = "";
    breath.timer = setInterval(() => {
      const left = 30 - (performance.now() - breath.taps[0]) / 1000;
      if (left <= 0) finishBreath();
      else $("tap-label").textContent = `あと${Math.ceil(left)}秒`;
    }, 250);
  }
  breath.taps.push(now);
  $("tap-count").textContent = breath.taps.length;
};

// ---- sheet: the record ----
const dayName = (day) => `${+day.slice(5, 7)}月${+day.slice(8)}日`;
/** A button that only acts on a second press within a few seconds. */
function twice(text, className, act) {
  let armed = 0;
  const node = button(text, className, () => {
    if (armed) {
      clearTimeout(armed);
      return act();
    }
    node.textContent = "もう一度押すと、消えます";
    armed = setTimeout(() => {
      armed = 0;
      node.textContent = text;
    }, 5000);
  });
  return node;
}
const row = (name, text, tag = "") =>
  el(
    "li",
    {},
    tag ? el("span", { className: "tag", textContent: tag }) : null,
    el("b", { textContent: name }),
    text,
  );

function buildDiary() {
  const id = pet.id;
  const nodes = [];

  nodes.push(el("h3", { textContent: "眠っているときの呼吸（1分あたり）" }));
  const breaths = diary.breaths(id);
  if (breaths.series.length) nodes.push(breathChart(breaths), el("p", { className: "lead", textContent: breaths.text }));
  else
    nodes.push(
      el("p", {
        className: "lead",
        textContent: "まだ記録がありません。眠っているときに数えると、ここに回数の移り変わりが出ます。",
      }),
    );
  nodes.push(
    button("呼吸を数える", "ghost wide", () => {
      $("diary").close();
      openSheet("breath");
    }),
  );

  nodes.push(el("h3", { textContent: "返し方と、そのあとの様子" }));
  const counts = tally(diary.list(id));
  const tried = [...REPLIES[id], WAIT].filter((reply) => counts[reply.id]);
  if (tried.length)
    nodes.push(
      el(
        "ul",
        { className: "rows" },
        ...tried.map((reply) => {
          const c = counts[reply.id];
          const known = reply.id !== "wait" && compare(counts, reply.id).known;
          return row(
            reply.label,
            el("small", {
              textContent:
                reply.id === "wait" || known
                  ? `${c.tried}回のうち、こちらへの反応 ${c.toward}回・離れた ${c.away}回・変化なし ${c.none}回`
                  : compare(counts, reply.id).text,
            }),
            `${c.tried}回`,
          );
        }),
      ),
      el("p", {
        className: "lead",
        textContent: `返し方がこの子に合うかどうかは、「なにもせず見守る」回と比べて、それぞれ${ENOUGH}回たってから伝えます。`,
      }),
    );
  else
    nodes.push(
      el("p", { className: "lead", textContent: "まだ記録がありません。「返す」から試すと、ここに残ります。" }),
    );

  nodes.push(el("h3", { textContent: "読み取り（直近7日）" }));
  const days = diary.days(id, 7);
  if (days.length)
    nodes.push(
      el(
        "ul",
        { className: "rows" },
        ...days.map((day) =>
          row(
            dayName(day.day),
            el("small", {
              textContent: Object.entries(day.counts)
                .sort((a, b) => b[1] - a[1])
                .map(([state, n]) => `${pet.book.STATES[state]?.label || state} ${n}回`)
                .join("・"),
            }),
          ),
        ),
      ),
    );
  else nodes.push(el("p", { className: "lead", textContent: "まだ記録がありません。" }));

  nodes.push(el("h3", { textContent: "この子について覚えたこと" }));
  const { usual, tuning } = mind(id);
  const learned = (pet.usual || []).map(({ name, label, text }) => {
    const value = usual.value(name);
    const days = usual.days(name);
    return row(
      label,
      el("small", {
        textContent:
          value !== null
            ? text(value)
            : `まだ分かりません（あと${Usual.DAYS - days}日ぶん。その日にじゅうぶん読めた日だけ数えます）`,
      }),
    );
  });
  const { agreed, corrected } = tuning.data;
  learned.push(
    row(
      "答え合わせ",
      el("small", {
        textContent:
          agreed + corrected
            ? `合っていた ${agreed}回・直した ${corrected}回。サインの重みを、この子に合わせています。`
            : "まだありません。読み取りに「合っている／ちがう」と答えると、この子に合わせていきます。",
      }),
    ),
  );
  nodes.push(
    el("ul", { className: "rows" }, ...learned),
    el("p", {
      className: "lead",
      textContent: "この端末では、ねこ1匹・いぬ1匹ぶんとして覚えます。",
    }),
    twice("覚えたことを消す", "ghost wide", () => {
      usual.clear();
      tuning.clear();
      buildDiary();
    }),
  );

  nodes.push(
    el("h3", { textContent: "きろくを消す" }),
    el("p", {
      className: "lead",
      textContent: "ねこ・いぬの両方について、きろくと覚えたことを、この端末からすべて消します。",
    }),
    twice("すべて消す", "danger wide", () => {
      diary.clear();
      for (const kind of Object.keys(PETS)) {
        mind(kind).usual.clear();
        mind(kind).tuning.clear();
      }
      buildDiary();
    }),
  );
  $("diary-body").replaceChildren(...nodes);
}

// ---- sheet: what is working ----
let healthTimer = 0;
function buildHealth() {
  const h = session.health();
  if (!h) return;
  const ms = (value) => (Number.isFinite(value) ? `・1回 約${Math.round(value)}ミリ秒` : "");
  const how = (net) => (net.how === "webgpu" ? "GPUで処理" : "CPUで処理");
  const item = (state, name, text) => {
    const node = el("li", {}, el("b", { textContent: name }), text);
    node.dataset.state = state;
    return node;
  };
  const coming = `準備中です（${Math.round(netsLoaded * 100)}%）`;
  $("health-body").replaceChildren(
    h.camera
      ? item("on", "動物を探す", `動いています${ms(h.look)}`)
      : item("off", "動物を探す", "使えません。声と「サイン」だけで読みます。"),
    h.body.on
      ? item("on", "体の姿勢", `動いています（${how(h.body)}${ms(h.body.ms)}）`)
      : nets === "loading" && h.camera
        ? item("wait", "体の姿勢", coming)
        : item("off", "体の姿勢", "使えません。姿勢は「サイン」から選んでください。"),
    h.face.on
      ? item("on", "顔（耳・目・口）", `動いています（${how(h.face)}${ms(h.face.ms)}）`)
      : (nets === "loading" || nets === "body") && h.camera
        ? item("wait", "顔（耳・目・口）", nets === "body" ? "もうすぐ使えます" : coming)
        : item("off", "顔（耳・目・口）", "使えません。耳や目は「サイン」から選んでください。"),
    h.sound
      ? item("on", "声", "動いています")
      : item("off", "声", "使えません。マイクの許可を確かめてください。"),
    store.lasting
      ? item("on", "きろくの保存", "この端末に残せます")
      : item("off", "きろくの保存", "この訪問のあいだだけ覚えています（プライベートブラウズなど）"),
    offline
      ? item("on", "通信なしでの起動", "準備できています")
      : item("wait", "通信なしでの起動", "次に開いたときから使えます"),
  );
  say(
    "health-note",
    h.look > 400 || h.body.ms > 700
      ? "読み取りに時間がかかっています。ほかのアプリやタブを閉じると、速くなることがあります。"
      : cats === 1
        ? ""
        : "動物が見つからないときは、少し離れて、明るい場所で体全体を映してください。",
  );
}
/** Copies the diagnostics; where that is not possible, shows them in `shown` to be copied by hand. */
async function copyDiagnostics(node, shown) {
  try {
    await navigator.clipboard.writeText(diagnostics());
    node.textContent = "コピーしました";
  } catch {
    $(shown).textContent = diagnostics();
  }
}

// ---- wiring ----
function openSheet(id) {
  const dialog = $(id);
  if (!dialog.open) dialog.showModal();
}
for (const dialog of document.querySelectorAll("dialog")) {
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog || e.target.closest("[data-close]")) dialog.close();
  });
}
$("breath").addEventListener("close", stopBreath);
$("health").addEventListener("close", () => {
  clearInterval(healthTimer);
  $("health-detail").textContent = "";
  $("copy-health").textContent = "診断情報をコピー";
});
$("help").onclick = () => openSheet("guide");
$("open-signs").onclick = () => {
  syncSigns();
  openSheet("signs");
};
$("open-why").onclick = $("alert").onclick = () => {
  buildWhy();
  openSheet("why");
};
$("open-reply").onclick = () => {
  buildReplies();
  openSheet("reply");
};
$("open-breath").onclick = () => openSheet("breath");
$("open-diary").onclick = $("home-diary").onclick = () => {
  buildDiary();
  openSheet("diary");
};
$("open-health").onclick = () => {
  buildHealth();
  clearInterval(healthTimer);
  healthTimer = setInterval(buildHealth, 1000);
  openSheet("health");
};
$("copy-health").onclick = () => copyDiagnostics($("copy-health"), "health-detail");
$("clear-signs").onclick = () => {
  board.clear("pick");
  syncSigns();
  updatePicked();
};

function start(source) {
  if (session.running) return;
  voice = new pet.Voice(usual.value("pitch") || 0);
  body = new BodyTrack();
  face = new pet.face.Track({ ear: usual.value("ear"), eye: usual.value("eye") });
  posture = new PostureTrack(pet.posture.model, pet.posture.names);
  board.clear();
  cats = 0;
  size = seenSince = look = seenFace = null;
  nets = "loading";
  netsLoaded = 0;
  lastCall = lastSeen = -1e9;
  heard = { call: null, warn: null, speech: -1e9 };
  recent = [];
  shown = null;
  waiting = { key: "", count: 0 };
  quietUntil = 0;
  skip.clear();
  judged.clear();
  logged = { state: null, t: -1e9 };
  setTurn(null);
  $("error").textContent = $("detail").textContent = "";
  $("copy").hidden = true;
  $("home").hidden = true;
  $("live").hidden = false;
  for (const name of ["voice", "body"]) sense(name, "wait");
  sense("face", "off", "顔");
  updatePicked();
  tick();
  ticker = setInterval(tick, 400);
  session.start(source, pet);
}
$("start").onclick = () =>
  start(
    params.get("src")
      ? { type: "file", url: params.get("src"), loop: params.has("loop") }
      : { type: "camera" },
  );
$("file").onchange = () => {
  const file = $("file").files[0];
  $("file").value = "";
  if (file) start({ type: "file", file, loop: true });
};
$("end").onclick = () => session.stop();
$("notice").onclick = () => {
  if ($("notice").dataset.kind === "audio-paused") session.resumeAudio();
};
$("copy").onclick = () => copyDiagnostics($("copy"), "detail");
document.addEventListener("visibilitychange", () => {
  if (document.hidden) session.stop();
});
addEventListener("pagehide", () => session.stop());

/** Makes `next` the animal that is read; only possible on the first screen. */
function choose(next) {
  pet = next;
  ({ usual, tuning } = mind(pet.id));
  document.documentElement.dataset.pet = pet.id;
  document.title = pet.brand;
  for (const option of document.querySelectorAll("#pets [role=radio]")) {
    const on = option.dataset.pet === pet.id;
    option.setAttribute("aria-checked", String(on));
    option.tabIndex = on ? 0 : -1;
  }
  buildSigns();
  try {
    storage.setItem("pet", pet.id);
  } catch {
    // No storage: the choice lasts for this visit.
  }
}
for (const option of document.querySelectorAll("#pets [role=radio]")) {
  option.onclick = () => choose(PETS[option.dataset.pet]);
  // Arrow keys move the choice, as in any group of radio buttons.
  option.onkeydown = (e) => {
    if (!/^Arrow/.test(e.key)) return;
    e.preventDefault();
    const other = PETS[pet.id === "cat" ? "dog" : "cat"];
    choose(other);
    document.querySelector(`#pets [data-pet="${other.id}"]`).focus();
  };
}
choose(pet);

// The app's own files are kept by a service worker, so that it opens without
// a network once it has been opened before (the large files: assets.js).
if ("serviceWorker" in navigator && isSecureContext && !params.has("nosw")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
  navigator.serviceWorker.ready.then(() => (offline = true)).catch(() => {});
}
