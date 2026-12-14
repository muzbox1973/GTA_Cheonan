import * as T from "three";
const { sin, cos, PI, max, min } = Math;
const cyan = 0x32ddff,
  white = 0xeeffff,
  amber = 0xffad37;
const lit = (color) => new T.MeshBasicMaterial({ color });
const ice = lit(cyan),
  core = lit(white),
  sun = lit(amber);
const ball = new T.IcosahedronGeometry(1, 2),
  hoop = new T.TorusGeometry(1, 0.052, 8, 48);
function attach(parent, geo, m, size) {
  const o = new T.Mesh(geo, m);
  o.scale.setScalar(size);
  parent.add(o);
  return o;
}
let glowMap;
function glow(group, color, width, opacity) {
  if (!glowMap) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d"),
      g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [k, a] of [
      [0, 1],
      [0.12, 0.81],
      [0.4, 0.29],
      [0.7, 0.068],
      [1, 0],
    ])
      g.addColorStop(k, "rgba(255,255,255," + a + ")");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    glowMap = new T.CanvasTexture(c);
  }
  const o = new T.Sprite(
    new T.SpriteMaterial({
      map: glowMap,
      color,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      opacity,
    }),
  );
  group.add(o);
  o.scale.setScalar(width);
  return o;
}
export function gauntlet(parent, piece, badge) {
  const root = new T.Group();
  parent.add(root);
  root.position.set(-0.067, -0.18, -0.023);
  const shell = 0x1b263e,
    steel = 0x93a7b8,
    porcelain = 0xe7ecf0;
  piece(root, shell, 0, 0, 0, 0.138, 0.33, 0.186);
  const mark = badge("P 41", "#d1ffff", "#102239");
  const plate = piece(root, mark, -0.081, 0.033, 0, 0.125, 0.043, 0.005);
  plate.rotation.set(0, -PI / 2, -PI / 2);
  for (let k of [-1, 1]) {
    piece(
      root,
      porcelain,
      -0.018,
      0.013,
      k * 0.093,
      0.115,
      0.233,
      0.045,
    ).rotation.x = k * 0.09;
    piece(root, ice, -0.076, 0.008, k * 0.071, 0.012, 0.209, 0.019);
    for (let j = 0; j < 3; j++)
      piece(
        root,
        steel,
        -0.081,
        0.118 - 0.034 * j,
        k * 0.103,
        0.019,
        0.012,
        0.043,
      ).rotation.z = 0.2;
  }
  const heart = new T.Group();
  root.add(heart);
  heart.position.set(0, -0.206, 0);
  const petals = [];
  for (let i = 0; i < 5; i++) {
    let link = new T.Group();
    heart.add(link);
    link.rotation.y = (i * PI * 2) / 5;
    const wing = new T.Group();
    link.add(wing);
    wing.position.z = 0.119;
    piece(wing, shell, 0, 0, 0, 0.069, 0.219, 0.052);
    piece(
      wing,
      i % 2 ? steel : porcelain,
      0,
      -0.018,
      0.026,
      0.062,
      0.156,
      0.028,
    );
    piece(wing, ice, 0, -0.024, 0.044, 0.016, 0.124, 0.009);
    piece(wing, sun, 0, -0.099, 0.018, 0.058, 0.021, 0.039);
    petals.push(wing);
  }
  let halo = attach(heart, hoop, ice, 0.127),
    second = attach(heart, hoop, core, 0.106);
  halo.rotation.x = second.rotation.x = PI / 2;
  halo.position.y = -0.078;
  second.position.y = -0.108;
  let pearl = attach(heart, ball, core, 0.052);
  pearl.position.y = -0.133;
  let shine = glow(heart, cyan, 0.53, 0.61);
  shine.position.y = -0.135;
  return {
    heart,
    halo,
    tick(time, power) {
      heart.rotation.y = time * 1.5 + power * 1.38;
      for (let wing of petals) {
        wing.rotation.x = -0.16 - power * 0.62;
        wing.position.z = 0.102 + power * 0.032;
      }
      halo.scale.setScalar(0.113 + 0.063 * power);
      second.rotation.z = power * 0.59;
      pearl.scale.setScalar(0.048 + power * 0.052 + 0.005 * sin(time * 8));
      shine.material.opacity = 0.5 + power * 0.47;
      shine.scale.setScalar(0.4 + power * 0.76);
    },
  };
}
export function effects(scene) {
  const flashes = [],
    free = [],
    pulses = [];
  const sparkGeo = new T.OctahedronGeometry(1, 0);
  const disk = new T.RingGeometry(0.95, 1, 48);
  const trailShape = new T.ConeGeometry(0.075, 1.86, 10, 1, true);
  trailShape.rotateX(-PI / 2);
  const trailMat = new T.MeshBasicMaterial({
    color: cyan,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
  });
  function bolt() {
    const o = pulses.pop() || new T.Group();
    if (!o.children.length) {
      attach(o, ball, core, 0.093);
      attach(o, hoop, ice, 0.144);
      glow(o, cyan, 0.87, 0.91);
      attach(o, trailShape, trailMat, 1).position.z = -0.94;
      let streak = attach(o, ball, core, 1);
      streak.scale.set(0.029, 0.029, 0.59);
      streak.position.z = -0.51;
    }
    scene.add(o);
    return o;
  }
  function release(o) {
    scene.remove(o);
    pulses.push(o);
  }
  function burst(point, angle, kind) {
    const o = free.pop() || new T.Group();
    if (!o.children.length) {
      const ring = new T.Mesh(
        disk,
        new T.MeshBasicMaterial({
          transparent: true,
          blending: T.AdditiveBlending,
          depthWrite: false,
          side: T.DoubleSide,
        }),
      );
      o.add(ring);
      glow(o, cyan, 1, 1);
      for (let j = 0; j < 16; j++) attach(o, sparkGeo, j % 2 ? ice : core, 1);
    }
    o.position.copy(point);
    o.rotation.y = angle;
    const blue = kind === "pulse" || kind === "dash";
    const [ring, light, ...sparks] = o.children;
    ring.material.color.set(blue ? cyan : amber);
    light.material.color.copy(ring.material.color);
    for (let [i, s] of sparks.entries())
      s.material = i % 3 ? (blue ? ice : sun) : core;
    ring.scale.setScalar(0.1);
    ring.material.opacity = 0.9;
    light.scale.setScalar(0.48);
    light.material.opacity = 0.97;
    for (let s of sparks) s.scale.setScalar(0);
    scene.add(o);
    flashes.push({
      o,
      t: 0,
      d: kind === "finish" ? 0.37 : kind === "dash" ? 0.29 : 0.23,
      size: kind === "finish" ? 1.44 : kind === "dash" ? 0.57 : 1,
    });
  }
  function tick(dt) {
    for (let i = flashes.length - 1; i >= 0; i--) {
      let item = flashes[i],
        { o, d, size } = item;
      item.t += dt;
      let f = min(1, item.t / d),
        u = 1 - (1 - f) ** 3;
      const [ring, light, ...sparks] = o.children;
      ring.scale.setScalar((0.083 + u * 0.5) * size);
      ring.material.opacity = (1 - f) ** 2;
      light.scale.setScalar((0.43 + u * 1.23) * size);
      light.material.opacity = (1 - f) ** 3;
      for (let [j, s] of sparks.entries()) {
        const a = j * 2.4,
          r = (0.11 + u * (0.31 + (0.31 * (j % 5)) / 4)) * size;
        s.position.set(
          sin(a) * r,
          cos(a) * r - 0.15 * f * f,
          sin(j * 52) * r * 0.76,
        );
        s.rotation.set(0.38 * cos(j), 0, -a);
        s.scale.setScalar(0.026 * (1 - f) * size);
        s.scale.y *= 3 + (j % 5);
      }
      if (f === 1) {
        scene.remove(o);
        flashes.splice(i, 1);
        free.push(o);
      }
    }
  }
  return { burst, tick, bolt, release };
}

export function indicator(limbs) {
  const cues = limbs.map(({ elbow, calf, k }) => {
    let mitt = glow(elbow, 0xff4728, 0.51, 0);
    mitt.position.y = -0.37;
    let boot = glow(calf, 0xff7827, 0.65, 0);
    boot.position.y = -0.41;
    return { mitt, boot, k };
  });
  return (p) => {
    const f =
      p.state === "ready"
        ? 0.24 + (0.62 * p.timer) / p.duration
        : p.state === "strike"
          ? Math.max(0, 1 - p.timer / p.duration)
          : 0;
    for (const { mitt, boot, k } of cues) {
      mitt.visible = !p.kick && p.side === k && f > 0;
      boot.visible = p.kick && p.side === k && f > 0;
      mitt.material.opacity = boot.material.opacity = f;
    }
  };
}
