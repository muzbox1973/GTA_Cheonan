import * as T from "three";
import { nearby, rect, depth, enters } from "./collision.js";
export const types = {
  tree: ["가로수", 115, 0x7a9340, "fall"],
  lamp: ["가로등", 82, 0x92a3ae, "fall"],
  pole: ["신호등", 145, 0x607890, "fall"],
  post: ["볼라드", 42, 0xffb533, "fall"],
  planter: ["화단", 60, 0xae957a, "burst"],
  glass: ["정류장 유리", 23, 0x8be8ff, "burst"],
  bench: ["벤치", 50, 0xad6941, "burst"],
  shelter: ["정류장 골조", 135, 0x369aad, "burst"],
  sign: ["버스 표지판", 45, 0x3586b3, "fall"],
  building: ["건물 외벽", 180, 0xb8a28d, "wall"],
};
export function createDamage(scene, dirty, feedback) {
  const loose = [],
    marks = [],
    shards = [],
    cube = new T.BoxGeometry(),
    colors = new Map();
  const material = (color) => {
    if (!colors.has(color))
      colors.set(color, new T.MeshLambertMaterial({ color }));
    return colors.get(color);
  };
  const group = (kind) => ({
    kind,
    hp: types[kind][1],
    parts: [],
    bodies: [],
    dead: false,
    cool: 0,
  });
  function attach(target, body, matrix, geo, mat) {
    if (!target) return;
    if (body) {
      body.owner = target;
      target.bodies.push(body);
    }
    if (matrix) {
      matrix.owner = target;
      target.parts.push({ matrix, geo, mat });
    }
  }
  function contact(prev, next) {
    for (let b of nearby(next)) if (b.owner && enters(next, b, prev)) return b;
  }
  function at(p, r = 0.1, h = 0) {
    const probe = rect(p, 0, r, r);
    return nearby(p).find((b) => b.owner && b.h >= h && depth(b, probe) > 0);
  }
  function cast(p, a, reach, r = 0.25, h = 0) {
    for (let d = 0.08; d <= reach; d += 0.08) {
      const b = at(
        { x: p.x + Math.sin(a) * d, z: p.z + Math.cos(a) * d },
        r,
        h,
      );
      if (b) return { b, d };
    }
  }
  function fracture(b, p, amount) {
    let u = (p.x - b.x) * b.C - (p.z - b.z) * b.S,
      v = (p.x - b.x) * b.S + (p.z - b.z) * b.C;
    const side = Math.abs(u) - b.w > Math.abs(v) - b.d;
    if (side) u = Math.sign(u) * (b.w + 0.18);
    else v = Math.sign(v) * (b.d + 0.18);
    let o = new T.Group();
    o.position.set(b.x + b.C * u + b.S * v, 1.25, b.z - b.S * u + b.C * v);
    o.rotation.y = Math.atan2(b.S, b.C) + (side ? Math.PI / 2 : 0);
    for (let i = 0; i < 10; i++) {
      const t = i * 2.4,
        L = (0.11 + Math.random() * 0.44) * amount;
      const line = new T.Mesh(cube, material(0x272635));
      line.scale.set(0.025 + Math.random() * 0.025, L, 0.03);
      line.position.set(-Math.sin(t) * L * 0.48, Math.cos(t) * L * 0.48, 0);
      line.rotation.z = t;
      o.add(line);
    }
    scene.add(o);
    marks.push(o);
    if (marks.length > 28) scene.remove(marks.shift());
  }
  function scatter(x, y, z, color, n, a) {
    for (let i = 0; i < n; i++) {
      let o = new T.Mesh(cube, material(i % 4 ? color : 0xffe8b3));
      o.position.set(x, y, z);
      let size = 0.035 + Math.random() * 0.105;
      o.scale.set(size, size * 0.52, size * 1.7);
      o.rotation.set(i, i * 0.6, 0);
      let angle = a + (Math.random() - 0.5) * 5,
        s = 1 + Math.random() * 3;
      shards.push({
        o,
        t: 0,
        v: new T.Vector3(
          Math.sin(angle) * s,
          1.8 + Math.random() * 3,
          Math.cos(angle) * s,
        ),
      });
      scene.add(o);
    }
  }
  function strike(b, p, a, amount, source) {
    let target = b?.owner;
    if (
      !target ||
      target.dead ||
      amount <= 0 ||
      ((source === "car" || source === "run") &&
        target.lastSource === source &&
        target.cool > 0)
    )
      return false;
    const [name, maxHP, color, mode] = types[target.kind];
    target.lastSource = source;
    target.cool = 0.31;
    cooling.add(target);
    target.hp = Math.max(0, target.hp - amount);
    let broken = target.hp === 0;
    const u = T.MathUtils.clamp(
      (p.x - b.x) * b.C - (p.z - b.z) * b.S,
      -b.w,
      b.w,
    );
    const v = T.MathUtils.clamp(
      (p.x - b.x) * b.S + (p.z - b.z) * b.C,
      -b.d,
      b.d,
    );
    const x = b.x + u * b.C + v * b.S,
      z = b.z - u * b.S + v * b.C;
    scatter(x, Math.min(1.2, b.h), z, color, broken ? 22 : 6, a);
    if (mode === "wall") {
      fracture(b, p, broken ? 2.1 : 1);
    } else if (broken) {
      target.dead = true;
      for (let body of target.bodies) body.disabled = true;
      if (mode === "fall") {
        const root = new T.Group();
        root.position.set(b.x, 0, b.z);
        for (let { matrix, geo, mat } of target.parts) {
          let o = new T.Mesh(geo, mat);
          matrix.decompose(o.position, o.quaternion, o.scale);
          o.position.sub(root.position);
          root.add(o);
        }
        scene.add(root);
        loose.push({
          o: root,
          t: 0,
          axis: new T.Vector3(Math.cos(a), 0, -Math.sin(a)),
        });
      }
    }
    dirty();
    feedback({
      name,
      ratio: target.hp / maxHP,
      broken,
      wall: mode === "wall",
      x,
      z,
      y: Math.min(1.25, b.h),
      source,
    });
    return true;
  }
  const cooling = new Set();
  function tick(dt) {
    for (let g of cooling) {
      g.cool -= dt;
      if (g.cool <= 0) cooling.delete(g);
    }
    for (let i = loose.length - 1; i >= 0; i--) {
      let r = loose[i];
      r.t += dt;
      r.o.quaternion.setFromAxisAngle(
        r.axis,
        Math.min(1, r.t * r.t * 2.2) * 1.555,
      );
      r.o.scale.setScalar(Math.max(0, Math.min(1, 2.2 - r.t)));
      if (r.t >= 2.2) {
        scene.remove(r.o);
        loose.splice(i, 1);
      }
    }
    for (let i = shards.length - 1; i >= 0; i--) {
      let r = shards[i];
      r.t += dt;
      r.v.y -= 12 * dt;
      r.o.position.addScaledVector(r.v, dt);
      r.o.rotation.x += dt * 8;
      r.o.rotation.z += dt * 4;
      if (r.o.position.y < 0.07) {
        r.o.position.y = 0.07;
        r.v.multiplyScalar(0.51);
        r.v.y = Math.abs(r.v.y);
      }
      if (r.t > 1.1) r.o.scale.multiplyScalar(Math.exp(-7 * dt));
      if (r.t > 1.7) {
        scene.remove(r.o);
        shards.splice(i, 1);
      }
    }
  }
  return { group, attach, contact, at, cast, strike, tick, scatter };
}
