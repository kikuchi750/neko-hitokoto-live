// Downloads the large runtime and model files with progress, and keeps them in
// Cache Storage so that the second start does not download them again.
const CACHE = "neko-assets";

// The same test module MediaPipe uses to decide between its two builds.
const SIMD_TEST = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8,
  0, 65, 0, 253, 15, 253, 98, 11,
]);
export function simdSupported() {
  try {
    return WebAssembly.validate(SIMD_TEST);
  } catch {
    return false;
  }
}

// The same test module LiteRT.js uses to decide between its two builds
// ("relaxed SIMD", which older browsers do not have).
const FAST_SIMD_TEST = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1,
  13, 0, 65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2, 11,
]);
export async function fastSimdSupported() {
  try {
    await WebAssembly.instantiate(FAST_SIMD_TEST);
    return true;
  } catch {
    return false;
  }
}

async function openCache() {
  try {
    return await caches.open(CACHE);
  } catch {
    return null; // Private browsing or storage disabled: download every time.
  }
}

async function download(url, size, onBytes, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  if (!res.body?.getReader) {
    const all = new Uint8Array(await res.arrayBuffer());
    onBytes(all.length);
    return all;
  }
  const reader = res.body.getReader();
  let data = new Uint8Array(size);
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (n + value.length > data.length) {
      const grown = new Uint8Array(Math.max(data.length * 2, n + value.length));
      grown.set(data.subarray(0, n));
      data = grown;
    }
    data.set(value, n);
    n += value.length;
    onBytes(value.length);
  }
  return n === data.length ? data : data.slice(0, n);
}

/**
 * Loads the files named in `paths` (keys of assets.json).
 * `onProgress(fraction)` is called with 0..1 as bytes arrive.
 * Returns { path: Uint8Array }.
 */
export async function loadAssets(paths, onProgress = () => {}, signal) {
  const manifest = await (
    await fetch("assets.json", { cache: "no-cache", signal })
  ).json();
  const cache = await openCache();
  const total = paths.reduce((sum, p) => sum + manifest.assets[p].size, 0);
  let loaded = 0;
  const add = (n) => onProgress(Math.min(1, (loaded += n) / total));
  const entries = await Promise.all(
    paths.map(async (path) => {
      const { size, hash } = manifest.assets[path];
      const url = new URL(`${path}?v=${hash}`, location.href).href;
      const hit = cache && (await cache.match(url).catch(() => null));
      if (hit) {
        const data = new Uint8Array(await hit.arrayBuffer());
        if (data.length === size) {
          add(size);
          return [path, data];
        }
      }
      const data = await download(url, size, add, signal);
      if (data.length !== size)
        throw new Error(`size mismatch ${path}: ${data.length}/${size}`);
      // Storing is best effort: a full disk must not stop the session.
      cache?.put(url, new Response(data)).catch(() => {});
      return [path, data];
    }),
  );
  if (cache)
    cache
      .keys()
      .then((keys) =>
        keys.forEach((k) => {
          const known = Object.keys(manifest.assets).some((p) =>
            k.url.includes("/" + p + "?v=" + manifest.assets[p].hash),
          );
          if (!known) cache.delete(k);
        }),
      )
      .catch(() => {});
  return Object.fromEntries(entries);
}
