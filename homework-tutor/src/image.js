// Sizing and line-finding for the screenshot sent to the AI.

const PATCH = 28;
const MAX_EDGE = 2576;
const MAX_PATCHES = 4784;

// Pixel positions from the AI refer to the image after its own resizing, so we
// resize first, by the same rule, and its numbers match ours.
export function fitSize(width, height) {
  const fits = (w, h) =>
    Math.ceil(w / PATCH) * PATCH <= MAX_EDGE && Math.ceil(h / PATCH) * PATCH <= MAX_EDGE &&
    Math.ceil(w / PATCH) * Math.ceil(h / PATCH) <= MAX_PATCHES;
  if (fits(width, height)) return [width, height];
  if (height > width) return fitSize(height, width).reverse();
  const aspect = width / height;
  let lo = 1;
  let hi = width;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (fits(mid, Math.max(Math.round(mid / aspect), 1))) lo = mid;
    else hi = mid;
  }
  return [lo, Math.max(Math.round(lo / aspect), 1)];
}

/**
 * The AI's marks can be a few pixels off. Move one to the centre of the
 * strongest grid line within `radius`, or leave it if there isn't one.
 * axis 'x' looks for vertical lines, 'y' for horizontal ones.
 */
export function snapToLine({ data, width, height }, axis, pos, radius, box) {
  const along = axis === 'x' ? [box.top, box.bottom] : [box.left, box.right];
  const limit = axis === 'x' ? width : height;
  const from = Math.max(0, Math.floor(pos - radius));
  const to = Math.min(limit - 1, Math.ceil(pos + radius));
  const [start, end] = [Math.max(0, Math.round(along[0])), Math.min(axis === 'x' ? height : width, Math.round(along[1]))];
  if (to - from < 2 || end - start < 10) return pos;

  const light = [];
  for (let p = from; p <= to; p++) {
    let sum = 0;
    for (let q = start; q < end; q++) {
      const i = 4 * (axis === 'x' ? q * width + p : p * width + q);
      sum += data[i] + data[i + 1] + data[i + 2];
    }
    light.push(sum / (3 * (end - start)));
  }
  // Works for dark lines on light paper and light lines on dark paper.
  const middle = [...light].sort((a, b) => a - b)[light.length >> 1];
  const contrast = light.map((v) => Math.abs(v - middle));
  const best = Math.max(...contrast);
  if (best < 4) return pos;
  let total = 0;
  let weight = 0;
  const peak = contrast.indexOf(best);
  for (let k = Math.max(0, peak - 2); k <= Math.min(contrast.length - 1, peak + 2); k++) {
    if (contrast[k] < best / 2) continue;
    total += contrast[k] * (from + k + 0.5);
    weight += contrast[k];
  }
  return total / weight;
}

/** True if two same-size pictures differ by more than a blinking cursor would. */
export function pageChanged(a, b, minPixels = 80) {
  if (a.width !== b.width || a.height !== b.height) return true;
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (!a.data[i + 3] || !b.data[i + 3]) continue; // covered by the pet
    if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 90 && ++n >= minPixels) return true;
  }
  return false;
}
