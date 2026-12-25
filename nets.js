// Classic worker: runs the small neural networks that look at the animal
// (the landmarks on its face, the joints of its body).
// The page hands over square pictures; nothing leaves this worker.
let lib;
const models = {};

// How each network wants its picture, and what its answer is turned into.
//   points  the face landmarks: x, y pairs, 0..1 of the picture
//   pose    17 joints of the body: x, y (0..1 of the picture) and a score each
// `sound` tells a sensible answer from the nonsense a graphics chip gives when
// it cannot run the network.
const inPicture = (values) => values.every((v) => v > -1 && v < 2);
const SPEC = {
  points: { size: 384, sound: (values) => inPicture(values) && scattered(values) },
  pose: {
    size: 256,
    planar: true, // colour planes one after the other instead of interleaved
    mean: [123.675, 116.28, 103.53],
    scale: [58.395, 57.12, 57.375],
    joints: 17,
    // On an empty picture the joints may sit close together, but not all on
    // exactly one spot.
    sound: (values) => values.every(Number.isFinite) && scattered(values, 3, 0),
  },
};

/** RGBA bytes of a square picture -> the numbers the network expects. */
function picture(spec, rgba) {
  const n = spec.size * spec.size;
  const input = new Float32Array(n * 3);
  if (spec.planar) {
    for (let c = 0; c < 3; c++) {
      const mean = spec.mean[c];
      const scale = spec.scale[c];
      for (let i = 0, o = c * n; i < n; i++) input[o++] = (rgba[i * 4 + c] - mean) / scale;
    }
    return new lib.Tensor(input, [1, 3, spec.size, spec.size]);
  }
  for (let i = 0, o = 0; o < input.length; i += 4) {
    input[o++] = rgba[i] / 255;
    input[o++] = rgba[i + 1] / 255;
    input[o++] = rgba[i + 2] / 255;
  }
  return new lib.Tensor(input, [1, spec.size, spec.size, 3]);
}

/**
 * The body network answers, for every joint, with one row of scores along the
 * picture's width and one along its height. The joint is where each row peaks;
 * how sure the network is, is the lower of the two peaks.
 */
function joints(across, down, count) {
  const out = new Float32Array(count * 3);
  const bins = across.length / count;
  for (let k = 0; k < count; k++) {
    let x = 0;
    let y = 0;
    for (let i = 1; i < bins; i++) {
      if (across[k * bins + i] > across[k * bins + x]) x = i;
      if (down[k * bins + i] > down[k * bins + y]) y = i;
    }
    out[k * 3] = (x + 0.5) / bins;
    out[k * 3 + 1] = (y + 0.5) / bins;
    out[k * 3 + 2] = Math.min(across[k * bins + x], down[k * bins + y]);
  }
  return out;
}

async function run(kind, rgba) {
  const spec = SPEC[kind];
  const tensor = picture(spec, rgba);
  let results = [];
  try {
    results = await models[kind].run(tensor);
    for (let i = 0; i < results.length; i++)
      if (results[i].accelerator !== "wasm") results[i] = await results[i].moveTo("wasm");
    if (!spec.joints) return Float32Array.from(results[0].toTypedArray());
    return joints(results[0].toTypedArray(), results[1].toTypedArray(), spec.joints);
  } finally {
    tensor.delete();
    for (const result of results) result.delete();
  }
}

/**
 * Landmarks are spread over a face even when there is none in the picture.
 * A graphics chip that cannot run the network answers with all of them on
 * one spot (seen with the dog network in WebKit).
 */
function scattered(values, step = 2, least = 0.1) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < values.length; i += step) {
    x0 = Math.min(x0, values[i]);
    x1 = Math.max(x1, values[i]);
    y0 = Math.min(y0, values[i + 1]);
    y1 = Math.max(y1, values[i + 1]);
  }
  return x1 - x0 > least && y1 - y0 > least;
}

/**
 * Compiles a network for the graphics chip when there is one (many times
 * faster) and checks that it answers sensibly there; otherwise, or if
 * anything about that fails, for the processor.
 */
async function compile(kind, bytes, gpu) {
  const spec = SPEC[kind];
  if (gpu) {
    try {
      models[kind] = await lib.loadAndCompile(bytes, { accelerator: "webgpu" });
      const grey = new Uint8ClampedArray(spec.size * spec.size * 4).fill(128);
      const answer = await run(kind, grey);
      if (spec.sound(answer)) return "webgpu";
      models[kind].delete?.();
    } catch {
      // Fall through to the processor.
    }
  }
  models[kind] = await lib.loadAndCompile(bytes, { accelerator: "wasm" });
  return "wasm";
}

async function init({ base, loader, wasm, gpu }) {
  const binary = URL.createObjectURL(new Blob([wasm], { type: "application/wasm" }));
  // The runtime's loader asks this hook where its binary is.
  self.Module = {
    locateFile: (path) => (path.endsWith(".wasm") ? binary : base + "lib/litert/" + path),
  };
  lib = await import(base + "lib/litert/index.js");
  await lib.loadLiteRt(base + "lib/litert/" + loader);
  URL.revokeObjectURL(binary);
  return gpu && lib.isWebGPUSupported();
}

let gpu = false;
async function handle(data) {
  try {
    if (data.init) {
      gpu = await init(data);
      postMessage({ id: data.id, gpu });
    } else if (data.load) {
      const accelerator = await compile(data.load, data.bytes, gpu && data.gpu !== false);
      postMessage({ id: data.id, accelerator });
    } else {
      const started = performance.now();
      const values = await run(data.kind, data.rgba);
      postMessage({ id: data.id, values, ms: performance.now() - started }, [values.buffer]);
    }
  } catch (error) {
    postMessage({ id: data.id, error: String(error?.message || error) });
  }
}
// One request after the other: a network may be asked for an answer while the
// next one is still being compiled, and the runtime does one thing at a time.
let queue = Promise.resolve();
self.onmessage = ({ data }) => {
  queue = queue.then(() => handle(data));
};
