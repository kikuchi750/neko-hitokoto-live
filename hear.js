// Classic worker: classifies 0.975 s windows of 16 kHz audio with YAMNet.
// The page downloads the runtime and the model and hands the bytes over.
let classifier;
self.exports = {};
onmessage = async ({ data: d }) => {
  try {
    if (d.init) {
      importScripts(d.base + "lib/audio_bundle.js");
      const wasm = URL.createObjectURL(
        new Blob([d.wasm], { type: "application/wasm" }),
      );
      classifier = await self.exports.AudioClassifier.createFromOptions(
        { wasmLoaderPath: d.base + "lib/" + d.loader, wasmBinaryPath: wasm },
        { baseOptions: { modelAssetBuffer: new Uint8Array(d.model) } },
      );
      URL.revokeObjectURL(wasm);
      postMessage({ ready: true });
    } else {
      const categories = classifier.classify(d.samples, 16000)[0]
        .classifications[0].categories;
      const scores = {};
      for (const c of categories) scores[c.categoryName] = c.score;
      postMessage({ scores, t: d.t });
    }
  } catch (e) {
    postMessage({ error: (e && (e.stack || e.message)) || String(e) });
  }
};
