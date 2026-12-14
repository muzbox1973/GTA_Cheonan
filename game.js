import { outfit, pack, footprint } from "./fighters.js";
import {
  installMotion,
  RUN_SPEED,
  WALK_SPEED,
  strideLength,
} from "./motion.js";
import { gauntlet, indicator, effects as createEffects } from "./pulse.js";
import {
  rigFighter,
  recovering,
  labels,
  setState,
  beginFight,
  takeHit,
  advanceFighter,
} from "./rival.js";
import { createSound } from "./sound.js";
import { tower, towerFloors } from "./skyline.js";
import { createDamage, types } from "./damage.js";
import {
  rect,
  depth,
  register,
  nearby,
  enters,
  obstructed,
  blocked,
} from "./collision.js";
import { sites, blocks } from "./landmarks.js";
import * as T from "three";
const $ = (id) => document.getElementById(id),
  { sin, cos, atan2, hypot, min, max, abs, PI } = Math,
  clamp = (x, a, b) => min(b, max(a, x));
let seed = 178,
  rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
  pick = (a) => a[Math.floor(rand() * a.length)];
const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(64, 1, 0.2, 760),
  renderer = new T.WebGLRenderer({ antialias: true });
document.body.prepend(renderer.domElement);
function resize() {
  renderer.setPixelRatio(min(devicePixelRatio, 1.6));
  renderer.setSize(innerWidth, innerHeight);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
}
onresize = resize;
resize();
scene.background = new T.Color(0xffd9b9);
scene.fog = new T.FogExp2(0xffdcc4, 0.0027);
const solar = new T.Vector3(-0.18, 0.245, -0.95).normalize();
const sky = new T.Mesh(
  new T.SphereGeometry(705, 32, 24),
  new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 dir;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 f=fract(p),i=floor(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float clouds(vec2 p){float t=0.,a=.53;for(int i=0;i<6;i++){t+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+71.;a*=.5;}return t;}
void main(){
vec3 n=normalize(dir);float h=max(n.y,0.);float d=distance(n,normalize(vec3(-.18,.245,-.95)));
vec3 col=mix(vec3(1.,.85,.73),vec3(.23,.52,.81),1.-exp(-h*3.8));
vec2 p=n.xz/(h+.045)*vec2(1.8,3.);
float c=clouds(p);
col=mix(col,mix(vec3(.88,.87,.92),vec3(1.,.96,.87),smoothstep(.4,.75,c)),smoothstep(.475,.78,c)*smoothstep(.0,.17,h)*.84);
col+=vec3(1.,.61,.28)*.48*exp(-d*4.)+vec3(1.,.88,.62)*.7*exp(-d*19.);
col+=vec3(1.)*(1.-smoothstep(.023,.026,d));
gl_FragColor=vec4(col,1.);}`,
  }),
);
scene.add(sky);
scene.add(new T.HemisphereLight(0xe1edff, 0xc8bfd0, 1.58));
let sun = new T.DirectionalLight(0xffdfae, 3.45);
scene.add(sun, sun.target);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
sun.castShadow = true;
Object.assign(sun.shadow.camera, {
  left: -51,
  right: 51,
  top: 51,
  bottom: -51,
  near: 1,
  far: 350,
});
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.035;
sun.shadow.bias = -0.00014;
let noiseSeed = 193;
const rng = () => (noiseSeed = (noiseSeed * 48271) % 2147483647) / 2147483647;

const cube = new T.BoxGeometry(),
  ball = new T.IcosahedronGeometry(1, 0),
  mats = new Map(),
  batch = new Map();
function mat(c) {
  if (c.isMaterial) return c;
  if (!mats.has(c)) mats.set(c, new T.MeshLambertMaterial({ color: c }));
  return mats.get(c);
}
const damage = createDamage(scene, () => (anchor.x = -1000), impact);
let owner = null;
function box(g, c, x, y, z, w, h, d, a = 0, geo = cube) {
  let body;
  if (!g && geo === cube && y + h / 2 > 0.21 && y - h / 2 < 1.8)
    body = register(x, z, w, d, a, y + h / 2, c);
  let m = mat(c),
    o = g ? new T.Mesh(geo, m) : new T.Object3D();
  o.position.set(x, y, z);
  o.scale.set(w, h, d);
  o.rotation.y = a;
  if (g) {
    o.castShadow = o.receiveShadow = true;
    g.add(o);
  } else {
    let key = m.uuid + geo.uuid;
    if (!batch.has(key)) batch.set(key, { geo, m, arr: [] });
    o.updateMatrix();
    damage.attach(owner, body, o.matrix, geo, m);
    batch.get(key).arr.push(o.matrix);
  }
  return o;
}
function canvas(w, h) {
  let c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d");
}
function texture(ctx) {
  let t = new T.CanvasTexture(ctx.canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return new T.MeshLambertMaterial({ map: t });
}
const nodes = [],
  edges = [],
  pt = (x, z) => ({ x, z }),
  dist = (a, b) => hypot(a.x - b.x, a.z - b.z);
function road(name, w, ...points) {
  let last;
  for (let [x, z] of points) {
    let n = nodes.find((p) => p.x === x && p.z === z);
    if (!n) {
      n = { x, z, links: [] };
      nodes.push(n);
    }
    if (last) {
      let a = last,
        b = n,
        l = dist(a, b),
        u = (x - a.x) / l,
        v = (z - a.z) / l,
        e = { a, b, u, v, l, w, name };
      edges.push(e);
      a.links.push([b, l]);
      b.links.push([a, l]);
    }
    last = n;
  }
}
road(
  "동서대로",
  25,
  [22, 318],
  [160, 343],
  [262, 355],
  [420, 372],
  [580, 392],
  [755, 409],
  [800, 413],
  [918, 425],
  [1012, 433],
  [1090, 440],
  [1180, 448],
);
road(
  "성정공원5로",
  13,
  [40, 11],
  [189, 21],
  [298, 29],
  [403, 38],
  [500, 47],
  [613, 59],
  [830, 76],
  [1050, 97],
  [1177, 107],
);
road("성정공원4길", 12, [602, 170], [820, 190], [1037, 211], [1170, 222]);
road("성정공원3길", 12, [592, 270], [811, 292], [1025, 311]);
road("성정공원2길", 14, [830, 76], [820, 190], [811, 292], [800, 413]);
road(
  "성정중4길",
  11,
  [30, 176],
  [174, 193],
  [189, 234],
  [278, 242],
  [380, 249],
  [370, 367],
);
road("성정중6길", 11, [298, 29], [278, 242]);
road("성정두정로", 12, [403, 38], [384, 210], [380, 249]);
road("성정공원로", 11, [384, 210], [482, 218], [596, 227]);
road("성정길", 10, [500, 47], [482, 218]);
road(
  "서부20길",
  12,
  [142, 453],
  [241, 470],
  [398, 500],
  [558, 535],
  [721, 567],
  [887, 600],
  [970, 615],
  [1053, 631],
  [1140, 648],
);
road(
  "서부21길",
  11,
  [250, 422],
  [408, 447],
  [569, 471],
  [734, 497],
  [902, 522],
);
road(
  "서부18길",
  11,
  [225, 545],
  [382, 577],
  [540, 608],
  [706, 640],
  [871, 675],
  [954, 690],
  [1100, 715],
);
road("봉정로", 13, [32, 578], [116, 594], [211, 615], [367, 647], [526, 679]);
road("서부17길", 11, [20, 742], [88, 755], [185, 776], [340, 796]);
road("서부16길", 11, [197, 699], [354, 729]);
road(
  "서부13길",
  11,
  [262, 355],
  [250, 422],
  [241, 470],
  [225, 545],
  [211, 615],
  [197, 699],
  [185, 776],
);
road(
  "서부9길",
  12,
  [420, 372],
  [408, 447],
  [398, 500],
  [382, 577],
  [367, 647],
  [354, 729],
  [340, 796],
);
road("서부5길", 12, [755, 409], [734, 497], [721, 567], [706, 640]);
road(
  "서부6길",
  12,
  [918, 425],
  [902, 522],
  [887, 600],
  [871, 675],
  [854, 753],
  [844, 800],
);
road(
  "두정로",
  18,
  [1050, 97],
  [1037, 211],
  [1025, 311],
  [1012, 433],
  [970, 615],
  [954, 690],
  [938, 767],
  [932, 799],
);
road("봉정로2길", 11, [854, 753], [938, 767], [1034, 787]);
road("두정1길", 11, [1090, 440], [1053, 631]);
road("봉정로", 16, [1180, 613], [1140, 648], [1100, 715], [1034, 787]);
road(
  "서부대로",
  18,
  [189, 21],
  [174, 193],
  [160, 343],
  [142, 453],
  [116, 594],
  [88, 755],
);
road(
  "서부3길",
  16,
  [613, 59],
  [602, 170],
  [596, 227],
  [592, 270],
  [580, 392],
  [569, 471],
  [558, 535],
  [540, 608],
  [526, 679],
  [499, 800],
);
function project(p, e) {
  let t = clamp((p.x - e.a.x) * e.u + (p.z - e.a.z) * e.v, 0, e.l);
  return { ...pt(e.a.x + t * e.u, e.a.z + t * e.v), t, e };
}
function nearest(p) {
  let best = 1e6,
    r;
  for (let e of edges) {
    let q = project(p, e),
      d = dist(p, q) - e.w / 2;
    if (d < best) {
      best = d;
      r = q;
    }
  }
  return r;
}
const ground = canvas(4080, 2774);
ground.scale(3.4, 3.4);
ground.fillStyle = "#b8b7ae";
ground.fillRect(0, 0, 1200, 816);
function line(c, list, color, w, dash = []) {
  c.beginPath();
  for (let p of list) c.lineTo(p.x, p.z);
  c.lineWidth = w;
  c.strokeStyle = color;
  c.setLineDash(dash);
  c.stroke();
  c.setLineDash([]);
}
ground.lineCap = "round";
ground.fillStyle = "#ada699";
ground.fillRect(0, 0, 1200, 816);
for (let [pad, c] of [
  [6, "#bab7b2"],
  [0.6, "#5b5654"],
  [0, "#444654"],
])
  for (let e of edges) line(ground, [e.a, e.b], c, e.w + pad);
ground.lineCap = "butt";
const paint = [0xfab034, 0xe4e6e2, 0xaaa79d, 0x373e48, 0xede4ce].map(
  (color) => new T.MeshLambertMaterial({ color }),
);
function shade(x, z, w, h, k = 0.5) {
  ground.save();
  ground.translate(x, z);
  ground.scale(w, h);
  let gradient = ground.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, "rgba(17,16,30," + k + ")");
  gradient.addColorStop(1, "rgba(17,16,30,0)");
  ground.fillStyle = gradient;
  ground.fillRect(-1, -1, 2, 2);
  ground.restore();
}
for (let { a, b, w, l, u, v } of edges) {
  let angle = -atan2(v, u);
  function mark(i, t, s, length, width, height = 0.016, offset = 0) {
    box(
      null,
      paint[i],
      a.x + u * t - v * s,
      offset + height / 2,
      a.z + v * t + u * s,
      length,
      height,
      width,
      angle,
    );
  }
  let c = ground;
  c.save();
  c.translate(a.x, a.z);
  c.rotate(-angle);
  for (let k of [-1, 1]) {
    if (l < 27) continue;
    mark(0, l / 2, k * 0.19, l - 27, 0.145);
    mark(1, l / 2, k * (w / 2 - 0.42), l - 25, 0.14);
    mark(2, l / 2, k * (w / 2 + 0.14), l - 26, 0.28, 0.157);
    mark(3, l / 2, k * (w / 2 - 0.12), l - 26, 0.21, 0.011);
    if (w > 15)
      for (let x = 16; x < l - 15; x += 7) mark(1, x, (k * w) / 4, 3, 0.15);
    for (let t = 17; t < l - 16; t += 18) {
      mark(3, t, k * (w / 2 - 0.22), 0.78, 0.35, 0.02);
      for (let j = 0; j < 6; j++)
        mark(2, t - 0.3 + j * 0.12, k * (w / 2 - 0.22), 0.045, 0.32, 0.025);
    }
    for (let i of [-1, 1])
      for (let j = 0; j < 6; j++)
        line(
          c,
          [
            pt(1, k * (w / 8 + i * 0.8 + j * 0.09)),
            pt(l - 1, k * (w / 8 + i * 0.8 + j * 0.09)),
          ],
          "#15132209",
          1 - j * 0.13,
        );
  }
  if (l > 39)
    for (let x of [11, l - 11]) {
      for (let j = -w / 2 + 1; j < w / 2 - 0.5; j += 1.13)
        mark(1, x, j, 3.2, 0.58);
      mark(
        1,
        x === 11 ? 13.4 : l - 13.4,
        x === 11 ? w / 4 : -w / 4,
        w * 0.022,
        w / 2 - 0.7,
      );
    }
  c.restore();
}
let grit = canvas(512, 512),
  pix = grit.createImageData(512, 512);
for (let i = 0; i < pix.data.length; i += 4) {
  let v = 125 + (rng() + rng() + rng() - 1.5) * 79;
  pix.data.set([v, v, v, 255], i);
}
grit.putImageData(pix, 0, 0);
for (let i = 0; i < 19; i++) {
  let x = rng() * 512,
    y = rng() * 512;
  grit.beginPath();
  grit.moveTo(x, y);
  for (let j = 0; j < 14; j++)
    grit.lineTo((x += rng() * 6), (y += rng() * 10 - 5));
  grit.strokeStyle = "#15151a66";
  grit.lineWidth = rng() * 1.4;
  grit.stroke();
}
let gravel = new T.CanvasTexture(grit.canvas);
gravel.wrapS = gravel.wrapT = T.RepeatWrapping;
gravel.anisotropy = 8;
let paving = texture(ground);
paving.onBeforeCompile = (s) => {
  s.uniforms.gravel = { value: gravel };
  s.fragmentShader =
    "uniform sampler2D gravel;\n" +
    s.fragmentShader.replace(
      "#include <map_fragment>",
      `
#include <map_fragment>
vec2 st=vMapUv*vec2(1200.,816.);
vec2 tile=fract(st*1.5);
float sidewalk=smoothstep(.125,.22,diffuseColor.r);
float joint=smoothstep(0.,.036,min(tile.x,tile.y)+.5*fwidth(st.x));
float fleck=texture2D(gravel,st*.16).r;
float variation=texture2D(gravel,st*.002).r;
float fine=texture2D(gravel,st*.46).r;
diffuseColor.rgb*=(.97+1.02*(fleck-.49)+.47*(variation-.49)+.58*(fine-.49))*(1.-sidewalk*(1.-joint)*.45);
`,
    );
};
let floor = new T.Mesh(new T.PlaneGeometry(1200, 816), paving);
floor.rotation.x = -PI / 2;
floor.position.set(600, 0, 408);
floor.receiveShadow = true;
scene.add(floor);
box(null, 0x789475, 600, -1.1, 408, 2400, 2, 2000);

const signs = [
  "성정약국",
  "천안 부동산",
  "호두과자",
  "두정 모터스",
  "24시 편의점",
  "청춘 노래방",
  "명가국밥",
  "서울치과",
  "CAFE  041",
  "한빛학원",
  "성정마트",
  "천안호텔",
  "성정공원",
  "롯데마트",
  "천안서초등학교",
  "신라스테이",
  "성정2동",
  "동서대로 ↑",
  "대우목화",
  "정성 세탁",
  "김밥천국",
  "학산리젠다빌 3차",
  "프라지움 11차",
  "건일아파트",
];
const boards = signs.map((s, i) => {
  let c = canvas(512, 110);
  c.fillStyle = [
    "#09876b",
    "#20437a",
    "#bb3b2c",
    "#242d44",
    "#7636aa",
    "#e95142",
    "#164959",
    "#2962a4",
  ][i % 8];
  c.fillRect(0, 0, 512, 110);
  c.fillStyle = "white";
  c.font = "900 73px Malgun Gothic";
  c.textAlign = "center";
  c.fillText(s, 256, 81, 475);
  return texture(c);
});
const solids = [],
  trees = [0x588849, 0x408059, 0x80a84b],
  walls = [0xe7d6bf, 0xacc4c8, 0xd4a58a, 0xe3e1da, 0x9aabc1],
  glass = [0x264157, 0x395571, 0x527688];
const leafGeo = new T.IcosahedronGeometry(1, 1);
const leaves = Array.from({ length: 4 }, (_, i) => {
  let c = canvas(256, 256);
  for (let j = 0; j < 1900; j++) {
    let a = rng() * PI * 2,
      r = Math.sqrt(rng()) * 115,
      x = 128 + r * cos(a),
      y = 128 + r * sin(a);
    c.fillStyle =
      "hsl(" +
      ([84, 94, 69, 32][i] + rng() * 16) +
      " 49% " +
      (19 + rng() * 24 + (128 - y) * 0.07) +
      "%)";
    c.beginPath();
    c.ellipse(x, y, 3 + rng() * 9, 2 + rng() * 4, a, 0, PI * 2);
    c.fill();
  }
  let m = texture(c);
  m.side = T.DoubleSide;
  m.alphaTest = 0.48;
  m.alphaToCoverage = true;
  return m;
});
const foliage = new T.PlaneGeometry(1, 1);
function tree(x, z) {
  owner = damage.group("tree");
  let h = 3.4 + rand() * 2,
    kind = Math.floor(rng() * 3.15);
  shade(x, z, 3, 3, 0.68);
  box(null, 0x55443a, x, h / 2, z, 0.26, h, 0.26);
  box(null, 0x484544, x, 0.05, z, 1.32, 0.1, 1.32);
  for (let j = 0; j < 6; j++) {
    let a = j * 2.4 + rng() * 0.83,
      r = 1.56 - j * 0.187,
      X = x + cos(a) * r,
      Z = z + sin(a) * r,
      H = h - 0.5 + j * 0.4 + rng() * 0.68;
    box(null, 0x374b23, X, H, Z, 1.04, 1.02, 0.89, a, leafGeo);
    for (let k = 0; k < 3; k++)
      box(
        null,
        leaves[k === 0 ? kind : kind === 3 ? 3 : (kind + k) % 3],
        X,
        H,
        Z,
        3.62,
        3.38,
        1,
        a + (k * PI) / 3,
        foliage,
      );
  }
  owner = null;
}
const fronts = Array.from({ length: 12 }, (_, i) => {
  let c = canvas(768, 768),
    wall = [
      "#b3aca3",
      "#985c4b",
      "#ece1ca",
      "#566475",
      "#ccc9bf",
      "#a9927f",
      "#928a83",
      "#e2d6c6",
      "#72737b",
      "#d1cac5",
      "#8b8279",
      "#ebe7db",
    ][i];
  function rect(x, y, w, h, col) {
    c.fillStyle = col;
    c.fillRect(x, y, w, h);
  }
  function gradient(y, h, a, b) {
    let g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    return g;
  }
  rect(0, 0, 768, 768, wall);
  for (let y = 0; y < 768; y += 16)
    for (let x = -16; x < 768; x += 38) {
      rect(
        x + (y % 32 ? 16 : 0),
        y,
        37,
        15,
        "rgba(0,0,0," + rng() * 0.089 + ")",
      );
    }
  for (let i = 0; i < 14000; i++)
    rect(rng() * 768, rng() * 768, 1, 2, "#15182018");
  let cols = 4 + (i % 4),
    rows = 3 + (i % 3),
    W = 768 / cols,
    H = 768 / rows;
  for (let y = 0; y < 768 - 1; y += H) {
    rect(0, y, 768, 4, "#23252a70");
    rect(0, y + 3, 768, 17, gradient(y, 17, "#13182366", "#12161f00"));
    for (let j = 0; j < cols; j++) {
      let x = j * W,
        w = W * (i % 2 ? 0.88 : 0.74),
        h = H * (i % 3 ? 0.65 : 0.82),
        p = x + (W - w) / 2,
        q = y + H * 0.12;
      rect(p - 5, q - 6, w + 10, h + 10, "#303538");
      rect(
        p,
        q,
        w,
        h,
        gradient(
          q,
          h,
          rng() > 0.35 ? "#6994ab" : "#bbbed0",
          rng() > 0.82 ? "#e8b576" : "#25394d",
        ),
      );
      rect(p, q, w, 8, "#0b121c80");
      for (let l = 0; l < 8; l++) {
        let r = rng() * h * 0.54;
        rect(p + (l * w) / 8, q + h - r, w / 8, r, "#0c1b2f26");
      }
      if (rng() < 0.38) {
        let r = h * rng() * 0.8;
        rect(p, q, w, r, "#d1d3cc99");
        for (let t = 0; t < r; t += 6) rect(p, q + t, w, 1, "#30333c77");
      }
      rect(p + w * 0.5, q, 4, h, "#303944");
      rect(p, q + h * 0.68, w, 4, "#303944");
      rect(p - 7, q + h, w + 14, 5, "#ddd6ca");
      rect(
        p - 7,
        q + h + 5,
        w + 14,
        11,
        gradient(q + h + 5, 11, "#13162096", "#00000000"),
      );
      if (rng() < 0.18) {
        rect(p, q + h + 6, 43, 25, "#e5e0d6");
        for (let t = 0; t < 6; t++)
          rect(p + 3, q + h + 9 + t * 3, 35, 1.5, "#66666c");
      }
    }
  }
  return texture(c);
});
let shopfronts = boards.map((_, i) => {
  let c = canvas(1024, 256),
    color = [
      "#087965",
      "#30527b",
      "#b04327",
      "#262e3d",
      "#6a3790",
      "#bc4935",
      "#183e49",
      "#376193",
    ][i % 8];
  c.fillStyle = "#182534";
  c.fillRect(0, 0, 1024, 256);
  for (let x = 0; x < 1024; x += 86) {
    let g = c.createLinearGradient(0, 86, 0, 250);
    g.addColorStop(0, "#14263b");
    g.addColorStop(0.5, "#58707a");
    g.addColorStop(1, "#263343");
    c.fillStyle = g;
    c.fillRect(x + 5, 88, 80, 165);
    c.fillStyle = "#ffe7a2";
    c.fillRect(x + 9, 98, 69, 3);
    for (let j = 0; j < 3; j++) {
      c.fillStyle = "#f5e3cba0";
      c.fillRect(x + 5, 173 + j * 25, 80, 3);
      for (let t = 0; t < 10; t++) {
        c.fillStyle = ["#e5c19488", "#e8e6de66", "#da564488"][
          Math.floor(rng() * 3)
        ];
        c.fillRect(x + 6 + 8 * t, 159 + j * 25, 6, 14);
      }
    }
    c.fillStyle = "#ffecd622";
    c.fillRect(x + 7, 89, 5, 166);
  }
  c.fillStyle = color;
  c.fillRect(0, 0, 1024, 82);
  c.fillStyle = "#fff9ec";
  c.font = "900 58px Malgun Gothic";
  c.textAlign = "center";
  c.fillText(signs[i], 512, 61, 680);
  c.fillRect(15, 39, 149, 3);
  c.fillRect(860, 39, 149, 3);
  return texture(c);
});
const elevations = new Map();
function elevation(spec) {
  if (elevations.has(spec.base)) return elevations.get(spec.base);
  let home = spec.base === 18 || spec.base === 23;
  let m = fronts[{ 13: 6, 15: 3, 18: 2, 21: 1, 22: 4, 23: 7 }[spec.base]],
    skin = m.clone();
  let id = fronts.indexOf(m);
  skin.map = m.map.clone();
  skin.map.wrapS = skin.map.wrapT = T.RepeatWrapping;
  skin.map.repeat.set(
    max(1, Math.round(spec.w / 21)),
    (spec.floors - (home ? 0 : 1)) / (3 + (id % 3)),
  );
  skin.map.offset.y = 1 - skin.map.repeat.y;
  skin.map.needsUpdate = true;
  elevations.set(spec.base, skin);
  return skin;
}
function building(x, z, w, d, h, a, idx, spec) {
  let C = cos(a),
    S = sin(a),
    col = pick(walls),
    win = pick(glass);
  function part(c, i, y, j, W, H, D) {
    box(null, c, x + C * i + S * j, y, z - S * i + C * j, W, H, D, a);
  }
  const levels = idx == null ? towerFloors(x, z) : 0;
  if (levels) h = 4.8 + (levels - 1) * 3.45;
  owner = damage.group("building");
  owner.tall = levels > 0 || h > 36;
  damage.attach(owner, register(x, z, w, d, a, h, "building"));
  solids.push({ x, z, C, S, w: w / 2, d: d / 2, spec, h, levels });
  shade(x, z, w * 0.96, d * 0.96, 0.92);
  let style = idx === 18 ? 2 : Math.floor(rand() * 12),
    shop = idx ?? Math.floor(rand() * 12);
  if (spec) {
    let residential = idx === 18 || idx === 23,
      bottom = residential ? 0 : 4.8;
    part(elevation(spec), 0, (h + bottom) / 2, 0, w, h - bottom, d);
    if (!residential) {
      part(shopfronts[shop], 0, 2.4, 0, w - 0.22, 4.8, d - 0.22);
      part(0x39455b, 0, 4.8, 0, w + 0.48, 0.21, d + 0.48);
    } else {
      part(boards[idx], 0, h - 1.55, d / 2 + 0.1, 11.5, 1.69, 0.18);
    }
    part(
      residential ? 0x357a68 : 0x425064,
      0,
      h - 0.12,
      0,
      w + 0.38,
      0.24,
      d + 0.38,
    );
    owner = null;
    return;
  }
  if (levels) {
    tower(part, w, d, levels, x, z);
    part(shopfronts[shop], 0, 2.4, 0, w - 0.22, 4.8, d - 0.22);
    part(0x29374a, 0, 4.8, 0, w + 0.78, 0.33, d + 0.78);
    owner = null;
    return;
  }
  part(fronts[style], 0, (h + 4.8) / 2, 0, w, h - 4.8, d);
  part(shopfronts[shop], 0, 2.4, 0, w - 0.22, 4.8, d - 0.22);
  part(0x59616b, 0, h, 0, w + 0.5, 0.35, d + 0.5);
  part(col, 1, h + 1, 1, 4, 2, 4);
  part(0x3e4857, 0, 4.89, 0, w + 0.6, 0.25, d + 0.6);
  part(0x605e59, 0, 0.16, 0, w + 0.53, 0.32, d + 0.53);
  for (let k of [-1, 1]) {
    part(
      style % 2 ? 0x8b4031 : 0x435565,
      0,
      3.14,
      k * (d / 2 + 0.34),
      w,
      0.22,
      1.05,
    );
    part(col, k * (w / 2 - 0.32), h / 2, d / 2, 0.68, h, 0.46);
    if (idx == null && style % 3 !== 0) {
      part(boards[shop], k * (w / 2 + 0.1), 7.1, 0, 0.32, 1.8, 7);
      part(
        boards[(shop + 3) % 12],
        0,
        h - 1.7,
        k * (d / 2 + 0.08),
        w * 0.66,
        2.18,
        0.21,
      );
    }
  }
  owner = null;
}

building(433, 758, 112, 31, 16, -0.2, 14);
for (let b of blocks)
  building(
    b.x,
    b.z,
    b.w,
    b.d,
    b.height ?? (b.floors === 5 ? 15 : 49.6),
    b.a,
    b.base,
    b,
  );
function reserved(x, z) {
  return (
    blocks.some(
      (b) => abs(x - b.x) < b.w / 2 + 16 && abs(z - b.z) < b.d / 2 + 17,
    ) ||
    (x > 390 && x < 565 && z > 230 && z < 351) ||
    (x > 354 && x < 502 && z > 613) ||
    (x > 504 && x < 853 && z > 619 + (x - 504) * 0.19) ||
    (x > 807 && x < 915 && z > 320 && z < 405) ||
    (x > 225 && x < 343 && z > 713 && z < 774)
  );
}
for (let j = -6; j < 45; j++)
  for (let i = 0; i < 57; i++) {
    let x = i * 23 - j * 3,
      z = j * 23 + i * 3;
    if (x < 10 || z < 10 || x > 1190 || z > 806 || reserved(x, z)) continue;
    let q = nearest({ x, z });
    if (dist(q, { x, z }) < q.e.w / 2 + 15) continue;
    if (rand() < 0.1) {
      tree(x, z);
      tree(x + 4, z + 4);
      continue;
    }
    building(
      x,
      z,
      17 + rand() * 5,
      17 + rand() * 4,
      9 + Math.floor(rand() * (z < 380 ? 8 : 4)) * 3.6,
      -0.13,
    );
  }
for (let e of edges)
  for (let i = 18; i < e.l - 12; i += 21)
    for (let k of [-1, 1]) {
      let x = e.a.x + e.u * i - e.v * k * (e.w / 2 + 2),
        z = e.a.z + e.v * i + e.u * k * (e.w / 2 + 2);
      let q = nearest({ x, z });
      if (dist(q, { x, z }) < q.e.w / 2 + 1) continue;
      if (rand() < 0.76) tree(x, z);
      else {
        owner = damage.group("lamp");
        box(null, 0x596374, x, 3.6, z, 0.15, 7.2, 0.15);
        box(null, 0x343e50, x, 7, z, 1.7, 0.2, 0.55, -atan2(e.v, e.u));
        box(null, 0xffefab, x, 6.87, z, 1.5, 0.08, 0.49, -atan2(e.v, e.u));
        owner = null;
      }
    }
for (let i = 0; i < 32; i++) tree(241 + rand() * 87, 723 + rand() * 39);
for (let n of nodes.filter(
  (n) => n.z > 340 && n.z < 440 && n.links.length > 2,
)) {
  owner = damage.group("pole");
  box(null, 0x4d5561, n.x - 9, 4, n.z + 13, 0.29, 8, 0.29);
  box(null, 0x4d5561, n.x - 2, 7.7, n.z + 13, 14, 0.2, 0.2);
  box(null, boards[17], n.x - 4, 7, n.z + 13, 6, 1.4, 0.25);
  box(null, 0x191f2b, n.x + 2, 7, n.z + 13, 3.7, 0.95, 0.35);
  for (let k = 0; k < 3; k++)
    box(
      null,
      k === 2 ? 0x27ff96 : 0x485054,
      n.x + 1 + k,
      7,
      n.z + 13,
      0.32,
      0.32,
      0.24,
      0,
      ball,
    );
  owner = null;
}
const steel = 0x434956;
const tallSigns = [
  "약국",
  "부동산",
  "커피",
  "세탁",
  "치과",
  "노래방",
  "국밥",
  "호텔",
  "학원",
  "안경",
].map((name, i) => {
  let ctx = canvas(128, 512);
  ctx.fillStyle = ["#137c52", "#c84921", "#744032", "#355f92", "#f2eee2"][
    i % 5
  ];
  ctx.fillRect(0, 0, 128, 512);
  ctx.strokeStyle = ctx.fillStyle = i % 5 === 4 ? "#154685" : "#fff6e0";
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 116, 500);
  ctx.textAlign = "center";
  ctx.font = "900 93px Malgun Gothic";
  Array.from(name).forEach((v, j) =>
    ctx.fillText(v, 64, 290 + 133 * (j - (name.length - 1) / 2)),
  );
  return texture(ctx);
});
for (let b of solids) {
  if (b.spec || b.w > 16 || rng() < 0.24) continue;
  let p = nearest(b),
    a = atan2(b.S, b.C),
    left = abs(p.x - b.x) > abs(p.z - b.z),
    k = left ? Math.sign(p.x - b.x) : Math.sign(p.z - b.z);
  let X = left ? k * (b.w + 0.82) : b.w - 1,
    Z = left ? b.d - 1 : k * (b.d + 0.82);
  box(
    null,
    pick(tallSigns),
    b.x + X * b.C + Z * b.S,
    6.9,
    b.z + Z * b.C - X * b.S,
    1.46,
    5.6,
    0.36,
    a + (left ? 0 : PI / 2),
  );
}
const bus = canvas(256, 256);
bus.fillStyle = "#155e97";
bus.fillRect(0, 0, 256, 256);
bus.fillStyle = "white";
bus.textAlign = "center";
bus.font = "900 100px Arial";
bus.fillText("BUS", 128, 110);
bus.font = "bold 56px Malgun Gothic";
bus.fillText("성정동", 128, 205);
const busMat = texture(bus);
function shelter(x, z, a) {
  function piece(c, i, y, j, w, h, d) {
    box(
      null,
      c,
      x + i * cos(a) + j * sin(a),
      y,
      z - i * sin(a) + j * cos(a),
      w,
      h,
      d,
      a,
    );
  }
  const frameGroup = damage.group("shelter"),
    benchGroup = damage.group("bench");
  owner = frameGroup;
  piece(0x263849, 0, 3.1, 0, 6.6, 0.21, 2.44);
  piece(0x369aad, 0, 2.94, 0, 6.49, 0.15, 2.4);
  for (let k of [-1, 1]) {
    owner = frameGroup;
    piece(steel, k * 2.95, 1.5, -0.88, 0.15, 3, 0.14);
    owner = benchGroup;
    piece(steel, k * 1.61, 0.32, 0, 0.16, 0.57, 0.48);
  }
  owner = damage.group("glass");
  piece(0x829eaa, 0, 1.52, -0.91, 5.9, 2.69, 0.09);
  owner = benchGroup;
  piece(0xad6636, 0, 0.61, 0, 4.84, 0.15, 0.55);
  owner = damage.group("sign");
  piece(steel, 3.89, 1.72, 0.35, 0.109, 3.44, 0.109);
  piece(busMat, 3.89, 3, 0.35, 0.855, 0.93, 0.15);
  owner = null;
  shade(x, z, 5, 3, 0.7);
}
shelter(563, 561, -1.365);
shelter(468, 363, -0.11);
shelter(720, 418, 3.24);
const signalGlow = new T.MeshBasicMaterial({ color: 0x45ffb0 });
for (let n of nodes) {
  if (n.links.length < 4 || n.z < 200) continue;
  let a = n.z > 350 && n.z < 440 ? 0.1 : 0.19;
  function piece(c, i, y, j, w, h, d, g = cube) {
    box(
      null,
      c,
      n.x + i * cos(a) - j * sin(a),
      y,
      n.z + i * sin(a) + j * cos(a),
      w,
      h,
      d,
      -a,
      g,
    );
  }
  owner = damage.group("pole");
  piece(steel, 10, 3.6, -10, 0.2, 7.2, 0.2);
  piece(steel, 4.7, 6.87, -10, 10.64, 0.16, 0.16);
  piece(0x212939, 2, 6.31, -10, 3.29, 0.95, 0.36);
  for (let i = 0; i < 4; i++)
    piece(
      i === 3 ? signalGlow : 0x474a4d,
      0.9 + i * 0.734,
      6.31,
      -9.797,
      0.25,
      0.25,
      0.12,
      leafGeo,
    );
  piece(boards[n.z > 440 ? 16 : 17], 6.77, 6, -10, 5.52, 1.41, 0.29);
  owner = null;
}
for (let e of edges) {
  let a = -atan2(e.v, e.u);
  for (let i = 19; i < e.l - 15; i += 9)
    for (let k of [-1, 1]) {
      let x = e.a.x + e.u * i - e.v * k * (e.w / 2 + 0.89),
        z = e.a.z + e.v * i + e.u * k * (e.w / 2 + 0.89);
      let q = nearest({ x, z });
      if (dist(q, { x, z }) < q.e.w / 2 + 0.6) continue;
      if (rng() < 0.49) {
        owner = damage.group("post");
        box(null, steel, x, 0.46, z, 0.17, 0.92, 0.17, a);
        box(null, 0xffb838, x, 0.78, z, 0.184, 0.123, 0.184, a);
      } else {
        owner = damage.group("planter");
        box(null, 0x938882, x, 0.24, z, 2.54, 0.48, 0.78, a);
        for (let j = -2; j <= 2; j++)
          box(
            null,
            j % 2 ? 0x597237 : 0x769245,
            x + j * 0.46 * e.u,
            0.72,
            z + j * 0.46 * e.v,
            0.58,
            0.41 + rng() * 0.2,
            0.53,
            a,
            leafGeo,
          );
        shade(x, z, 2, 1, 0.56);
      }
      owner = null;
    }
}
const batches = [];
for (let { geo, m, arr } of batch.values()) {
  let o = new T.InstancedMesh(geo, m, arr.length);
  o.castShadow = !paint.includes(m) && geo !== foliage;
  o.receiveShadow = true;
  o.frustumCulled = false;
  scene.add(o);
  batches.push({
    o,
    arr,
    r:
      geo === foliage
        ? 96
        : geo === leafGeo
          ? 133
          : paint.includes(m)
            ? 180
            : 280,
  });
}
batch.clear();
let anchor = { x: -500, z: -500 };
const tint = new T.Color();
function stream() {
  if (dist(anchor, player) < 12) return;
  anchor = { ...player };
  for (let { o, arr, r } of batches) {
    let i = 0;
    for (let m of arr) {
      let dx = m.elements[12] - player.x,
        dz = m.elements[14] - player.z;
      const radius = m.owner?.tall
        ? 610
        : m.owner?.kind === "building"
          ? panorama
            ? 545
            : 395
          : panorama && r >= 180
            ? 415
            : r;
      if (dx * dx + dz * dz < radius * radius && !m.owner?.dead) {
        o.setMatrixAt(i, m);
        let weight = m.owner ? m.owner.hp / types[m.owner.kind][1] : 1;
        o.setColorAt(
          i++,
          tint.setRGB(
            0.54 + 0.46 * weight,
            0.36 + 0.64 * weight,
            0.3 + 0.7 * weight,
          ),
        );
      }
    }
    o.count = i;
    o.visible = i > 0;
    if (o.instanceColor) o.instanceColor.needsUpdate = true;
    o.instanceMatrix.needsUpdate = true;
  }
}

function car(color, sport = false) {
  let g = new T.Group();
  scene.add(g);
  let dark = 0x121a27,
    body = (c, x, y, z, w, h, d) => box(g, c, x, y, z, w, h, d);
  body(dark, 0, 0.44, 0, 2.05, 0.36, 4.6);
  body(color, 0, 0.78, 0, 2.12, 0.61, 4.65);
  body(color, 0, 1.08, 0.06, 2, 0.14, 4.27);
  body(0x172d40, 0, 1.34, -0.25, 1.81, 0.54, 2.2);
  body(color, 0, 1.64, -0.28, 1.8, 0.12, 1.87);
  body(0x284359, 0, 1.35, 1, 1.8, 0.1, 0.92).rotation.x = 0.64;
  body(0x1f3446, 0, 1.35, -1.53, 1.79, 0.1, 0.93).rotation.x = -0.62;
  body(dark, 0, 0.78, -2.34, 1.98, 0.38, 0.07);
  body(0xfffcee, 0, 0.53, -2.37, 0.64, 0.19, 0.05);
  body(dark, 0, 0.62, 2.34, 1.3, 0.25, 0.05);
  for (let i of [-1, 1]) {
    body(color, i * 0.91, 1.33, -0.41, 0.09, 0.6, 0.13);
    body(dark, i * 1.1, 1.21, 0.72, 0.25, 0.15, 0.3);
    body(0xff1736, i * 0.67, 0.84, -2.39, 0.57, 0.118, 0.04);
    body(0xfff9c4, i * 0.72, 0.94, 2.34, 0.56, 0.16, 0.065);
    body(0x566279, i * 0.75, 0.34, -2.35, 0.31, 0.13, 0.11);
    for (let j of [-1, 1]) {
      let wheel = body(dark, i * 1, 0.43, j * 1.49, 1, 1, 1);
      wheel.geometry = new T.CylinderGeometry(0.431, 0.431, 0.29, 14);
      wheel.rotation.z = PI / 2;
      body(0x82919e, i * 1.15, 0.43, j * 1.49, 0.03, 0.45, 0.45);
    }
    if (sport) {
      body(dark, i * 0.72, 1.23, -2, 0.09, 0.31, 0.12);
      body(dark, i * 0.22, 1.16, 1.82, 0.22, 0.02, 0.6);
      body(dark, i * 0.22, 1.709, -0.28, 0.22, 0.02, 1.85);
    }
  }
  if (sport) body(dark, 0, 1.4, -2, 2.19, 0.09, 0.35);
  return g;
}
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
const rims = [],
  stopLights = [],
  glows = [];
function coupe() {
  let g = new T.Group();
  scene.add(g);
  let env = canvas(1024, 512),
    grad = env.createLinearGradient(0, 0, 0, 512);
  for (let [n, c] of [
    [0, "#507eaf"],
    [0.32, "#d5eeff"],
    [0.46, "#ffe7c0"],
    [0.51, "#b5968b"],
    [0.55, "#1a253c"],
    [1, "#505563"],
  ])
    grad.addColorStop(n, c);
  env.fillStyle = grad;
  env.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 70; i++) {
    env.fillStyle = pick(["#293048", "#3b4052", "#788499"]);
    env.fillRect(i * 15, 180 + rng() * 74, 16, 98);
  }
  let reflection = new T.CanvasTexture(env.canvas);
  reflection.mapping = T.EquirectangularReflectionMapping;
  reflection.colorSpace = T.SRGBColorSpace;
  const enamel = (color, metalness, roughness) =>
    new T.MeshStandardMaterial({
      color,
      metalness,
      roughness,
      envMap: reflection,
      envMapIntensity: 1.18,
      side: T.DoubleSide,
    });
  let paint = enamel(0xffa000, 0.39, 0.21),
    black = enamel(0x11131c, 0.46, 0.31),
    glass = enamel(0x091727, 0.59, 0.13),
    chrome = enamel(0xc6ccd7, 0.83, 0.21),
    rubber = mat(0x121217);
  function mesh(geo, m, x = 0, y = 0, z = 0) {
    let o = new T.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    g.add(o);
    return o;
  }
  function trim(m, x, y, z, w, h, d, r = 0.025) {
    return mesh(new RoundedBoxGeometry(w, h, d, 2, r), m, x, y, z);
  }
  function loft(m, rows) {
    let verts = [],
      idx = [];
    for (let [z, w, b, t, r] of rows) {
      let n = verts.length / 3;
      for (let [x, y] of [
        [-w * 0.93, b],
        [-w, b + 0.1],
        [-w, t - r],
        [-w * 0.96, t - r * 0.36],
        [-w * 0.86, t],
        [-w * 0.64, t + 0.016],
        [0, t + 0.035],
        [w * 0.64, t + 0.016],
        [w * 0.86, t],
        [w * 0.96, t - r * 0.36],
        [w, t - r],
        [w, b + 0.1],
        [w * 0.93, b],
        [0, b],
      ])
        verts.push(x, y, z);
      if (n)
        for (let j = 0; j < 14; j++) {
          let a = n + j,
            b = n + ((j + 1) % 14);
          idx.push(a - 14, a, b, b, b - 14, a - 14);
        }
    }
    let geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    mesh(geo, m);
  }
  loft(paint, [
    [-2.31, 0.91, 0.36, 0.92, 0.12],
    [-2.19, 1.028, 0.27, 1, 0.12],
    [-1.54, 1.09, 0.25, 1.045, 0.14],
    [-1.06, 1.061, 0.24, 1.01, 0.16],
    [0, 1.018, 0.24, 0.977, 0.17],
    [1.39, 1.068, 0.24, 1.004, 0.185],
    [1.95, 1.02, 0.25, 0.93, 0.17],
    [2.28, 0.937, 0.3, 0.77, 0.15],
  ]);
  loft(glass, [
    [-1.89, 0.87, 0.935, 1.021, 0.06],
    [-0.87, 0.815, 0.932, 1.46, 0.38],
    [-0.53, 0.804, 0.92, 1.52, 0.39],
    [0.27, 0.782, 0.91, 1.491, 0.37],
    [1.27, 0.883, 0.91, 1.009, 0.08],
  ]);
  trim(paint, 0, 1.526, -0.23, 1.33, 0.088, 1.09, 0.04);
  trim(black, 0, 1.578, -0.23, 0.94, 0.018, 1, 0.009);
  trim(black, 0, 0.29, 0, 2.01, 0.18, 4.69, 0.081);
  trim(paint, 0, 0.613, -2.247, 1.97, 0.61, 0.186, 0.09);
  trim(black, 0, 0.808, -2.345, 1.923, 0.239, 0.105, 0.065);
  trim(black, 0, 0.375, -2.336, 1.7, 0.236, 0.118, 0.061);
  trim(black, 0, 0.532, 2.247, 1.91, 0.48, 0.15, 0.061);
  trim(black, 0, 1.05, -2.195, 2.018, 0.066, 0.228, 0.029);
  for (let j = 0; j < 9; j++)
    trim(
      black,
      0,
      1.081 + j * 0.043,
      -1.776 + j * 0.098,
      1.37 - j * 0.012,
      0.013,
      0.019,
      0.004,
    );
  trim(chrome, 0, 0.781, -2.412, 0.111, 0.046, 0.02);
  let plate = canvas(384, 88);
  plate.fillStyle = "#edece5";
  plate.fillRect(0, 0, 384, 88);
  plate.fillStyle = "#1e4385";
  plate.fillRect(0, 0, 23, 88);
  plate.fillStyle = "#171c24";
  plate.font = "bold 70px Malgun Gothic";
  plate.fillText("41가 0410", 33, 71, 335);
  let tag = mesh(
    new T.PlaneGeometry(0.55, 0.126),
    texture(plate),
    0,
    0.58,
    -2.347,
  );
  tag.rotation.y = PI;
  let red = new T.MeshBasicMaterial({ color: 0xff2424 });
  stopLights.push(red);
  trim(
    new T.MeshBasicMaterial({ color: 0xfd101e }),
    0,
    0.85,
    -2.402,
    1.78,
    0.021,
    0.016,
  );
  let halo = canvas(128, 128),
    gl = halo.createRadialGradient(64, 64, 0, 64, 64, 64);
  gl.addColorStop(0, "#ff391d");
  gl.addColorStop(0.24, "#ff160078");
  gl.addColorStop(1, "#ff000000");
  halo.fillStyle = gl;
  halo.fillRect(0, 0, 128, 128);
  for (let k of [-1, 1]) {
    for (let i = 0; i < 3; i++)
      trim(
        red,
        k * (0.57 + i * 0.126),
        0.791,
        -2.406,
        0.071,
        0.097,
        0.019,
        0.008,
      ).rotation.z = -k * 0.28;
    let glow = new T.Sprite(
      new T.SpriteMaterial({
        map: new T.CanvasTexture(halo.canvas),
        transparent: true,
        opacity: 0.58,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glow.position.set(k * 0.697, 0.821, -2.439);
    glow.scale.set(0.99, 0.37, 1);
    g.add(glow);
    glows.push(glow);
    trim(chrome, k * 0.71, 0.38, -2.413, 0.29, 0.119, 0.091, 0.046);
    trim(black, k * 0.71, 0.38, -2.47, 0.24, 0.085, 0.05);
    for (let i = 0; i < 3; i++)
      trim(black, k * (0.12 + i * 0.145), 0.261, -2.38, 0.036, 0.129, 0.187);
    trim(
      new T.MeshBasicMaterial({ color: 0xfff7e4 }),
      k * 0.677,
      0.71,
      2.319,
      0.431,
      0.051,
      0.045,
    );
    trim(black, k * 1.041, 0.238, 0, 0.106, 0.118, 2.17);
    trim(paint, k * 1.047, 1.083, 0.59, 0.25, 0.122, 0.23, 0.052);
    trim(black, k * 0.918, 1.031, 0.57, 0.194, 0.072, 0.065);
    trim(paint, k * 0.769, 1.247, -1.293, 0.12, 0.086, 1.24).rotation.x =
      -0.412;
    trim(paint, k * 0.761, 1.235, 0.725, 0.064, 0.066, 1.18).rotation.x = 0.48;
    for (let j of [-1, 1]) {
      let x = k * 1.025,
        z = j * 1.486;
      let wheel = mesh(
        new T.CylinderGeometry(0.448, 0.448, 0.225, 36),
        rubber,
        x,
        0.454,
        z,
      );
      wheel.rotation.z = PI / 2;
      let r = mesh(
        new T.TorusGeometry(0.322, 0.024, 8, 40),
        chrome,
        k * 1.147,
        0.454,
        z,
      );
      r.rotation.y = PI / 2;
      rims.push(r);
      for (let i = 0; i < 5; i++) {
        let spoke = new T.Mesh(new T.BoxGeometry(0.63, 0.043, 0.028), chrome);
        spoke.rotation.z = (i * PI) / 5;
        r.add(spoke);
      }
    }
  }
  let c = canvas(256, 256),
    s = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  s.addColorStop(0, "#070615ff");
  s.addColorStop(0.63, "#080816da");
  s.addColorStop(1, "#05061000");
  c.fillStyle = s;
  c.fillRect(0, 0, 256, 256);
  let contact = mesh(
    new T.PlaneGeometry(3.88, 7.2),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(c.canvas),
      transparent: true,
      depthWrite: false,
    }),
    0,
    0.032,
    0,
  );
  contact.rotation.x = -PI / 2;
  contact.castShadow = false;
  return g;
}

const hero = coupe(),
  traffic = [];
for (let i = 0; i < 36; i++) {
  let e = pick(edges);
  traffic.push({
    g: car(pick([0xf6f5ee, 0x3989d2, 0xa03739, 0x42495b, 0x42b798])),
    a: e.a,
    b: e.b,
    t: rand() * e.l,
    s: 6 + rand() * 6,
  });
}
const smoothHead = new T.SphereGeometry(1, 16, 12),
  soft = new RoundedBoxGeometry(1, 1, 1, 2, 0.24);
const shapes = new Map();
function tailored(rows) {
  let key = JSON.stringify(rows);
  if (shapes.has(key)) return shapes.get(key);
  let geo = new T.BufferGeometry(),
    verts = [],
    idx = [],
    n = 20;
  for (let [y, w, d, z = 0] of rows) {
    let start = verts.length / 3;
    for (let i = 0; i < n; i++) {
      let a = (i * PI * 2) / n;
      verts.push(w * sin(a), y, z + d * cos(a));
      if (start) {
        let j = start + i,
          k = start + ((i + 1) % n);
        idx.push(j - n, k - n, j, k - n, k, j);
      }
    }
  }
  let l = verts.length / 3 - n;
  for (let i = 1; i < n - 1; i++) idx.push(0, i + 1, i, l, l + i, l + i + 1);
  geo.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  shapes.set(key, geo);
  return geo;
}
function badge(label, fg, bg) {
  let c = canvas(256, 100);
  c.fillStyle = bg;
  c.fillRect(0, 0, 256, 100);
  c.fillStyle = fg;
  c.font = "italic 900 83px Arial";
  c.textAlign = "center";
  c.fillText(label, 128, 79, 232);
  return texture(c);
}
const numberPatch = badge("041", "#fff3cc", "#152135"),
  cityPatch = badge("CHEONAN", "#18233a", "#f8e5c2");
function person(c) {
  let g = new T.Group();
  scene.add(g);
  const rival = c === 0xff692e;
  let main = c === 0xff692f,
    skin = main
      ? 0xd69469
      : [0xbd7952, 0xe7aa7e, 0xe7b487][Math.floor(rng() * 3)],
    jeans = main ? 0x22324a : rng() > 0.5 ? 0x364463 : 0x282739,
    hair = main ? 0x211820 : 0x302327;
  if (rival) {
    c = 0xbd263c;
    hair = 0x352538;
    jeans = 0x232139;
    skin = 0xc78964;
  } else if (!main)
    c = [0x376777, 0x983f4c, 0xb5b2ac, 0x37559c, 0xc88338, 0x534267][
      Math.floor(rng() * 6)
    ];
  let ink = 0x121c30,
    ivory = 0xf6e6ce,
    trim = 0xf39031;
  const piece = (o, m, x, y, z, w, h, d, geo = soft) =>
    box(o, m, x, y, z, w, h, d, 0, geo);
  const oval = (o, m, x, y, z, w, h, d) =>
    piece(o, m, x, y, z, w, h, d, smoothHead);
  const cloth = (o, m, rows) => piece(o, m, 0, 0, 0, 1, 1, 1, tailored(rows));
  const joint = (parent, x, y, z) => {
    let o = new T.Group();
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  let chest = joint(g, 0, 0.9, 0),
    head = joint(chest, 0, 0.64, 0);
  cloth(chest, c, [
    [0.019, 0.175, 0.124],
    [0.062, 0.201, 0.144],
    [0.106, 0.19, 0.139],
    [0.205, 0.172, 0.122],
    [0.38, 0.219, 0.149, 0.011],
    [0.485, 0.247, 0.14],
    [0.544, 0.187, 0.117],
    [0.56, 0.092, 0.09],
  ]);
  oval(g, jeans, 0, 0.888, 0, 0.187, 0.118, 0.138);
  cloth(chest, skin, [
    [0.511, 0.073, 0.075],
    [0.707, 0.071, 0.069],
  ]);
  cloth(head, skin, [
    [0.001, 0.051, 0.067, 0.043],
    [0.033, 0.088, 0.095, 0.039],
    [0.103, 0.122, 0.118, 0.021],
    [0.183, 0.128, 0.123, 0.009],
    [0.238, 0.119, 0.112],
    [0.277, 0.076, 0.08],
  ]);
  oval(head, hair, 0, 0.221, -0.023, 0.141, 0.108, 0.144);
  oval(head, hair, 0, 0.149, -0.069, 0.132, 0.132, 0.095);
  for (let k of [-1, 1]) {
    oval(head, skin, k * 0.122, 0.117, 0.003, 0.024, 0.041, 0.026);
    oval(head, hair, k * 0.116, 0.172, -0.008, 0.021, 0.065, 0.062);
    let brow = oval(head, hair, k * 0.054, 0.171, 0.124, 0.038, 0.008, 0.009);
    brow.rotation.z = k * 0.15;
    oval(head, ivory, k * 0.052, 0.143, 0.127, 0.027, 0.013, 0.009);
    oval(head, ink, k * 0.051, 0.143, 0.136, 0.011, 0.013, 0.005);
    if (main) {
      oval(
        head,
        0xffffff,
        k * 0.051 - 0.003,
        0.148,
        0.141,
        0.003,
        0.003,
        0.002,
      );
      oval(head, 0xd0c7aa, k * 0.131, 0.098, 0.021, 0.008, 0.008, 0.009);
      for (let i = 0; i < 4; i++)
        oval(
          head,
          hair,
          k * (0.03 + 0.025 * i),
          0.211 - 0.006 * i,
          0.1 - i * 0.013,
          0.035,
          0.043,
          0.034,
        ).rotation.z = -0.32;
    }
  }
  oval(head, skin, 0, 0.111, 0.137, 0.018, 0.034, 0.021);
  oval(head, 0x764135, 0, 0.063, 0.135, 0.032, 0.004, 0.005);
  if (main) {
    cloth(head, ink, [
      [0.209, 0.151, 0.158],
      [0.248, 0.153, 0.159],
      [0.302, 0.129, 0.142],
      [0.334, 0.072, 0.084],
      [0.343, 0.012, 0.014],
    ]);
    oval(head, ink, 0, 0.211, 0.14, 0.15, 0.014, 0.126);
    oval(head, trim, 0, 0.206, 0.144, 0.15, 0.009, 0.127);
    oval(head, trim, 0, 0.344, 0, 0.016, 0.01, 0.016);
    piece(head, numberPatch, 0, 0.266, 0.155, 0.088, 0.037, 0.012);
    piece(head, trim, 0, 0.244, -0.16, 0.094, 0.02, 0.009);
    for (let k of [-1, 1]) {
      piece(head, ink, k * 0.127, 0.192, 0.023, 0.012, 0.061, 0.028);
      piece(
        chest,
        ivory,
        k * 0.055,
        0.399,
        0.166,
        0.009,
        0.145,
        0.012,
      ).rotation.z = k * 0.073;
      piece(chest, ink, k * 0.055, 0.331, 0.169, 0.014, 0.029, 0.015);
      piece(
        chest,
        ink,
        k * 0.116,
        0.25,
        0.111,
        0.018,
        0.135,
        0.018,
      ).rotation.z = k * 0.56;
      piece(
        chest,
        ink,
        k * 0.149,
        0.422,
        0.118,
        0.048,
        0.244,
        0.029,
      ).rotation.z = k * 0.122;
      piece(chest, ivory, k * 0.145, 0.402, 0.14, 0.039, 0.021, 0.012);
    }
    piece(chest, ink, 0, 0.279, 0.16, 0.012, 0.399, 0.014);
    piece(chest, numberPatch, 0.102, 0.423, 0.152, 0.079, 0.032, 0.01);
    piece(chest, ivory, 0, 0.442, 0.172, 0.017, 0.052, 0.012);
    cloth(chest, ink, [
      [0.018, 0.176, 0.125],
      [0.068, 0.197, 0.144],
    ]);
    oval(chest, 0xc44317, 0, 0.475, -0.099, 0.235, 0.122, 0.14);
    oval(chest, c, 0, 0.512, -0.101, 0.226, 0.107, 0.143);
    oval(chest, ink, 0, 0.575, -0.043, 0.139, 0.035, 0.122);
    let bag = joint(chest, 0, 0.306, -0.189);
    piece(bag, ink, 0, 0, 0, 0.344, 0.434, 0.164);
    piece(bag, 0x485878, 0, 0, -0.036, 0.331, 0.413, 0.12);
    piece(bag, jeans, 0, 0.019, -0.057, 0.323, 0.36, 0.104);
    piece(bag, ink, 0, -0.093, -0.109, 0.288, 0.146, 0.071);
    piece(bag, trim, 0, -0.041, -0.147, 0.265, 0.012, 0.01);
    piece(bag, cityPatch, 0, -0.101, -0.148, 0.145, 0.037, 0.01);
    piece(bag, numberPatch, 0, 0.087, -0.115, 0.161, 0.069, 0.014);
    for (let k of [-1, 1]) {
      piece(bag, ink, k * 0.124, 0.092, -0.107, 0.025, 0.171, 0.019);
      piece(bag, trim, k * 0.124, 0.064, -0.12, 0.027, 0.064, 0.012);
      piece(bag, 0xa8b8ca, k * 0.132, -0.058, -0.157, 0.016, 0.042, 0.009);
    }
  } else if (!rival && rng() < 0.35) {
    oval(head, hair, 0, 0.078, -0.122, 0.155, 0.21, 0.072);
  }
  let limbs = [];
  for (let k of [-1, 1]) {
    let arm = joint(chest, k * 0.233, 0.482, 0),
      leg = joint(g, k * 0.099, 0.874, 0),
      calf = joint(leg, 0, -0.402, 0),
      elbow = joint(arm, 0, -0.292, 0);
    cloth(arm, c, [
      [-0.322, 0.079, 0.078],
      [-0.267, 0.076, 0.084],
      [-0.151, 0.092, 0.094],
      [-0.038, 0.091, 0.098],
      [0.025, 0.071, 0.074],
      [0.059, 0.021, 0.034],
    ]);
    cloth(elbow, c, [
      [-0.302, 0.05, 0.058],
      [-0.246, 0.067, 0.07],
      [-0.213, 0.072, 0.075],
      [-0.177, 0.066, 0.074],
      [-0.061, 0.084, 0.086],
      [0.013, 0.074, 0.073],
    ]);
    oval(elbow, main ? ink : skin, 0, -0.341, 0, 0.061, 0.081, 0.062);
    oval(
      elbow,
      main ? jeans : skin,
      -k * 0.048,
      -0.334,
      0.034,
      0.023,
      0.049,
      0.034,
    );
    cloth(leg, jeans, [
      [-0.438, 0.071, 0.079],
      [-0.382, 0.081, 0.088],
      [-0.31, 0.079, 0.087],
      [-0.146, 0.101, 0.114],
      [-0.03, 0.101, 0.124],
      [0.031, 0.087, 0.105],
    ]);
    cloth(calf, jeans, [
      [-0.381, 0.056, 0.06],
      [-0.304, 0.071, 0.065],
      [-0.244, 0.063, 0.07],
      [-0.128, 0.082, 0.087, -0.008],
      [0.016, 0.077, 0.085],
    ]);
    piece(calf, ivory, 0, -0.447, 0.043, 0.154, 0.046, 0.288);
    oval(calf, main ? ink : 0x635a5c, 0, -0.405, 0.044, 0.079, 0.068, 0.136);
    if (main) {
      cloth(arm, ink, [
        [-0.167, 0.095, 0.099],
        [-0.081, 0.097, 0.102],
      ]);
      cloth(arm, ivory, [
        [-0.15, 0.096, 0.102],
        [-0.122, 0.097, 0.104],
      ]);
      cloth(elbow, ink, [
        [-0.311, 0.057, 0.062],
        [-0.266, 0.066, 0.069],
      ]);
      piece(leg, ink, k * 0.086, -0.205, -0.011, 0.052, 0.158, 0.162);
      piece(leg, 0x374961, k * 0.112, -0.164, -0.011, 0.012, 0.056, 0.169);
      piece(leg, trim, k * 0.121, -0.173, 0.026, 0.01, 0.019, 0.036);
      cloth(calf, ink, [
        [-0.383, 0.065, 0.067],
        [-0.324, 0.069, 0.071],
      ]);
      piece(calf, c, 0, -0.391, -0.065, 0.133, 0.057, 0.037);
      piece(
        calf,
        ivory,
        k * 0.071,
        -0.404,
        0.048,
        0.012,
        0.019,
        0.118,
      ).rotation.x = 0.29;
      for (let i = 0; i < 3; i++)
        piece(
          calf,
          ivory,
          0,
          -0.345 - i * 0.007,
          0.045 + i * 0.022,
          0.082,
          0.009,
          0.009,
        );
    }
    limbs.push({ k, arm, elbow, leg, calf });
  }

  if (!main && !rival) {
    const look = Math.round((g.id * 17) % 5);
    if (look === 0 || look === 4) {
      cloth(chest, ink, [
        [0.03, 0.199, 0.15],
        [0.082, 0.208, 0.146],
      ]);
      piece(chest, ivory, 0, 0.311, 0.151, 0.02, 0.423, 0.018);
      for (const k of [-1, 1])
        piece(
          chest,
          ink,
          0.095 * k,
          0.466,
          0.12,
          0.049,
          0.214,
          0.02,
        ).rotation.z = -k * 0.58;
    }
    if (look === 2 || look === 4) {
      oval(head, jeans, 0, 0.245, 0, 0.158, 0.101, 0.169);
      oval(head, jeans, 0, 0.209, 0.14, 0.141, 0.012, 0.11);
    } else if (look === 1) {
      for (let k of [-1, 1])
        oval(head, ink, k * 0.055, 0.15, 0.135, 0.052, 0.03, 0.013);
      piece(head, ink, 0, 0.153, 0.15, 0.043, 0.011, 0.01);
    }
    if (look === 3) oval(chest, 0x7b293b, 0, 0.534, 0, 0.166, 0.062, 0.156);
  }
  if (main || rival)
    outfit({ g, chest, head, limbs, main, piece, cloth, oval, joint, badge });
  for (let limb of limbs) {
    let calf = limb.calf;
    const pieces = calf.children.filter((o) => o.position.y < -0.337);
    limb.ankle = joint(calf, 0, -0.37, 0);
    for (let o of pieces) {
      o.position.y += 0.37;
      limb.ankle.add(o);
    }
  }
  if (main || rival) pack(chest, head, limbs);
  let device = main ? gauntlet(limbs[0].elbow, piece, badge) : null;
  g.device = device;
  const bones = g.children.slice(),
    hips = joint(g, 0, 0.88, 0);
  for (const bone of bones) {
    bone.position.y -= 0.88;
    hips.add(bone);
  }
  rigFighter(g, hips, chest, head, limbs);
  g.limbs = limbs;
  if (main || rival) footprint(g);
  if (rival) g.cue = indicator(limbs);
  installMotion(g, hips, chest, head, limbs, device);
  g.walk = (t, scale) => {
    g.resetFighter();
    for (const l of limbs) l.ankle.rotation.x = 0;
    for (let { k, leg, arm, calf, elbow } of limbs) {
      elbow.rotation.x = -0.21 - 0.61 * scale;
      arm.rotation.z = k * (0.101 + scale * 0.034);
      let s = sin(t) * k * scale;
      leg.rotation.x = s * 0.52;
      arm.rotation.x = -s * 0.48;
      calf.rotation.x = max(0, cos(t) * k) * 0.68 * scale;
    }
    chest.rotation.y = -sin(t) * 0.171 * scale;
    chest.rotation.x = 0.014 + 0.143 * scale + 0.013 * sin(t * 0.65);
    chest.rotation.z = cos(t) * 0.036 * scale;
    head.rotation.x = -chest.rotation.x * 0.78;
    head.rotation.y =
      -chest.rotation.y * 0.73 + 0.088 * sin(t * 0.29) * (1 - scale);
    g.position.y = abs(sin(t)) * 0.041 * scale;
  };
  return g;
}

const neon = new T.MeshBasicMaterial({ color: 0x58edff }),
  gold = new T.MeshBasicMaterial({ color: 0xffda49 });
const fx = createEffects(scene),
  ringGeo = new T.TorusGeometry(0.31, 0.025, 6, 24);
let action = "",
  elapsed = 0,
  hand = 1,
  pending = "",
  effects = [],
  shots = [],
  footTips = false;
let queued = "";
let chain = 0,
  comboTime = 0,
  finisher = false,
  kickback = 0,
  damageTime = 0,
  dashAngle = 0,
  dashCD = 0,
  beat = 0;
const comboUI = $("combo"),
  damageUI = $("damage");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const sfx = createSound($("mute")),
  soundFX = sfx.tone;
function impact({ name, ratio, broken, wall, x, z, y, source }) {
  if (source === "traffic" && dist({ x, z }, player) > 22) return;
  damageTime = 1.75;
  damageUI.hidden = false;
  $("kind").textContent = name;
  $("health").textContent = broken
    ? wall
      ? "외벽 파손"
      : "파괴"
    : Math.ceil(ratio * 100) + "%";
  $("durability").style.transform = "scaleX(" + ratio + ")";
  flash({ x, z }, y, broken ? neon : gold);
  sfx.crash(name, broken);
  kickback = broken ? 1 : 0.52;
  if (source === "melee") scoreHit();
}
function scoreHit() {
  chain = comboTime > 0 ? chain + 1 : 1;
  comboTime = 1.25;
  $("hits").textContent = String(chain).padStart(2, "0");
  $("moveName").textContent = finisher
    ? "회전 피니시"
    : action === "l"
      ? "하이킥"
      : hand === 1
        ? "크로스"
        : "잽";
  comboUI.hidden = false;
  if (!reduced)
    comboUI.animate(
      [{ transform: "scale(1.28) rotate(-5deg)" }, { transform: "none" }],
      { duration: 185 },
    );
}
function updateEffects(dt) {
  damageTime -= dt;
  comboTime -= dt;
  dashCD = max(0, dashCD - dt);
  kickback *= Math.exp(-dt * 12);
  if (damageTime <= 0) damageUI.hidden = true;
  if (comboTime <= 0 || !foot) {
    comboUI.hidden = true;
    chain = 0;
  }
  $("chainTime").style.transform = "scaleX(" + max(0, comboTime / 1.25) + ")";
  if (!foot) {
    finisher = false;
    beat = 0;
  }
}
const trailGeo = new T.BufferGeometry(),
  positions = new Float32Array(96),
  shades = new Float32Array(96);
trailGeo.setAttribute("position", new T.BufferAttribute(positions, 3));
trailGeo.setAttribute("color", new T.BufferAttribute(shades, 3));
const trail = new T.Mesh(
  trailGeo,
  new T.MeshBasicMaterial({
    vertexColors: true,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    opacity: 0.84,
  }),
);
trail.frustumCulled = false;
scene.add(trail);
const samples = [],
  tip = new T.Vector3();
function trace(dt, active, object) {
  for (let item of samples) item.t += dt;
  while (samples.length && (samples[0].t > 0.18 || samples.length > 14))
    samples.shift();
  if (active && foot) {
    tip.set(0, action === "l" ? -0.43 : -0.34, 0);
    object.localToWorld(tip);
    samples.push({ p: tip.clone(), t: 0 });
  }
  let i = 0;
  for (let { p, t } of samples) {
    let a = 1 - t / 0.18,
      w = (finisher ? 0.126 : 0.073) * a;
    for (let sign of [-1, 1]) {
      positions.set([p.x, p.y + sign * w, p.z], i * 3);
      shades.set(
        finisher ? [a, 0.6 * a, 0.1 * a] : [0.18 * a, 0.9 * a, a],
        i * 3,
      );
      i++;
    }
  }
  trailGeo.setDrawRange(0, Math.max(0, i / 2 - 1) * 6);
  trailGeo.attributes.position.needsUpdate =
    trailGeo.attributes.color.needsUpdate = true;
  trail.visible = i >= 4;
}
const indices = [];
for (let i = 2; i < 32; i += 2) indices.push(i - 2, i - 1, i, i - 1, i + 1, i);
trailGeo.setIndex(indices);
trail.visible = false;

const durations = { j: 0.32, l: 0.52, k: 0.24, q: 0.32 };
function flash(p, y, m) {
  let o = new T.Mesh(ringGeo, m);
  scene.add(o);
  o.position.set(p.x, y, p.z);
  o.rotation.y = yaw;
  effects.push({ o, t: 0 });
}
let focus = null,
  duelBlend = 0,
  viewSide = 1,
  sideAngle = 0,
  focusRange = 1;
let stagger = 0,
  balance = 3,
  restTime = 0,
  getup = 0,
  invincible = 0;
const duel = $("duel");
function clearLane(a, b) {
  const r = dist(a, b),
    n = Math.ceil(r / 0.16);
  for (let i = 1; i < n; i++) {
    const q = pt(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n);
    if (blocked(q, 0.13) || carAt(q)) return false;
  }
  return true;
}
let sparringModel;
function challenge() {
  if (!foot) return say("F로 내린 뒤 E를 누르세요");
  const existing = peds.find((p) => p.training);
  if (existing) {
    existing.training = false;
    existing.dismiss = true;
    if (!recovering(existing)) setState(existing, "leave", 0.8);
    say("대련 종료");
    return;
  }
  if (peds.some((p) => p.state && p.state !== "leave"))
    return say("현재 상대와 대결 중입니다");
  for (let offset of [0, 0.38, -0.38, 0.8, -0.8, 1.5, -1.5, PI]) {
    const angle = yaw + offset,
      at = pt(player.x + 3 * sin(angle), player.z + 3 * cos(angle));
    if (
      blocked(at, 0.46) ||
      carAt(at) ||
      crowd(at, true, 0) ||
      !clearLane(player, at)
    )
      continue;
    const p = {
      g: sparringModel ?? person(0xff692e),
      training: true,
      t: 0,
      s: 0,
      dir: 1,
      e: nearest(at).e,
    };
    scene.add(p.g);
    sparringModel = null;
    place(p.g, at, angle + PI);
    peds.push(p);
    beginFight(p, angle + PI);
    yaw = heading = angle;
    portrait = panorama = false;
    $("skyView").textContent = "전망";
    msg = 0;
    balance = 3;
    return;
  }
  say("대련할 공간이 부족합니다");
}
function playerHit(kick) {
  if (!foot || getup > 0 || invincible > 0 || action === "q" || pending === "q")
    return;
  balance--;
  restTime = 4.2;
  stagger = 0.32;
  invincible = 0.75;
  if (balance <= 0) {
    getup = 2.12;
    stagger = 0;
    invincible = 3.2;
  }
  action = pending = queued = "";
  comboTime = 0;
  finisher = false;
  kickback = kick ? 1 : 0.72;
  fx.burst(new T.Vector3(player.x, 1.16, player.z), yaw, "hit");
  sfx.tone(kick ? 194 : 139, 45, 0.17, 0.24);
  sfx.burst(511, 0.11, 0.29);
  if (!reduced)
    $("hurt").animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 330 });
}
function updateBalance(dt) {
  if (!foot) {
    stagger = getup = restTime = invincible = 0;
    balance = 3;
    return;
  }
  stagger = max(0, stagger - dt);
  invincible = max(0, invincible - dt);
  restTime = max(0, restTime - dt);
  if (getup > 0) {
    getup = max(0, getup - dt);
    if (!getup) balance = 3;
  }
  if (!restTime) balance = 3;
}
function fightStep(p, dt) {
  const pos = p.g.position,
    range = dist(pos, player);
  p.g.visible = range < 68;
  advanceFighter(p, dt, {
    time,
    range,
    foot,
    toPlayer: atan2(player.x - pos.x, player.z - pos.z),
    clear: () => clearLane(pos, player),
    move: (a, d) => {
      const q = pt(pos.x + sin(a) * d, pos.z + cos(a) * d);
      if (
        obstructed(personBody(q), personBody(pos)) ||
        carAt(q) ||
        (foot ? dist(q, player) < 0.78 : insideCar(q, player, yaw, 0.42)) ||
        peds.some((o) => o !== p && dist(o.g.position, q) < 0.74)
      )
        return false;
      pos.x = q.x;
      pos.z = q.z;
      return true;
    },
    hit: playerHit,
    land: () => {
      if (range < 10) {
        sfx.tone(124, 37, 0.25, 0.28);
        sfx.burst(264, 0.22, 0.42);
      }
    },
  });
  p.g.cue?.(p);
  p.g.settle(
    dt,
    time,
    p.state === "strike" ? 1 : 0.45,
    p.state === "strike" || recovering(p),
  );
  if (!p.state) {
    p.g.rotation.set(0, p.face, 0, "YXZ");
    const { a, u, v, l } = p.e;
    p.s = clamp((pos.x - a.x) * u + (pos.z - a.z) * v, 0, l);
    if (p.training || p.dismiss) {
      p.remove = true;
      scene.remove(p.g);
      sparringModel = p.g;
    }
  }
}
function updateDuel() {
  let near = null,
    closest = 12;
  for (let i = peds.length - 1; i >= 0; i--) {
    const p = peds[i];
    if (p.remove) {
      peds.splice(i, 1);
      continue;
    }
    if (p.state && dist(p.g.position, player) < closest) {
      near = p;
      closest = dist(p.g.position, player);
    }
  }
  if (near && near !== focus) {
    const a = atan2(near.g.position.x - player.x, near.g.position.z - player.z);
    const space = (k) => {
      for (let i = 0.5; i < 4.5; i += 0.2) {
        let p = pt(
          player.x + sin(a + 2 * k) * i,
          player.z + cos(a + 2 * k) * i,
        );
        if (blocked(p, 0.2, 1) || carAt(p)) return i;
      }
      return 4.5;
    };
    viewSide = space(1) > space(-1) ? 1 : -1;
    if (!focus) sideAngle = a;
  }
  focus = near;
  const active = !!(foot && (near || getup || stagger));
  duel.hidden = !active;
  if (!active) return;
  let state = near?.state;
  $("statusText").textContent = getup
    ? getup > 0.82
      ? "다운"
      : "일어나는 중"
    : stagger
      ? "피격"
      : state === "ready"
        ? near.kick
          ? "킥 준비 · Q 회피"
          : "펀치 준비 · Q 회피"
        : labels[state] || "대련";
  duel.classList.toggle("warning", state === "ready" || state === "strike");
  $("playerBar").style.transform = "scaleX(" + balance / 3 + ")";
  $("rivalBar").style.transform =
    "scaleX(" + (near ? max(0, 3 - near.hits) / 3 : 0) + ")";
}

function react(p, a, projectile = false) {
  if (recovering(p)) return;
  const heavy = !projectile && finisher && action === "l";
  takeHit(p, a, projectile || action === "l" ? 2 : 1, heavy);
  if (!reduced) hitPause = heavy ? 0.072 : 0.035;
  kickback = finisher ? 1 : 0.52;
  soundFX(finisher ? 280 : 170, 38, 0.145);
  if (!projectile && (action === "j" || action === "l")) scoreHit();
  damage.scatter(
    p.g.position.x,
    1.34,
    p.g.position.z,
    finisher ? 0xffbb40 : 0x79f7ff,
    finisher ? 16 : 6,
    a,
  );
  p.push = a;
  fx.burst(
    new T.Vector3(p.g.position.x, 1.22, p.g.position.z),
    a,
    projectile ? "pulse" : finisher ? "finish" : "hit",
  );
}
function insideCar(p, center, a, pad = 0.35) {
  let x = p.x - center.x,
    z = p.z - center.z;
  return (
    abs(x * cos(a) - z * sin(a)) < 1.14 + pad &&
    abs(x * sin(a) + z * cos(a)) < 2.42 + pad
  );
}
function carAt(p) {
  return (
    (foot && insideCar(p, park, parkYaw)) ||
    traffic.some((t) => insideCar(p, t.g.position, t.g.rotation.y))
  );
}
function crowd(q, onFoot, a) {
  return peds.some((p) =>
    onFoot ? dist(q, p.g.position) < 0.75 : insideCar(p.g.position, q, a, 0.38),
  );
}
function advancePeople(dt) {
  for (let p of peds) {
    let { a, u, v, w, l } = p.e,
      pos = p.g.position;
    if (p.s === undefined) {
      p.s = l * (0.5 + 0.43 * sin(p.t));
      p.dir = cos(p.t) > 0 ? 1 : -1;
      p.stun = 0;
      for (let j = 0; j < 32; j++) {
        let sample = pt(
          a.x + u * p.s - v * (w / 2 + 1.64),
          a.z + v * p.s + u * (w / 2 + 1.64),
        );
        if (!blocked(sample, 0.4) && !insideCar(sample, player, yaw, 0.4))
          break;
        p.s = 4 + ((p.s + 2.7) % (l - 8));
      }
      place(
        p.g,
        pt(
          a.x + u * p.s - v * (w / 2 + 1.64),
          a.z + v * p.s + u * (w / 2 + 1.64),
        ),
        atan2(u, v),
      );
    }
    if (p.state) {
      fightStep(p, dt);
      continue;
    }
    let steps = 1.34 * dt;
    if (p.s < 4) p.dir = 1;
    if (p.s > l - 4) p.dir = -1;
    let s = p.s + p.dir * steps;
    let dest = pt(
      a.x + u * s - v * (w / 2 + 1.64),
      a.z + v * s + u * (w / 2 + 1.64),
    );
    let dx = dest.x - pos.x,
      dz = dest.z - pos.z,
      ratio = min(1, steps / max(0.001, hypot(dx, dz)));
    let q = pt(pos.x + dx * ratio, pos.z + dz * ratio);
    let stop =
      obstructed(personBody(q), personBody(pos)) ||
      carAt(q) ||
      (foot ? dist(q, player) < 0.76 : insideCar(q, player, yaw, 0.42)) ||
      peds.some(
        (other) =>
          other !== p &&
          other.s !== undefined &&
          dist(q, other.g.position) < 0.67 &&
          dist(q, other.g.position) < dist(pos, other.g.position),
      );
    if (stop) {
      if (!p.stun) {
        p.s = clamp((pos.x - a.x) * u + (pos.z - a.z) * v, 0, l);
        p.dir *= -1;
      }
    } else {
      if (!p.stun) p.s = s;
      place(p.g, q, atan2(u, v) + (p.dir < 0 ? PI : 0));
    }
    p.g.visible = dist(player, pos) < 68;
    if (p.g.visible) {
      p.phase = (p.phase ?? p.t) + (stop ? 0 : dt * 6.7);
      p.g.locomotion(p.phase, stop ? 0 : 0.76, 0, time);
      p.g.rotation.x = -0.48 * sin((PI * p.stun) / 0.62);
    }
  }
}
function firePulse() {
  const start = walker.device.heart.localToWorld(new T.Vector3(0, -0.14, 0));
  const o = fx.bolt();
  o.position.copy(start);
  o.rotation.y = yaw;
  fx.burst(start, yaw, "pulse");
  sfx.tone(1260, 114, 0.205, 0.18);
  sfx.burst(1700, 0.093, 0.22);
  kickback = 0.18;
  // Sweep from the player's centre so a nearby obstacle cannot be skipped.
  const ox = start.x - player.x,
    oz = start.z - player.z;
  o.position.x = player.x;
  o.position.z = player.z;
  const lateral = ox * cos(yaw) - oz * sin(yaw);
  shots.push({ o, a: yaw, life: 1.24, ox, oz, lateral });
}
function animateAction(dt) {
  if (foot !== footTips) {
    footTips = foot;
    if (foot) {
      $("tips").dataset.car = $("tips").innerHTML;
      $("tips").innerHTML =
        "<kbd>E</kbd> 대련　<kbd>J J L</kbd> 연속기　<kbd>Q</kbd> 회피　<kbd>K</kbd> / 클릭 펄스건　<kbd>Shift</kbd> 달리기　<kbd>F</kbd> 탑승　<kbd>C</kbd> 인물 보기";
    } else $("tips").innerHTML = $("tips").dataset.car;
    $("actions").hidden = !foot;
  }
  if (!foot) {
    action = pending = queued = "";
    elapsed = 0;
  }
  if (foot && !action && !stagger && !getup) {
    action = pending || (keys.k ? "k" : keys.j ? "j" : keys.l ? "l" : "");
    pending = queued;
    queued = "";
    elapsed = 0;
    finisher = action === "l" && chain >= 2 && comboTime > 0;
    if (action === "j") hand *= -1;
    if (action === "j" || action === "l") soundFX(420, 92, 0.12);
    if (action === "q") {
      const threatened = peds.some(
        (o) =>
          (o.state === "ready" || o.state === "strike") &&
          dist(o.g.position, player) < 2.5,
      );
      dashAngle =
        yaw +
        (keys.a
          ? PI / 2
          : keys.d
            ? -PI / 2
            : keys.s || (!keys.w && threatened)
              ? PI
              : 0);
      dashCD = 0.63;
      soundFX(245, 72, 0.22);
    }
    if (action === "k") soundFX(255, 955, 0.088);
  }
  if (action) {
    let d = finisher ? 0.67 : durations[action],
      t = elapsed / d;
    elapsed += dt;
    const contactTime = finisher ? 0.55 : 0.4;
    if (
      (action === "l" || action === "j") &&
      t < contactTime &&
      elapsed / d >= contactTime
    ) {
      let hit = peds
        .filter((p) => {
          let pos = p.g.position,
            r = dist(pos, player);
          return (
            !recovering(p) &&
            r < (action === "j" ? 1.55 : 2.04) &&
            (pos.x - player.x) * sin(yaw) + (pos.z - player.z) * cos(yaw) >
              r * 0.46
          );
        })
        .sort(
          (a, b) => dist(a.g.position, player) - dist(b.g.position, player),
        )[0];
      const limit = action === "j" ? 1.55 : 2.04;
      let wall = damage.cast(player, yaw, limit, 0.24);
      if (wall && (!hit || wall.d <= dist(player, hit.g.position)))
        damage.strike(
          wall.b,
          player,
          yaw,
          finisher ? 66 : action === "l" ? 35 : 18,
          "melee",
        );
      else if (hit) react(hit, yaw);
    }
    walker.perform(
      action,
      min(1, elapsed / d),
      hand,
      finisher,
      dashAngle - yaw,
    );
    walker.settle(dt, time, 1, true);
    if (action === "k" && t < 0.31 && elapsed / d >= 0.31) firePulse();
    if (action === "q" && t === 0)
      fx.burst(new T.Vector3(player.x, 0.32, player.z), dashAngle, "dash");
    const limb = walker.limbs.find((l) => l.k === (action === "l" ? 1 : hand));
    trace(
      dt,
      (action === "l" || action === "j") && t < 0.7,
      action === "l" ? limb.calf : limb.elbow,
    );
    if (elapsed >= d) action = "";
  } else {
    trace(dt, false);
    if (foot) walker.settle(dt, time, walkWeight, !!(stagger || getup));
  }
  for (let i = shots.length - 1; i >= 0; i--) {
    let b = shots[i],
      pos = b.o.position;
    b.life -= dt;
    const correction = b.lateral * min(1, (dt * 36) / 1.2);
    b.lateral -= correction;
    const dx = sin(b.a) * dt * 36 + b.ox - cos(b.a) * correction,
      dz = cos(b.a) * dt * 36 + b.oz + sin(b.a) * correction;
    b.ox = b.oz = 0;
    const segments = max(1, Math.ceil(hypot(dx, dz) / 0.115));
    for (let n = 0; n < segments; n++) {
      pos.x += dx / segments;
      pos.z += dz / segments;
      let hit = peds.find(
        (p) => !recovering(p) && dist(p.g.position, pos) < 0.57,
      );
      if (blocked(pos, 0.1) || carAt(pos) || hit) {
        let barrier = damage.at(pos, 0.1);
        if (barrier || !hit) fx.burst(pos, b.a, "pulse");
        if (barrier) damage.strike(barrier, pos, b.a, 25, "pulse");
        else if (hit) react(hit, b.a, true);
        else flash(pos, pos.y, neon);
        b.life = 0;
        break;
      }
    }
    if (b.life <= 0) {
      fx.release(b.o);
      shots.splice(i, 1);
    }
  }
  for (let i = effects.length - 1; i >= 0; i--) {
    let e = effects[i];
    e.t += dt;
    e.o.scale.setScalar(0.32 + e.t * 6);
    if (e.t > 0.19) {
      scene.remove(e.o);
      effects.splice(i, 1);
    }
  }
}

let walker = person(0xff692f),
  peds = Array.from({ length: 65 }, () => ({
    g: person(pick(walls)),
    e: pick(edges),
    t: rand() * 6,
  }));

const jobs = [
  ["롯데마트", 480, 378, 3000],
  ["신라스테이", 861, 419, 4500],
  ["성정3공원", 276, 788, 7500],
  ["천안서초등학교", 513, 740, 3500],
  ["성정공원4길", 820, 190, 9500],
  ["성정2동", 540, 608, 6500],
];
let player = pt(546.6, 591),
  yaw = 2.93,
  speed = 0,
  foot = false,
  park,
  parkYaw,
  mission = 0,
  cash = 0,
  custom = null,
  mode = "",
  keys = {},
  time = 0,
  msg = 0,
  route = [],
  target,
  heading = yaw;
const pin = new T.Group();
scene.add(pin);
for (let i = 0; i < 2; i++) {
  let ring = new T.Mesh(
    new T.RingGeometry(5 + i, 5.3 + i, 48),
    new T.MeshBasicMaterial({ color: 0xd4ff32, side: T.DoubleSide }),
  );
  ring.rotation.x = -PI / 2;
  ring.position.y = 0.09;
  pin.add(ring);
}
let diamond = new T.Mesh(
  new T.OctahedronGeometry(1.5),
  new T.MeshBasicMaterial({ color: 0xd0ff33 }),
);
pin.add(diamond);
function say(s) {
  $("notice").hidden = false;
  $("notice").textContent = s;
  msg = 2.4;
}
function task() {
  let j = jobs[mission % jobs.length];
  target = custom || project(pt(j[1], j[2]), nearest(pt(j[1], j[2])).e);
  $("job").innerText = custom
    ? "GPS  /  자유 주행"
    : "DELIVERY  /  " + String((mission % 6) + 1).padStart(2, "0") + " — 06";
  $("goal").innerText = custom ? "지정한 위치로 이동" : j[0] + " 배달";
  $("cash").innerText = "₩ " + cash.toLocaleString("ko-KR");
  pin.position.set(target.x, 0, target.z);
  navigate();
}
function navigate() {
  let start = nearest(player),
    end = target;
  for (let n of nodes) {
    n.cost = Infinity;
    n.next = null;
  }
  for (let n of [end.e.a, end.e.b]) n.cost = dist(n, end);
  let queue = nodes.slice();
  while (queue.length) {
    queue.sort((a, b) => b.cost - a.cost);
    let n = queue.pop();
    for (let [b, l] of n.links)
      if (b.cost > n.cost + l) {
        b.cost = n.cost + l;
        b.next = n;
      }
  }
  route = [start];
  if (start.e !== end.e) {
    let { a, b } = start.e,
      n = a.cost + dist(a, start) < b.cost + dist(b, start) ? a : b;
    while (n) {
      route.push(n);
      n = n.next;
    }
  }
  route.push(end);
  let len = route.reduce(
    (s, n, i) => s + (i ? dist(n, route[i - 1]) : dist(player, n)),
    0,
  );
  $("street").innerText = "천안  ·  " + start.e.name;
  $("dist").innerText =
    dist(player, target) < 12
      ? "목적지에서 정차하세요"
      : Math.round(len) +
        " m　" +
        (custom
          ? "경유지"
          : "+ ₩ " + jobs[mission % 6][3].toLocaleString("ko-KR"));
}
task();
function map(big = false) {
  let c = $(big ? "big" : "mini").getContext("2d"),
    s = big ? 1 : 1.46;
  c.save();
  c.fillStyle = "#1d2c3b";
  c.fillRect(0, 0, 1203, 816);
  if (!big) {
    c.translate(210, 210);
    c.scale(s, s);
    c.rotate(yaw - PI);
    c.translate(-player.x, -player.z);
  } else if ($("sat").naturalWidth) {
    c.globalAlpha = 0.84;
    c.drawImage($("sat"), 0, 0);
    c.globalAlpha = 1;
  }
  c.lineCap = c.lineJoin = "round";
  if (!big) {
    c.fillStyle = "#334657";
    for (let b of solids) {
      if (dist(player, b) > 180) continue;
      c.save();
      c.translate(b.x, b.z);
      c.rotate(-atan2(b.S, b.C));
      c.fillRect(-b.w, -b.d, b.w * 2, b.d * 2);
      c.restore();
    }
    for (let e of edges) line(c, [e.a, e.b], "#607383", e.w + 3);
    for (let e of edges) line(c, [e.a, e.b], "#34495c", e.w);
  }
  line(c, route, "#161e27", 9);
  line(c, route, "#d5ff47", 5);
  function dot(p, col, r) {
    c.fillStyle = col;
    c.beginPath();
    c.arc(p.x, p.z, r, 0, PI * 2);
    c.fill();
    c.strokeStyle = "#142432";
    c.lineWidth = 2;
    c.stroke();
  }
  if (big) {
    c.textAlign = "center";
    c.font = "bold 18px Malgun Gothic";
    for (let b of sites) {
      let label = b.name + " · " + b.floors + "층",
        w = c.measureText(label).width + 18;
      let x =
          b.x +
          (b.base === 21 ? -23 : b.base === 22 ? 12 : b.base === 15 ? 32 : 0),
        z =
          b.z +
          (b.base === 13 ? -42 : b.base === 21 ? -15 : b.base === 15 ? 13 : 0);
      c.fillStyle = "#0b192de8";
      c.fillRect(x - w / 2, z - 16, w, 32);
      c.fillStyle = "#baffee";
      c.fillText(label, x, z + 6);
    }
  }
  dot(target, "#d6ff43", 10);
  if (foot) dot(park, "#ffa826", 8);
  c.translate(player.x, player.z);
  c.rotate(-yaw);
  c.beginPath();
  c.moveTo(0, 15);
  c.lineTo(-10, -10);
  c.lineTo(0, -6);
  c.lineTo(10, -10);
  c.closePath();
  c.strokeStyle = "#0c1926";
  c.lineWidth = 5;
  c.stroke();
  c.fillStyle = "#fff";
  c.fill();
  c.restore();
  if (!big) {
    let a = atan2(target.x - player.x, target.z - player.z) - yaw;
    if (dist(player, target) * s > 180)
      dot(pt(210 + 185 * sin(a), 210 - 185 * cos(a)), "#d6ff43", 13);
  }
}
function menu(m) {
  mode = m;
  keys = {};
  pending = queued = "";
  $("overlay").hidden = !m;
  $("big").hidden = m !== "map";
  $("title").innerText = m === "map" ? "성정2동  /  경로 설정" : "일시 정지";
  $("desc").innerHTML =
    m === "map"
      ? "지도를 클릭하면 가까운 도로로 안내합니다.　" +
        (custom ? '<button id="cancel">경유지 취소</button>' : "")
      : "<p>연두색 표식을 따라 목적지에서 멈추면 배달료를 받습니다.<br>6번째 배달 후 새 회차가 시작됩니다. 지도에서 자유롭게 경유지를 선택할 수 있습니다.</p>WASD / 방향키 이동 · Space 급제동 · F 승하차 · Shift 달리기 · 도보 E 대련 시작·종료 · Q 회피 · J 펀치 · L 발차기 · K 또는 클릭 펄스건 · 우클릭 드래그 방향 전환<br>V 도시 전망 · H 경적 · C 시점 변경 · 마우스 드래그로 둘러보기 · R 도로 복귀 · M 지도 · Esc 일시 정지";
  if (m === "map") {
    map(true);
    if ($("cancel"))
      $("cancel").onclick = () => {
        custom = null;
        task();
        menu("");
      };
  }
  sfx.pause(!!m);
}
$("big").onclick = (e) => {
  let r = e.target.getBoundingClientRect();
  custom = nearest(
    pt(
      ((e.clientX - r.left) * 1203) / r.width,
      ((e.clientY - r.top) * 816) / r.height,
    ),
  );
  task();
  menu("");
};
$("mini").onclick = () => menu("map");
$("pause").onclick = () => menu("pause");
$("resume").onclick = () => menu("");

const carBody = (p, a) => rect(p, a, 1.17, 2.49);
const personBody = (p) => rect(p, 0, 0.38, 0.38);
function canMove(q, a, previous) {
  let body = foot ? personBody(q) : carBody(q, a);
  if (obstructed(body, previous)) return false;
  for (let p of peds) {
    let pos = p.g.position;
    if (
      abs(pos.x - q.x) < 4 &&
      abs(pos.z - q.z) < 4 &&
      enters(body, personBody(pos), previous)
    )
      return false;
  }
  if (foot && enters(body, carBody(park, parkYaw), previous)) return false;
  for (let t of traffic) {
    let pos = t.g.position;
    if (
      abs(pos.x - q.x) < 6 &&
      abs(pos.z - q.z) < 6 &&
      enters(body, carBody(pos, t.g.rotation.y), previous)
    )
      return false;
  }
  return true;
}
function movePlayer(dt, turn) {
  let spin =
    dt *
    turn *
    (foot ? 2.8 : (2.3 - abs(speed) * 0.023) * clamp(speed / 4, -1, 1));
  if (foot) {
    yaw += spin;
    spin = 0;
  }
  const steps = max(1, Math.ceil((abs(speed * dt) + abs(spin) * 2.8) / 0.1));
  let travel = (speed * dt) / steps;
  for (let i = 0; i < steps; i++) {
    const prev = foot ? personBody(player) : carBody(player, yaw);
    const next = yaw + spin / steps;
    const bearing = foot && action === "q" ? dashAngle : next;
    let q = pt(
      player.x + travel * sin(bearing),
      player.z + travel * cos(bearing),
    );
    if (canMove(q, next, prev)) {
      player = q;
      yaw = next;
      continue;
    }
    // If steering swings a corner into an obstacle, let the driver back straight out.
    if (spin) {
      q = pt(player.x + travel * sin(yaw), player.z + travel * cos(yaw));
      if (canMove(q, yaw, prev)) {
        player = q;
        continue;
      }
    }
    if (foot) {
      let wall = nearby(q).find(
        (b) => max(b.w, b.d) > 1 && enters(personBody(q), b, prev),
      );
      if (wall) {
        if (abs(speed) > 6) damage.strike(wall, player, bearing, 9, "run");
        let x = q.x - wall.x,
          z = q.z - wall.z;
        let alongX =
          abs(x * wall.C - z * wall.S) - wall.w <
          abs(x * wall.S + z * wall.C) - wall.d;
        let u = alongX ? wall.C : wall.S,
          v = alongX ? -wall.S : wall.C;
        let step = (q.x - player.x) * u + (q.z - player.z) * v;
        let slide = pt(player.x + u * step, player.z + v * step);
        if (abs(step) > 0.0001 && canMove(slide, yaw, prev)) {
          player = slide;
          continue;
        }
      }
    }
    const obstacle = damage.contact(
      prev,
      foot ? personBody(q) : carBody(q, yaw),
    );
    if (obstacle && abs(speed) > (foot ? 6 : 1.8))
      damage.strike(
        obstacle,
        player,
        yaw + (travel < 0 ? PI : 0),
        foot ? 9 : Math.round(abs(speed) * 5.6),
        foot ? "run" : "car",
      );
    speed = 0;
    break;
  }
}
function recover() {
  let q = nearest(foot ? park : player),
    a = atan2(q.e.u, q.e.v);
  for (let i = 0; i < 60; i++)
    for (let k of [1, -1]) {
      let p = pt(q.x + q.e.u * i * k, q.z + q.e.v * i * k);
      if (
        obstructed(carBody(p, a)) ||
        crowd(p, false, a) ||
        traffic.some(
          (t) =>
            depth(carBody(p, a), carBody(t.g.position, t.g.rotation.y)) > 0,
        )
      )
        continue;
      player = p;
      yaw = heading = a;
      speed = 0;
      foot = false;
      orbit = 0;
      say("도로로 복귀했습니다");
      return;
    }
  say("주변 도로가 혼잡합니다");
}

function press(k) {
  if (k === "escape" || k === "m") {
    menu(mode ? "" : k === "m" ? "map" : "pause");
    return;
  }
  if (mode) return;
  keys[k] = true;
  if (foot && (getup || stagger) && k !== "r" && k !== "e") return;
  if (k === "e") {
    challenge();
    return;
  }
  if (foot && durations[k]) {
    if (k === "q") {
      if (dashCD <= 0) {
        pending = k;
        queued = "";
      }
    } else if (!pending) pending = k;
    else if (!queued) queued = k;
  }
  if (k === "c" && foot) {
    portrait = !portrait;
    orbit = 0;
    msg = 0;
  } else if (k === "c") {
    view = (view + 1) % 3;
    say(["추적 시점", "낮은 시점", "넓은 시점"][view]);
  }
  if (k === "v") toggleSky();
  if (k === "r") recover();
  if (k === "h" && !foot) sfx.horn();
  if (k === "f") {
    if (foot) {
      if (dist(player, park) > 4) return say("노란 차량 가까이에서 탑승하세요");
      player = park;
      yaw = parkYaw;
      foot = false;
    } else {
      if (abs(speed) > 3) return say("멈춘 뒤 내리세요");
      park = player;
      parkYaw = yaw;
      let q = [-1, 1]
        .map((i) =>
          pt(player.x + 2.2 * i * cos(yaw), player.z - 2.2 * i * sin(yaw)),
        )
        .find((q) => !blocked(q, 0.4) && !crowd(q, true, yaw) && !carAt(q));
      if (!q) return say("내릴 공간이 부족합니다");
      player = q;
      foot = true;
      say("E 대련　·　J → J → L 회전 킥　·　Q 회피");
    }
    sfx.door();
    speed = 0;
  }
}
let key = (e) =>
  ({
    ArrowUp: "w",
    ArrowDown: "s",
    ArrowLeft: "a",
    ArrowRight: "d",
    Space: " ",
    Escape: "escape",
    ShiftLeft: "shift",
    ShiftRight: "shift",
  })[e.code] || e.code.replace("Key", "").toLowerCase();
onkeydown = (e) => {
  if (e.code === "Space") e.preventDefault();
  if (!e.repeat) press(key(e));
};
onkeyup = (e) => (keys[key(e)] = false);
onblur = () => {
  if (!mode) menu("pause");
};
document.querySelectorAll("[data-k]").forEach((b) => {
  b.onpointerdown = (e) => {
    b.setPointerCapture(e.pointerId);
    press(b.dataset.k);
  };
  b.onlostpointercapture = () => (keys[b.dataset.k] = false);
});
const arrows = [];
for (let i = 0; i < 12; i++) {
  let g = new T.Group();
  scene.add(g);
  for (let k of [-1, 1])
    box(
      g,
      new T.MeshBasicMaterial({ color: 0xd7ff53 }),
      k * 0.52,
      0.06,
      0,
      1.35,
      0.04,
      0.28,
      k * 0.6,
    );
  arrows.push(g);
}
function guide() {
  let path = [player, ...route.slice(1)],
    j = 1,
    d = 6;
  for (let g of arrows) {
    while (j < path.length && dist(path[j - 1], path[j]) < d) {
      d -= dist(path[j - 1], path[j]);
      j++;
    }
    g.visible = j < path.length;
    if (!g.visible) continue;
    let p = path[j - 1],
      n = path[j],
      a = atan2(n.x - p.x, n.z - p.z);
    g.rotation.y = a;
    g.position.set(p.x + sin(a) * d, 0, p.z + cos(a) * d);
    d += 7;
  }
}
function place(g, p, a) {
  g.position.set(p.x, 0, p.z);
  g.rotation.y = a;
}
let portrait = false,
  view = 0,
  dragging = false,
  orbit = 0,
  pan = 0;
renderer.domElement.onpointerdown = (e) => {
  if (foot && e.button === 0) {
    press("k");
    return;
  }
  dragging = true;
  renderer.domElement.setPointerCapture(e.pointerId);
};
onpointerup = () => (keys.k = false);
renderer.domElement.oncontextmenu = (e) => e.preventDefault();
renderer.domElement.onlostpointercapture = () => (dragging = false);
renderer.domElement.onpointermove = (e) => {
  if (dragging) {
    if (foot && !portrait) yaw -= e.movementX * 0.006;
    else orbit += e.movementX * 0.007;
  }
};
let tick = 0;
let stridePhase = 0,
  walkWeight = 0,
  runWeight = 0;
function update(dt) {
  time += dt;
  updateEffects(dt);
  msg -= dt;
  if (msg < 0) $("notice").hidden = true;
  let f = keys.s ? -1 : keys.w ? 1 : 0,
    turn = Number(!!keys.a) - Number(!!keys.d);
  if (foot) {
    const goalSpeed = f < 0 ? -2.15 : f * (keys.shift ? RUN_SPEED : WALK_SPEED);
    speed =
      action === "q"
        ? 15 * sin((PI * elapsed) / durations.q)
        : speed + clamp(goalSpeed - speed, -dt * 21, dt * 21);
    if (action === "q") turn = 0;
    if (action || pending || stagger || getup) portrait = false;
  } else {
    speed += dt * f * (f * speed < 0 ? 24 : 12);
    speed = clamp(speed, -12, 48);
    speed =
      Math.sign(speed) *
      max(0, abs(speed) - dt * (keys[" "] ? 32 : f ? 0.8 : 4));
  }
  updateBalance(dt);
  advancePeople(dt);
  updateDuel();
  if (stagger || getup) {
    speed = 0;
    turn = 0;
  } else if (
    foot &&
    focus?.training &&
    !turn &&
    !speed &&
    !dragging &&
    focus.state !== "leave"
  ) {
    const angle =
      atan2(focus.g.position.x - player.x, focus.g.position.z - player.z) - yaw;
    yaw += atan2(sin(angle), cos(angle)) * min(1, dt * 12);
  }
  const incomingSpeed = abs(speed);
  const beforeMove = player;
  movePlayer(dt, turn);
  let stepContact = false;
  if (!foot && incomingSpeed > 3 && speed === 0) sfx.burst(254, 0.2, 0.47);
  for (let r of rims) r.rotation.z += dt * speed * 2.24;
  for (let o of glows) o.material.opacity = keys[" "] || keys.s ? 1 : 0.39;
  stopLights[0].color.set(keys[" "] || keys.s ? 0xff9585 : 0xff2820);
  place(hero, foot ? park : player, foot ? parkYaw : yaw);
  walker.visible = foot;
  if (foot) {
    place(walker, player, yaw);
    const moved = dist(player, beforeMove);
    const running =
      speed > 0
        ? clamp((speed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED), 0, 1)
        : 0;
    runWeight += (running - runWeight) * (1 - Math.exp(-dt * 15));
    const advancing = action !== "q" && moved > 0.0001 && !getup && !stagger;
    const oldStep = Math.floor(stridePhase / PI);
    if (advancing)
      stridePhase +=
        (Math.sign(speed) * moved * 2 * PI) / strideLength(runWeight);
    stepContact = advancing && Math.floor(stridePhase / PI) !== oldStep;
    const weight = advancing ? clamp(moved / (dt * 1.55), 0, 1) : 0;
    walkWeight += (weight - walkWeight) * (1 - Math.exp(-dt * 18));
    walker.locomotion(stridePhase, walkWeight, runWeight, time);
    if (
      focus &&
      !stagger &&
      !getup &&
      !action &&
      !pending &&
      !speed &&
      !portrait &&
      focus.state !== "leave"
    )
      walker.fightPose("guard", 0, false, 1, time);
    if (stagger) walker.fightPose("hurt", 1 - stagger / 0.32, false, 1, time);
    if (getup) {
      const t = 2.12 - getup;
      walker.fightPose(
        t < 0.42 ? "fall" : t < 1.3 ? "down" : "rise",
        t < 0.42 ? t / 0.42 : t < 1.3 ? 1 : (t - 1.3) / 0.82,
        false,
        1,
        time,
      );
    }
  }
  for (let t of traffic) {
    t.g.visible = dist(player, t.g.position) < 195;
    let { a, b, g } = t,
      l = dist(a, b),
      u = (b.x - a.x) / l,
      v = (b.z - a.z) / l;
    let pos = pt(a.x + t.t * u - v * 2.8, a.z + t.t * v + u * 2.8);
    let angle = atan2(u, v),
      body = carBody(pos, angle);
    let occupied = carBody(foot ? park : player, foot ? parkYaw : yaw);
    if (
      depth(body, occupied) > 0 ||
      (foot && depth(body, personBody(player)) > 0)
    )
      continue;
    place(g, pos, angle);
    let ahead = pt(pos.x + u * dt * t.s, pos.z + v * dt * t.s);
    const obstacle = damage.contact(body, carBody(ahead, angle));
    if (obstacle) {
      if (t.lastBlock !== obstacle)
        damage.strike(obstacle, pos, angle, Math.round(t.s * 4.5), "traffic");
      t.lastBlock = obstacle;
      if (!obstacle.disabled) {
        [t.a, t.b] = [t.b, t.a];
        t.t = l - t.t;
        continue;
      }
    } else t.lastBlock = null;
    if (
      !crowd(ahead, false, angle) &&
      depth(carBody(ahead, angle), occupied) <= 0 &&
      (!foot || depth(carBody(ahead, angle), personBody(player)) <= 0)
    )
      t.t += dt * t.s;
    if (t.t >= l) {
      t.t = 0;
      t.a = b;
      t.b = pick(b.links.filter(([n]) => n !== a || b.links.length === 1))[0];
    }
  }
  fx.tick(dt);
  damage.tick(dt);
  animateAction(dt);
  if (dist(player, target) < 8 && abs(speed) < 2) {
    if (custom) {
      custom = null;
      say("경유지 도착　·　배달 경로 복귀");
    } else {
      let fee = jobs[mission++ % 6][3];
      sfx.reward();
      cash += fee;
      say(
        (mission % 6 ? "배달 완료" : "6건 완주! 새 회차 시작") +
          "　+ ₩ " +
          fee.toLocaleString("ko-KR"),
      );
    }
    task();
  }
  diamond.position.y = 4 + sin(time * 3) * 0.5;
  diamond.rotation.y = time * 2;
  if (tick++ % 4 === 0) {
    navigate();
    map();
  }
  guide();
  stream();
  $("num").innerText = String(Math.round(abs(speed) * 3.6)).padStart(3, "0");
  $("unit").innerText = foot ? "도보" : speed < 0 ? "R" : "KM/H";
  $("bar").style.width = (abs(speed) / (foot ? RUN_SPEED : 48)) * 100 + "%";
  sfx.update(speed, foot, keys, stepContact);
  heading += (yaw - heading) * (1 - Math.exp(-dt * 10));
  if (!dragging) orbit *= Math.exp(-dt * 5);
  if (!foot || speed || turn || action) portrait = false;
  pan = heading + orbit + (portrait ? PI + 0.39 : 0);
  let back = portrait
    ? 2.05
    : foot
      ? 3.6
      : [7.72, 6.49, 11.4][view] + abs(speed) * 0.042;
  for (let i = 0.55; i < back; i += 0.16) {
    let probe = pt(player.x - sin(pan) * i, player.z - cos(pan) * i);
    if (blocked(probe, 0.18, 1.45 + i / back)) {
      back = max(0.55, i - 0.23);
      break;
    }
  }
  cam.position.set(
    player.x - sin(pan) * back,
    portrait ? 1.46 : foot ? 2.24 : [3.21, 2.05, 6.4][view],
    player.z - cos(pan) * back,
  );
  if (portrait) cam.lookAt(player.x, 1.01, player.z);
  else {
    if (foot) {
      cam.position.x += cos(pan) * 0.64;
      cam.position.z -= sin(pan) * 0.64;
    }
    cam.lookAt(
      player.x + sin(pan) * 6,
      foot ? 1.05 : [1.67, 1.3, 0.85][view],
      player.z + cos(pan) * 6,
    );
  }
  if (panorama) {
    cam.position.set(player.x - sin(pan) * 93, 137, player.z - cos(pan) * 93);
    cam.lookAt(player.x + sin(pan) * 119, 14, player.z + cos(pan) * 119);
  }
  if (!foot || portrait || panorama) duelBlend = 0;
  else duelBlend += ((focus ? 1 : 0) - duelBlend) * (1 - Math.exp(-dt * 8));
  if (duelBlend > 0.002) {
    if (focus) {
      const other = focus.g.position;
      const delta = atan2(other.x - player.x, other.z - player.z) - sideAngle;
      sideAngle += atan2(sin(delta), cos(delta)) * (1 - Math.exp(-dt * 10));
      focusRange +=
        (min(6, dist(other, player)) - focusRange) * (1 - Math.exp(-dt * 9));
    }
    let mx = player.x + sin(sideAngle) * focusRange * 0.5,
      mz = player.z + cos(sideAngle) * focusRange * 0.5;
    let a = sideAngle + viewSide * 1.98,
      d = 2.65 + focusRange * 0.42;
    for (let i = 0.6; i <= d; i += 0.18) {
      let sample = pt(mx + sin(a) * i, mz + cos(a) * i);
      if (blocked(sample, 0.17, 1.2)) {
        d = max(0.8, i - 0.26);
        break;
      }
    }
    const f = duelBlend;
    cam.position.lerp(
      new T.Vector3(
        mx + sin(a) * d,
        1.55 + 0.17 * focusRange + max(0, 3 - d),
        mz + cos(a) * d,
      ),
      f,
    );
    const normal = cam.getWorldDirection(new T.Vector3());
    const aim = new T.Vector3(mx, 0.92, mz).sub(cam.position).normalize();
    cam.lookAt(normal.lerp(aim, f).add(cam.position));
  }
  sky.position.copy(cam.position);
  sun.target.position.set(player.x, 0, player.z);
  beat += dt * 68;
  if (!reduced && kickback > 0.01) {
    cam.rotateZ(0.021 * kickback * sin(beat));
    cam.rotateX(0.014 * kickback * cos(beat));
  }
  cam.fov =
    64 +
    abs(speed) * 0.17 +
    (reduced ? 0 : (action === "q" ? 4 : 0) - kickback * 5);
  cam.updateProjectionMatrix();
  sun.position.set(player.x - 37, 83, player.z - 125);
}
let panorama = false;
function toggleSky() {
  panorama = !panorama;
  anchor.x = -1000;
  $("skyView").textContent = panorama ? "복귀" : "전망";
}
$("skyView").onclick = toggleSky;
let hitPause = 0,
  last = performance.now();
function frame(now) {
  let dt = min((now - last) / 1000, 0.06);
  last = now;
  if (!mode) {
    if (hitPause > 0) {
      hitPause = max(0, hitPause - dt);
      dt *= 0.16;
    }
    update(dt);
    renderer.render(scene, cam);
  }
  requestAnimationFrame(frame);
}
frame(last);
