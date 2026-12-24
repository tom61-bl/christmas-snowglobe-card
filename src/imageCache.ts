/**
 * Shared in-memory image decode cache so 3D WebGL ornament textures and
 * DOM thumbnail shortcuts never fetch or decode the same photo twice.
 */
const cache = new Map<string, Promise<HTMLImageElement>>();

export function loadCachedImage(src: string): Promise<HTMLImageElement> {
  const existing = cache.get(src);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => {
      cache.delete(src);
      reject(new Error(`Image load failed: ${src}`));
    };
    img.src = src;
  });

  cache.set(src, promise);
  return promise;
}
