let model, vision;
onmessage = async ({ data: d }) => {
  try {
    if (d.init) {
      vision = d.init === "vision";
      const lib = new URL("lib", location.href).href;
      importScripts(lib + "/" + d.init + "_bundle.js");
      if (vision) {
        model = await Vision.ObjectDetector.createFromOptions(
          await Vision.FilesetResolver.forVisionTasks(lib),
          {
            baseOptions: { modelAssetPath: "models/cat.tflite" },
            runningMode: "VIDEO",
            categoryAllowlist: ["cat"],
            scoreThreshold: 0.29,
            maxResults: 3,
          },
        );
      } else {
        model = await Audio.AudioClassifier.createFromOptions(
          await Audio.FilesetResolver.forAudioTasks(lib),
          { baseOptions: { modelAssetPath: "models/sound.tflite" } },
        );
      }
      postMessage({ ready: true });
    } else if (vision) {
      const boxes = model
        .detectForVideo(d.frame, d.t)
        .detections.map((x) => x.boundingBox);
      d.frame.close();
      postMessage({ boxes, t: d.t });
    } else {
      const cats = model.classify(d.samples, 16000)[0].classifications[0]
        .categories;
      const scores = Object.fromEntries(
        cats.map((c) => [c.categoryName, c.score]),
      );
      postMessage({ scores, t: d.t });
    }
  } catch (e) {
    postMessage({ error: String(e) });
  }
};
