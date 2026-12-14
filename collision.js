// Horizontal oriented rectangles. Local +z is forward.
const { abs, min, max, cos, sin, floor } = Math;
export function rect(p, a, w, d) {
  return { x: p.x, z: p.z, C: cos(a), S: sin(a), w, d };
}
export function depth(a, b) {
  if (b.disabled) return -Infinity;
  const x = a.x - b.x,
    z = a.z - b.z;
  const c = abs(a.C * b.C + a.S * b.S),
    s = abs(a.S * b.C - a.C * b.S);
  return min(
    a.w + c * b.w + s * b.d - abs(x * a.C - z * a.S),
    a.d + s * b.w + c * b.d - abs(x * a.S + z * a.C),
    b.w + c * a.w + s * a.d - abs(x * b.C - z * b.S),
    b.d + s * a.w + c * a.d - abs(x * b.S + z * b.C),
  );
}
const grid = new Map(),
  empty = [];
const cell = (x, z) => floor(x / 12) + 256 * floor(z / 12);
export function register(x, z, w, d, a, h, color) {
  const b = rect({ x, z }, a, w / 2, d / 2);
  b.h = h;
  b.color = color;
  const rx = abs(b.C) * b.w + abs(b.S) * b.d + 4,
    rz = abs(b.S) * b.w + abs(b.C) * b.d + 4;
  for (let i = floor((x - rx) / 12); i <= floor((x + rx) / 12); i++)
    for (let j = floor((z - rz) / 12); j <= floor((z + rz) / 12); j++) {
      let k = i + 256 * j;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(b);
    }
  return b;
}
export const nearby = (p) => grid.get(cell(p.x, p.z)) || empty;
export function boundary(a) {
  let w = abs(a.C) * a.w + abs(a.S) * a.d,
    d = abs(a.S) * a.w + abs(a.C) * a.d;
  return max(4 + w - a.x, a.x + w - 1196, 4 + d - a.z, a.z + d - 812);
}
export function enters(a, b, prev) {
  let overlap = depth(a, b);
  return overlap > 1e-7 && (!prev || overlap > depth(prev, b) + 1e-7);
}
export function obstructed(a, prev) {
  if (boundary(a) > max(0, prev ? boundary(prev) : 0) + 1e-7) return true;
  for (let b of nearby(a)) if (enters(a, b, prev)) return true;
  return false;
}
export function blocked(p, r, height = 0) {
  const a = rect(p, 0, r, r);
  if (boundary(a) > 0) return true;
  for (let b of nearby(p)) if (b.h >= height && depth(a, b) > 0) return true;
  return false;
}
