// Classic worker: finds the cat's face and its 48 landmarks (ears, eyes, nose,
// mouth) with two small neural networks. Nothing leaves this worker.
let lib;
const models = {};
const SIZE = { box: 224, points: 384 };

/** RGBA bytes of a square picture -> the network's answer as plain numbers. */
async function run(kind, rgba) {
  const size = SIZE[kind];
  const input = new Float32Array(size * size * 3);
  for (let i = 0, o = 0; o < input.length; i += 4) {
    input[o++] = rgba[i] / 255;
    input[o++] = rgba[i + 1] / 255;
    input[o++] = rgba[i + 2] / 255;
  }
  const tensor = new lib.Tensor(input, [1, size, size, 3]);
  let results = [];
  try {
    results = await models[kind].run(tensor);
    if (results[0].accelerator !== "wasm")
      results[0] = await results[0].moveTo("wasm");
    return Float32Array.from(results[0].toTypedArray());
  } finally {
    tensor.delete();
    for (const result of results) result.delete();
  }
}

/**
 * Compiles a network for the graphics chip when there is one (about fifty
 * times faster) and checks that it answers sensibly there; otherwise, or if
 * anything about that fails, for the processor.
 */
async function compile(kind, bytes, gpu) {
  if (gpu) {
    try {
      models[kind] = await lib.loadAndCompile(bytes, { accelerator: "webgpu" });
      const size = SIZE[kind];
      const grey = new Uint8ClampedArray(size * size * 4).fill(128);
      const answer = await run(kind, grey);
      if (answer.every((v) => v > -1 && v < 2)) return "webgpu";
      models[kind].delete?.();
    } catch {
      // Fall through to the processor.
    }
  }
  models[kind] = await lib.loadAndCompile(bytes, { accelerator: "wasm" });
  return "wasm";
}

async function init({ base, loader, wasm, box, points, gpu }) {
  const binary = URL.createObjectURL(
    new Blob([wasm], { type: "application/wasm" }),
  );
  // The runtime's loader asks this hook where its binary is.
  self.Module = {
    locateFile: (path) =>
      path.endsWith(".wasm") ? binary : base + "lib/litert/" + path,
  };
  lib = await import(base + "lib/litert/index.js");
  await lib.loadLiteRt(base + "lib/litert/" + loader);
  URL.revokeObjectURL(binary);
  gpu = gpu && lib.isWebGPUSupported();
  return [await compile("box", box, gpu), await compile("points", points, gpu)];
}

self.onmessage = async ({ data }) => {
  try {
    if (data.init) {
      postMessage({ ready: true, accelerators: await init(data) });
    } else {
      const started = performance.now();
      const values = await run(data.kind, data.rgba);
      postMessage({ id: data.id, values, ms: performance.now() - started }, [
        values.buffer,
      ]);
    }
  } catch (error) {
    postMessage({ id: data.id, error: String(error?.message || error) });
  }
};
