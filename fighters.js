import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
const { PI, sin, cos, min, max } = Math;
const vertexMat = new T.MeshLambertMaterial({ vertexColors: true });
// Bake rigid details in joint-local space, leaving animated links and decals separate.
function batchJoint(parent) {
  const pieces = parent.children.filter(
    (n) =>
      n.isMesh &&
      n.material.isMeshLambertMaterial &&
      !n.material.map &&
      !n.material.transparent,
  );
  if (pieces.length < 2) return;
  const geos = pieces.map((n) => {
    n.updateMatrix();
    const geo = n.geometry.index
      ? n.geometry.toNonIndexed()
      : n.geometry.clone();
    geo.applyMatrix4(n.matrix);
    for (let a of Object.keys(geo.attributes))
      if (!["position", "normal"].includes(a)) geo.deleteAttribute(a);
    const count = geo.attributes.position.count,
      colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) n.material.color.toArray(colors, i * 3);
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
    return geo;
  });
  const merged = new T.Mesh(mergeGeometries(geos), vertexMat);
  merged.castShadow = merged.receiveShadow = true;
  parent.remove(...pieces);
  parent.add(merged);
  for (let g of geos) g.dispose();
}
const accents = [0x7fffff, 0xff6732].map(
  (color) => new T.MeshBasicMaterial({ color }),
);

export function outfit({
  g,
  chest,
  head,
  limbs,
  main,
  piece,
  cloth,
  oval,
  joint,
  badge,
}) {
  const night = 0x131928,
    leather = 0x283349,
    white = 0xf2ebe0,
    steel = 0x9aa8b9,
    hot = main ? 0xf55a12 : 0xd1263c,
    deep = main ? 0xaf3617 : 0x630e25,
    glow = accents[main ? 0 : 1];
  const hair = main ? 0x201925 : 0xd6d8e1;
  const logo = badge(
    main ? "041" : "IX",
    main ? "#f9fcfd" : "#ffda98",
    main ? "#172439" : "#721526",
  );
  // Directional locks, lower brow line and asymmetrical ear pieces
  for (let k of [-1, 1]) {
    oval(
      head,
      0x452c32,
      k * 0.055,
      0.163,
      0.131,
      0.038,
      0.006,
      0.006,
    ).rotation.z = 0.24 * k;
    oval(head, night, k * 0.135, 0.118, -0.006, 0.019, 0.045, 0.033);
    piece(head, glow, k * 0.154, 0.12, -0.003, 0.006, 0.023, 0.011);
    for (let j = 0; j < 5; j++) {
      let lock = oval(
        head,
        j % 2 ? hair : main ? 0x322633 : 0x8e97ae,
        k * (0.112 - 0.005 * j),
        0.188 + 0.012 * j,
        -0.026 * j,
        0.029,
        0.064,
        0.044,
      );
      lock.rotation.x = -0.58;
      lock.rotation.z = -k * 0.24;
    }
  }
  if (!main) {
    oval(head, hair, 0, 0.246, -0.004, 0.151, 0.128, 0.165);
    for (let j = -6; j <= 6; j++) {
      let t = j / 6,
        lock = oval(
          head,
          [0xadb2c5, 0xe9e6de, 0xc5ccdb][(j + 6) % 3],
          t * 0.118,
          0.291 - 0.042 * t * t,
          0.047 - 0.03 * t * t,
          0.037,
          0.108 + 0.014 * cos(j * 8),
          0.051,
        );
      lock.rotation.set(-0.73 + 0.17 * cos(j), 0, -0.41 - t * 0.48);
    }
    cloth(head, deep, [
      [0.185, 0.141, 0.154],
      [0.22, 0.147, 0.161],
      [0.245, 0.145, 0.158],
    ]);
    piece(head, logo, 0, 0.215, 0.161, 0.064, 0.029, 0.009);
    for (let j = 0; j < 3; j++)
      oval(
        head,
        white,
        -0.074 + 0.029 * j,
        0.244,
        0.134,
        0.023,
        0.064,
        0.023,
      ).rotation.z = -0.59;
    cloth(chest, night, [
      [0.025, 0.193, 0.141],
      [0.12, 0.205, 0.147],
      [0.25, 0.203, 0.146],
      [0.38, 0.249, 0.169],
      [0.475, 0.257, 0.146],
      [0.535, 0.194, 0.126],
    ]);
    for (let k of [-1, 1]) {
      piece(
        chest,
        hot,
        k * 0.104,
        0.382,
        0.157,
        0.071,
        0.339,
        0.038,
      ).rotation.z = k * -0.41;
      piece(
        chest,
        white,
        k * 0.143,
        0.452,
        0.163,
        0.023,
        0.185,
        0.029,
      ).rotation.z = k * -0.41;
      piece(
        chest,
        hot,
        k * 0.085,
        0.326,
        -0.162,
        0.073,
        0.335,
        0.032,
      ).rotation.z = k * -0.54;
      oval(chest, deep, k * 0.06, 0.531, -0.161, 0.081, 0.055, 0.057);
    }
    piece(chest, logo, 0, 0.377, 0.181, 0.087, 0.059, 0.014);
    cloth(chest, deep, [
      [0.48, 0.162, 0.152],
      [0.53, 0.189, 0.166],
      [0.601, 0.121, 0.113],
    ]);
    for (let k of [-1, 1])
      oval(chest, hot, 0, 0.549, -0.012, 0.188, 0.044, 0.163).rotation.z =
        k * 0.18;
    g.scale.set(1.065, 1.035, 1.065);
  } else {
    // Cap stitching, smoked lenses, jacket piping and layered waist harness
    for (let k of [-1, 1]) {
      oval(
        head,
        night,
        k * 0.061,
        0.152,
        0.131,
        0.069,
        0.027,
        0.014,
      ).rotation.z = 0.118 * k;
      oval(
        head,
        0x19506b,
        k * 0.059,
        0.151,
        0.142,
        0.055,
        0.019,
        0.008,
      ).rotation.z = 0.118 * k;
      piece(
        head,
        glow,
        k * 0.06,
        0.161,
        0.151,
        0.071,
        0.004,
        0.004,
      ).rotation.z = 0.118 * k;
      piece(head, steel, k * 0.15, 0.265, 0, 0.006, 0.014, 0.024);
      piece(
        chest,
        deep,
        k * 0.172,
        0.193,
        0.039,
        0.034,
        0.188,
        0.096,
      ).rotation.z = -k * 0.12;
      piece(
        chest,
        white,
        k * 0.079,
        0.321,
        -0.317,
        0.125,
        0.013,
        0.009,
      ).rotation.z = -k * 0.32;
    }
    piece(head, night, 0, 0.156, 0.15, 0.025, 0.012, 0.006);
  }
  cloth(chest, night, [
    [0.022, 0.201, 0.158],
    [0.094, 0.208, 0.157],
  ]);
  piece(chest, steel, 0, 0.06, 0.164, 0.106, 0.058, 0.024);
  piece(chest, night, 0, 0.06, 0.178, 0.075, 0.035, 0.012);
  piece(chest, glow, 0, 0.06, 0.187, 0.046, 0.008, 0.006);
  for (const { k, arm, elbow, leg, calf } of limbs) {
    // Shoulder yoke, quilted side panels, overlaid gloves and knuckle pads.
    oval(arm, deep, k * 0.017, -0.029, 0, 0.103, 0.109, 0.107);
    oval(arm, main ? leather : white, k * 0.03, -0.022, 0, 0.101, 0.086, 0.112);
    piece(arm, hot, k * 0.124, -0.029, 0.01, 0.023, 0.089, 0.128).rotation.x =
      0.19;
    piece(arm, glow, k * 0.136, -0.012, 0.012, 0.01, 0.012, 0.089);
    if (!main)
      cloth(arm, night, [
        [-0.342, 0.085, 0.087],
        [-0.307, 0.09, 0.1],
        [-0.15, 0.095, 0.103],
        [-0.092, 0.088, 0.103],
      ]);
    for (let i = 0; i < 3; i++)
      cloth(arm, i === 0 ? night : main ? deep : hot, [
        [-0.293 + i * 0.038, 0.078, 0.09],
        [-0.277 + i * 0.038, 0.081, 0.091],
      ]);
    cloth(elbow, leather, [
      [-0.302, 0.067, 0.068],
      [-0.198, 0.079, 0.081],
      [-0.082, 0.089, 0.093],
      [-0.03, 0.088, 0.094],
    ]);
    oval(elbow, night, 0, -0.048, -0.073, 0.075, 0.082, 0.043);
    for (let j = 0; j < 3; j++)
      piece(
        elbow,
        main ? steel : hot,
        k * (0.079 - j * 0.005),
        -0.115 - j * 0.041,
        0.006,
        0.028,
        0.028,
        0.124,
      ).rotation.x = -0.18;
    cloth(elbow, main ? night : deep, [
      [-0.354, 0.071, 0.076],
      [-0.26, 0.083, 0.086],
      [-0.227, 0.079, 0.084],
    ]);
    cloth(elbow, main ? 0xffa82e : white, [
      [-0.281, 0.084, 0.087],
      [-0.259, 0.085, 0.089],
    ]);
    oval(elbow, main ? night : hot, 0, -0.351, 0, 0.08, 0.09, 0.088);
    oval(elbow, night, -k * 0.062, -0.34, 0.038, 0.032, 0.054, 0.039);
    for (let j = 0; j < 4; j++) {
      piece(
        elbow,
        main ? leather : deep,
        k * 0.014,
        -0.408,
        0.055 - 0.036 * j,
        0.111,
        0.052,
        0.033,
      );
      piece(
        elbow,
        main ? steel : white,
        k * 0.055,
        -0.394,
        0.055 - 0.036 * j,
        0.038,
        0.035,
        0.026,
      );
    }
    piece(elbow, hot, k * 0.075, -0.344, 0, 0.029, 0.074, 0.087);
    piece(elbow, glow, k * 0.092, -0.347, 0, 0.01, 0.012, 0.062);
    // Stitched outer seams, knee panels, ankle cuffs and soles.
    piece(leg, hot, k * 0.097, -0.178, -0.036, 0.019, 0.224, 0.028).rotation.x =
      0.17;
    piece(leg, night, k * 0.006, -0.315, 0.012, 0.164, 0.068, 0.163);
    oval(calf, night, 0, -0.029, 0.051, 0.085, 0.103, 0.067);
    oval(calf, main ? leather : deep, 0, -0.025, 0.087, 0.071, 0.081, 0.042);
    piece(calf, steel, 0, -0.048, 0.128, 0.081, 0.012, 0.008);
    cloth(calf, night, [
      [-0.399, 0.07, 0.071],
      [-0.331, 0.079, 0.081],
      [-0.24, 0.071, 0.073],
    ]);
    cloth(calf, hot, [
      [-0.307, 0.079, 0.08],
      [-0.284, 0.078, 0.079],
    ]);
    piece(calf, main ? night : hot, 0, -0.4, 0.076, 0.157, 0.079, 0.212);
    piece(calf, steel, 0, -0.433, 0.153, 0.14, 0.025, 0.058);
    for (let j = 0; j < 3; j++)
      piece(
        calf,
        white,
        k * 0.078,
        -0.399,
        0.035 + j * 0.034,
        0.015,
        0.048,
        0.017,
      ).rotation.x = 0.43;
  }

  const tails = [];
  if (!main) {
    for (let k of [-1, 1]) {
      const link = joint(chest, k * 0.046, 0.54, -0.172);
      piece(link, k === 1 ? hot : deep, 0, -0.221, 0, 0.072, 0.455, 0.02);
      piece(link, white, 0, -0.411, -0.011, 0.074, 0.011, 0.006);
      tails.push(link);
    }
  }

  g.details = (time, effort) => {
    tails.forEach((link, i) =>
      link.rotation.set(
        0.47 + effort * 0.56 + 0.13 * sin(time * 7 + i),
        0,
        (i ? -0.4 : 0.28) + 0.13 * cos(6 * time + i),
      ),
    );
  };
}

export function pack(chest, head, limbs) {
  for (let parent of [
    head,
    chest,
    ...limbs.flatMap((l) => [l.arm, l.elbow, l.leg, l.calf, l.ankle]),
  ])
    batchJoint(parent);
}

let shadow;
export function footprint(g) {
  if (!shadow) {
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const ctx = c.getContext("2d"),
      r = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    r.addColorStop(0, "#080b1b99");
    r.addColorStop(0.52, "#06051855");
    r.addColorStop(1, "#00000000");
    ctx.fillStyle = r;
    ctx.fillRect(0, 0, 96, 96);
    shadow = new T.MeshBasicMaterial({
      map: new T.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
    });
  }
  const plane = new T.Mesh(new T.PlaneGeometry(1.26, 1.15), shadow);
  plane.position.y = 0.046;
  plane.rotation.x = -Math.PI / 2;
  g.add(plane);
  g.shadowPad = plane;
}
