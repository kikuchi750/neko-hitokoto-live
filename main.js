// The screen: collects the signs from voice, face, body and the person
// watching, and shows what they point to.
import { BodyTrack } from "./body.js";
import { SignBoard } from "./board.js";
import { FaceTrack } from "./expression.js";
import { PARTS, SIGNS, read, voiceSigns } from "./read.js";
import { Session, diagnostics } from "./session.js";
import { VoiceAnalyzer } from "./voice.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== ""));
  return node;
};

const PICK_LIFE = 120000;
const BREATH_LIFE = 600000;
const VOICE_LIFE = { meow: 9000, purr: 13000, hiss: 10000, growl: 10000, yowl: 10000 };

const board = new SignBoard();
let voice, body, face; // observers, renewed on every start
let cats = 0;
let lastCall = -1e9; // last time the cat was heard calling
let shown = null; // the reading on screen
let waiting = { key: "", count: 0 };
let ticker = 0;

// ---- what the app senses, shown as three small lights ----
function sense(name, state, label) {
  const node = $("sense-" + name);
  node.dataset.state = state;
  if (label) node.textContent = label;
}
function status(text) {
  $("status").textContent = text;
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

function describeCall(event) {
  if (event.hz === null) return "";
  const words = [`${event.duration.toFixed(1)}秒`, `約${Math.round(event.hz / 10) * 10}Hz`];
  if (event.versusUsual !== null && Math.abs(event.versusUsual) >= 2)
    words.push(event.versusUsual > 0 ? "いつもより高い" : "いつもより低い");
  return words.join("・");
}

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
    for (const event of voice.score(scores, t)) {
      const sign = { confidence: event.confidence ?? 1 };
      if (event.kind === "meow") {
        lastCall = now;
        board.replace(
          "meow",
          voiceSigns(event).map((id) => ({ ...sign, id, detail: describeCall(event) })),
          now,
          VOICE_LIFE.meow,
        );
      } else {
        if (event.kind !== "purr") lastCall = now;
        board.put("voice", { ...sign, id: event.kind }, now, VOICE_LIFE[event.kind]);
      }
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
    const seen = body.add(objects, t);
    cats = seen.cats;
    board.replace("body", seen.signs, performance.now(), 1500);
    sense("body", cats === 1 ? "on" : "wait");
    status(cats === 1 ? "" : cats ? "1匹だけ映してください" : "猫を探しています");
    if (cats !== 1) drawMarks(null);
  },
  faceState(state, fraction) {
    if (state === "loading")
      sense("face", "wait", `顔 ${Math.round((fraction || 0) * 100)}%`);
    else sense("face", state === "ready" ? "wait" : "off", "顔");
  },
  face({ t, points, measure, view }) {
    const now = performance.now();
    const signs = face.add(measure, t);
    for (const sign of signs)
      if (sign.id === "mouth-open")
        // Open for a while and not calling: worth a look at the breathing.
        sign.long = t - sign.since >= 5000 && now - lastCall > 4000;
    board.replace("face", signs, now, 3000);
    const trusted = !!measure?.trusted;
    sense("face", trusted ? "on" : "wait", "顔");
    drawMarks(trusted ? points : null, view);
  },
  ended(code, error) {
    clearInterval(ticker);
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    board.clear();
    shown = null;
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

// ---- landmarks drawn over the picture, so the person sees what is read ----
const SHOWN_POINTS = [22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 4, 5, 38, 3, 8, 9, 39, 1, 17, 0, 46, 47];
function drawMarks(points, view) {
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
  if (!points || !view) return;
  g.fillStyle = getComputedStyle(canvas).getPropertyValue("--primary");
  for (const i of SHOWN_POINTS) {
    const x = ((points[i].x - view.x) / view.w) * width;
    const y = ((points[i].y - view.y) / view.h) * height;
    g.beginPath();
    g.arc(x, y, 2.5 * scale, 0, 7);
    g.fill();
  }
}

// ---- the reading ----
const BANDS = { strong: "サインがそろっています", maybe: "かもしれない", none: "" };

function hintFor(reading, signs) {
  const asleep =
    signs.some((x) => x.id === "still") && signs.some((x) => x.id === "eyes-closed");
  if (asleep && !signs.some((x) => SIGNS[x.id].part === "breath"))
    return "眠っているようです。「呼吸」で1分あたりの回数を数えてみませんか。";
  if (reading.band === "none")
    return signs.length
      ? "手がかりがまだ足りません。耳・しっぽ・姿勢を見てみましょう。"
      : "猫の顔を正面から映すか、「サインを選ぶ」で見えたサインを教えてください。";
  if (reading.voiceOnly)
    return "声だけの手がかりです。耳やしっぽも合わせて見てください。";
  if (reading.band === "maybe" && reading.missing.length)
    return `${reading.missing.map((part) => PARTS[part]).join("・")}が分かると、もっと確かになります。`;
  return "";
}

function show(reading, signs) {
  shown = { reading, signs };
  $("reading").dataset.band = reading.band;
  $("band").textContent = BANDS[reading.band];
  $("state").textContent = reading.label || "まだ読み取れません";
  $("words").textContent = reading.line ? `「${reading.line}」` : "";
  $("caution").hidden = !reading.caution;
  $("caution").textContent = reading.caution
    ? `ただし「${reading.caution.label}」のサインもあります`
    : "";
  // Without a reading, the signs that were seen are still shown.
  const listed = reading.state ? reading.evidence : reading.other;
  $("chips").replaceChildren(
    ...listed.slice(0, 5).map((e) => {
      const chip = el("li", {}, el("b", { textContent: PARTS[e.part] }), e.label);
      chip.dataset.source = e.source;
      return chip;
    }),
  );
  $("hint").textContent = hintFor(reading, signs);
  const alert = reading.alerts[0];
  $("alert").hidden = !alert;
  if (alert) {
    $("alert").dataset.level = alert.level;
    $("alert").textContent = `${alert.title}（くわしく）`;
  }
}

function tick() {
  updatePicked();
  const signs = board.active(performance.now());
  const reading = read(signs);
  const key = [reading.state, reading.band, reading.alerts.map((a) => a.id)].join();
  const current = shown
    ? [shown.reading.state, shown.reading.band, shown.reading.alerts.map((a) => a.id)].join()
    : null;
  // A reading has to hold for two looks before it replaces the one on
  // screen, so the words do not flicker.
  if (key === current) return show(reading, signs);
  waiting = key === waiting.key ? { key, count: waiting.count + 1 } : { key, count: 1 };
  if (waiting.count >= 2 || current === null) show(reading, signs);
}

// ---- sheet: signs picked by the person ----
const PICK_ORDER = ["tail", "posture", "action", "ears", "eyes", "mouth", "voice", "scene"];
function buildSigns() {
  const groups = $("sign-groups");
  for (const part of PICK_ORDER) {
    const list = el("div", { className: "picks" });
    for (const [id, sign] of Object.entries(SIGNS)) {
      if (sign.part !== part || !sign.pick) continue;
      const button = el(
        "button",
        { className: "pick", type: "button" },
        el("span", { textContent: sign.label }),
        el("span", { className: "grade", textContent: `根拠 ${sign.strength}` }),
        sign.note ? el("small", { textContent: sign.note }) : null,
      );
      button.dataset.sign = id;
      if (sign.alert) button.dataset.urgent = "";
      button.setAttribute("aria-pressed", "false");
      button.onclick = () => {
        const now = performance.now();
        const on = button.getAttribute("aria-pressed") !== "true";
        if (on) board.put("pick", { id, confidence: 1 }, now, PICK_LIFE);
        else board.remove("pick", id);
        button.setAttribute("aria-pressed", String(on));
        updatePicked();
      };
      list.append(button);
    }
    groups.append(el("h3", { textContent: PARTS[part] }), list);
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
  $("picked").textContent = count;
}
function syncSigns() {
  const picked = new Set(pickedIds());
  for (const button of document.querySelectorAll(".pick"))
    button.setAttribute("aria-pressed", String(picked.has(button.dataset.sign)));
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
  const { reading } = shown || { reading: read([]) };
  const verdict = el(
    "div",
    { className: "verdict" },
    el("small", { textContent: "いまの読み取り" }),
    el("strong", {
      textContent: reading.state
        ? `${reading.label}（${BANDS[reading.band]}）`
        : "まだ読み取れません",
    }),
    reading.line ? `「${reading.line}」` : "サインが2つ以上そろうと、読み取りが確かになります。",
  );
  const nodes = [verdict];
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
        textContent: `${reading.missing.map((part) => PARTS[part]).join("・")}。しっぽと姿勢は「サインを選ぶ」で教えてください。耳と目は、顔を正面から映すと自動で読みます。`,
      }),
    );
  if (reading.advice.length)
    nodes.push(
      el("h3", { textContent: "どう返すとよいか" }),
      el("ul", {}, ...reading.advice.map((text) => el("li", { textContent: text }))),
    );
  nodes.push(
    el("h3", { textContent: "読み取りの限界" }),
    el(
      "ul",
      {},
      ...[
        "研究で「その場面とよく一緒に見られた」サインからの推測です。猫の気持ちそのものを測ってはいません。",
        "サインが見えないことは、痛みや不調がない証拠にはなりません。",
        "診断ではありません。心配なときは動物病院に相談してください。",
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
  result.replaceChildren(
    el("b", { textContent: `1分あたり約${rate}回` }),
    el("br"),
    fast
      ? "30回以上です。ぐっすり眠っているときにもう一度数えてください。何度数えても30回以上なら、早めに動物病院で相談を。"
      : "眠っているときなら、正常の範囲（30回未満）です。",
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
$("help").onclick = () => openSheet("guide");
$("open-signs").onclick = () => {
  syncSigns();
  openSheet("signs");
};
$("open-why").onclick = $("alert").onclick = () => {
  buildWhy();
  openSheet("why");
};
$("open-breath").onclick = () => openSheet("breath");
$("clear-signs").onclick = () => {
  board.clear("pick");
  syncSigns();
  updatePicked();
};

function start(source) {
  if (session.running) return;
  voice = new VoiceAnalyzer();
  body = new BodyTrack();
  face = new FaceTrack();
  board.clear();
  cats = 0;
  lastCall = -1e9;
  shown = null;
  waiting = { key: "", count: 0 };
  $("error").textContent = $("detail").textContent = "";
  $("copy").hidden = true;
  $("home").hidden = true;
  $("live").hidden = false;
  for (const name of ["voice", "body"]) sense(name, "wait");
  sense("face", "off", "顔");
  updatePicked();
  tick();
  ticker = setInterval(tick, 400);
  session.start(source);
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
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(diagnostics());
    $("copy").textContent = "コピーしました";
  } catch {
    $("detail").textContent = diagnostics();
  }
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) session.stop();
});
addEventListener("pagehide", () => session.stop());
buildSigns();
