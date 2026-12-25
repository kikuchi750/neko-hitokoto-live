// Keeps the app's own small files, so that it opens without a network once it
// has been opened before. The large model files are kept by assets.js in a
// store of their own. Nothing here sends anything anywhere.
//
// build.mjs writes the list of files and a version made from their contents
// into the two lines below.
const VERSION = "dc31dd3cec36";
const FILES = ["ask.js","assets.js","assets.json","bark.js","board.js","body.js","cat.js","chart.js","diary.js","dog.js","dogface.js","expression.js","hear.js","icon-180.png","icon-192.png","icon-512.png","icon.svg","index.html","lib/audio_bundle.js","lib/audio_wasm_internal.js","lib/audio_wasm_nosimd_internal.js","lib/litert/index.js","lib/litert/litert_wasm_compat_internal.js","lib/litert/litert_wasm_internal.js","lib/litert/wasm-utils.js","lib/vision_bundle.js","lib/vision_wasm_internal.js","lib/vision_wasm_nosimd_internal.js","licenses/Apache-2.0.txt","licenses/THIRD-PARTY.txt","listen.js","main.js","manifest.webmanifest","nets.js","pets.js","posture-cat.js","posture-dog.js","posture.js","read.js","reader.js","reply.js","self.js","session.js","style.css","voice.js"];

const CACHE = "hitokoto-shell-" + VERSION;
const SCOPE = new URL("./", self.location.href).href;
const KEPT = new Set(FILES);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        Promise.all(
          FILES.map(async (file) => {
            const response = await fetch(SCOPE + file, { cache: "reload" });
            if (!response.ok) throw new Error(`HTTP ${response.status} ${file}`);
            await cache.put(SCOPE + file, response);
          }),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("hitokoto-shell-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/** The network's answer, or nothing if it takes longer than `ms`. */
function soon(request, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("slow")), ms);
    fetch(request).then(
      (response) => {
        clearTimeout(timer);
        resolve(response);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(SCOPE)) return;
  const file = new URL(request.url).pathname.slice(new URL(SCOPE).pathname.length) || "index.html";
  // Everything else (models, videos) goes to the network as if this file were not here.
  if (!KEPT.has(file)) return;
  const kept = SCOPE + file;
  event.respondWith(
    // The network first, so that a new version shows at once; the kept copy
    // when there is no network, or when it does not answer in a few seconds.
    soon(request, 4000)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(kept, copy)).catch(() => {});
        }
        return response;
      })
      .catch(async () => (await caches.match(kept)) || fetch(request)),
  );
});
