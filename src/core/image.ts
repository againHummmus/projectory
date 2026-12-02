// How large an image really is. Pure functions over bytes and pixels.

/** Largest picture inside an .ico, in pixels; 0 when it is not an icon file. */
export function icoSize(data: Uint8Array): number {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length < 6 || view.getUint16(0, true) !== 0 || view.getUint16(2, true) !== 1) return 0;
  let largest = 0;
  for (let i = 0; i < view.getUint16(4, true); i++) {
    const entry = 6 + i * 16;
    if (entry + 2 > data.length) break;
    largest = Math.max(largest, data[entry] || 256, data[entry + 1] || 256); // 0 stands for 256
  }
  return largest;
}

/** Fewer color changes than this can be a plain geometric logo, not enlarged pixels. */
const MIN_EDGES = 8;

/**
 * How many times a small picture was enlarged without smoothing: 1 for a normal image, 4 when each original pixel
 * became a 4×4 square. That is the size of the smallest detail, because in a normal image edges are smoothed and
 * colors change from one pixel to the next. `pixels` has 4 bytes per pixel.
 */
export function enlargedBy(pixels: Uint8Array, width: number, height: number): number {
  const colors = new Uint32Array(pixels.slice(0, width * height * 4).buffer);
  const columnsDiffer = (x: number) => {
    for (let y = 0; y < height; y++) if (colors[y * width + x] !== colors[y * width + x - 1]) return true;
    return false;
  };
  const rowsDiffer = (y: number) => {
    for (let x = 0; x < width; x++) if (colors[y * width + x] !== colors[(y - 1) * width + x]) return true;
    return false;
  };
  return Math.min(smallestDetail(width, columnsDiffer), smallestDetail(height, rowsDiffer));
}

function smallestDetail(length: number, isEdge: (at: number) => boolean): number {
  let edges = 0;
  let previous = 0;
  let smallest = Infinity;
  for (let at = 1; at < length; at++) {
    if (!isEdge(at)) continue;
    if (edges++) smallest = Math.min(smallest, at - previous);
    if (smallest === 1) return 1;
    previous = at;
  }
  return edges < MIN_EDGES ? 1 : smallest;
}
