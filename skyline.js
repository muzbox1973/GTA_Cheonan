import * as T from "three";

// Fictional skyline on generated parcels only. Surveyed sites use their own elevations.
const featured = new Map([
  [530, 20],
  [622, 24],
  [539, 27],
  [646, 31],
  [560, 35],
  [698, 23],
  [484, 17],
  [665, 19],
]);
const keySites = new Set([
  "530,420",
  "622,432",
  "539,351",
  "646,248",
  "560,190",
  "698,208",
  "484,414",
  "665,461",
]);
export function towerFloors(x, z) {
  if (keySites.has(x + "," + z)) return featured.get(x);
  const n = Math.abs(Math.imul(x, 51787) ^ Math.imul(z, 117751)) % 997;
  if (z > 575 || n > (z < 330 ? 94 : 48)) return 0;
  return 13 + ((n * 11 + x) % 16);
}

const styles = [
  ["#223e5b", "#8ec3e0", "#172e49", 0xabc9d9, 0x1e3952],
  ["#384055", "#b6c9df", "#30364a", 0xd8d7cf, 0x303e55],
  ["#1b4550", "#75baca", "#0b3448", 0x9aaeb8, 0x174055],
  ["#6a5952", "#d7c3b5", "#393c51", 0xe6d3c4, 0x453f43],
];
function curtain(index) {
  const [wall, light, dark] = styles[index];
  let c = document.createElement("canvas");
  c.width = 768;
  c.height = 1536;
  const g = c.getContext("2d");
  let state = 51 + index,
    random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  g.fillStyle = wall;
  g.fillRect(0, 0, 768, 1536);
  const cols = 6 + index,
    w = 768 / cols;
  for (let r = 0; r < 12; r++) {
    let y = r * 128;
    for (let j = 0; j < cols; j++) {
      const x = j * w,
        glass = g.createLinearGradient(x, y, x + 50, y + 120);
      glass.addColorStop(0, light);
      glass.addColorStop(1, dark);
      g.fillStyle = glass;
      g.fillRect(x + 4, y + 6, w - 8, 103);
      g.fillStyle = "rgba(14,27,49," + random() * 0.39 + ")";
      g.fillRect(x + 4, y + 6, w - 8, 103);
      if (random() < 0.13) {
        g.fillStyle = "#ffdaa184";
        g.fillRect(x + 5, y + 9, w - 10, 98);
      }
      if (random() < 0.32) {
        g.fillStyle = "#e4edf555";
        g.fillRect(x + 5, y + 7, w - 10, random() * 65);
      }
      g.fillStyle = "#d9f3ff88";
      g.fillRect(x, y, 3, 115);
      g.fillStyle = "#0e1929";
      g.fillRect(x, y + 102, w, 4);
      g.fillStyle = "#08132599";
      g.fillRect(x, y, w, 9);
    }
    g.fillStyle = "#d4dde0";
    g.fillRect(0, y + 115, 768, index === 1 ? 12 : 3);
  }
  let t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapT = T.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
const glass = [],
  skins = new Map(),
  beacon = new T.MeshBasicMaterial({ color: 0xff6041 });
export function tower(part, w, d, floors, x, z) {
  const i = (x + z + floors) % 4,
    [, , , edge, band] = styles[i];
  const skin = (n) => {
    const key = i + ":" + n;
    if (!skins.has(key)) {
      const map = (glass[i] ??= curtain(i)).clone();
      map.repeat.y = n / 12;
      map.needsUpdate = true;
      skins.set(key, new T.MeshLambertMaterial({ map, emissive: 0x09111d }));
    }
    return skins.get(key);
  };
  const step = 3.45,
    h = 4.8 + step * (floors - 1);
  const cut = i === 2 ? 3 : 5,
    shoulder = h - step * cut;
  for (const [start, end, W, D, count] of [
    [4.8, shoulder, w, d, floors - cut - 1],
    [shoulder, h, w * 0.85, d * 0.86, cut],
  ]) {
    part(skin(count), 0, (start + end) / 2, 0, W, end - start, D);
    for (let k of [-1, 1]) {
      for (let j of [-1, 1])
        part(
          edge,
          k * (W / 2 - 0.21),
          (start + end) / 2,
          j * (D / 2 - 0.21),
          0.72,
          end - start,
          0.72,
        );
      if (i === 0 || i === 2)
        part(
          edge,
          k * W * 0.27,
          (start + end) / 2,
          0,
          0.46,
          end - start,
          D + 0.4,
        );
      if (i === 1)
        part(
          band,
          k * W * 0.46,
          (start + end) / 2,
          0,
          1.48,
          end - start,
          D + 0.23,
        );
    }
    for (let level = 5; level < count; level += 6)
      part(band, 0, start + step * level, 0, W + 0.4, 0.56, D + 0.4);
    part(edge, 0, end - 0.32, 0, W + 0.8, 0.68, D + 0.8);
  }
  part(band, 0, h + 1, 0, w * 0.57, 2, d * 0.49);
  part(edge, 0, h + 2.12, 0, w * 0.6, 0.24, d * 0.51);
  if (floors > 22) {
    part(band, 0, h + 5, 0, 0.34, 6, 0.34);
    part(beacon, 0, h + 8.1, 0, 0.58, 0.52, 0.58);
  }
}
