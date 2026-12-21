import { interpret } from "./judge.js";
const $ = (id) => document.getElementById(id);
const video = $("camera");
let session = null;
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
function stop(reason = "") {
  const s = session;
  session = null;
  if (s) {
    clearInterval(s.timer);
    clearTimeout(s.fade);
    clearTimeout(s.timeout);
    s.workers.forEach((w) => w.terminate());
    s.stream?.getTracks().forEach((t) => t.stop());
    s.mic?.port.close();
    s.ctx?.close().catch(() => {});
    s.buffer.fill(0);
    s.frames.length = 0;
  }
  video.srcObject = null;
  clearText();
  $("level").value = 0;
  $("live").hidden = true;
  $("home").hidden = false;
  $("error").textContent = reason;
}
$("end").onclick = () => stop();
document.addEventListener("visibilitychange", () => {
  if (document.hidden && session) stop();
});
window.addEventListener("pagehide", () => stop());
$("reason").onclick = () => {
  $("panel").hidden = !$("panel").hidden;
  $("caption").hidden = true;
  $("reason").textContent = $("panel").hidden ? "どうして？" : "閉じる";
};
function fail(s, e) {
  if (session !== s) return;
  console.error(e);
  stop(
    {
      NotAllowedError: "カメラとマイクを許可してから、もう一度お試しください。",
      NotFoundError: "カメラとマイクを確認してください。",
      NotReadableError:
        "ほかのアプリでカメラやマイクを使用していないか確認してください。",
    }[e.name] ||
      "解析を開始できませんでした。通信環境を確認し、SafariまたはChromeで開いてください。",
  );
}
function init(s, kind, receive) {
  const worker = new Worker("detect.js");
  s.workers.push(worker);
  worker.onerror = (e) => fail(s, e);
  return new Promise((resolve) => {
    worker.onmessage = ({ data }) => {
      if (session !== s) return;
      if (data.error) fail(s, Error(data.error));
      else if (data.ready) resolve(worker);
      else receive(data);
    };
    worker.postMessage({ init: kind });
  });
}
function observe(s, d) {
  s.busy = false;
  if (performance.now() - d.t > 1000) return;
  s.frames = s.frames.filter((f) => f.t > d.t - 1200);
  s.frames.push(d);
  if (d.boxes.length !== 1) {
    clearText();
    s.last = -Infinity;
    s.callActive = false;
    message(d.boxes.length ? "1匹だけ映してください" : "猫を探しています");
  } else {
    message("猫を見つけました", true);
    $("caption").classList.toggle("high", d.boxes[0].originY > s.height * 0.48);
  }
}
function listen(s, { scores, t }) {
  s.processing = false;
  const strength = Math.max(scores.Meow || 0, scores.Caterwaul || 0);
  if (strength < 0.04) {
    if (++s.quiet >= 2) s.callActive = false;
  } else s.quiet = 0;
  if (
    s.callActive ||
    performance.now() - t > 900 ||
    t - s.last < 1650 ||
    !$("panel").hidden
  )
    return;
  const result = interpret(scores, s.frames, t, t - s.last < 6500);
  if (!result) return;
  s.callActive = true;
  s.last = t;
  $("words").textContent = result.words;
  $("why").textContent = result.words + "　" + result.reason;
  $("caption").hidden = false;
  $("reason").disabled = false;
  clearTimeout(s.fade);
  s.fade = setTimeout(() => {
    $("caption").hidden = true;
  }, 3000);
}
async function start() {
  if (session) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode)
    return stop("HTTPS接続のSafariまたはChromeから開いてください。");
  const s = (session = {
    workers: [],
    frames: [],
    quiet: 0,
    last: -Infinity,
    buffer: new Float32Array(16000),
  });
  $("error").textContent = "";
  $("home").hidden = true;
  $("live").hidden = false;
  message("カメラを準備中…");
  try {
    const ctx = (s.ctx = new AudioContext());
    const resume = ctx.resume().catch((e) => fail(s, e));
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 960 },
        height: { ideal: 720 },
      },
      audio: {
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    if (session !== s) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    s.stream = stream;
    const interrupted = () => {
      if (session === s) stop("カメラまたはマイクが中断されました。");
    };
    stream.getTracks().forEach((t) => {
      t.onended = interrupted;
      t.onmute = () =>
        setTimeout(() => {
          if (t.muted) interrupted();
        }, 500);
    });
    video.srcObject = stream;
    message("解析モデルを準備中…");
    s.timeout = setTimeout(() => fail(s, Error("timeout")), 120000);
    const [vision, audio] = await Promise.all([
      init(s, "vision", (d) => observe(s, d)),
      init(s, "audio", (d) => listen(s, d)),
      ctx.audioWorklet.addModule("listen.js"),
      video.play(),
      resume,
    ]);
    if (session !== s) return;
    clearTimeout(s.timeout);
    ctx.onstatechange = () => {
      if (ctx.state === "interrupted" || ctx.state === "suspended")
        interrupted();
    };
    message("猫を探しています");
    const mic = (s.mic = new AudioWorkletNode(ctx, "mic"));
    const source = ctx.createMediaStreamSource(stream);
    source.connect(mic).connect(ctx.destination);
    let n = 0;
    mic.port.onmessage = ({ data: { pcm, time } }) => {
      if (session !== s || ctx.currentTime - time > 0.4) return;
      const buf = s.buffer;
      buf.copyWithin(0, 1600);
      let energy = 0;
      for (let i = 0; i < 1600; i++) {
        const x = pcm[Math.floor((i * pcm.length) / 1600)];
        buf[14400 + i] = x;
        energy += x * x;
      }
      $("level").value = Math.min(1, Math.sqrt(energy / 1600) * 12);
      if (++n % 3 === 0 && !s.processing) {
        s.processing = true;
        audio.postMessage({ samples: buf.subarray(640), t: performance.now() });
      }
    };
    s.timer = setInterval(async () => {
      if (s.busy || video.readyState < 2) return;
      s.busy = true;
      try {
        const t = performance.now();
        // Use the same centered crop as the visible camera preview.
        const vw = video.videoWidth,
          vh = video.videoHeight;
        const ratio = video.clientWidth / video.clientHeight;
        const w = Math.round(Math.min(vw, vh * ratio)),
          h = Math.round(Math.min(vh, vw / ratio));
        if (!w || !h) {
          s.busy = false;
          return;
        }
        const frame = await createImageBitmap(
          video,
          Math.floor((vw - w) / 2),
          Math.floor((vh - h) / 2),
          w,
          h,
        );
        if (session !== s) {
          frame.close();
          return;
        }
        s.height = frame.height;
        vision.postMessage({ frame, t }, [frame]);
      } catch (e) {
        fail(s, e);
      }
    }, 240);
  } catch (e) {
    fail(s, e);
  }
}
$("start").onclick = start;
