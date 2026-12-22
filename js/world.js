import * as THREE from 'three';
import { Batcher, mat, G, groundPlane, wallPlane, makeRng, V3, clamp } from './utils.js';
import { Tex, signTexture, canvasTexture } from './textures.js';
import { GU, patchMaterial } from './gfx/core.js';
import { pmat } from './gfx/texgen.js';
import * as P from './model/props.js';
import { Forest, Lawns, addHedge, addFlowerBed } from './model/veg.js';
import { addBuilding, STYLES, nightMat, roomGlass } from './model/buildings.js';
import { addParkedCar } from './model/cars.js';
import { addStandingWorker } from './model/human.js';
import { M } from './model/vehicles.js';
import { rbox, surface, lathe, tube, rectSweep, mod, v, lerp } from './model/geo.js';
import { LAYOUT } from './layout.js';

export { LAYOUT };
const PI = Math.PI, DS = THREE.DoubleSide;
const CORPS = ['星河科技', '云帆集团', '远洋大厦', '城投中心', '金茂广场', '绿洲地产'];

export class World {
  constructor(scene) {
    this.scene = scene;
    this.N = 5; this.B = 44; this.R = 12; this.SW = 3.5;
    this.size = this.N * this.B + (this.N + 1) * this.R;
    this.half = this.size / 2;
    this.boxes = []; this.circles = []; this.dynCircles = []; this.parkedCircles = []; this.trafficCircles = [];
    this.parks = []; this.flowerBeds = []; this.blocks = []; this.sections = [];
    this.waterPoints = []; this.fountains = []; this.animated = []; this.aviation = []; this.lampHeads = [];
    this.rng = makeRng(2024);
    this.zones = {}; this.parking = {};
    this.detailDist = 135; this.treeDist = 78;
  }
  rc(i) { return -this.half + this.R / 2 + i * (this.B + this.R); }
  blockRect(r, c) {
    const x0 = this.rc(c) + this.R / 2, z0 = this.rc(r) + this.R / 2;
    return { x0, z0, x1: x0 + this.B, z1: z0 + this.B, cx: x0 + this.B / 2, cz: z0 + this.B / 2, r, c };
  }
  // 路段：dir 'h' 沿 X 方向（位于第 i 条横路），'v' 沿 Z 方向
  segment(dir, i, j) {
    const c = this.rc(i), a = this.rc(j) + this.R / 2, b = this.rc(j + 1) - this.R / 2;
    return dir === 'h' ? { dir, c, a, b, x0: a, x1: b, z0: c - this.R / 2, z1: c + this.R / 2 }
      : { dir, c, a, b, x0: c - this.R / 2, x1: c + this.R / 2, z0: a, z1: b };
  }
  roadPoint(dir, i, j, t, lateral) {
    const s = this.segment(dir, i, j);
    const along = s.a + (s.b - s.a) * t;
    return dir === 'h' ? { x: along, z: s.c + lateral } : { x: s.c + lateral, z: along };
  }
  // 人行道上的垃圾桶位置 + 朝向（正面朝向马路）
  curbPoint(dir, i, j, t, side) {
    const p = this.roadPoint(dir, i, j, t, side * (this.R / 2 + 0.9));
    const nx = dir === 'h' ? 0 : -side, nz = dir === 'h' ? -side : 0;
    p.rot = Math.atan2(nx, nz);
    return p;
  }

  async build(tick = async () => {}) {
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.bg = new Batcher(); this.forest = new Forest(56); this.lawns = new Lawns();
    this.begin();
    this.buildGround(); this.buildRoads();
    this.end('ground', 0, 0, { always: true });
    for (let r = 0; r < this.N; r++) {
      for (let c = 0; c < this.N; c++) {
        this.begin();
        this.buildBlock(r, c, LAYOUT[r][c]);
        const q = this.blockRect(r, c); this.end('block', q.cx, q.cz);
      }
      await tick((r + 1) / (this.N + 2));
    }
    this.begin(); this.buildIntersections(); this.end('cross', 0, 0, { always: true });
    this.begin(); this.buildOutskirts(); this.end('out', 0, 0, { always: true, noShadow: true });
    this.forest.build(this.root);
    const g = this.bg.build({ castShadow: false, receiveShadow: true }); this.freeze(g); this.root.add(g);
    await tick((this.N + 1) / (this.N + 2));
    for (const p of this.parks) this.lawns.add(this.root, p, (x, z) => this.isGrass(x, z), 1);
    this.buildHalos();
  }
  begin() { this.bs = new Batcher(); this.bd = new Batcher(); }
  freeze(g) { g.matrixAutoUpdate = false; g.traverse(o => { o.matrixAutoUpdate = false; o.updateMatrix(); }); }
  end(name, cx, cz, { always = false, noShadow = false } = {}) {
    const s = this.bs.build({ castShadow: !noShadow, instance: 8 }), d = this.bd.build({ castShadow: !noShadow, instance: 6 });
    this.freeze(s); this.freeze(d); this.root.add(s, d);
    this.sections.push({ name, cx, cz, s, d, always });
  }

  // ---------------- 地面 ----------------
  buildGround() {
    const h = this.half;
    this.bg.add(groundPlane(-1100, -1100, 1100, 1100, 8), pmat('grass', { ground: 1, tile: 7, color: 0xcfd8b4 }), 0, -0.06, 0);
    this.asphaltMat = pmat('asphalt', { ground: 2 });
    this.bg.add(groundPlane(-h - 0.02, -h - 0.02, h + 0.02, h + 0.02, 10), this.asphaltMat, 0, 0, 0);
    this.paverMat = pmat('paver', { ground: 1 }); this.graniteMat = pmat('granite', { ground: 1 });
    this.grassMat = pmat('grass', { ground: 1 }); this.concreteMat = pmat('concrete', { ground: 1, color: 0xf0ede6 });
    const W = 6;
    // 外圈人行道
    for (const [x0, z0, x1, z1] of [[-h - W, -h - W, h + W, -h], [-h - W, h, h + W, h + W], [-h - W, -h, -h, h], [h, -h, h + W, h]]) this.bg.add(groundPlane(x0, z0, x1, z1, 4), this.paverMat, 0, 0.15, 0);
    const curb = rectSweep([[0.16, 0.15], [0.02, 0.15], [0, 0.13], [0, 0]], h * 2, h * 2);
    this.bg.add(curb, pmat('granite', { color: 0xdedad2 }), 0, 0, 0);
  }
  slab(x0, z0, x1, z1, topMat) {
    this.bg.add(rectSweep([[0, 0], [0, 0.125], [-0.022, 0.15], [-0.17, 0.152]], x1 - x0, z1 - z0), pmat('granite', { color: 0xdedad2 }), (x0 + x1) / 2, 0, (z0 + z1) / 2);
    if (topMat) this.bg.add(groundPlane(x0 + 0.16, z0 + 0.16, x1 - 0.16, z1 - 0.16, 4), topMat, 0, 0.15, 0);
  }

  // ---------------- 道路标线 ----------------
  roadPaint(color) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    return patchMaterial(m, 'roadpaint', (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float w = cNoise( vWPos.xz * 7.0 ) * 0.45 + cNoise( vWPos.xz * 26.0 ) * 0.35 + cNoise( vWPos.xz * 1.1 + 4.0 ) * 0.3; if ( w < 0.31 ) discard; diffuseColor.rgb *= 0.72 + 0.34 * w; }`); });
  }
  buildRoads() {
    this.whiteMat = this.roadPaint(0xe9e8e2); this.yellowMat = this.roadPaint(0xe8b021);
    this.manholeMat = new THREE.MeshStandardMaterial({ map: Tex.manhole, roughness: 0.55, metalness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (let i = 0; i <= this.N; i++) for (let j = 0; j < this.N; j++) { this.segMarkings(this.segment('h', i, j)); this.segMarkings(this.segment('v', i, j)); }
  }
  segMarkings(s) {
    const y = 0.006, { a, b } = s, hz = s.dir === 'h', rs = hz ? 1 : -1; // rs：行车右侧在横向坐标上的符号
    const rect = (s0, s1, t0, t1, m) => {
      if (hz) this.bg.add(groundPlane(s0, s.c + t0, s1, s.c + t1, 1), m, 0, y, 0); else this.bg.add(groundPlane(s.c + t0, s0, s.c + t1, s1, 1), m, 0, y, 0);
    };
    for (let t = -5.0; t <= 5.01; t += 1.0) { rect(a + 0.6, a + 3.6, t - 0.24, t + 0.24, this.whiteMat); rect(b - 3.6, b - 0.6, t - 0.24, t + 0.24, this.whiteMat); }
    const stop = (s0, s1, sg) => rect(s0, s1, sg > 0 ? 0.25 : -5.6, sg > 0 ? 5.6 : -0.25, this.whiteMat);
    stop(b - 4.55, b - 4.2, rs); stop(a + 4.2, a + 4.55, -rs);
    rect(a + 4.7, b - 4.7, 0.07, 0.19, this.yellowMat); rect(a + 4.7, b - 4.7, -0.19, -0.07, this.yellowMat);
    for (let p = a + 6; p + 3 < b - 13; p += 6) { rect(p, p + 3, 2.92, 3.06, this.whiteMat); } for (let p = b - 6; p - 3 > a + 13; p -= 6) rect(p - 3, p, -3.06, -2.92, this.whiteMat);
    rect(rs > 0 ? b - 12 : a + 4.7, rs > 0 ? b - 4.7 : a + 12, 2.92, 3.06, this.whiteMat); rect(rs > 0 ? a + 4.7 : b - 12, rs > 0 ? a + 12 : b - 4.7, -3.06, -2.92, this.whiteMat);
    rect(a + 4.7, b - 4.7, 5.5, 5.62, this.whiteMat); rect(a + 4.7, b - 4.7, -5.62, -5.5, this.whiteMat);
    // 导向箭头
    const arrow = (kind) => mod('arrow' + kind, () => {
      const q = new THREE.Shape(); q.moveTo(-0.08, -1.4); q.lineTo(0.08, -1.4); q.lineTo(0.08, 0.5); q.lineTo(0.3, 0.5); q.lineTo(0, 1.5); q.lineTo(-0.3, 0.5); q.lineTo(-0.08, 0.5); q.closePath(); const l = [q];
      if (kind) { const k = kind, w = new THREE.Shape(); const pts = [[0.08, -0.7], [0.62, -0.2], [0.62, -0.42], [1.0, 0.1], [0.62, 0.5], [0.62, 0.22], [0.08, -0.3]]; pts.forEach((p, i) => i ? w.lineTo(p[0] * k, p[1]) : w.moveTo(p[0] * k, p[1])); w.closePath(); l.push(w); }
      const g = new THREE.ShapeGeometry(l); g.rotateX(-PI / 2); return g;
    });
    for (const dir of [1, -1]) for (const [lane, k] of [[1.5, -1], [4.25, 1]]) { const al = dir > 0 ? b - 8.6 : a + 8.6, lat = lane * rs * dir, x = hz ? al : s.c + lat, z = hz ? s.c + lat : al, ry = hz ? (dir > 0 ? -PI / 2 : PI / 2) : (dir > 0 ? PI : 0); this.bg.add(arrow(k), this.whiteMat, x, y, z, 0, ry, 0); }
    // 井盖 + 雨水篦子
    const disc = mod('mdisc', () => new THREE.CircleGeometry(0.4, 40).rotateX(-PI / 2)), at = (along, t) => hz ? [along, s.c + t] : [s.c + t, along];
    for (let k = 0; k < 2; k++) if (this.rng() < 0.6) { const [x, z] = at(a + 10 + this.rng() * (b - a - 24), (this.rng() < 0.5 ? -1 : 1) * 2.9); this.bg.add(disc, this.manholeMat, x, 0.008, z, 0, this.rng() * 6, 0); this.bd.add(mod('mring', () => lathe([[0.4, 0.004], [0.41, 0.016], [0.47, 0.014], [0.49, 0.0]], 40)), M.frame, x, 0, z); }
    const grate = mod('grate', (q) => { q.add(G.box, null, 0, 0.008, -0.2, 0, 0, 0, 0.9, 0.02, 0.05); q.add(G.box, null, 0, 0.008, 0.2, 0, 0, 0, 0.9, 0.02, 0.05); for (const x of [-0.43, 0.43]) q.add(G.box, null, x, 0.008, 0, 0, 0, 0, 0.04, 0.02, 0.44); for (let i = 0; i < 13; i++) q.add(G.box, null, -0.39 + i * 0.065, 0.006, 0, 0, 0, 0, 0.022, 0.018, 0.38); });
    for (const sd of [-1, 1]) for (const e of [-9, 9]) { const [x, z] = at((a + b) / 2 + e * sd, sd * 5.72); this.bd.add(G.box, P0().black, x, 0.002, z, 0, hz ? 0 : PI / 2, 0, 0.86, 0.006, 0.4); this.bd.add(grate, M.frame, x, 0, z, 0, hz ? 0 : PI / 2, 0); }
  }

  // ---------------- 街区 ----------------
  buildBlock(r, c, type) {
    const rect = this.blockRect(r, c); rect.type = type; this.blocks.push(rect);
    const rng = makeRng(r * 31 + c * 7 + 5);
    if (type === 'res' || type === 'com' || type === 'off') {
      this.slab(rect.x0, rect.z0, rect.x1, rect.z1, this.paverMat);
      if (type === 'res') this.resBlock(rect, rng); if (type === 'com') this.comBlock(rect, rng); if (type === 'off') this.offBlock(rect, rng);
      this.sidewalkProps(rect, rng, type);
    } else if (type.startsWith('park') || type === 'central') this.parkBlock(rect, type, rng);
    else if (type === 'depot') this.depotBlock(rect, rng);
    else if (type === 'recycle') this.recycleBlock(rect, rng);
    this.lamps(rect, rng);
  }
  sides(rect) {
    const { x0, z0, x1, z1 } = rect;
    return [
      { n: 'n', ax: x0, az: z0, dx: 1, dz: 0, nx: 0, nz: -1, len: x1 - x0 }, { n: 's', ax: x0, az: z1, dx: 1, dz: 0, nx: 0, nz: 1, len: x1 - x0 },
      { n: 'w', ax: x0, az: z0, dx: 0, dz: 1, nx: -1, nz: 0, len: z1 - z0 }, { n: 'e', ax: x1, az: z0, dx: 0, dz: 1, nx: 1, nz: 0, len: z1 - z0 },
    ];
  }
  sidePt(sd, s, inset) { return { x: sd.ax + sd.dx * s - sd.nx * inset, z: sd.az + sd.dz * s - sd.nz * inset, rot: Math.atan2(sd.nx, sd.nz) }; }
  lampAt(x, z, rot, banner) {
    P.addLamp(this.bs, this.bd, x, 0.15, z, rot, { banner }); this.circles.push({ x, z, r: 0.2 });
    this.lampHeads.push(v(x + Math.sin(rot) * 1.6, 6.38, z + Math.cos(rot) * 1.6));
  }
  lamps(rect, rng) { const ban = (rng() * 4) | 0; for (const sd of this.sides(rect)) for (const s of [13, 31]) { const p = this.sidePt(sd, s, 0.45); this.lampAt(p.x, p.z, p.rot, rng() < 0.7 ? ban : -1); } }

  sidewalkProps(rect, rng, type) {
    const b = this.bs, d = this.bd, soil = pmat('dirt'), cher = rng() < 0.18 ? 'cherry' : rng() < 0.16 ? 'ginkgo' : 'street';
    for (const sd of this.sides(rect)) {
      const bus = this.busSides.some(([r, c, s]) => r === rect.r && c === rect.c && s === sd.n);
      // 盲道 + 路口提示砖
      const tac = pmat('tactile', { ground: 1, color: 0xf0c04a, po: 1 }), t0 = this.sidePt(sd, 3, 2.05), t1 = this.sidePt(sd, 41, 1.72);
      this.bg.add(groundPlane(Math.min(t0.x, t1.x), Math.min(t0.z, t1.z), Math.max(t0.x, t1.x), Math.max(t0.z, t1.z), 1), tac, 0, 0.154, 0);
      for (const s of [2.1, 41.9]) { const p = this.sidePt(sd, s, 0.55), w = 1.4; this.bg.add(groundPlane(p.x - (sd.dx ? w : 0.3), p.z - (sd.dz ? w : 0.3), p.x + (sd.dx ? w : 0.3), p.z + (sd.dz ? w : 0.3), 1), tac, 0, 0.154, 0); }
      for (const s of [5.5, 16.5, 27.5, 38.5]) {
        const p = this.sidePt(sd, s, 1.12);
        b.add(mod('pit', () => rectSweep([[0, 0], [0, 0.035], [-0.09, 0.035], [-0.09, 0]], 1.3, 1.3)), pmat('granite', { color: 0xcfcac0 }), p.x, 0.15, p.z); this.bg.add(groundPlane(p.x - 0.56, p.z - 0.56, p.x + 0.56, p.z + 0.56, 1), soil, 0, 0.158, 0);
        d.add(mod('pitg', (q) => { for (let i = 0; i < 5; i++) for (const k of [-1, 1]) { q.add(G.box, null, k * (0.24 + i * 0.075), 0.012, 0, 0, 0, 0, 0.035, 0.02, 1.1); } for (const k of [-0.5, 0.5]) q.add(G.box, null, 0, 0.008, k, 0, 0, 0, 1.12, 0.02, 0.05); }), M.frame, p.x, 0.158, p.z);
        this.forest.add(cher, p.x, 0.14, p.z, 0.84 + rng() * 0.24, rng); this.circles.push({ x: p.x, z: p.z, r: 0.32 });
      }
      if (bus) continue;
      const R = (s, inset, f, r) => { const p = this.sidePt(sd, s, inset); f(p); this.circles.push({ x: p.x, z: p.z, r }); };
      const gate = type === 'park' && (sd.n === 's' || sd.n === 'e'); // 公园南、东侧中段是割草机入口，保持通畅
      if (rng() < 0.6 && !gate) R(20.2, 1.15, p => P.addBench(b, p.x, 0.15, p.z, p.rot + PI), 0.5);
      if (rng() < 0.65) R(24.6, 0.85, p => P.addLitterBin(b, p.x, 0.15, p.z, p.rot + PI), 0.42);
      if (rng() < 0.35) R(35.5, 0.5, p => P.addHydrant(b, p.x, 0.15, p.z, p.rot), 0.25);
      const k = rng();
      if (k < 0.34) { const n = 3 + (rng() * 2 | 0); R(8.55, 1.05, p => P.addBikes(d, p.x, 0.15, p.z, p.rot, n, rng), 0.9); }
      else if (k < 0.5) R(9.2, 0.75, p => P.addPlanter(b, this.forest, p.x, 0.15, p.z, p.rot, rng), 0.75);
      else if (k < 0.6) R(8.8, 0.6, p => P.addMailbox(b, p.x, 0.15, p.z, p.rot + PI), 0.28);
      const q = rng();
      if (q < 0.25) R(35.6 + (rng() - 0.5), 0.55, p => P.addCabinet(b, p.x, 0.15, p.z, p.rot + PI), 0.5);
      else if (q < 0.33 && type !== 'res' && !gate) R(22.2, 1.1, p => P.addKiosk(b, d, p.x, 0.15, p.z, p.rot + PI), 1.2);
      for (const s of [0.55, 43.45]) { const p = this.sidePt(sd, s, 0.55); P.addBollard(d, p.x, 0.15, p.z); }
      if (sd.n === 'n' || sd.n === 'w') { const p = this.sidePt(sd, 3.6, 0.5); P.addStreetSign(d, p.x, 0.15, p.z, p.rot + PI / 2, sd.n === 'n' ? ['清洁大道', '梧桐街', '和平路', '建设路', '学院路'][rect.r] : ['环卫南路', '滨河路', '人民路', '花园路', '新华路'][rect.c]); this.circles.push({ x: p.x, z: p.z, r: 0.12 }); }
    }
  }

  pickStyle(rng, kind) { const l = STYLES.filter(f => f.kind === kind); return l[(rng() * l.length) | 0]; }
  building(o) { return addBuilding(this, this.bs, this.bd, o); }

  resBlock(rect, rng) {
    const S = this.SW, x0 = rect.x0 + S, z0 = rect.z0 + S, x1 = rect.x1 - S, z1 = rect.z1 - S, d = this.bd, b = this.bs;
    if (rng() < 0.55) {
      const st = this.pickStyle(rng, 'res'), s2 = rng() < 0.6 ? st : this.pickStyle(rng, 'res');
      this.building({ x0, z0, x1, z1: z0 + 12, floors: 5 + ((rng() * 4) | 0), style: st, rng, balconies: true });
      this.building({ x0, z0: z1 - 12, x1, z1, floors: 5 + ((rng() * 4) | 0), style: s2, rng, balconies: true });
      const cz = (z0 + z1) / 2;
      // 小区内院：绿化带、步道、车位、健身角
      for (const [a0, a1] of [[x0 + 13, x0 + 24]]) { this.bg.add(groundPlane(a0, cz - 3.6, a1, cz + 3.6, 4), this.grassMat, 0, 0.158, 0); this.bg.add(groundPlane(a0 + 0.2, cz - 0.7, a1 - 0.2, cz + 0.7, 4), pmat('gravel', { ground: 1, po: 1 }), 0, 0.162, 0); b.add(rectSweep([[0, 0], [0, 0.1], [-0.1, 0.1], [-0.1, 0]], a1 - a0, 7.2), pmat('concrete'), (a0 + a1) / 2, 0.15, cz); addHedge(b, (a0 + a1) / 2, 0.15, cz - 3.2, a1 - a0 - 1, 0.7, 0.55); addHedge(b, (a0 + a1) / 2, 0.15, cz + 3.2, a1 - a0 - 1, 0.7, 0.55); }
      for (let i = 0; i < 4; i++) { const x = x0 + 14.2 + (i >> 1) * 8.4, z = cz + (i % 2 ? 2 : -2); this.forest.add(i % 3 ? 'round' : 'cherry', x, 0.15, z, 0.85 + rng() * 0.25, rng); this.circles.push({ x, z, r: 0.32 }); }
      P.addBench(b, x0 + 18.5, 0.15, cz - 1.5, 0); this.boxes.push({ minX: x0 + 13.4, maxX: x0 + 23.6, minZ: cz - 3.5, maxZ: cz + 3.5, h: 1 });
      const line = this.whiteMat;
      for (const ox of [x0 + 1.2, x0 + 26]) for (let i = 0; i < 4; i++) { const px = ox + i * 2.7; this.bg.add(groundPlane(px - 0.05, cz - 3.2, px + 0.05, cz + 1.8, 1), line, 0, 0.156, 0); if (i < 3 && rng() < 0.8) { addParkedCar(b, px + 1.35, 0.15, cz - 0.7, rng() < 0.5 ? 0 : PI, rng); this.boxes.push({ minX: px + 0.4, maxX: px + 2.3, minZ: cz - 3, maxZ: cz + 1.6, h: 1.6 }); } }
      P.addBikes(d, x0 + 34.6, 0.15, cz + 3.6, PI, 5, rng);
    } else {
      const s = 15;
      const st = this.pickStyle(rng, 'res');
      for (const [bx, bz] of [[x0, z0], [x1 - s, z0], [x0, z1 - s], [x1 - s, z1 - s]]) this.building({ x0: bx, z0: bz, x1: bx + s, z1: bz + s, floors: 6 + ((rng() * 5) | 0), style: rng() < 0.7 ? st : this.pickStyle(rng, 'res'), rng, balconies: true });
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = 3.2;
      b.add(rectSweep([[0, 0], [0, 0.32], [-0.06, 0.36], [-0.28, 0.36], [-0.3, 0.3]], w * 2 - 0.4, w * 2 - 0.4), pmat('granite'), cx, 0.15, cz); this.bg.add(groundPlane(cx - w + 0.4, cz - w + 0.4, cx + w - 0.4, cz + w - 0.4, 4), this.grassMat, 0, 0.42, 0);
      this.forest.add('round', cx, 0.4, cz, 1.25, rng); for (let i = 0; i < 6; i++) this.forest.add(i % 2 ? 'shrub' : 'shrubPink', cx + Math.cos(i * 1.05) * 1.8, 0.4, cz + Math.sin(i * 1.05) * 1.8, 0.8, rng);
      this.circles.push({ x: cx, z: cz, r: 3.1 }); for (const a of [0, 1, 2, 3]) if (rng() < 0.6) { const p = [[0, 12], [0, -12], [12, 0], [-12, 0]][a]; P.addPlanter(b, this.forest, cx + p[0], 0.15, cz + p[1], p[0] ? PI / 2 : 0, rng); this.circles.push({ x: cx + p[0], z: cz + p[1], r: 0.8 }); }
    }
  }

  comBlock(rect, rng) {
    const S = this.SW, x0 = rect.x0 + S, z0 = rect.z0 + S, x1 = rect.x1 - S, z1 = rect.z1 - S, s = 17, d = this.bd, b = this.bs;
    for (const [bx, bz, faces] of [[x0, z0, ['n', 'w']], [x1 - s, z0, ['n', 'e']], [x0, z1 - s, ['s', 'w']], [x1 - s, z1 - s, ['s', 'e']]])
      this.building({ x0: bx, z0: bz, x1: bx + s, z1: bz + s, floors: 2 + ((rng() * 3) | 0), style: this.pickStyle(rng, 'com'), rng, shops: true, shopFaces: faces });
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    // 步行内巷：串灯 + 咖啡座
    for (const o of [-13, -5.5, 5.5, 13]) { P.addCafeSet(b, cx, 0.15, cz + o, rng); this.circles.push({ x: cx, z: cz + o, r: 1.0 }); }
    for (const [ax, az, bx2, bz2] of [[cx - 1.4, cz - 17, cx + 1.4, cz - 9], [cx + 1.4, cz - 9, cx - 1.4, cz - 1], [cx - 1.4, cz + 1, cx + 1.4, cz + 9], [cx + 1.4, cz + 9, cx - 1.4, cz + 17]]) { const pts = Array.from({ length: 9 }, (_, i) => v(lerp(ax, bx2, i / 8), 4.6 - Math.sin(i / 8 * PI) * 0.5, lerp(az, bz2, i / 8))); d.add(tube(pts, 0.009, { radial: 4, smooth: false, caps: false }), P0().black); for (const p of pts) d.add(G.sph8, nightMat(0xffe6b8, { day: 0.25, night: 5, emissive: 0xffc070 }), p.x, p.y - 0.06, p.z, 0, 0, 0, 0.085); }
    for (const o of [-13, 13]) { const z = cz + (rng() - 0.5) * 0.5, x = cx + o; d.add(mod('dump', (q) => { q.add(surface((u, t) => { const a = u * 6.2832, c = Math.cos(a), n = Math.sin(a), k = 2 / 8, W = lerp(0.82, 0.92, t), D = lerp(0.5, 0.62, t); return [Math.sign(n) * Math.pow(Math.abs(n), k) * W, 0.2 + t * 1.0, Math.sign(c) * Math.pow(Math.abs(c), k) * D]; }, 48, 4, { u0: 0.002, u1: 1.002, eps: 0.004 }), null); for (let i = -2; i <= 2; i++) q.add(rbox(0.06, 0.9, 0.05, 0.01), null, i * 0.36, 0.7, 0.6, -0.1, 0, 0); q.add(rbox(1.95, 0.08, 1.35, 0.03), null, 0, 1.22, 0); }), mat(0x2b7a4a, { r: 0.55 }), x, 0.15, z); d.add(mod('dumpl', () => surface((u, t) => [(u - 0.5) * 1.9, 0.16 * Math.sin(t * PI), (t - 0.5) * 1.3], 8, 10, { flip: true })), mat(0x1d2124, { r: 0.6, side: DS }), x, 1.4, z); for (const a of [-1, 1]) for (const c of [-1, 1]) d.add(G.cyl, P0().black, x + a * 0.7, 0.25, z + c * 0.4, 0, 0, PI / 2, 0.18, 0.06, 0.18); this.circles.push({ x, z, r: 0.9 }); }
  }

  offBlock(rect, rng) {
    const S = this.SW, x0 = rect.x0 + S + 1, z0 = rect.z0 + S + 1, x1 = rect.x1 - S - 1, z1 = rect.z1 - S - 1, st = this.pickStyle(rng, 'off');
    const podTop = this.building({ x0, z0, x1, z1, floors: 1, style: this.pickStyle(rng, 'com'), rng, shops: true, shopFaces: ['n', 's', 'e', 'w'] });
    const podBox = this.boxes[this.boxes.length - 1], m = 6;
    this._corp = (this._corp || 0) + 1;
    podBox.h = 1 + this.building({ x0: x0 + m, z0: z0 + m, x1: x1 - m, z1: z1 - m, floors: 9 + ((rng() * 8) | 0), style: st, rng, base: podTop + 0.02, noCollide: true, sign: CORPS[this._corp % CORPS.length] });
    // 裙楼屋顶花园
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283, x = rect.cx + Math.sign(Math.cos(a)) * Math.min(14.6, Math.abs(Math.cos(a)) * 21), z = rect.cz + Math.sign(Math.sin(a)) * Math.min(14.6, Math.abs(Math.sin(a)) * 21); if (Math.max(Math.abs(x - rect.cx), Math.abs(z - rect.cz)) < 13) continue; this.bs.add(rbox(1.5, 0.5, 1.5, 0.04), pmat('concrete'), x, podTop + 0.27, z); this.forest.add(i % 3 ? 'shrub' : 'round', x, podTop + 0.5, z, i % 3 ? 1.0 : 0.5, rng); }
  }

  // ---------------- 公园 ----------------
  parkBlock(rect, type, rng) {
    const S = this.SW, { x0, z0, x1, z1 } = rect, b = this.bs;
    this.slab(x0, z0, x1, z1, null);
    for (const [a, c, e, f] of [[x0 + 0.16, z0 + 0.16, x1 - 0.16, z0 + S], [x0 + 0.16, z1 - S, x1 - 0.16, z1 - 0.16], [x0 + 0.16, z0 + S, x0 + S, z1 - S], [x1 - S, z0 + S, x1 - 0.16, z1 - S]]) this.bg.add(groundPlane(a, c, e, f, 4), this.paverMat, 0, 0.15, 0);
    const gx0 = x0 + S, gz0 = z0 + S, gx1 = x1 - S, gz1 = z1 - S;
    this.bg.add(groundPlane(gx0, gz0, gx1, gz1, 6), this.grassMat, 0, 0.15, 0);
    b.add(rectSweep([[0.08, 0], [0.08, 0.05], [0.05, 0.08], [-0.05, 0.08], [-0.08, 0.05], [-0.08, 0]], gx1 - gx0, gz1 - gz0), pmat('granite', { color: 0xd6d1c7 }), (gx0 + gx1) / 2, 0.15, (gz0 + gz1) / 2);
    const park = { x0: gx0, z0: gz0, x1: gx1, z1: gz1, ex: [], name: type }; this.parks.push(park);
    const cx = rect.cx, cz = rect.cz;
    const tree = (x, z, s = 1, kind = 'round') => { if (kind === 'round' && rng() < 0.22) kind = rng() < 0.6 ? 'cherry' : 'ginkgo'; this.forest.add(kind, x, 0.13, z, s * (kind === 'pine' ? 1.15 : 1), rng); this.circles.push({ x, z, r: 0.38 }); park.ex.push({ t: 'circ', x, z, r: 0.75 }); b.add(mod('tring', () => surface((u, t) => { const a = u * 6.283, r = t * 0.72; return [Math.cos(a) * r, 0.1 * (1 - t * t), -Math.sin(a) * r]; }, 24, 4, { v0: 0.02, flip: true })), pmat('dirt'), x, 0.15, z); };
    const bed = (x, z, r) => { addFlowerBed(this.bd, x, 0.15, z, r, rng); this.flowerBeds.push({ x, z, r }); park.ex.push({ t: 'circ', x, z, r: r + 0.15 }); };
    const plamp = (x, z, rot, ex = true) => { this.parkLamp(x, z, rot); this.circles.push({ x, z, r: 0.2 }); if (ex) park.ex.push({ t: 'circ', x, z, r: 0.5 }); };
    if (type === 'parkA') {
      const inset = 1.6;
      for (let s = 2; s < gx1 - gx0 - 1; s += 7.2) { tree(gx0 + s, gz0 + inset, 0.9 + rng() * 0.3, rng() < 0.3 ? 'pine' : 'round'); tree(gx0 + s + 2, gz1 - inset, 0.9 + rng() * 0.3, rng() < 0.3 ? 'pine' : 'round'); }
      for (let s = 8; s < gz1 - gz0 - 6; s += 7.5) { tree(gx0 + inset, gz0 + s, 0.9 + rng() * 0.3); tree(gx1 - inset, gz0 + s + 1, 0.9 + rng() * 0.3, 'pine'); }
      this.pavilion(cx + 13, cz - 10, park); bed(cx + 13, cz + 11, 2.2);
    } else if (type === 'parkB') {
      const ax = gx0, az = gz0, bx = gx1, bz = gz1, len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax);
      const pg = new THREE.PlaneGeometry(len - 1, 2.6, 1, 1); pg.rotateX(-PI / 2); this.bg.add(pg, pmat('gravel', { ground: 1, po: 1 }), (ax + bx) / 2, 0.156, (az + bz) / 2, 0, -ang, 0);
      for (const s of [-1, 1]) b.add(rbox(len - 1, 0.1, 0.1, 0.02), pmat('granite'), (ax + bx) / 2 - Math.sin(ang) * 1.35 * s, 0.17, (az + bz) / 2 + Math.cos(ang) * 1.35 * s, 0, -ang, 0);
      park.ex.push({ t: 'seg', ax, az, bx, bz, w: 1.5 });
      bed(cx - 8, cz + 8, 2.3); bed(cx + 8, cz - 8, 2.3);
      tree(cx - 12, cz - 4, 1.1); tree(cx + 10, cz + 3, 1.0); tree(cx + 2, cz - 12, 1.15, 'pine'); tree(cx - 3, cz + 12, 1.05); tree(cx - 15.5, cz + 15.5, 1.0, 'pine'); tree(cx + 15.5, cz - 15.5, 1.0, 'pine');
      for (const t of [0.3, 0.7]) plamp(ax + (bx - ax) * t + 1.5, az + (bz - az) * t - 1.5, -PI / 4);
      const bpx = (ax + bx) / 2 - 1.9, bpz = (az + bz) / 2 + 1.9; P.addBench(b, bpx, 0.15, bpz, -PI / 4 + PI); this.circles.push({ x: bpx, z: bpz, r: 0.6 }); park.ex.push({ t: 'circ', x: bpx, z: bpz, r: 1.1 });
    } else {
      // 中央公园：十字步道 + 喷泉广场
      this.bg.add(groundPlane(cx - 1.6, gz0, cx + 1.6, gz1, 4), pmat('paver', { ground: 1, po: 1, color: 0xf2e2cc }), 0, 0.153, 0); this.bg.add(groundPlane(gx0, cz - 1.6, gx1, cz + 1.6, 4), pmat('paver', { ground: 1, po: 1, color: 0xf2e2cc }), 0, 0.153, 0);
      this.bg.add(new THREE.CircleGeometry(7.5, 72).rotateX(-PI / 2), pmat('granite', { ground: 1, po: 3 }), cx, 0.156, cz);
      this.bg.add(new THREE.RingGeometry(6.9, 7.5, 72).rotateX(-PI / 2), pmat('granite', { ground: 1, po: 4, color: 0x8a8580 }), cx, 0.157, cz); this.bg.add(new THREE.RingGeometry(4.4, 4.9, 72).rotateX(-PI / 2), pmat('granite', { ground: 1, po: 4, color: 0xb58a6a }), cx, 0.157, cz);
      park.ex.push({ t: 'rect', x0: cx - 1.75, x1: cx + 1.75, z0: gz0, z1: gz1 }, { t: 'rect', x0: gx0, x1: gx1, z0: cz - 1.75, z1: cz + 1.75 }, { t: 'circ', x: cx, z: cz, r: 7.7 });
      this.fountain(cx, cz);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        bed(cx + sx * 10.5, cz + sz * 10.5, 2.2); tree(cx + sx * 5.5, cz + sz * 14.5, 1.0 + rng() * 0.2); tree(cx + sx * 14.5, cz + sz * 5.5, 1.0 + rng() * 0.2, rng() < 0.4 ? 'pine' : 'round'); tree(cx + sx * 16.2, cz + sz * 16.2, 1.1, 'pine');
        plamp(cx + sx * 5.3, cz + sz * 5.3, Math.atan2(-sx, -sz), false);
      }
      for (let k = 0; k < 8; k++) { const a = (k * 90 + (k % 2 ? 62 : 28)) * PI / 180, bx = cx + Math.cos(a) * 6.4, bz = cz + Math.sin(a) * 6.4; P.addBench(b, bx, 0.15, bz, Math.atan2(-Math.cos(a), -Math.sin(a))); this.circles.push({ x: bx, z: bz, r: 0.55 }); }
    }
    this.sidewalkProps(rect, rng, 'park');
  }
  parkLamp(x, z, rot) {
    const b = this.bs, p = P0(); b.push(x, 0.15, z, 0, rot, 0);
    b.add(mod('plamp', () => lathe([[0.2, 0], [0.2, 0.08], [0.13, 0.12], [0.11, 0.5], [0.07, 0.6], [0.05, 0.8], [0.045, 3.5], [0.08, 3.56], [0.1, 3.7], [0.14, 3.76], [0.001, 3.78]], 20)), p.pole); b.add(mod('plampg', () => lathe([[0.13, 3.78], [0.19, 4.2], [0.18, 4.24], [0.001, 4.25]], 6)), p.lamp); b.add(mod('plampt', () => lathe([[0.22, 4.24], [0.24, 4.27], [0.12, 4.42], [0.04, 4.48], [0.03, 4.6], [0.001, 4.64]], 6)), p.pole); for (let i = 0; i < 6; i++) { const a = i * PI / 3; b.between(G.box, p.pole, v(Math.cos(a) * 0.14, 3.78, Math.sin(a) * 0.14), v(Math.cos(a) * 0.2, 4.24, Math.sin(a) * 0.2), 0.02); } b.pop();
    this.lampHeads.push(v(x, 4.15, z)); const i = this._lx = (this._lx ?? -1) + 1; if (i < 6) GU.uLampX.value[i].set(x, 4.4, z);
  }

  pavilion(x, z, park) {
    const b = this.bs, red = mat(0x9c2a20, { r: 0.4, cc: 0.4 }), dg = mat(0x1f5a4a, { r: 0.5 }), gold = mat(0xc89a35, { r: 0.35, m: 0.8 }), R = 2.75;
    b.add(rectSweep([[0.25, 0], [0.25, 0.14], [0, 0.14], [0, 0.3]], 4.3, 4.3), pmat('granite'), x, 0.15, z); b.add(G.box, pmat('granite'), x, 0.44, z, 0, 0, 0, 4.3, 0.02, 4.3); b.add(G.box, pmat('granite'), x, 0.29, z, 0, 0, 0, 4.8, 0.01, 4.8);
    const col = mod('pcol', () => lathe([[0.12, 0.14], [0.115, 2.7], [0.001, 2.72]], 20)), base = mod('pbase', () => lathe([[0.2, 0], [0.2, 0.06], [0.23, 0.1], [0.17, 0.17], [0.12, 0.18]], 20));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.add(col, red, x + sx * 1.65, 0.45, z + sz * 1.65); b.add(base, pmat('granite'), x + sx * 1.65, 0.45, z + sz * 1.65); }
    for (const [yy, h, c] of [[2.75, 0.2, dg], [3.02, 0.16, red], [3.2, 0.12, dg]]) for (const s of [-1, 1]) { b.add(rbox(3.7, h, 0.16, 0.02), c, x, yy, z + s * 1.65); b.add(rbox(0.16, h, 3.7, 0.02), c, x + s * 1.65, yy, z); }
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { b.add(rbox(0.05, 0.28, 0.05, 0.01), gold, x - 1.4 + i * 0.35, 2.5, z + s * 1.65); b.add(rbox(0.05, 0.28, 0.05, 0.01), gold, x + s * 1.65, 2.5, z - 1.4 + i * 0.35); }
    for (const s of [-1, 1]) { b.add(rbox(2.9, 0.07, 0.38, 0.02), pmat('wood', { world: false }), x, 0.92, z + s * 1.6); for (let i = 0; i < 8; i++) b.add(rbox(0.05, 0.42, 0.05, 0.01), red, x - 1.3 + i * 0.37, 0.68, z + s * 1.6); }
    // 曲面攒尖顶：举折内凹 + 翼角起翘
    const roofF = (s, t) => { const side = Math.floor(s) % 4, q = (s - Math.floor(s)) * 2 - 1, r = R * (1 - t), c = Math.pow(Math.abs(q), 3), ex = r + c * 0.22 * (1 - t) * (1 - t), y = 3.3 + 1.85 * Math.pow(t, 1.5) + 0.42 * c * Math.pow(1 - t, 3); const a = [[q * ex, ex], [ex, -q * ex], [-q * ex, -ex], [-ex, q * ex]][side]; return [a[0], y, a[1]]; };
    const tile = pmat('gtile', { world: false, side: DS, color: 0xb8c8c0 });
    for (let k = 0; k < 4; k++) { b.add(surface(roofF, 24, 16, { u0: k + 0.0005, u1: k + 0.9995, v1: 0.985, eps: 0.0004, uv: (s, t) => [(s - k) * 5.5 * (1 - t) + t * 2.7, t * 3] }), tile, x, 0.15, z); const pts = Array.from({ length: 9 }, (_, i) => { const p = roofF(k + 0.9994, i / 8 * 0.97); return v(x + p[0], p[1] + 0.19, z + p[2]); }); b.add(tube(pts, (t) => 0.065 - t * 0.015, { radial: 8 }), mat(0x33403c, { r: 0.7 })); b.add(G.sph8, gold, pts[0].x, pts[0].y + 0.06, pts[0].z, 0, 0, 0, 0.13); }
    b.add(lathe([[0.16, 0], [0.18, 0.1], [0.08, 0.18], [0.16, 0.3], [0.19, 0.42], [0.13, 0.55], [0.04, 0.66], [0.001, 0.72]], 20), gold, x, 5.15, z); for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { b.add(mod('lantern', () => lathe([[0.06, 0], [0.13, 0.05], [0.16, 0.14], [0.13, 0.23], [0.06, 0.28], [0.001, 0.28]], 16)), nightMat(0xc6281c, { day: 0.1, night: 2.6, emissive: 0xff5a2a }), x + sx * 1.35, 2.3, z + sz * 1.35); b.add(G.cyl8, gold, x + sx * 1.35, 2.68, z + sz * 1.35, 0, 0, 0, 0.012, 0.25, 0.012); }
    this.circles.push({ x, z, r: 2.3 }); park.ex.push({ t: 'circ', x, z, r: 2.6 });
  }

  fountain(x, z) {
    const b = this.bs, st = pmat('stone', { world: false, color: 0xf0ebe0 }), g2 = pmat('granite', { world: false });
    b.add(lathe([[4.15, 0], [4.15, 0.12], [4.0, 0.16], [3.96, 0.2], [3.98, 0.5], [4.1, 0.58], [4.14, 0.68], [4.08, 0.74], [3.66, 0.74], [3.6, 0.68], [3.6, 0.1]], 72), st, x, 0.15, z); b.add(new THREE.CircleGeometry(3.62, 48).rotateX(-PI / 2), mat(0x2f6f86, { r: 0.6 }), x, 0.3, z);
    b.add(lathe([[0.9, 0.1], [0.9, 0.3], [0.62, 0.42], [0.4, 0.6], [0.32, 1.0], [0.36, 1.3], [0.6, 1.5], [1.2, 1.68], [1.72, 1.92], [1.78, 2.0], [1.72, 2.05], [1.62, 2.02], [1.1, 1.86], [0.4, 1.78]], 64), st, x, 0.15, z); b.add(lathe([[0.4, 1.78], [0.26, 1.95], [0.2, 2.3], [0.24, 2.5], [0.4, 2.62], [0.78, 2.78], [0.82, 2.84], [0.76, 2.87], [0.4, 2.78], [0.12, 2.76], [0.1, 3.0], [0.2, 3.1], [0.16, 3.24], [0.001, 3.3]], 48), st, x, 0.15, z);
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; b.add(rbox(0.3, 0.42, 0.1, 0.03), g2, x + Math.cos(a) * 4.0, 0.5, z + Math.sin(a) * 4.0, 0, -a + PI / 2, 0); b.add(G.cyl8, M.brass, x + Math.cos(a) * 2.7, 0.62, z + Math.sin(a) * 2.7, 0.35 * Math.sin(a), 0, -0.35 * Math.cos(a), 0.05, 0.22, 0.05); }
    const nm = Tex.waterNormal.clone(); nm.wrapS = nm.wrapT = THREE.RepeatWrapping; nm.repeat.set(2.4, 2.4);
    const water = new THREE.MeshStandardMaterial({ color: 0x2f8fae, roughness: 0.04, metalness: 0.1, normalMap: nm, transparent: true, opacity: 0.66, envMapIntensity: 1.1 }); water.defines.GLASS = 1; water.defines.NO_WET = 1; water.normalScale.set(0.2, 0.2);
    for (const [r, y] of [[3.62, 0.72], [1.68, 2.1], [0.76, 2.98]]) { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48).rotateX(-PI / 2), water); m.position.set(x, y, z); m.receiveShadow = true; this.root.add(m); }
    this.animated.push((t) => nm.offset.set(t * 0.05, t * 0.035));
    // 流动水帘
    const curtain = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: DS, uniforms: { uT: GU.uTime, uN: GU.uNight }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }', fragmentShader: 'varying vec2 vUv; uniform float uT, uN; float h( vec2 p ){ return fract( sin( dot( p, vec2( 12.9, 78.2 ) ) ) * 43758.5 ); } float n( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1, 1 ) ), f.x ), f.y ); } void main(){ float a = n( vec2( vUv.x * 90.0, vUv.y * 5.0 + uT * 4.5 ) ) * n( vec2( vUv.x * 34.0, vUv.y * 2.0 + uT * 3.0 ) ); a = smoothstep( 0.14, 0.62, a ) * ( 0.28 + 0.26 * ( 1.0 - vUv.y ) ); gl_FragColor = vec4( mix( vec3( 0.8, 0.92, 1.0 ), vec3( 0.32, 0.4, 0.5 ), uN ), a ); }' });
    for (const [r0, y0, r1, y1] of [[1.76, 2.14, 1.98, 0.74], [0.8, 3.0, 0.96, 2.12]]) { const m = new THREE.Mesh(surface((s, t) => { const a = s * 6.2832, r = lerp(r1, r0, Math.sqrt(t)); return [Math.sin(a) * r, lerp(y1, y0, t), Math.cos(a) * r]; }, 64, 8), curtain); m.position.set(x, 0, z); m.renderOrder = 3; this.root.add(m); }
    this.fountains.push({ x, z, y: 3.5 }); this.circles.push({ x, z, r: 4.2 });
  }

  // ---------------- 环卫中心 ----------------
  depotBlock(rect, rng) {
    const { x0, z0, x1, z1 } = rect, b = this.bs, d = this.bd, p = P0();
    this.slab(x0, z0, x1, z1, this.concreteMat);
    const gateA = -116, gateB = -102;
    this.fence(x0 + 0.5, z0 + 0.5, gateA, z0 + 0.5); this.fence(gateB, z0 + 0.5, x1 - 0.5, z0 + 0.5); this.fence(x0 + 0.5, z1 - 0.5, x1 - 0.5, z1 - 0.5); this.fence(x0 + 0.5, z0 + 0.5, x0 + 0.5, z1 - 0.5); this.fence(x1 - 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5);
    for (const gx of [gateA, gateB]) { b.add(rbox(0.8, 2.7, 0.8, 0.03), pmat('brick', { color: 0xc4604a }), gx + (gx === gateA ? -0.3 : 0.3), 1.5, z0 + 0.5); b.add(rbox(0.96, 0.16, 0.96, 0.03), pmat('concrete'), gx + (gx === gateA ? -0.3 : 0.3), 2.92, z0 + 0.5); b.add(G.sph, p.lamp, gx + (gx === gateA ? -0.3 : 0.3), 3.14, z0 + 0.5, 0, 0, 0, 0.3); }
    // 门卫亭 + 道闸
    const bx = gateA - 2.2, bz = z0 + 2.5;
    b.add(rbox(2.6, 1.05, 2.6, 0.05), pmat('ctile', { color: 0xf4f1e8 }), bx, 0.68, bz); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.14, 1.6, 0.14, 0.02), p.green, bx + sx * 1.22, 1.95, bz + sz * 1.22); for (let k = 0; k < 4; k++) { const a = k * PI / 2; b.add(new THREE.PlaneGeometry(2.3, 1.45), roomGlass(1, 2.5, 2.7, 2.4, 1.9), bx + Math.sin(a) * 1.22, 1.93, bz + Math.cos(a) * 1.22, 0, a, 0); b.add(rbox(2.4, 0.07, 0.08, 0.01), p.green, bx + Math.sin(a) * 1.24, 1.24, bz + Math.cos(a) * 1.24, 0, a, 0); b.add(rbox(0.05, 1.45, 0.06, 0.01), p.green, bx + Math.sin(a) * 1.23, 1.95, bz + Math.cos(a) * 1.23, 0, a, 0); }
    b.add(rbox(3.3, 0.22, 3.3, 0.06), p.green, bx, 2.82, bz); b.add(rbox(3.0, 0.12, 3.0, 0.03), p.white, bx, 2.98, bz); b.add(G.plane, nightMat(0xffffff, { map: signTexture('门卫室', '#1f8a4c', '#fff', 256, 64, 'bold 44px'), day: 0.1, night: 1 }), bx, 2.82, bz - 1.655, 0, PI, 0, 0.8, 0.2, 1);
    b.add(rbox(0.4, 1.15, 0.36, 0.04), p.yellow, gateA + 0.3, 0.72, z0 + 1.2); b.add(rbox(0.42, 0.1, 0.38, 0.03), p.dark, gateA + 0.3, 1.32, z0 + 1.2); for (let i = 0; i < 8; i++) b.add(rbox(0.09, 0.74, 0.05, 0.01), i % 2 ? p.white : p.red, gateA + 0.3, 1.7 + i * 0.74, z0 + 1.0);
    this.boxes.push({ minX: bx - 1.3, maxX: bx + 1.3, minZ: bz - 1.3, maxZ: bz + 1.3 });
    // 车库 + 车位
    const gx0 = x0 + 3, gx1 = x1 - 7, gz0 = z1 - 15, gz1 = z1 - 1.5; this.garage(gx0, gz0, gx1, gz1);
    const bays = 5, bw = (gx1 - gx0) / bays, types = ['sweeper', 'water', 'mower', 'garbage', 'jetter'];
    for (let i = 0; i <= bays; i++) { const lx = gx0 + i * bw; this.bg.add(groundPlane(lx - 0.08, gz0 - 9.5, lx + 0.08, gz0 - 0.3, 1), this.yellowMat, 0, 0.154, 0); }
    for (let i = 0; i < bays; i++) {
      const px = gx0 + (i + 0.5) * bw; this.parking[types[i]] = { x: px, z: gz0 - 5.2, heading: PI };
      this.bg.add(G.plane, mat(0xffffff, { map: signTexture(String(i + 1), 'rgba(0,0,0,0)', '#f2c12e', 128, 128, 'bold 100px'), t: true, op: 0.9, po: 2 }), px, 0.155, gz0 - 1.4, -PI / 2, 0, PI, 1.4, 1.4, 1); b.add(rbox(1.7, 0.12, 0.16, 0.04), p.yellow, px, 0.21, gz0 - 0.75); for (const s of [-0.5, 0.5]) b.add(rbox(0.3, 0.125, 0.165, 0.04), p.black, px + s, 0.21, gz0 - 0.75);
    }
    // 办公楼
    this.building({ x0: x0 + 1.5, z0: z0 + 3, x1: x0 + 10.5, z1: z0 + 17, floors: 2, style: STYLES[7], rng, shops: false });
    b.add(rbox(0.16, 1.45, 8.4, 0.03), p.green, x0 + 10.62, 7.0, z0 + 10); b.add(G.plane, nightMat(0xffffff, { map: signTexture('城市环卫中心', '#1f8a4c', '#ffffff', 1024, 160, '900 104px'), day: 0.1, night: 1 }), x0 + 10.71, 7.0, z0 + 10, 0, PI / 2, 0, 8.2, 1.28, 1);
    addStandingWorker(this.root, x0 + 12, 0.15, z0 + 8, PI / 2 + 0.4, { prop: 'clipboard' }); addStandingWorker(this.root, x0 + 12.8, 0.15, z0 + 9.2, -PI / 2 - 0.6);
    // 旗杆 + 飘动红旗
    b.add(lathe([[0.4, 0], [0.4, 0.2], [0.32, 0.26], [0.06, 0.28], [0.055, 9], [0.001, 9.02]], 24), p.steel, x0 + 12, 0.15, z0 + 3.5); b.add(G.sph8, p.brass, x0 + 12, 9.25, z0 + 3.5, 0, 0, 0, 0.18);
    { const fm = new THREE.MeshStandardMaterial({ color: 0xc81e14, roughness: 0.75, side: DS }); patchMaterial(fm, 'flag', (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n float fw = position.x * 0.5; transformed.z += sin( position.x * 4.2 - uTime * 6.0 ) * 0.13 * fw + sin( position.x * 7.0 + position.y * 3.0 - uTime * 8.0 ) * 0.04 * fw; transformed.y -= fw * fw * 0.09;'); }); const f = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.25, 24, 8).translate(0.98, 0, 0), fm); f.position.set(x0 + 12, 8.35, z0 + 3.5); f.rotation.y = 0.4; f.castShadow = true; this.root.add(f); }
    this.circles.push({ x: x0 + 12, z: z0 + 3.5, r: 0.4 });
    // 供水塔
    const wx = x1 - 4.5, wz = z0 + 6, blue = pmat('paint', { world: false, color: 0x2f79c4, cc: 0.6 });
    for (const sx of [-1.4, 1.4]) for (const sz of [-1.4, 1.4]) { b.between(rbox(0.2, 1, 0.2, 0.02, 1), p.pole, v(wx + sx * 1.1, 0.15, wz + sz * 1.1), v(wx + sx * 0.92, 7, wz + sz * 0.92), 1); b.add(rbox(0.6, 0.3, 0.6, 0.03), pmat('concrete'), wx + sx * 1.1, 0.25, wz + sz * 1.1); } for (const y of [2.4, 4.8]) for (const s of [-1, 1]) { b.add(rbox(3.0, 0.1, 0.1, 0.02), p.pole, wx, y, wz + s * 1.44); b.add(rbox(0.1, 0.1, 3.0, 0.02), p.pole, wx + s * 1.44, y, wz); b.between(G.cyl8, p.pole, v(wx - 1.45, y - 2.2, wz + s * 1.46), v(wx + 1.45, y, wz + s * 1.44), 0.05); b.between(G.cyl8, p.pole, v(wx + s * 1.46, y - 2.2, wz + 1.45), v(wx + s * 1.44, y, wz - 1.45), 0.05); }
    b.add(lathe([[0.001, 6.6], [0.7, 6.65], [1.6, 6.95], [2.0, 7.35], [2.0, 9.9], [2.12, 9.95], [2.12, 10.05], [1.5, 10.75], [0.4, 11.15], [0.35, 11.4], [0.001, 11.42]], 48), blue, wx, 0.15, wz); for (const y of [7.6, 8.7, 9.7]) b.add(lathe([[2.0, -0.04], [2.04, 0], [2.0, 0.04]], 48), p.steel, wx, y, wz); b.add(rectSweep([[0, 0], [0.35, 0], [0.35, 0.05]], 3.9, 3.9), M.diamond, wx, 7.1, wz); b.add(surface((s, t) => { const a = PI + (s - 0.5) * 1.35; return [Math.sin(a) * 2.02, 8.3 + (t - 0.5) * 0.85, Math.cos(a) * 2.02]; }, 16, 1), nightMat(0xffffff, { map: signTexture('供水点', '#2a6fb8', '#fff', 512, 160, 'bold 110px'), day: 0.1, night: 0.9 }), wx, 0.4, wz);
    for (const s of [-1, 1]) b.add(G.cyl8, p.steel, wx + 1.7, 4.3, wz + s * 0.2, 0, 0, 0, 0.04, 8, 0.04); for (let i = 0; i < 26; i++) b.add(G.cyl8, p.steel, wx + 1.7, 0.6 + i * 0.3, wz, PI / 2, 0, 0, 0.03, 0.4, 0.03);
    b.add(tube([v(wx, 6.7, wz), v(wx, 1.6, wz), v(wx - 0.3, 1.3, wz - 0.8), v(wx - 2, 1.3, wz - 1.4), v(wx - 4, 1.3, wz - 1.4)], 0.1, { radial: 12, seg: 40 }), p.steel); b.add(tube([v(wx - 4, 0.15, wz - 1.4), v(wx - 4, 3.3, wz - 1.4), v(wx - 4.2, 3.7, wz - 1.4), v(wx - 5.4, 3.72, wz - 1.4), v(wx - 5.7, 3.4, wz - 1.4), v(wx - 5.72, 2.7, wz - 1.4)], 0.09, { radial: 14, seg: 50 }), blue); b.add(G.cyl, p.brass, wx - 5.72, 2.66, wz - 1.4, 0, 0, 0, 0.24, 0.12, 0.24); b.add(new THREE.TorusGeometry(0.16, 0.02, 8, 24), p.red, wx - 4, 1.9, wz - 1.6); this.circles.push({ x: wx, z: wz, r: 2.2 }, { x: wx - 4, z: wz - 1.4, r: 0.3 }); this.waterPoints.push({ x: wx - 6, z: wz - 1.4, name: '环卫中心供水点' });
    // 卸料仓（扫路车）
    const dx = x1 - 3.5, dz = z0 + 15, wallM = pmat('concrete', { color: 0xd8d4cb });
    b.add(rbox(0.4, 1.9, 6.4, 0.03), wallM, dx + 1.8, 1.05, dz); for (const s of [-3, 3]) b.add(rbox(4, 1.9, 0.4, 0.03), wallM, dx, 1.05, dz + s); for (const s of [-3, 3]) b.add(rbox(4.05, 0.12, 0.44, 0.02), M.chev, dx, 1.94, dz + s); b.add(surface((s, t) => { const x = s, z = t, h = Math.pow(Math.max(0, 1 - Math.pow((x - 1.2) / 1.7, 2)), 0.8) * Math.max(0, 1 - Math.pow(z / 2.8, 4)); return [x, h * 1.15 + 0.12 * Math.sin(x * 5) * Math.cos(z * 4) * h, z]; }, 20, 28, { u0: -1.2, u1: 1.6, v0: -2.8, v1: 2.8, flip: true }), pmat('dirt', { color: 0xe8d8c0 }), dx, 0.15, dz); this.litterScatter(d, dx - 0.6, dz, 1.6, 2.4, 0.2, rng, 46);
    this.boxes.push({ minX: dx + 1.6, maxX: dx + 2.0, minZ: dz - 3, maxZ: dz + 3 }, { minX: dx - 2, maxX: dx + 2, minZ: dz - 3.2, maxZ: dz - 2.8 }, { minX: dx - 2, maxX: dx + 2, minZ: dz + 2.8, maxZ: dz + 3.2 }); this.zones.depotDump = { x: dx - 4.5, z: dz, r: 4, name: '环卫中心卸料仓' }; this.bg.add(groundPlane(dx - 7.5, dz - 2.6, dx - 2.2, dz + 2.6, 2.5), mat(0xffffff, { map: Tex.hatch, t: true, op: 0.75, po: 2 }), 0, 0.155, 0);
    // 杂物
    for (let i = 0; i < 6; i++) P.addCone(b, x0 + 13 + i * 1.2, 0.15, z1 - 17.5); P.addBarrel(b, x0 + 2.5, 0.15, z1 - 17, 0x2463a6); P.addBarrel(b, x0 + 3.3, 0.15, z1 - 17.4, 0xc0392b); P.addBarrel(b, x0 + 2.7, 0.15, z1 - 17.9, 0x2463a6); P.addPallet(b, x0 + 5.5, 0.15, z1 - 17.5, 0.2, rng); this.circles.push({ x: x0 + 3, z: z1 - 17.4, r: 1.1 }, { x: x0 + 5.5, z: z1 - 17.5, r: 0.8 });
    // 安全生产看板 + 地面标识
    const bbx = x0 + 2.2, bbz = z1 - 22; for (const s of [-2.3, 2.3]) b.add(rbox(0.14, 3.6, 0.14, 0.02), p.steel, bbx, 1.95, bbz + s); b.add(rbox(0.14, 2.0, 5.0, 0.03), p.green, bbx, 2.5, bbz); b.add(G.plane, mat(0xffffff, { map: this.boardTex(), r: 0.5 }), bbx + 0.075, 2.5, bbz, 0, PI / 2, 0, 4.8, 1.8, 1); b.add(rbox(0.9, 0.08, 5.4, 0.02), p.green, bbx + 0.1, 3.75, bbz, 0, 0, -0.15); this.circles.push({ x: bbx, z: bbz - 2.2, r: 0.3 }, { x: bbx, z: bbz + 2.2, r: 0.3 });
    this.bg.add(G.plane, mat(0xffffff, { map: signTexture('慢 行', 'rgba(0,0,0,0)', '#f2c12e', 512, 256, 'bold 200px'), t: true, op: 0.9, po: 2 }), -109, 0.155, z0 + 4.5, -PI / 2, 0, PI, 5, 2.5, 1);
    addStandingWorker(this.root, x0 + 17, 0.15, z1 - 18.5, 0.3, { prop: 'broom' }); addStandingWorker(this.root, x1 - 6.5, 0.15, z0 + 10.5, -2.2);
    this.circles.push({ x: x0 + 17, z: z1 - 18.5, r: 0.35 }, { x: x1 - 6.5, z: z0 + 10.5, r: 0.35 }, { x: x0 + 12, z: z0 + 8, r: 0.35 }, { x: x0 + 12.8, z: z0 + 9.2, r: 0.35 });
    addHedge(b, x0 + 1.05, 0.15, z0 + 20, 0.7, 0.9, 4);
    this.zones.showcase = { x: -110, z: z0 + 11, heading: PI * 0.85 }; this.zones.depotSpawn = { x: -109, z: z0 + 12, heading: PI }; this.depotRect = rect;
  }
  boardTex() { return canvasTexture(1024, 384, (g, w, h) => { g.fillStyle = '#1b7a45'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '900 104px "Microsoft YaHei"'; g.textAlign = 'center'; g.fillText('安全作业 365 天', w / 2, 128); g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(32, 172, w - 64, 180); g.textAlign = 'left'; g.font = '600 34px "Microsoft YaHei"'; g.fillStyle = '#1b5c38'; ['① 出车前检查轮胎、灯光与液压油', '② 作业时开启警示灯，礼让行人', '③ 垃圾分类收运，日产日清', '④ 收车后冲洗车辆，归位停放'].forEach((t, i) => g.fillText(t, i % 2 ? 540 : 56, 226 + (i >> 1) * 72)); g.fillStyle = '#f2bd1d'; g.fillRect(32, 160, w - 64, 8); }, { wrap: false }); }

  /** 散落的小件垃圾（瓶、罐、纸箱、袋） */
  litterScatter(b, cx, cz, rx, rz, y, rng, n) {
    const can = mod('lcan', () => lathe([[0.001, 0], [0.028, 0.002], [0.033, 0.012], [0.033, 0.108], [0.027, 0.12], [0.001, 0.118]], 14).rotateZ(PI / 2)), bot = mod('lbot', () => lathe([[0.001, 0], [0.032, 0.003], [0.036, 0.02], [0.036, 0.13], [0.028, 0.17], [0.013, 0.195], [0.013, 0.22], [0.001, 0.22]], 14).rotateZ(PI / 2)), bag = mod('lbag', () => surface((s, t) => { const a = s * 6.283, f = t * PI, r = Math.sin(f) * (1 + 0.16 * Math.sin(a * 5 + f * 3) + 0.08 * Math.sin(a * 9)); return [Math.sin(a) * r * 0.32, 0.24 - Math.cos(f) * 0.24, Math.cos(a) * r * 0.3]; }, 24, 14, { v0: 0.02, v1: 0.98 })), box = rbox(0.42, 0.3, 0.34, 0.006, 1);
    const cs = [0xc0392b, 0x2a66b0, 0xdfe3e6, 0x2f9a58, 0xf0b429, 0x3a3d42];
    for (let i = 0; i < n; i++) { const a = rng() * 6.283, r = Math.sqrt(rng()), x = cx + Math.cos(a) * r * rx, z = cz + Math.sin(a) * r * rz, k = rng(), c = cs[(rng() * 6) | 0], h = y + (1 - r) * 0.5 * rng(); if (k < 0.3) b.add(can, mat(c, { r: 0.3, m: 0.7 }), x, h + 0.03, z, rng(), rng() * 6, rng(), 1.2); else if (k < 0.55) b.add(bot, mat([0x9fd8c0, 0xcfe6f0, 0x8a5a2b][i % 3], { r: 0.1, t: true, op: 0.7 }), x, h + 0.03, z, rng(), rng() * 6, rng() * 0.5, 1.2); else if (k < 0.78) b.add(bag, mat([0x1a1b1e, 0xe8e6e0, 0x2f6cb0][i % 3], { r: 0.35 }), x, h - 0.06, z, 0, rng() * 6, 0, 1.0 + rng() * 0.9); else b.add(box, mat(0xb98f5a, { r: 0.85 }), x, h + 0.1, z, rng() * 0.6, rng() * 6, rng() * 0.6, 0.9 + rng() * 0.8); }
  }

  garage(x0, z0, x1, z1) {
    const b = this.bs, d = this.bd, p = P0(), H = 7.5, w = x1 - x0, dp = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, wallM = pmat('ctile', { color: 0xefe9da }), y0 = 0.15, bays = 5, bw = w / bays, dw = bw - 1.2, dh = 5.0;
    b.add(wallPlane(w, H, 8, 8), wallM, cx, y0 + H / 2, z1); for (const s of [-1, 1]) { b.add(wallPlane(dp, H, 8, 8), wallM, cx + s * w / 2, y0 + H / 2, cz, 0, s * PI / 2, 0); }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { b.add(new THREE.PlaneGeometry(2.4, 1.1), roomGlass(1, 4, 5, 6, 3), cx + s * (w / 2 + 0.01), y0 + 4.4, z0 + 2.5 + i * 4.2, 0, s * PI / 2, 0); b.add(rbox(0.1, 1.24, 2.54, 0.02), p.pole, cx + s * (w / 2 - 0.02), y0 + 4.4, z0 + 2.5 + i * 4.2); }
    for (const s of [-1, 1]) b.add(rbox(0.16, 0.95, dp, 0.03), pmat('ctile', { color: 0x7d9486 }), cx + s * w / 2, y0 + 0.47, cz); b.add(rbox(w, 0.95, 0.16, 0.03), pmat('ctile', { color: 0x7d9486 }), cx, y0 + 0.47, z1);
    for (let i = 0; i <= bays; i++) { const px = x0 + i * bw, pw = i === 0 || i === bays ? 0.6 : 1.2; b.add(rbox(pw, H, 0.7, 0.03), wallM, px + (i === 0 ? 0.3 : i === bays ? -0.3 : 0), y0 + H / 2, z0 + 0.35); b.add(rbox(pw + 0.04, 1.2, 0.76, 0.03), M.chev, px + (i === 0 ? 0.3 : i === bays ? -0.3 : 0), y0 + 0.62, z0 + 0.35); }
    b.add(rbox(w, H - dh, 0.7, 0.03), wallM, cx, y0 + dh + (H - dh) / 2, z0 + 0.35); b.add(rbox(w + 0.2, 0.3, 0.3, 0.03), p.green, cx, y0 + dh + 0.1, z0 - 0.05);
    // 室内：地坪、后墙、桁架、灯带、货架、工具台
    this.bg.add(groundPlane(x0, z0, x1, z1, 4), pmat('concrete', { ground: 1, color: 0xa9b3ad }), 0, y0 + 0.006, 0); b.add(G.box, mat(0xd9dcd6, { r: 0.9 }), cx, y0 + 3, z1 - 0.2, 0, 0, 0, w - 0.3, 6, 0.1); b.add(G.box, mat(0x3f9465, { r: 0.8 }), cx, y0 + 0.7, z1 - 0.26, 0, 0, 0, w - 0.3, 1.4, 0.02); b.add(G.box, mat(0x8c9396, { r: 0.9 }), cx, y0 + 6.4, cz + 0.4, 0, 0, 0, w - 0.4, 0.1, dp - 0.8);
    for (const s of [-1, 1]) b.add(G.box, mat(0xd9dcd6, { r: 0.9 }), cx + s * (w / 2 - 0.12), y0 + 3.2, cz + 0.4, 0, 0, 0, 0.1, 6.4, dp - 0.8);
    for (let i = 0; i < bays; i++) {
      const px = x0 + (i + 0.5) * bw;
      // 卷帘门（半卷起）+ 导轨 + 卷筒
      b.add(new THREE.PlaneGeometry(dw, 1.15), pmat('corrug', { world: false, color: 0xe4e8ea, m: 0.4 }), px, y0 + dh - 0.55, z0 + 0.3, 0, PI, PI / 2, 1.15 / dw, dw / 1.15, 1); b.add(new THREE.PlaneGeometry(dw, 1.15), pmat('corrug', { world: false, color: 0xe4e8ea, m: 0.4 }), px, y0 + dh - 0.55, z0 + 0.31, 0, 0, PI / 2, 1.15 / dw, dw / 1.15, 1); b.add(rbox(dw, 0.1, 0.1, 0.02), p.yellow, px, y0 + dh - 1.14, z0 + 0.3); b.add(G.cyl, p.steel, px, y0 + dh + 0.12, z0 + 0.8, 0, 0, PI / 2, 0.5, dw, 0.5); for (const s of [-1, 1]) { b.add(rbox(0.08, dh, 0.12, 0.01), p.steel, px + s * dw / 2, y0 + dh / 2, z0 + 0.3); b.add(mod('gbol', () => lathe([[0.1, 0], [0.1, 1.05], [0.06, 1.12], [0.001, 1.13]], 18)), p.yellow, px + s * (dw / 2 + 0.05), y0, z0 - 0.25); }
      b.add(mod('wlamp', (q) => { q.add(tube([v(0, 0, 0), v(0, 0.35, -0.1), v(0, 0.42, -0.5), v(0, 0.2, -0.62)], 0.025, { radial: 8 }), null); q.add(lathe([[0.04, 0.12], [0.1, 0.06], [0.24, -0.08], [0.25, -0.1]], 24), null, 0, 0.12, -0.62); }), mat(0x1f6e42, { r: 0.4, side: DS }), px, y0 + dh + 0.5, z0); b.add(G.sph8, p.lamp, px, y0 + dh + 0.56, z0 - 0.62, 0, 0, 0, 0.16); this.lampHeads.push(v(px, y0 + dh + 0.52, z0 - 0.62));
      for (const zz of [3, 7, 11]) { b.add(rbox(1.5, 0.05, 0.16, 0.02), nightMat(0xffffff, { day: 1.6, night: 4.5, emissive: 0xf4fbff }), px, y0 + 6.2, z0 + zz); b.add(rbox(1.6, 0.08, 0.26, 0.02), p.white, px, y0 + 6.26, z0 + zz); }
      b.add(G.plane, mat(0xffffff, { map: signTexture(`${i + 1} 号车位`, '#1f8a4c', '#fff', 512, 128, 'bold 78px'), r: 0.5 }), px, y0 + 3.9, z1 - 0.262, 0, PI, 0, 1.9, 0.48, 1);
      if (i % 2 === 0) { const sz = z1 - 0.75; for (const s of [-1.3, 1.3]) for (const k of [-0.35, 0.35]) b.add(rbox(0.07, 2.7, 0.07, 0.01), p.blue, px + s, y0 + 1.35, sz + k); for (const yy of [0.25, 1.1, 1.95, 2.65]) { b.add(rbox(2.7, 0.06, 0.8, 0.01), p.orange, px, y0 + yy, sz); if (yy < 2.5) for (let k = 0; k < 4; k++) { const t = (k + i + Math.round(yy * 3)) % 4, X = px - 0.98 + k * 0.65; if (t === 0) b.add(rbox(0.5, 0.42, 0.5, 0.01), mat(0xb98f5a, { r: 0.85 }), X, y0 + yy + 0.25, sz); else if (t === 1) b.add(rbox(0.5, 0.3, 0.5, 0.03), p.blue, X, y0 + yy + 0.18, sz); else if (t === 2) { for (let q = 0; q < 2; q++) b.add(new THREE.TorusGeometry(0.22, 0.085, 10, 24), p.rubber, X, y0 + yy + 0.12 + q * 0.17, sz, PI / 2, 0, 0); } else for (let q = 0; q < 3; q++) b.add(G.cyl, [p.red, p.white, p.yellow][q], X - 0.16 + q * 0.16, y0 + yy + 0.18, sz + (q % 2) * 0.16, 0, 0, 0, 0.14, 0.3, 0.14); } } }
      else { const sz = z1 - 0.75; b.add(rbox(2.6, 0.08, 0.8, 0.02), pmat('wood', { world: false }), px, y0 + 0.92, sz); for (const s of [-1.2, 1.2]) b.add(rbox(0.1, 0.9, 0.7, 0.01), p.pole, px + s, y0 + 0.45, sz); b.add(rbox(1.0, 0.75, 0.6, 0.02), p.red, px + 0.6, y0 + 0.48, sz); for (let k = 0; k < 4; k++) b.add(rbox(0.9, 0.02, 0.02, 0.005), p.steel, px + 0.6, y0 + 0.2 + k * 0.18, sz - 0.31); b.add(rbox(2.4, 1.2, 0.04, 0.01), mat(0x4c565c, { r: 0.7 }), px, y0 + 1.85, z1 - 0.3); for (let k = 0; k < 9; k++) b.add(rbox(0.05, 0.3 + (k % 3) * 0.12, 0.03, 0.01), k % 2 ? p.steel : p.red, px - 1.0 + k * 0.25, y0 + 1.95, z1 - 0.34); b.add(rbox(0.24, 0.22, 0.34, 0.03), p.blue, px - 0.9, y0 + 1.07, sz); }
    }
    b.add(rbox(17, 1.7, 0.18, 0.04), p.green, cx, y0 + 6.45, z0 - 0.06); b.add(G.plane, nightMat(0xffffff, { map: signTexture('城市环卫 · 车辆调度中心', '#1f8a4c', '#ffffff', 1024, 100, '900 66px'), day: 0.1, night: 1 }), cx, y0 + 6.45, z0 - 0.155, 0, PI, 0, 16.7, 1.55, 1);
    b.add(groundPlane(x0, z0, x1, z1, 4), pmat('roof'), 0, y0 + H + 0.02, 0); b.add(rectSweep([[0, 0], [0.12, 0.02], [0.12, 0.6], [-0.2, 0.6], [-0.2, 0]], w, dp), p.green, cx, y0 + H - 0.05, cz);
    for (let i = 0; i < 6; i++) { const X = x0 + 3 + i * (w - 6) / 5; d.add(mod('sky', (q) => { q.add(rbox(1.6, 0.3, 4, 0.04), null, 0, 0.15, 0); }), p.steel, X, y0 + H, cz); d.add(G.box, nightMat(0xbfd8e4, { day: 0.12, night: 0.8, r: 0.08, emissive: 0xdcefff }), X, y0 + H + 0.32, cz, 0, 0, 0, 1.4, 0.06, 3.8); }
    this.boxes.push({ minX: x0, maxX: x1, minZ: z0 + 0.5, maxZ: z1, h: 9 });
  }

  fence(ax, az, bx, bz) {
    if (!this.fenceMat) {
      const t = canvasTexture(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#8fa39a'; g.lineWidth = 5; for (let i = -h; i < w + h; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke(); } });
      this.fenceMat = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.35, side: DS, roughness: 0.5, metalness: 0.5, color: 0x9fb5aa });
    }
    const len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax), H = 2.2, post = P0().green;
    this.bs.add(wallPlane(len, H - 0.3, 1.2, 1.2), this.fenceMat, (ax + bx) / 2, 0.45 + (H - 0.3) / 2, (az + bz) / 2, 0, -ang, 0); this.bs.add(rbox(len, 0.3, 0.2, 0.02), pmat('concrete'), (ax + bx) / 2, 0.3, (az + bz) / 2, 0, -ang, 0);
    const n = Math.max(1, Math.round(len / 3)), pg = mod('fpost', () => lathe([[0.045, 0], [0.045, H + 0.12], [0.06, H + 0.13], [0.06, H + 0.17], [0.001, H + 0.21]], 12));
    for (let i = 0; i <= n; i++) { const t = i / n; this.bs.add(pg, post, ax + (bx - ax) * t, 0.15, az + (bz - az) * t); }
    for (const y of [0.52, 0.15 + H]) this.bs.add(G.cyl8, post, (ax + bx) / 2, y, (az + bz) / 2, 0, -ang, PI / 2, 0.05, len, 0.05);
    this.boxes.push({ minX: Math.min(ax, bx) - 0.15, maxX: Math.max(ax, bx) + 0.15, minZ: Math.min(az, bz) - 0.15, maxZ: Math.max(az, bz) + 0.15, h: 2.6 });
  }

  // ---------------- 再生资源回收中心 ----------------
  recycleBlock(rect, rng) {
    const { x0, z0, x1, z1, cx } = rect, b = this.bs, d = this.bd, p = P0();
    this.slab(x0, z0, x1, z1, this.concreteMat);
    const gateA = cx - 9, gateB = cx + 9;
    this.fence(x0 + 0.5, z1 - 0.5, gateA, z1 - 0.5); this.fence(gateB, z1 - 0.5, x1 - 0.5, z1 - 0.5); this.fence(x0 + 0.5, z0 + 0.5, x1 - 0.5, z0 + 0.5); this.fence(x0 + 0.5, z0 + 0.5, x0 + 0.5, z1 - 0.5); this.fence(x1 - 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5);
    // 钢结构大棚：门式刚架 + 桁架 + 采光带
    const hx0 = x0 + 5, hx1 = x1 - 5, hz0 = z0 + 2, hz1 = z0 + 20, H = 9.4, W = hx1 - hx0, D = hz1 - hz0, wall = pmat('corrug', { color: 0xb7c9c0, side: DS, m: 0.2 }), steel = pmat('paint', { world: false, color: 0x54708a }), hx = (hx0 + hx1) / 2, hz = (hz0 + hz1) / 2;
    b.add(wallPlane(W, H - 1.4, 4, 4), wall, hx, 1.55 + (H - 1.4) / 2, hz0, 0, PI, 0); for (const s of [-1, 1]) b.add(wallPlane(D, H - 1.4, 4, 4), wall, hx + s * W / 2, 1.55 + (H - 1.4) / 2, hz, 0, s * PI / 2, 0);
    b.add(rbox(W + 0.3, 1.4, 0.3, 0.02), pmat('concrete'), hx, 0.85, hz0); for (const s of [-1, 1]) b.add(rbox(0.3, 1.4, D, 0.02), pmat('concrete'), hx + s * W / 2, 0.85, hz);
    const rh = (t) => H + 0.15 + 2.1 * (1 - Math.abs(t * 2 - 1)); for (const s of [0, 1]) b.add(surface((u, t) => { const q = s ? 0.5 + u * 0.52 : -0.02 + u * 0.52; return [hx0 + q * W, rh(q), hz0 - 0.4 + t * (D + 1.4)]; }, 1, 1, { flip: true }), pmat('corrug', { color: 0x6f94a8, side: DS, m: 0.2 }), 0, 0.12, 0); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) b.add(rbox(6, 0.05, 1.2, 0.01), nightMat(0xe8f4f6, { day: 0.25, night: 0.7, emissive: 0xe8f4ff, r: 0.2 }), hx + s * W * 0.25, rh(0.25) + 0.19, hz0 + 3 + i * 4.2, 0, 0, -s * Math.atan2(2.1, W / 2));
    for (let i = 0; i <= 4; i++) { const zz = hz0 + 0.3 + i * (D - 0.3) / 4; for (const s of [-1, 1]) { b.add(rbox(0.3, H, 0.34, 0.02), steel, hx + s * (W / 2 - 0.25), 0.15 + H / 2, zz); b.between(rbox(0.2, 1, 0.3, 0.02), steel, v(hx + s * (W / 2 - 0.2), H, zz), v(hx, H + 2.1, zz), 1); b.between(G.box, steel, v(hx + s * (W / 2 - 0.2), H - 0.7, zz), v(hx, H - 0.3, zz), 0.12); for (let k = 0; k < 5; k++) b.between(G.box, steel, v(hx + s * W / 2 * (1 - k / 5), H - 0.7 + k * 0.08, zz), v(hx + s * W / 2 * (1 - (k + 0.5) / 5), H + 2.1 * (k + 0.5) / 5, zz), 0.08); } }
    { const gs = new THREE.Shape(); gs.moveTo(-W / 2, 0); gs.lineTo(W / 2, 0); gs.lineTo(0, 2.1); gs.closePath(); b.add(new THREE.ShapeGeometry(gs), wall, hx, H + 0.12, hz0); }
    for (let i = 0; i < 3; i++) { const X = hx0 + (i + 0.5) * W / 3; b.add(G.cyl8, p.dark, X, H - 0.7, hz + 2, 0, 0, 0, 0.03, 1.4, 0.03); b.add(mod('hibay', () => lathe([[0.08, 0.3], [0.12, 0.2], [0.42, -0.1], [0.44, -0.12]], 24)), mat(0xc8ced2, { r: 0.3, m: 0.8, side: DS }), X, H - 1.6, hz + 2); b.add(G.sph8, p.lamp, X, H - 1.6, hz + 2, 0, 0, 0, 0.3); this.lampHeads.push(v(X, H - 1.7, hz + 2)); }
    b.add(rbox(16, 1.7, 0.2, 0.03), p.green, hx, H + 0.7, hz1 + 0.45); b.add(G.plane, nightMat(0xffffff, { map: signTexture('再生资源回收中心', '#1f8a4c', '#ffffff', 1024, 104, '900 78px'), day: 0.1, night: 1 }), hx, H + 0.7, hz1 + 0.56, 0, 0, 0, 15.7, 1.55, 1);
    // 垃圾堆 + 打包块 + 传送带
    const heap = (hxx, hzz, rx, rz, h, m) => { b.add(surface((s, t) => { const a = s * 6.283, r = t, k = 1 + 0.12 * Math.sin(a * 3 + hxx) + 0.07 * Math.sin(a * 7), hh = h * Math.pow(Math.max(0, 1 - r * r), 0.9) * (1 + 0.14 * Math.sin(r * 9 + a * 4)); return [Math.cos(a) * r * rx * k, hh, -Math.sin(a) * r * rz * k]; }, 36, 14, { v0: 0.01, flip: true }), m, hxx, 0.15, hzz); this.litterScatter(b, hxx, hzz, rx * 0.86, rz * 0.86, h * 0.6, rng, 260); this.litterScatter(b, hxx, hzz, rx * 1.1, rz * 1.1, 0.18, rng, 50); };
    heap(hx0 + 7, hz0 + 5.4, 5.2, 4.2, 2.6, pmat('gravel', { color: 0x9a8f80, tile: 1.1, n: 1.5 })); heap(hx0 + 17, hz0 + 5, 4.4, 3.8, 2.1, pmat('gravel', { color: 0xb9a68c }));
    const bale = [0x7fa3c8, 0xcdb58a, 0x93b07a, 0xc07a66]; for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) for (let h = 0; h < 3; h++) { if (h === 2 && (i + k) % 2) continue; const X = hx1 - 1.6 - k * 1.42, Y = 0.15 + 0.56 + h * 1.12, Z = hz0 + 9.6 + i * 1.45, r = (rng() - 0.5) * 0.06; b.add(rbox(1.32, 1.1, 1.34, 0.07, 2), pmat('gravel', { tile: 0.8, color: bale[(i + k + h) % 4], n: 1.4 }), X, Y, Z, 0, r, 0); for (const o of [-0.38, 0, 0.38]) d.add(rbox(0.03, 1.125, 1.365, 0.005, 1), p.white, X + o, Y, Z, 0, r, 0); }
    { const ax = hx0 + 21.5, az = hz0 + 8.5, L = 9; b.push(ax, 0.15, az, 0, PI / 2 + 0.0, 0); b.push(0, 1.9, 0, 0, 0, 0.3); b.add(rbox(L, 0.12, 0.9, 0.03), p.rubber, 0, 0.1, 0); b.add(rbox(L, 0.22, 0.1, 0.02), p.yellow, 0, 0.02, 0.52); b.add(rbox(L, 0.22, 0.1, 0.02), p.yellow, 0, 0.02, -0.52); for (let i = 0; i < 12; i++) b.add(G.cyl8, p.steel, -L / 2 + 0.3 + i * (L - 0.6) / 11, -0.05, 0, PI / 2, 0, 0, 0.13, 0.95, 0.13); for (const e of [-1, 1]) b.add(G.cyl, p.rubber, e * L / 2, 0.02, 0, PI / 2, 0, 0, 0.3, 0.92, 0.3); for (let i = 0; i < 9; i++) b.add(rbox(0.34, 0.22, 0.3, 0.02), mat([0xb98f5a, 0x2f6cb0, 0xe0e0dc, 0x2a2b2e][i % 4], { r: 0.7 }), -L / 2 + 0.8 + i * 0.9, 0.27, (i % 3 - 1) * 0.2, 0, i, 0); b.pop(); for (const o of [-3, 0, 3]) for (const s of [-0.5, 0.5]) b.add(rbox(0.1, 1.85 + o * 0.29, 0.1, 0.01), p.pole, o, (1.85 + o * 0.29) / 2, s); b.pop(); }
    this.boxes.push({ minX: hx0, maxX: hx1, minZ: hz0, maxZ: hz1 - 6, h: 11 }, { minX: hx1 - 3.5, maxX: hx1, minZ: hz0, maxZ: hz1 });
    this.forklift(b, hx0 + 11.5, 0.15, hz1 - 7.2, 2.4);
    // 波纹集装箱
    [0x2a8f58, 0x2f6cb0, 0xd0622a].forEach((c, i) => { const z = hz1 + 3 + i * 3.2, X = x0 + 4, m = pmat('corrug', { color: c, m: 0.1, r: 0.9 }), fr = mat(c, { r: 0.55 }); b.add(G.box, m, X, 1.42, z, 0, 0, 0, 5.7, 2.36, 2.3); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.add(rbox(0.14, 2.6, 0.14, 0.015), fr, X + sx * 2.85, 1.45, z + sz * 1.16); for (const y of [0.2, 2.7]) b.add(rbox(0.2, 0.14, 0.18, 0.015), p.grey, X + sx * 2.86, y, z + sz * 1.16); } for (const y of [0.22, 2.68]) for (const s of [-1, 1]) { b.add(rbox(5.7, 0.14, 0.12, 0.015), fr, X, y, z + s * 1.16); b.add(rbox(0.12, 0.14, 2.3, 0.015), fr, X + s * 2.86, y, z); } for (const s of [-0.75, -0.3, 0.3, 0.75]) { b.add(G.cyl8, p.steel, X + 2.93, 1.45, z + s, 0, 0, 0, 0.045, 2.4, 0.045); b.add(rbox(0.04, 0.05, 0.3, 0.01), p.steel, X + 2.97, 1.3, z + s + 0.1); } this.boxes.push({ minX: x0 + 1.1, maxX: x0 + 6.9, minZ: z - 1.2, maxZ: z + 1.2 }); });
    // 卸货区
    const uz = hz1 + 8, ux = cx + 2; this.bg.add(groundPlane(ux - 5, uz - 4, ux + 5, uz + 4, 2.5), mat(0xffffff, { map: Tex.hatch, t: true, op: 0.8, po: 2 }), 0, 0.155, 0); this.zones.recycle = { x: ux, z: uz, r: 5, name: '回收中心卸货区' };
    // 地磅房 + 取水点
    const kx = x1 - 4, kz = z1 - 5; b.add(rbox(3, 1.1, 3, 0.03), pmat('brick', { color: 0xc4604a }), kx, 0.7, kz); b.add(rbox(2.9, 1.7, 2.9, 0.03), p.white, kx, 2.1, kz); b.add(new THREE.PlaneGeometry(2.3, 1.15), roomGlass(1, 2.8, 2.8, 2.7, 1.9), kx - 1.46, 2.05, kz, 0, -PI / 2, 0); b.add(new THREE.PlaneGeometry(2.0, 1.15), roomGlass(1, 2.8, 2.8, 2.7, 1.9), kx, 2.05, kz + 1.46, 0, 0, 0); b.add(rbox(3.5, 0.18, 3.5, 0.04), p.green, kx, 3.02, kz); b.add(rbox(0.05, 0.4, 1.6, 0.01), nightMat(0xffffff, { map: signTexture('地磅 08650kg', '#111', '#ff5a2a', 512, 128, 'bold 64px'), day: 1.2, night: 1.6 }), kx - 1.5, 2.86, kz);
    this.boxes.push({ minX: x1 - 5.5, maxX: x1 - 2.5, minZ: z1 - 6.5, maxZ: z1 - 3.5 }); P.addHydrant(b, x1 - 3, 0.15, z1 - 9, 0, 0x2463a6); this.circles.push({ x: x1 - 3, z: z1 - 9, r: 0.3 }); this.waterPoints.push({ x: x1 - 6, z: z1 - 9, name: '回收中心取水点' });
    addStandingWorker(this.root, ux + 6, 0.15, uz - 3, -PI / 2, { prop: 'clipboard' });
  }
  forklift(b, x, y, z, rot) {
    const p = P0(); b.push(x, y, z, 0, rot, 0); b.add(rbox(1.1, 0.5, 1.7, 0.1, 3), p.yellow, 0, 0.62, -0.1); b.add(rbox(1.1, 0.7, 0.5, 0.18, 4), p.dark, 0, 0.8, -0.95); b.add(rbox(0.5, 0.12, 0.5, 0.05), p.dark, 0, 0.96, -0.3); b.add(rbox(0.48, 0.5, 0.12, 0.05), p.dark, 0, 1.2, -0.55, -0.15, 0, 0);
    for (const s of [-1, 1]) { b.add(tube([v(s * 0.5, 0.9, 0.55), v(s * 0.48, 1.9, 0.3), v(s * 0.46, 2.05, 0.1), v(s * 0.46, 2.05, -0.75), v(s * 0.5, 1.1, -1.0)], 0.035, { radial: 8 }), p.dark); b.add(rbox(0.09, 2.3, 0.12, 0.01), p.dark, s * 0.36, 1.3, 1.0); b.add(rbox(0.12, 0.05, 1.15, 0.012), p.steel, s * 0.25, 0.22, 1.65); b.add(rbox(0.12, 0.6, 0.06, 0.01), p.steel, s * 0.25, 0.5, 1.1); for (const [zz, r] of [[0.6, 0.32], [-0.75, 0.26]]) { b.add(mod('fkw', () => lathe([[0.3, -0.5], [0.9, -0.5], [1, -0.35], [1, 0.35], [0.9, 0.5], [0.3, 0.5]], 26).rotateZ(-PI / 2)), p.rubber, s * 0.5, r, zz, 0, 0, 0, 0.24, r, r); b.add(G.cyl, p.white, s * 0.5, r, zz, 0, 0, PI / 2, r * 1.1, 0.2, r * 1.1); } }
    for (let i = 0; i < 6; i++) b.add(rbox(0.92, 0.03, 0.03, 0.005), p.dark, 0, 2.05, -0.7 + i * 0.16); b.add(rbox(0.8, 0.45, 0.04, 0.01), p.dark, 0, 0.55, 1.07); b.add(new THREE.TorusGeometry(0.16, 0.015, 8, 24), p.dark, 0, 1.25, 0.2, -1.0, 0, 0); P.addPallet(b, 0, 0.2, 1.7, 0, makeRng(3)); b.pop(); this.circles.push({ x, z, r: 1.1 });
  }

  // ---------------- 路口：信号灯、公交站、取水点 ----------------
  get busSides() { return [[2, 0, 'e'], [2, 3, 'w']]; }
  buildIntersections() {
    const b = this.bs, d = this.bd;
    for (let i = 1; i < this.N; i++) for (let j = 1; j < this.N; j++) {
      const x = this.rc(i), z = this.rc(j), o = this.R / 2 + 0.75;
      for (const [sx, sz, rot, ph] of [[1, 1, PI, 0], [-1, -1, 0, 0], [-1, 1, PI / 2, 1], [1, -1, -PI / 2, 1]]) { P.addTrafficLight(b, d, x + sx * o, 0.15, z + sz * o, rot, ph); this.circles.push({ x: x + sx * o, z: z + sz * o, r: 0.2 }); }
    }
    for (const [r, c, side] of this.busSides) { const sd = this.sides(this.blockRect(r, c)).find(s => s.n === side), p = this.sidePt(sd, 22, 1.95); P.addBusStop(b, p.x, 0.15, p.z, p.rot); for (const o of [-1.5, 0, 1.5]) this.circles.push({ x: p.x + sd.dx * o, z: p.z + sd.dz * o, r: 0.85 }); }
    // 外圈道路路灯（外侧）
    const h = this.half; for (let k = 0; k < this.N; k++) for (const s of [13, 31]) { const a = this.rc(k) + 6 + s; this.lampAt(a, -h - 0.45, 0, -1); this.lampAt(a, h + 0.45, PI, -1); this.lampAt(-h - 0.45, a, PI / 2, -1); this.lampAt(h + 0.45, a, -PI / 2, -1); }
    // r 为朝向马路的方向角
    const pts = [[-34.5, 1.5, PI / 2], [34.5, -54.5, -PI / 2], [57.5, 34.5, PI], [-54.5, -34.5, 0], [1.5, -133.5, PI], [133.5, 57.5, PI / 2]], sign = mat(0xffffff, { map: signTexture('取水点', '#2463a6', '#ffffff', 256, 128, 'bold 64px'), r: 0.4 });
    for (const [x, z, r] of pts) {
      P.addHydrant(b, x, 0.15, z, r, 0x2463a6); const sx = x + 0.7 * Math.cos(r), sz = z - 0.7 * Math.sin(r); b.add(G.cyl8, P0().alu, sx, 1.2, sz, 0, 0, 0, 0.06, 2.2, 0.06); b.push(sx, 2.05, sz, 0, r, 0); b.add(rbox(0.84, 0.44, 0.03, 0.012), P0().blue, 0, 0, 0); b.add(G.plane, sign, 0, 0, 0.017, 0, 0, 0, 0.8, 0.4, 1); b.add(G.plane, sign, 0, 0, -0.017, 0, PI, 0, 0.8, 0.4, 1); b.pop();
      this.circles.push({ x, z, r: 0.3 }); this.waterPoints.push({ x: x + Math.sin(r) * 3.5, z: z + Math.cos(r) * 3.5, name: '路边取水点' });
    }
  }

  // ---------------- 城市外围 ----------------
  buildOutskirts() {
    const h = this.half + 6, b = this.bs, wallM = pmat('stone'), rng = makeRng(99);
    b.add(rectSweep([[0, 0], [0, 0.95], [-0.05, 1.0], [-0.5, 1.0], [-0.55, 0.95], [-0.55, 0]].map(p => [p[0] + 0.25, p[1]]), h * 2, h * 2), wallM, 0, 0.1, 0);
    { const inn = rectSweep([[-0.3, 1.0], [-0.3, 0]], h * 2, h * 2); b.add(inn, wallM, 0, 0.1, 0); } b.add(rectSweep([[-0.35, 1.0], [0.32, 1.0], [0.32, 1.1], [-0.35, 1.1], [-0.35, 1.0]], h * 2, h * 2), pmat('concrete'), 0, 0.1, 0);
    for (let k = -h; k < h - 1; k += 8) for (const [x, z] of [[k + 4, -h], [k + 4, h]]) addHedge(b, x, 1.2, z, 7.98, 0.75, 0.5, true); for (let k = -h; k < h - 1; k += 8) for (const [x, z] of [[-h, k + 4], [h, k + 4]]) addHedge(b, x, 1.2, z, 0.5, 0.75, 7.98, true);
    this.boxes.push({ minX: -h - 1, maxX: h + 1, minZ: -h - 2, maxZ: -h + 0.3 }, { minX: -h - 1, maxX: h + 1, minZ: h - 0.3, maxZ: h + 2 }, { minX: -h - 2, maxX: -h + 0.3, minZ: -h, maxZ: h }, { minX: h - 0.3, maxX: h + 2, minZ: -h, maxZ: h });
    for (let i = 0; i < 620; i++) { const side = i % 4, t = rng() * 2 - 1, D = h + 4 + Math.pow(rng(), 1.6) * 90, x = side < 2 ? t * (h + 60) : (side === 2 ? -D : D), z = side < 2 ? (side === 0 ? -D : D) : t * (h + 60); const k = rng(); this.forest.add(k < 0.4 ? 'pine' : k < 0.93 ? 'round' : 'ginkgo', x, -0.05, z, 1.05 + rng() * 0.8, rng, { far: true }); }
    // 起伏山体
    const hill = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x5d7a45, roughness: 1 }), 'hill', (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n { float n = cNoise( vWPos.xz * 0.05 + vWPos.y * 0.07 ) * 0.5 + cNoise( vWPos.xz * 0.21 ) * 0.3 + cNoise( vWPos.xz * 0.7 ) * 0.2; diffuseColor.rgb *= 0.5 + n * 0.9; }'); });
    const N2 = (x, y) => Math.sin(x * 1.7 + y * 0.6) * 0.5 + Math.sin(x * 3.3 - y * 2.1 + 1.3) * 0.27 + Math.sin(x * 7.1 + y * 4.7) * 0.12 + Math.sin(x * 13 + y * 9) * 0.05;
    b.add(surface((s, t) => { const a = s * 6.28318, r = 430 + t * 420, e = Math.sin(Math.min(1, t * 1.5) * PI / 2) , hh = e * (52 + 62 * (0.5 + 0.5 * N2(Math.cos(a) * 4 + 3, Math.sin(a) * 4)) + 26 * N2(a * 9, t * 5)); return [Math.cos(a) * r, hh - 6, -Math.sin(a) * r]; }, 260, 14, { flip: true, eps: 0.002 }), hill, 0, 0, 0);
    // 远景天际线：带窗格与夜间灯光
    const tex = (lit) => canvasTexture(256, 512, (g, w, hh) => { const r = makeRng(7); g.fillStyle = lit ? '#000' : '#aeb9c2'; g.fillRect(0, 0, w, hh); for (let y = 6; y < hh; y += 16) for (let x = 4; x < w; x += 16) { const k = r(); if (lit) { if (k < 0.36) { g.fillStyle = ['#ffcf8a', '#ffe6bd', '#d9ecff'][(k * 60 | 0) % 3]; g.globalAlpha = 0.5 + r() * 0.5; g.fillRect(x, y, 11, 9); g.globalAlpha = 1; } } else { const q = 92 + k * 46 | 0; g.fillStyle = `rgb(${q - 12},${q + 8},${q + 28})`; g.fillRect(x, y, 12, 11); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x, y, 12, 2); g.fillStyle = '#8f9aa3'; g.fillRect(x + 5, y, 1, 11); } } }), tA = tex(false), tE = tex(true), cols = [0xffffff, 0xe8d9c8, 0xb9cbd8, 0xd8dde2];
    const sk = cols.map(c => nightMatTex(c, tA, tE)), box = (w, hh, dp) => { const g = new THREE.BoxGeometry(w, hh, dp), u = g.attributes.uv; for (let i = 0; i < 24; i++) { const f = i >> 2, W = f < 2 ? dp : w; if (f === 2 || f === 3) u.setXY(i, 0.01, 0.01); else u.setXY(i, u.getX(i) * W / 36, u.getY(i) * hh / 74); } return g; };
    for (let i = 0; i < 150; i++) { const a = rng() * 6.283, D = 350 + rng() * 190, hh = 24 + Math.pow(rng(), 2) * 118, w = 17 + rng() * 22, dp = 17 + rng() * 22, x = Math.cos(a) * D, z = Math.sin(a) * D; if (Math.max(Math.abs(x), Math.abs(z)) < h + 34) continue; const m = sk[(rng() * 4) | 0]; b.add(box(w, hh, dp), m, x, hh / 2 - 0.5, z, 0, a + rng() * 0.4, 0); if (hh > 50) { b.add(box(w * 0.7, 10, dp * 0.7), m, x, hh + 4, z, 0, a, 0); b.add(G.cyl8, P0().pole, x, hh + 16, z, 0, 0, 0, 0.6, 16, 0.6); this.aviation.push(v(x, hh + 24, z)); } }
  }

  // ---------------- 夜间光晕 ----------------
  buildHalos() {
    const pts = [...this.lampHeads.map(p => [p, 1.0, 0.72, 0.42, 3.4, 0]), ...this.aviation.map(p => [p, 1, 0.1, 0.06, 5, 1])], n = pts.length, P3 = new Float32Array(n * 3), C = new Float32Array(n * 3), S = new Float32Array(n * 2);
    pts.forEach(([p, r, g, bl, s, k], i) => { P3.set([p.x, p.y, p.z], i * 3); C.set([r, g, bl], i * 3); S.set([s, k], i * 2); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P3, 3)); g.setAttribute('hc', new THREE.BufferAttribute(C, 3)); g.setAttribute('hs', new THREE.BufferAttribute(S, 2));
    this.haloU = { uK: { value: 600 }, uN: GU.uNight, uT: GU.uTime };
    this.halos = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.haloU, vertexShader: 'attribute vec3 hc; attribute vec2 hs; uniform float uK, uN, uT; varying vec3 vC; void main(){ vec4 mv = viewMatrix * vec4( position, 1.0 ); float bl = hs.y > 0.5 ? smoothstep( 0.2, 0.9, sin( uT * 2.4 + position.x ) ) : 1.0; vC = hc * bl * uN * smoothstep( 420.0, 60.0, - mv.z ); mv.xyz *= 1.0 - 0.35 / max( length( mv.xyz ), 1.0 ); gl_Position = projectionMatrix * mv; gl_PointSize = min( hs.x * uK / max( - mv.z, 1.0 ), 420.0 ); }', fragmentShader: 'varying vec3 vC; void main(){ float d = length( gl_PointCoord - 0.5 ) * 2.0; float a = exp( - d * d * 7.0 ) * 0.5 + exp( - d * d * 60.0 ) * 0.9; a *= smoothstep( 1.0, 0.7, d ); gl_FragColor = vec4( vC * a * 0.55, 1.0 ); }' }));
    this.halos.frustumCulled = false; this.halos.renderOrder = 4; this.root.add(this.halos);
  }

  // ---------------- 查询 ----------------
  groundHeight(x, z) {
    const h = this.half;
    if (Math.abs(x) > h || Math.abs(z) > h) return Math.abs(x) < h + 6 && Math.abs(z) < h + 6 ? 0.15 : 0;
    const p = this.B + this.R;
    const mx = ((x + h) % p), mz = ((z + h) % p);
    return (mx > this.R && mz > this.R) ? 0.15 : 0;
  }

  isGrass(x, z) {
    for (const p of this.parks) {
      if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
      for (const e of p.ex) {
        if (e.t === 'circ') { if ((x - e.x) ** 2 + (z - e.z) ** 2 < e.r * e.r) return false; }
        else if (e.t === 'rect') { if (x > e.x0 && x < e.x1 && z > e.z0 && z < e.z1) return false; }
        else if (e.t === 'seg') {
          const dx = e.bx - e.ax, dz = e.bz - e.az, l2 = dx * dx + dz * dz;
          const t = clamp(((x - e.ax) * dx + (z - e.az) * dz) / l2, 0, 1);
          if ((x - e.ax - dx * t) ** 2 + (z - e.az - dz * t) ** 2 < e.w * e.w) return false;
        }
      }
      return true;
    }
    return false;
  }

  // 圆形碰撞体与世界的碰撞解算（直接修改 p）
  resolveCircle(p, r) {
    let hit = false;
    for (const b of this.boxes) {
      if (p.x + r < b.minX || p.x - r > b.maxX || p.z + r < b.minZ || p.z - r > b.maxZ) continue;
      const cx = clamp(p.x, b.minX, b.maxX), cz = clamp(p.z, b.minZ, b.maxZ);
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 > r * r) continue;
      if (d2 < 1e-8) {
        const l = p.x - b.minX, rr = b.maxX - p.x, t = p.z - b.minZ, bt = b.maxZ - p.z;
        const m = Math.min(l, rr, t, bt);
        if (m === l) p.x = b.minX - r; else if (m === rr) p.x = b.maxX + r;
        else if (m === t) p.z = b.minZ - r; else p.z = b.maxZ + r;
      } else {
        const d = Math.sqrt(d2);
        p.x += dx / d * (r - d); p.z += dz / d * (r - d);
      }
      hit = true;
    }
    for (const list of [this.circles, this.dynCircles, this.parkedCircles, this.trafficCircles]) {
      for (const c of list) {
        const dx = p.x - c.x, dz = p.z - c.z, rr = r + c.r;
        const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr || d2 < 1e-8) continue;
        const d = Math.sqrt(d2);
        p.x += dx / d * (rr - d); p.z += dz / d * (rr - d);
        hit = true;
      }
    }
    return hit;
  }

  // 相机遮挡检测：点是否位于建筑体内
  cameraBlocked(x, y, z) {
    for (const b of this.boxes) {
      if (x > b.minX - 0.4 && x < b.maxX + 0.4 && z > b.minZ - 0.4 && z < b.maxZ + 0.4 && y < (b.h ?? 3) + 0.4) return true;
    }
    return false;
  }

  /** 烘焙全城静态阴影前调用：强制显示全部细节 */
  showAll(on) {
    if (on) { this._vis = [...this.sections.map(s => s.d.visible), ...this.forest.cells.map(c => c.hi.visible)]; this.sections.forEach(s => { s.d.visible = true; if (!s.always) { s.cast = true; for (const m of s.d.children) m.castShadow = !m.material.transparent && !m.material.userData.noCast; } }); this.forest.cells.forEach(c => { if (!c.far) { c.hi.visible = false; c.lo.visible = true; } }); }
    else { this.sections.forEach((s, i) => { s.d.visible = this._vis[i]; }); const o = this.sections.length; this.forest.cells.forEach((c, i) => { if (!c.far) { c.hi.visible = this._vis[o + i]; c.lo.visible = !c.hi.visible; } }); }
  }
  update(dt, t, camera) {
    const c = camera.position;
    for (const s of this.sections) if (!s.always) { const d = Math.hypot(Math.max(0, Math.abs(s.cx - c.x) - 22), Math.max(0, Math.abs(s.cz - c.z) - 22), Math.max(0, c.y - 20)); s.d.visible = d < this.detailDist; const cast = d < 34; if (s.cast !== cast) { s.cast = cast; for (const m of s.d.children) m.castShadow = cast && !m.material.transparent && !m.material.userData.noCast; } }
    this.forest.update(c, this.treeDist); this.lawns.update(c);
    this.halos.visible = GU.uNight.value > 0.05;
    for (const f of this.animated) f(t);
  }
}

let _p0 = null;
/** 常用小件材质（与 props 共用同一缓存） */
function P0() {
  return _p0 || (_p0 = { pole: mat(0x3a4247, { r: 0.42, m: 0.55 }), steel: pmat('steel', { world: false }), alu: mat(0xc3c9ce, { r: 0.32, m: 0.85 }), dark: mat(0x1b1d20, { r: 0.7 }), black: mat(0x0d0e10, { r: 0.5 }), white: mat(0xf0f0ec, { r: 0.4 }), red: mat(0xb8271c, { r: 0.35, cc: 0.6 }), yellow: mat(0xf2bd1d, { r: 0.4, cc: 0.4 }), green: mat(0x1f8a4c, { r: 0.42, cc: 0.4 }), blue: mat(0x1f5fa8, { r: 0.4, cc: 0.4 }), orange: mat(0xff6410, { r: 0.5 }), grey: mat(0x8a9197, { r: 0.55 }), rubber: mat(0x141416, { r: 0.92 }), brass: mat(0xb98a3c, { r: 0.35, m: 0.9 }), lamp: nightMat(0xfffaf0, { day: 0.12, night: 9, emissive: 0xffdcaa }) });
}
function nightMatTex(color, map, emap) {
  const m = new THREE.MeshStandardMaterial({ color, map, emissive: 0xffffff, emissiveMap: emap, roughness: 0.35, metalness: 0.15 });
  return patchMaterial(m, 'skyline', (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= uNight * 0.9;'); });
}
