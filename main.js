import { interpret } from "./judge.js";
import { Session, diagnostics } from "./session.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
let frames = [];
let last = -Infinity;
let callActive = false;
let quiet = 0;
let fade = 0;

$("help").onclick = () => $("guide").showModal();
$("close").onclick = () => $("guide").close();

function message(text, ok = false) {
  $("status").textContent = text;
  $("status").classList.toggle("ok", ok);
}
function clearText() {
  $("caption").hidden = $("panel").hidden = true;
  $("words").textContent = $("why").textContent = "";
  $("reason").disabled = true;
  $("reason").textContent = "どうして？";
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
  "no-audio": "音の解析を使えないため、字幕は出ません",
  "no-vision": "映像の解析を使えないため、字幕は出ません",
};

const session = new Session($("camera"), {
  status: (text) => message(text || "猫を探しています"),
  progress(fraction) {
    $("loading").hidden = fraction === null;
    if (fraction !== null) {
      $("loading").value = fraction;
      message(`読み取りの準備中… ${Math.round(fraction * 100)}%`);
    }
  },
  level: (v) => ($("level").value = v),
  block() {},
  notice(kind) {
    $("notice").hidden = !kind;
    $("notice").textContent = NOTICES[kind] || "";
    $("notice").dataset.kind = kind || "";
  },
  frame({ t, objects }) {
    const boxes = objects
      .filter((o) => o.name === "cat")
      .map((o) => ({ originX: o.x, originY: o.y, width: o.w, height: o.h }));
    frames = frames.filter((f) => f.t > t - 1200);
    frames.push({ t, boxes });
    if (boxes.length !== 1) {
      clearText();
      last = -Infinity;
      callActive = false;
      message(boxes.length ? "1匹だけ映してください" : "猫を探しています");
    } else {
      message("猫を見つけました", true);
      $("caption").classList.toggle("high", boxes[0].originY > 0.48);
    }
  },
  scores({ scores, t }) {
    const strength = Math.max(scores.Meow || 0, scores.Caterwaul || 0);
    if (strength < 0.04) {
      if (++quiet >= 2) callActive = false;
    } else quiet = 0;
    if (
      callActive ||
      performance.now() - t > 900 ||
      t - last < 1650 ||
      !$("panel").hidden
    )
      return;
    const result = interpret(scores, frames, t, t - last < 6500);
    if (!result) return;
    callActive = true;
    last = t;
    $("words").textContent = result.words;
    $("why").textContent = result.words + "　" + result.reason;
    $("caption").hidden = false;
    $("reason").disabled = false;
    clearTimeout(fade);
    fade = setTimeout(() => ($("caption").hidden = true), 3000);
  },
  ended(code, error) {
    clearTimeout(fade);
    clearText();
    frames = [];
    $("level").value = 0;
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

function start(source) {
  if (session.running) return;
  last = -Infinity;
  callActive = false;
  quiet = 0;
  $("error").textContent = $("detail").textContent = "";
  $("copy").hidden = true;
  $("home").hidden = true;
  $("live").hidden = false;
  session.start(source);
}
$("start").onclick = () =>
  start(
    params.get("src")
      ? { type: "file", url: params.get("src") }
      : { type: "camera" },
  );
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
$("reason").onclick = () => {
  $("panel").hidden = !$("panel").hidden;
  $("caption").hidden = true;
  $("reason").textContent = $("panel").hidden ? "どうして？" : "閉じる";
};
