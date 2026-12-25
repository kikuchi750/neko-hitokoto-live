// One live session: camera or video file, microphone, and the on-device
// models. It reports what it sees and hears through the handlers; it does not
// decide what any of it means.
import { animals } from "./body.js";
import { fastSimdSupported, loadAssets, simdSupported } from "./assets.js";
import { Reader, faceEvery, faceFromJoints, faceTurn } from "./reader.js";

const BASE = new URL("./", import.meta.url).href;

// ---- diagnostics: a short log the user can copy when something fails ----
const log = [];
export function note(stage, detail = "") {
  const text = detail?.stack || detail?.message || String(detail ?? "");
  log.push(`${Math.round(performance.now())}ms ${stage} ${text}`.slice(0, 320));
  if (log.length > 60) log.shift();
}
export function diagnostics() {
  return [
    `ひとこと 診断情報（${document.documentElement.dataset.pet || ""}）`,
    navigator.userAgent,
    `画面 ${innerWidth}x${innerHeight} / 安全な接続 ${isSecureContext} / SIMD ${simdSupported()}`,
    ...log,
  ].join("\n");
}
addEventListener("error", (e) => note("window-error", e.message));
addEventListener("unhandledrejection", (e) => note("rejection", e.reason));

// Objects the detector reports. Everything except the animal being read is
// context only.
const WATCH = [
  "cat",
  "dog",
  "bird",
  "person",
  "bowl",
  "tv",
  "laptop",
  "cell phone",
];
// ---- the graphics chip, used for the body and face networks when it works ----
// They are many times faster there, but on some phones that path is
// unproven. A session that used it and never ended properly probably died
// there, so the next sessions use the processor instead.
const GPU_KEY = "neko-gpu";
function gpuState() {
  try {
    return JSON.parse(localStorage.getItem(GPU_KEY)) || {};
  } catch {
    return {};
  }
}
function saveGpuState(state) {
  try {
    localStorage.setItem(GPU_KEY, JSON.stringify(state));
  } catch {
    // No storage (private browsing): nothing to remember.
  }
}
function gpuAllowed() {
  if (new URLSearchParams(location.search).get("gpu") === "0") return false;
  const state = gpuState();
  if (state.open) {
    note("gpu", "last session did not end properly: using the processor");
    saveGpuState({ avoidUntil: Date.now() + 7 * 864e5 });
    return false;
  }
  return !(state.avoidUntil > Date.now());
}

const RATE = 16000;
const BLOCK = 1600; // 100 ms
const WINDOW = 15600; // YAMNet input, 0.975 s

class StartError extends Error {
  constructor(code, cause) {
    super(code);
    this.code = code;
    this.cause = cause;
  }
}

/** The part of the video the user can see (the preview is centre-cropped). */
function visibleRect(v) {
  const vw = v.videoWidth;
  const vh = v.videoHeight;
  if (!vw || !vh) return null;
  const ratio = v.clientWidth / v.clientHeight || vw / vh;
  const w = Math.round(Math.min(vw, vh * ratio));
  const h = Math.round(Math.min(vh, vw / ratio));
  return { x: (vw - w) / 2, y: (vh - h) / 2, w, h };
}

export class Session {
  /**
   * handlers: status(text), progress(fraction or null), frame({t, objects, ms}),
   * scores({scores, t}), block(pcm, t), level(0..1), notice(kind or null),
   * bodyState("loading" | "body" | "ready" | "body-only" | "off", fraction):
   *   the networks that read the body and the face ("body": the face one is
   *   still being prepared; "body-only": it failed, the body is still read),
   * body({t, view, box, joints, points, measure}): one look at the animal,
   * ended(code, error)
   */
  constructor(video, handlers) {
    this.video = video;
    this.h = handlers;
    this.run = null; // Everything one session owns; replaced on every start.
    this.canvas = document.createElement("canvas");
    this.g = this.canvas.getContext("2d");
  }
  get running() {
    return this.run !== null;
  }
  get audioOk() {
    return !!this.run?.audioOk;
  }
  get visionOk() {
    return !!this.run?.visionOk;
  }

  /**
   * pet: how the face of the animal being read is measured
   *   { face: { points (model path), count (landmarks), fit, measure } }
   */
  async start(source, pet) {
    if (this.run) return;
    const r = (this.run = {
      source,
      pet,
      abort: new AbortController(),
      ring: new Float32Array(RATE * 3),
      blocks: 0,
      lastBlock: 0,
      speed: {}, // ms of the last look, body reading and face reading
    });
    const live = () => this.run === r;
    note("start", source.type);
    try {
      // Browsers only allow audio processing to begin from inside the tap.
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        r.ctx = new AC();
        r.ctx.resume().catch(() => {});
        note("audio-context", `${r.ctx.state} ${r.ctx.sampleRate}Hz`);
      } catch (e) {
        note("audio-context-failed", e);
      }

      this.h.status("カメラを準備中…");
      if (source.type === "camera") await this.openCamera(r);
      else await this.openFile(r);
      if (!live()) return this.release(r);
      r.ctx?.resume().catch(() => {});

      this.h.status("読み取りの準備中…");
      this.h.progress(0);
      const suffix = simdSupported() ? "" : "_nosimd";
      const paths = {
        visionWasm: `lib/vision_wasm${suffix}_internal.wasm`,
        audioWasm: `lib/audio_wasm${suffix}_internal.wasm`,
        visionModel: "models/cat.tflite",
        audioModel: "models/sound.tflite",
      };
      let files;
      try {
        files = await loadAssets(
          Object.values(paths),
          (f) => live() && this.h.progress(f),
          r.abort.signal,
        );
      } catch (e) {
        throw new StartError("download", e);
      }
      if (!live()) return this.release(r);
      note("assets", "loaded");
      this.h.progress(null);
      this.h.status("もうすぐ始まります…");

      const [vision, audio] = await Promise.allSettled([
        this.initVision(r, files, paths, suffix),
        this.initAudio(r, files, paths, suffix),
      ]);
      if (!live()) return this.release(r);
      r.visionOk = vision.status === "fulfilled";
      r.audioOk = audio.status === "fulfilled";
      note("vision", r.visionOk ? "ready" : vision.reason);
      note("audio", r.audioOk ? "ready" : audio.reason);
      if (!r.visionOk && !r.audioOk)
        throw new StartError("models", vision.reason);

      if (r.audioOk) {
        try {
          if (source.type === "camera") await this.openMicrophone(r);
          else this.startFileAudio(r);
        } catch (e) {
          r.audioOk = false;
          note("microphone-failed", e);
        }
        if (!live()) return this.release(r);
      }
      if (!r.audioOk) this.h.notice("no-audio");
      else if (!r.visionOk) this.h.notice("no-vision");

      if (source.type !== "camera") {
        this.video.onended = () => this.run === r && this.stop("finished");
        await this.video.play();
        if (!live()) return this.release(r);
      }
      r.lastBlock = performance.now();
      r.watchdog = setInterval(() => this.checkAudio(r), 1000);
      if (r.visionOk) this.scheduleLook(r, 0);
      navigator.wakeLock
        ?.request("screen")
        .then((lock) => (live() ? (r.lock = lock) : lock.release()))
        .catch(() => {});
      note("live", `vision ${r.visionOk} audio ${r.audioOk}`);
      this.h.status("");
      if (r.visionOk && source.face !== false) this.startBody(r);
    } catch (e) {
      if (!live()) return this.release(r);
      const code =
        e instanceof StartError
          ? e.code
          : source.type === "camera"
            ? "camera"
            : "file";
      const cause = e instanceof StartError ? e.cause : e;
      note("failed", `${code}: ${cause?.name || ""} ${cause?.message || cause}`);
      this.stop(code, cause);
    }
  }

  async openCamera(r) {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new StartError("unsupported", new Error("getUserMedia missing"));
    const video = {
      facingMode: { ideal: "environment" },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    };
    const audio = {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    };
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video, audio });
    } catch (e) {
      note("camera+mic-failed", e);
      if (e.name === "NotAllowedError" || e.name === "SecurityError") throw e;
      // No usable microphone: continue with the picture alone.
      stream = await navigator.mediaDevices.getUserMedia({ video });
    }
    r.stream = stream;
    if (this.run !== r) return;
    for (const track of stream.getTracks()) {
      note("track", `${track.kind} ${track.label}`);
      track.onended = () => this.run === r && this.stop("interrupted");
    }
    this.video.srcObject = stream;
    await this.video.play().catch((e) => note("video-play", e));
  }

  /** Loads the file but keeps it paused until the models are ready. */
  async openFile(r) {
    const { source } = r;
    const v = this.video;
    r.fileUrl = source.file ? URL.createObjectURL(source.file) : source.url;
    await new Promise((resolve, reject) => {
      v.onloadeddata = resolve;
      v.onerror = () => reject(v.error || new Error("video error"));
      v.loop = !!source.loop;
      v.src = r.fileUrl;
      v.load();
    }).finally(() => (v.onloadeddata = v.onerror = null));
  }

  async initVision(r, files, paths, suffix) {
    const { ObjectDetector } = await import("./lib/vision_bundle.js");
    const wasm = URL.createObjectURL(
      new Blob([files[paths.visionWasm]], { type: "application/wasm" }),
    );
    try {
      r.detector = await ObjectDetector.createFromOptions(
        {
          wasmLoaderPath: new URL(
            `lib/vision_wasm${suffix}_internal.js`,
            location.href,
          ).href,
          wasmBinaryPath: wasm,
        },
        {
          canvas: document.createElement("canvas"),
          baseOptions: {
            modelAssetBuffer: files[paths.visionModel],
            delegate: "CPU",
          },
          runningMode: "VIDEO",
          categoryAllowlist: WATCH,
          scoreThreshold: 0.3,
          maxResults: 8,
        },
      );
    } finally {
      URL.revokeObjectURL(wasm);
    }
  }

  initAudio(r, files, paths, suffix) {
    const worker = (r.worker = new Worker("hear.js"));
    const wasm = files[paths.audioWasm].buffer;
    const model = files[paths.audioModel].buffer;
    return new Promise((resolve, reject) => {
      r.abort.signal.addEventListener("abort", () => reject(new Error("stopped")));
      worker.onerror = (e) => reject(new Error(e.message || "worker error"));
      worker.onmessage = ({ data }) => {
        if (!data.ready) return reject(new Error(data.error || "no answer"));
        worker.onmessage = ({ data }) => {
          r.pending = false;
          if (data.error) return note("classify-failed", data.error);
          if (this.run === r) this.h.scores(data);
        };
        resolve();
      };
      worker.postMessage(
        {
          init: true,
          base: new URL(".", location.href).href,
          loader: `audio_wasm${suffix}_internal.js`,
          wasm,
          model,
        },
        [wasm, model],
      );
    });
  }

  async openMicrophone(r) {
    if (!r.ctx || !window.AudioWorkletNode)
      throw new Error("AudioWorklet unsupported");
    if (!r.stream.getAudioTracks().length) throw new Error("no microphone");
    await r.ctx.audioWorklet.addModule("listen.js");
    if (this.run !== r) return;
    r.mic = new AudioWorkletNode(r.ctx, "mic");
    r.mic.port.onmessage = ({ data }) => this.feed(r, data);
    r.micSource = r.ctx.createMediaStreamSource(r.stream);
    r.micSource.connect(r.mic);
    r.mic.connect(r.ctx.destination); // The node outputs silence.
    r.ctx.onstatechange = () => note("audio-state", r.ctx?.state);
  }

  /** Video file: decode its sound once and feed it in step with playback. */
  startFileAudio(r) {
    (async () => {
      const bytes = await (await fetch(r.fileUrl)).arrayBuffer();
      const Offline =
        window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const decoded = await new Offline(1, RATE, RATE).decodeAudioData(bytes);
      if (this.run !== r) return;
      const pcm = new Float32Array(decoded.length);
      for (let c = 0; c < decoded.numberOfChannels; c++) {
        const ch = decoded.getChannelData(c);
        for (let i = 0; i < pcm.length; i++)
          pcm[i] += ch[i] / decoded.numberOfChannels;
      }
      // Decoders may ignore the requested rate; read by position if so.
      const step = decoded.sampleRate / RATE;
      let fed = -1;
      r.fileTimer = setInterval(() => {
        const at = Math.floor(this.video.currentTime * RATE);
        if (fed < 0 || at < fed || at - fed > RATE) fed = at - (at % BLOCK);
        while (fed + BLOCK <= at) {
          const block = new Float32Array(BLOCK);
          for (let i = 0; i < BLOCK; i++)
            block[i] = pcm[Math.floor((fed + i) * step)] || 0;
          fed += BLOCK;
          this.feed(r, block);
        }
      }, 40);
    })().catch((e) => {
      note("file-audio-failed", e);
      if (this.run !== r) return;
      r.audioOk = false;
      this.h.notice("no-audio");
    });
  }

  feed(r, pcm) {
    if (this.run !== r) return;
    const now = (r.lastBlock = performance.now());
    r.ring.copyWithin(0, BLOCK);
    r.ring.set(pcm, r.ring.length - BLOCK);
    let energy = 0;
    for (let i = 0; i < pcm.length; i++) energy += pcm[i] * pcm[i];
    this.h.level(Math.min(1, Math.sqrt(energy / pcm.length) * 12));
    this.h.block(pcm, now);
    if (++r.blocks % 3 === 0 && !r.pending && r.worker) {
      r.pending = true;
      const samples = r.ring.slice(r.ring.length - WINDOW);
      r.worker.postMessage({ samples, t: now }, [samples.buffer]);
    }
  }

  checkAudio(r) {
    if (this.run !== r || !r.audioOk) return;
    const stalled = performance.now() - r.lastBlock > 2500;
    const paused = r.source.type !== "camera" && this.video.paused;
    this.h.notice(stalled && !paused ? "audio-paused" : null);
  }
  /** Call from a tap: restarts audio processing after an interruption. */
  resumeAudio() {
    this.run?.ctx?.resume().catch((e) => note("resume-failed", e));
  }

  scheduleLook(r, delay) {
    r.lookTimer = setTimeout(() => {
      if (this.run !== r) return;
      const took = this.look(r);
      // At most four looks a second, and never more than half of the time.
      this.scheduleLook(r, Math.max(250 - took, took));
    }, delay);
  }
  /** Runs the detector on the part of the picture the user can see. */
  look(r) {
    const v = this.video;
    const rect = visibleRect(v);
    if (!r.detector || !rect || v.readyState < 2 || document.hidden) return 0;
    const scale = Math.min(1, 448 / Math.max(rect.w, rect.h));
    const cw = Math.round(rect.w * scale);
    const ch = Math.round(rect.h * scale);
    const c = this.canvas;
    if (c.width !== cw || c.height !== ch) {
      c.width = cw;
      c.height = ch;
    }
    const t = performance.now();
    try {
      this.g.drawImage(v, rect.x, rect.y, rect.w, rect.h, 0, 0, cw, ch);
      const result = r.detector.detectForVideo(c, t);
      const objects = result.detections.map((d) => ({
        name: d.categories[0].categoryName,
        score: d.categories[0].score,
        x: d.boundingBox.originX / cw,
        y: d.boundingBox.originY / ch,
        w: d.boundingBox.width / cw,
        h: d.boundingBox.height / ch,
      }));
      const ms = performance.now() - t;
      r.speed.look = ms;
      r.lookErrors = 0;
      // The largest one, in pixels of the video, is the animal that is read.
      // A look that misses it keeps the place it was last found in; the body
      // is read there for a moment longer (readBody).
      const found = animals(objects)[0];
      if (found)
        r.subject = {
          t,
          box: {
            x: rect.x + found.x * rect.w,
            y: rect.y + found.y * rect.h,
            w: found.w * rect.w,
            h: found.h * rect.h,
          },
        };
      this.h.frame({ t, objects, ms });
      return ms;
    } catch (e) {
      r.lookErrors = (r.lookErrors || 0) + 1;
      if (r.lookErrors === 1) note("look-failed", e);
      if (r.lookErrors > 20) {
        r.visionOk = false;
        r.detector = null;
        note("vision", "disabled after repeated failures");
        this.h.notice("no-vision");
      }
      return 0;
    }
  }

  /**
   * Loads the networks that read the body and the face once the session is
   * live (a large download, and everything else works without them), then
   * keeps reading. The body is read as soon as its network is ready; the face
   * joins when its own has arrived.
   */
  async startBody(r) {
    const live = () => this.run === r;
    try {
      const name = `litert_wasm${(await fastSimdSupported()) ? "" : "_compat"}_internal`;
      const paths = {
        runtime: `lib/litert/${name}.wasm`,
        pose: "models/pose.tflite",
        points: r.pet.face.points,
      };
      this.h.bodyState("loading", 0);
      const files = await loadAssets(
        Object.values(paths),
        (f) => live() && this.h.bodyState("loading", f),
        r.abort.signal,
      );
      if (!live()) return;
      const reader = new Reader();
      await reader.start(
        BASE,
        { loader: name + ".js", wasm: files[paths.runtime], gpu: gpuAllowed() },
        r.abort.signal,
      );
      if (!live()) return reader.stop();
      r.reader = reader;
      const pose = await reader.load("pose", files[paths.pose]);
      if (!live()) return;
      this.usedGpu(r, pose);
      note("body", pose);
      this.h.bodyState("body");
      this.readBody(r);
      const points = await reader.load("points", files[paths.points]);
      if (!live()) return;
      this.usedGpu(r, points);
      note("face", points);
      this.h.bodyState("ready");
    } catch (e) {
      if (!live()) return;
      note("body-failed", e);
      // The body may already be read; only the part that failed is lost.
      if (!r.reader?.has("pose")) {
        r.reader?.stop();
        r.reader = null;
        this.h.bodyState("off");
      } else this.h.bodyState("body-only");
    }
  }
  /** Remembers that this session runs a network on the graphics chip. */
  usedGpu(r, accelerator) {
    if (accelerator !== "webgpu" || r.gpu) return;
    r.gpu = true;
    saveGpuState({ open: true });
  }

  /**
   * One look at the body and, when its turn has come, at the face.
   *
   * The body is read on every look. The face network takes seconds where it
   * has to run on the processor (iPhones): there it gets at most half of the
   * time, and the body is read on its own in between, so that a slow face
   * does not keep the posture from being followed.
   *
   * Reports { t, view, box, joints, points, measure, faceEvery }:
   *   measure    undefined: the face was left out this time; null: it was
   *              looked for and could not be read
   *   faceEvery  ms from one look at the face to the next, as things stand
   */
  async readBody(r) {
    if (this.run !== r || !r.reader) return;
    const v = this.video;
    const view = visibleRect(v);
    const t = performance.now();
    let wait = 400;
    const report = { t, view, box: null, joints: null, points: null, measure: null, faceEvery: r.faceEvery || faceEvery() };
    if (view && r.subject && t - r.subject.t < 1200 && !document.hidden) {
      try {
        const vw = v.videoWidth;
        const vh = v.videoHeight;
        // Every pass of this look reads the same instant of the video.
        const still = r.reader.freeze(v, vw, vh);
        const box = r.subject.box;
        const pose = await r.reader.pose(still, vw, vh, box);
        if (this.run !== r) return;
        report.box = box;
        report.joints = pose.joints;
        r.speed.body = pose.ms;
        const took = performance.now() - t;
        if (!r.bodyTimed) {
          r.bodyTimed = true;
          note("body-time", `${Math.round(took)}ms`);
        }
        // The face is sought where the body network found the eyes and nose.
        const where = r.reader.has("points") && faceFromJoints(pose.joints, r.pet.face.fit);
        // After a look at the face, the body has the worker for as long as
        // that look took.
        if (where && !faceTurn(performance.now(), r.faceEnd, r.faceTook)) report.measure = undefined;
        else if (where) {
          const began = performance.now();
          const face = await r.reader.face(still, vw, vh, where, r.pet.face.count);
          if (this.run !== r) return;
          report.points = face.points;
          report.measure = r.pet.face.measure(face.points, face.apart);
          r.speed.face = face.ms;
          r.faceEnd = performance.now();
          r.faceTook = r.faceEnd - began;
          r.faceEvery = report.faceEvery = faceEvery(r.faceTook);
          if (!r.faceTimed) {
            r.faceTimed = true;
            note("face-time", `${Math.round(r.faceTook)}ms`);
          }
        }
        r.bodyErrors = 0;
        // Leave the processor at least as much time as the look at the body took.
        wait = Math.max(250, took);
      } catch (e) {
        if (this.run !== r) return;
        r.bodyErrors = (r.bodyErrors || 0) + 1;
        if (r.bodyErrors === 1) note("body-read-failed", e);
        if (r.bodyErrors > 5) {
          r.reader.stop();
          r.reader = null;
          note("body", "disabled after repeated failures");
          this.h.bodyState("off");
          return;
        }
      }
    }
    this.h.body(report);
    r.bodyTimer = setTimeout(() => this.readBody(r), wait);
  }

  /**
   * What is working, for the status sheet:
   * { camera, sound, look, body, face } with speeds in ms where known.
   */
  health() {
    const r = this.run;
    if (!r) return null;
    const net = (kind) => {
      const how = r.reader?.loaded[kind];
      return how ? { on: true, how, ms: r.speed[kind === "pose" ? "body" : "face"] } : { on: false };
    };
    return {
      camera: !!r.visionOk,
      sound: !!r.audioOk,
      look: r.speed.look,
      body: net("pose"),
      face: net("points"),
    };
  }

  stop(code = "", error = null) {
    const r = this.run;
    if (!r) return;
    this.run = null;
    this.release(r);
    const v = this.video;
    v.onended = null;
    v.pause();
    v.srcObject = null;
    v.removeAttribute("src");
    v.load();
    note("stopped", code);
    this.h.ended(code, error);
  }

  /** Frees what a run owns. Safe to call more than once and after a cancel. */
  release(r) {
    r.abort.abort();
    clearInterval(r.watchdog);
    clearInterval(r.fileTimer);
    clearTimeout(r.lookTimer);
    clearTimeout(r.bodyTimer);
    r.reader?.stop();
    if (r.gpu) saveGpuState({});
    r.gpu = false;
    r.worker?.terminate();
    try {
      r.detector?.close();
    } catch {}
    r.stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    r.mic?.port.close();
    r.micSource?.disconnect();
    if (r.ctx && r.ctx.state !== "closed") r.ctx.close().catch(() => {});
    r.lock?.release().catch(() => {});
    if (r.fileUrl?.startsWith("blob:")) URL.revokeObjectURL(r.fileUrl);
    r.ring.fill(0);
    r.worker = r.detector = r.stream = r.mic = r.micSource = r.lock = null;
    r.reader = r.subject = null;
  }
}
