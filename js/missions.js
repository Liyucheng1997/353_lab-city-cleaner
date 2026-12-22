import * as THREE from 'three';
import { V3, clamp, lerp, makeRng, smooth } from './utils.js';
import { Tex, canvasTexture } from './textures.js';
import { makeBin } from './model/props.js';
import { grassWind, tuftGeo } from './model/veg.js';
import { lathe, surface } from './model/geo.js';
import { patchMaterial } from './gfx/core.js';
import { Beacon, lc } from './effects.js';

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new V3(), _p = new V3(), _e = new THREE.Euler();
const UP = new V3(0, 1, 0);

class Mission {
  constructor(game, def) {
    this.game = game; this.def = def; this.world = game.world;
    this.time = 0; this.done = false; this.failed = false;
    this.penalty = 0; this.notes = [];
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.beacons = [];
    this.prompt = null;
    this.rng = makeRng(def.id.charCodeAt(0) * 100 + def.id.charCodeAt(1));
    this.disposables = [];
  }
  get v() { return this.game.player; }
  get input() { return this.game.input; }
  get fx() { return this.game.particles; }
  get snd() { return this.game.sound; }
  start() {}
  update() {}
  progress() { return 0; }
  objective() { return ''; }
  progressText() { return `${Math.floor(this.progress() * 100)}%`; }
  targets() { return []; }
  gauges() { return []; }
  keys() { return []; }
  drawMinimap() {}
  speedOk() { return Math.abs(this.v.speed) < 1.3; }
  addBeacon(color, x, z, opts) {
    const b = new Beacon(color, opts);
    b.setPos(x, z, this.world.groundHeight(x, z));
    this.group.add(b.group);
    this.beacons.push(b);
    return b;
  }
  tickBeacons(t) { for (const b of this.beacons) if (b.visible) b.update(t); }
  dispose() {
    for (const b of this.beacons) b.dispose();
    this.game.scene.remove(this.group);
    this.group.traverse(o => {
      if (o.isMesh || o.isInstancedMesh) { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); }
    });
    for (const d of this.disposables) d.dispose();
    this.world.dynCircles = this.world.dynCircles.filter(c => !c.mission);
  }
  // —— 补水（洒水车 / 疏通车共用）——
  nearestWaterPoint(maxD = 7.5) {
    let best = null, bd = maxD;
    for (const w of this.world.waterPoints) {
      const d = Math.hypot(w.x - this.v.pos.x, w.z - this.v.pos.z);
      if (d < bd) { bd = d; best = w; }
    }
    return best;
  }
  handleRefill(dt, rate) {
    const wp = this.nearestWaterPoint();
    this.refilling = false;
    if (!wp) return false;
    if (this.water >= this.cap - 0.01) { this.prompt = '💧 水箱已满'; return true; }
    if (!this.speedOk()) { this.prompt = '停稳车辆后按住 <b>E</b> 补水'; return true; }
    if (this.input.isDown('KeyE')) {
      this.water = Math.min(this.cap, this.water + rate * dt);
      this.refilling = true;
      this.prompt = `💧 正在补水… ${Math.floor(this.water / this.cap * 100)}%`;
      if (Math.random() < 0.6) {
        const p = this.v.localToWorld(0, 0);
        this.fx.emit(wp.x + (Math.random() - 0.5) * 0.3, 1.2, wp.z, (p.x - wp.x) * 0.4, 2.5, (p.z - wp.z) * 0.4, 0xbfe6ff, 0.22, 0.6, { alpha: 0.6 });
      }
    } else this.prompt = '按住 <b>E</b> 补水';
    return true;
  }
  waterTargets(threshold) {
    if (this.water > this.cap * threshold) return [];
    return this.world.waterPoints.map(w => ({ x: w.x, z: w.z, color: '#3aa8ff', kind: 'water', prio: 2 }));
  }
}

// ============================================================
// 割草
// ============================================================
let grassGeo = null;
function getGrassGeo() {
  if (!grassGeo) { grassGeo = tuftGeo(28, 0.42, 0.31, 5, 3); grassGeo.userData.shared = true; }
  return grassGeo;
}

class MowMission extends Mission {
  start() {
    const [x0, z0, x1, z1] = this.def.cfg.area;
    const cs = 0.5;
    this.cs = cs; this.ax0 = x0; this.az0 = z0;
    this.nx = Math.ceil((x1 - x0) / cs); this.nz = Math.ceil((z1 - z0) / cs);
    this.grid = new Int32Array(this.nx * this.nz).fill(-1);
    const cells = [];
    for (let ix = 0; ix < this.nx; ix++) for (let iz = 0; iz < this.nz; iz++) {
      const x = x0 + (ix + 0.5) * cs, z = z0 + (iz + 0.5) * cs;
      if (!this.world.isGrass(x, z)) continue;
      this.grid[ix * this.nz + iz] = cells.length;
      cells.push({ x: x + (this.rng() - 0.5) * 0.25, z: z + (this.rng() - 0.5) * 0.25, cut: false, yaw: this.rng() * 6.28, s: 0.9 + this.rng() * 0.35, h: 0.85 + this.rng() * 0.5, flower: -1 });
    }
    this.cells = cells; this.total = cells.length; this.cut = 0;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.75, envMapIntensity: 0.7 });
    mat.defines.LEAF = 1; patchMaterial(mat, 'tallgrass', grassWind(0));
    this.disposables.push(mat);
    const mesh = new THREE.InstancedMesh(getGrassGeo(), mat, cells.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.Color();
    const fl = [];
    cells.forEach((cell, i) => {
      _m4.compose(_p.set(cell.x, 0.15, cell.z), _q.setFromAxisAngle(UP, cell.yaw), _s.set(cell.s, cell.h, cell.s));
      mesh.setMatrixAt(i, _m4);
      const k = this.rng();
      c.setRGB(0.38 + k * 0.16, 0.54 + k * 0.14, 0.18 + k * 0.08, THREE.SRGBColorSpace);
      if (this.rng() < 0.12) c.setRGB(0.72, 0.68, 0.32, THREE.SRGBColorSpace);
      mesh.setColorAt(i, c);
      if (this.rng() < 0.06) { cell.flower = fl.length; fl.push(cell); }
    });
    mesh.receiveShadow = true;
    this.mesh = mesh;
    this.group.add(mesh);
    // 蒲公英 / 野花
    const fGeo = new THREE.SphereGeometry(0.03, 10, 7);
    const fMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
    this.disposables.push(fMat);
    this.flowers = new THREE.InstancedMesh(fGeo, fMat, Math.max(1, fl.length));
    fl.forEach((cell, i) => {
      _m4.compose(_p.set(cell.x, 0.15 + 0.42 * cell.h, cell.z), _q.identity(), _s.set(1, 0.7, 1));
      this.flowers.setMatrixAt(i, _m4);
      this.flowers.setColorAt(i, lc([0xffd21f, 0xffffff, 0xf5f0a0, 0xc77dff][i % 4]));
    });
    this.flowers.count = fl.length;
    this.group.add(this.flowers);
    // 作业区边界（橙色虚线 + 角锥）
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: 0.85, depthWrite: false });
    this.disposables.push(edgeMat);
    const dash = (ax, az, bx, bz) => {
      const len = Math.hypot(bx - ax, bz - az), n = Math.floor(len / 1.6);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.25) / n, t2 = (i + 0.75) / n;
        const g = new THREE.PlaneGeometry(Math.hypot((bx - ax) * (t2 - t), (bz - az) * (t2 - t)), 0.18);
        g.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(g, edgeMat);
        m.position.set(ax + (bx - ax) * (t + t2) / 2, 0.24, az + (bz - az) * (t + t2) / 2);
        m.rotation.y = -Math.atan2(bz - az, bx - ax);
        this.group.add(m);
      }
    };
    dash(x0, z0, x1, z0); dash(x0, z1, x1, z1); dash(x0, z0, x0, z1); dash(x1, z0, x1, z1);
    this.beds = this.world.flowerBeds.filter(b => b.x > x0 - 3 && b.x < x1 + 3 && b.z > z0 - 3 && b.z < z1 + 3);
    this.crushCD = 0;
    this.clipT = 0;
    this.areaCenter = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
    this.nearest = null; this.nearT = 0;
  }
  update(dt, t) {
    const v = this.v, st = v.stats;
    const half = st.tool / 2, dl = 0.4, deckZ = 0.12;
    const ctr = v.localToWorld(0, deckZ);
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    const rad = Math.hypot(half, dl) + 0.3;
    const ix0 = Math.max(0, Math.floor((ctr.x - rad - this.ax0) / this.cs)), ix1 = Math.min(this.nx - 1, Math.floor((ctr.x + rad - this.ax0) / this.cs));
    const iz0 = Math.max(0, Math.floor((ctr.z - rad - this.az0) / this.cs)), iz1 = Math.min(this.nz - 1, Math.floor((ctr.z + rad - this.az0) / this.cs));
    let cutNow = 0;
    const stripe = Math.abs(s) > Math.abs(c) ? (s > 0 ? 0 : 1) : (c > 0 ? 0 : 1);
    const col = new THREE.Color();
    if (stripe) col.setRGB(0.58, 0.78, 0.36, THREE.SRGBColorSpace); else col.setRGB(0.4, 0.6, 0.26, THREE.SRGBColorSpace);
    let flowerHit = false;
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
      const idx = this.grid[ix * this.nz + iz];
      if (idx < 0) continue;
      const cell = this.cells[idx];
      if (cell.cut) continue;
      const dx = cell.x - ctr.x, dz = cell.z - ctr.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < half && Math.abs(lz) < dl) {
        cell.cut = true; this.cut++; cutNow++;
        _m4.compose(_p.set(cell.x, 0.15, cell.z), _q.setFromAxisAngle(UP, cell.yaw), _s.set(cell.s * 1.05, 0.2, cell.s * 1.05));
        this.mesh.setMatrixAt(idx, _m4);
        this.mesh.setColorAt(idx, col);
        if (cell.flower >= 0) {
          _m4.makeScale(0, 0, 0);
          this.flowers.setMatrixAt(cell.flower, _m4);
          flowerHit = true;
        }
      }
    }
    if (cutNow > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor.needsUpdate = true;
      if (flowerHit) this.flowers.instanceMatrix.needsUpdate = true;
      const n = Math.min(10, cutNow * 2);
      const chute = v.localToWorld(-half - 0.2, deckZ + 0.05);
      for (let i = 0; i < n; i++) {
        const k = 2 + Math.random() * 3;
        this.fx.emit(chute.x, 0.35, chute.z, -c * k + (Math.random() - 0.5) * 1.5, 1 + Math.random() * 2, s * k + (Math.random() - 0.5) * 1.5,
          Math.random() < 0.5 ? 0x6fae3e : 0x9ccc5a, 0.09 + Math.random() * 0.06, 0.7 + Math.random() * 0.5, { drag: 2 });
      }
    }
    // 花坛检测
    this.crushCD -= dt;
    for (const b of this.beds) {
      const d = Math.hypot(b.x - ctr.x, b.z - ctr.z);
      if (d < b.r + half * 0.6 && this.crushCD <= 0 && Math.abs(v.speed) > 0.3) {
        this.crushCD = 2.5;
        this.penalty += 25;
        this.notes.push('压坏花坛 -¥25');
        this.game.ui.toast('🌷 压到花坛了！扣除 ¥25', 'bad');
        this.snd.play('crunch');
        for (let i = 0; i < 12; i++) this.fx.emit(b.x + (Math.random() - 0.5) * b.r, 0.4, b.z + (Math.random() - 0.5) * b.r, (Math.random() - 0.5) * 3, 2 + Math.random() * 2, (Math.random() - 0.5) * 3, [0xe74c3c, 0xf1c40f, 0xff7eb6][i % 3], 0.12, 1.0);
      }
    }
    if (this.cut >= this.total * 0.97) this.done = true;
    this.snd.setTool('mower', 1);
    this.nearT -= dt;
    if (this.nearT <= 0) { this.nearT = 0.4; this.nearest = this.findNearest(); }
  }
  findNearest() {
    let best = null, bd = Infinity;
    const px = this.v.pos.x, pz = this.v.pos.z;
    for (let i = 0; i < this.cells.length; i += 2) {
      const cl = this.cells[i];
      if (cl.cut) continue;
      const d = (cl.x - px) ** 2 + (cl.z - pz) ** 2;
      if (d < bd) { bd = d; best = cl; }
    }
    if (!best) for (const cl of this.cells) if (!cl.cut) { best = cl; break; }
    return best;
  }
  progress() { return Math.min(1, this.cut / (this.total * 0.97)); }
  objective() { return '修剪橙色虚线作业区内的全部高草' + (this.beds.length ? '，避开花坛' : ''); }
  progressText() { return `已修剪 ${Math.floor(this.progress() * 100)}%`; }
  targets() {
    const out = [];
    const d = Math.hypot(this.areaCenter.x - this.v.pos.x, this.areaCenter.z - this.v.pos.z);
    if (this.nearest) out.push({ x: this.nearest.x, z: this.nearest.z, color: '#3ecf6e', kind: 'grass', prio: 1 });
    else if (d > 25) out.push({ ...this.areaCenter, color: '#3ecf6e', kind: 'area', prio: 1 });
    return out;
  }
  keys() { return [['WASD', '驾驶'], ['空格', '刹车'], ['V', '切换视角']]; }
  drawMinimap(ctx, toScreen) {
    ctx.fillStyle = 'rgba(160,230,90,0.85)';
    for (let i = 0; i < this.cells.length; i += 3) {
      const cl = this.cells[i];
      if (cl.cut) continue;
      const p = toScreen(cl.x, cl.z);
      ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
    }
  }
}

// ============================================================
// 道路清扫
// ============================================================
// 卷曲的落叶：带叶脉折痕与叶柄
const leafShape = surface((s, t) => { const u = (s - 0.5) * 2, w = 0.085 * Math.sin(Math.min(1, t * 1.05) * Math.PI) * (1 + 0.22 * Math.cos(t * 22)) + (t < 0.16 ? 0.004 : 0); return [u * w, 0.03 * Math.abs(u) * Math.sin(t * 3) + 0.035 * t * t, (t - 0.5) * 0.27]; }, 6, 12, { flip: true, v1: 0.995, eps: 0.004 });
// 揉皱的纸团：多频扰动的细分球
const paperShape = (() => { const g = new THREE.IcosahedronGeometry(0.075, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) * 40, y = p.getY(i) * 40, z = p.getZ(i) * 40, k = 0.82 + 0.2 * Math.abs(Math.sin(x * 1.3 + y * 0.9) * Math.cos(z * 1.1 - x * 0.7)) + 0.16 * Math.sin(y * 2.1 + z * 1.7) * Math.sin(x * 2.3); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.86, p.getZ(i) * k); } g.computeVertexNormals(); return g; })();
const canShape = lathe([[0.001, -0.06], [0.026, -0.06], [0.034, -0.05], [0.034, -0.012], [0.029, 0.002], [0.034, 0.014], [0.034, 0.046], [0.027, 0.056], [0.029, 0.061], [0.026, 0.058], [0.001, 0.057]], 18).rotateZ(Math.PI / 2);
const bottleShape = lathe([[0.001, -0.11], [0.034, -0.108], [0.038, -0.095], [0.036, -0.05], [0.038, -0.045], [0.036, 0.0], [0.038, 0.005], [0.037, 0.04], [0.026, 0.075], [0.014, 0.092], [0.014, 0.1], [0.018, 0.101], [0.018, 0.118], [0.001, 0.119]], 18).rotateZ(Math.PI / 2);
const bagShape = surface((s, t) => { const a = s * 6.2832, f = t * Math.PI, r = Math.sin(f) * (1 + 0.2 * Math.sin(a * 4 + f * 3) + 0.12 * Math.sin(a * 9 + 1) * Math.sin(f)); return [Math.sin(a) * r * 0.16, -Math.cos(f) * 0.055 + 0.03 * Math.sin(a * 3) * Math.sin(f), Math.cos(a) * r * 0.13]; }, 30, 14, { v0: 0.02, v1: 0.98 });
const ITEM_TYPES = {
  leaf: { geo: leafShape, mat: () => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75 }), cols: [0xc9711f, 0xe0a828, 0x8f4e22, 0xa83a22, 0x8a8a34], w: 1, y: 0.012, sc: [1.1, 1.9] },
  paper: { geo: paperShape, mat: () => new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true }), cols: [0xf4f1ea, 0xe9e2d0, 0xdfe8f0, 0xf2e3c9], w: 1, y: 0.07, sc: [1.2, 1.9] },
  can: { geo: canShape, mat: () => new THREE.MeshStandardMaterial({ roughness: 0.24, metalness: 0.85 }), cols: [0xc0392b, 0x2463a6, 0xd9dcdf, 0x27ae60, 0xf1c40f], w: 1, y: 0.045, sc: [1.3, 1.5] },
  bottle: { geo: bottleShape, mat: () => new THREE.MeshStandardMaterial({ roughness: 0.06, metalness: 0, transparent: true, opacity: 0.62, envMapIntensity: 1.6 }), cols: [0x7fc8a9, 0xd8eef7, 0x8a5a2b], w: 1, y: 0.055, sc: [1.25, 1.4] },
  bag: { geo: bagShape, mat: () => new THREE.MeshStandardMaterial({ roughness: 0.38, transparent: true, opacity: 0.9 }), cols: [0xffffff, 0x3a7bd5, 0xe8e8e8, 0x222222], w: 2, y: 0.06, sc: [1.2, 1.8] },
  stain: { geo: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat: () => new THREE.MeshStandardMaterial({ map: Tex.stain, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, roughness: 0.5 }), cols: [0xffffff], w: 0, y: 0.009, sc: [1.0, 2.0] },
};
for (const t of Object.values(ITEM_TYPES)) t.geo.userData.shared = true;

class SweepMission extends Mission {
  start() {
    const items = [];
    const weights = [['leaf', 0.42], ['paper', 0.2], ['can', 0.13], ['bottle', 0.08], ['bag', 0.07], ['stain', 0.1]];
    this.segs = this.def.cfg.segs.map(([d, i, j]) => this.world.segment(d, i, j));
    for (const seg of this.segs) {
      seg.left = 0;
      for (let k = 0; k < this.def.cfg.density; k++) {
        const along = seg.a + 1.5 + this.rng() * (seg.b - seg.a - 3);
        const lat = this.rng() < 0.6 ? (this.rng() < 0.5 ? -1 : 1) * (3.6 + this.rng() * 2.0) : (this.rng() * 2 - 1) * 5.4;
        let r = this.rng(), type = 'leaf';
        for (const [tp, w] of weights) { if (r < w) { type = tp; break; } r -= w; }
        const x = seg.dir === 'h' ? along : seg.c + lat, z = seg.dir === 'h' ? seg.c + lat : along;
        items.push({ x, z, type, seg, state: 0, t: 0, yaw: this.rng() * 6.28, sc: lerp(...ITEM_TYPES[type].sc, this.rng()), w: ITEM_TYPES[type].w });
        if (type !== 'stain') seg.left++;
      }
      seg.total = seg.left;
    }
    this.items = items;
    this.meshes = {};
    for (const [name, def] of Object.entries(ITEM_TYPES)) {
      const list = items.filter(it => it.type === name);
      if (!list.length) continue;
      const m = def.mat(); this.disposables.push(m);
      const im = new THREE.InstancedMesh(def.geo, m, list.length);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = name !== 'stain'; im.receiveShadow = true;
      list.forEach((it, i) => {
        it.idx = i; it.mesh = im; it.y = def.y;
        this.setItemMatrix(it, 1);
        im.setColorAt(i, lc(def.cols[(this.rng() * def.cols.length) | 0]));
      });
      this.meshes[name] = im;
      this.group.add(im);
    }
    this.total = items.length; this.collected = 0;
    this.load = 0;
    this.cap = this.v.stats.capacity;
    this.unloading = 0;
    this.dumpZones = [this.world.zones.depotDump, this.world.zones.recycle];
    this.dumpBeacons = this.dumpZones.map(z => { const b = this.addBeacon(0x3ecf6e, z.x, z.z, { radius: z.r }); b.visible = false; return b; });
    this.segBeacons = this.segs.map(s => this.addBeacon(0xff9a3c, (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, { radius: 1.5, height: 12 }));
    this.dustT = 0; this.fullWarned = false;
    this.nearest = null; this.nearT = 0;
  }
  setItemMatrix(it, scale, yOff = 0, pos = null) {
    const p = pos || _p.set(it.x, it.y + yOff, it.z);
    _e.set(it.type === 'stain' ? 0 : (it.yaw * 3) % 0.6 - 0.3, it.yaw, 0);
    _m4.compose(p, _q.setFromEuler(_e), _s.setScalar(it.sc * scale));
    it.mesh.setMatrixAt(it.idx, _m4);
    it.mesh.instanceMatrix.needsUpdate = true;
  }
  update(dt, t) {
    const v = this.v, st = v.stats, L = v.model.dims.L;
    this.cap = st.capacity;
    v.toolActive = true;
    this.prompt = null;
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    const half = st.tool / 2, zMin = L / 2 - 2.2, zMax = L / 2 + 0.6;
    const full = this.load >= this.cap;
    const moving = Math.abs(v.speed) > 0.5;
    if (this.unloading <= 0) {
      for (const it of this.items) {
        if (it.state !== 0) continue;
        const dx = it.x - v.pos.x, dz = it.z - v.pos.z;
        if (dx * dx + dz * dz > 36) continue;
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (Math.abs(lx) < half && lz > zMin && lz < zMax) {
          if (it.w > 0 && this.load + it.w > this.cap) continue;
          it.state = 1; it.t = 0;
          this.load += it.w; this.collected++;
          if (it.type !== 'stain') it.seg.left--;
          if (it.type === 'can' || it.type === 'bottle') this.snd.play('pop');
        }
      }
    }
    // 吸入动画
    const mouth = v.localToWorld(0, 0.2);
    for (const it of this.items) {
      if (it.state !== 1) continue;
      it.t += dt / 0.35;
      if (it.type === 'stain') {
        this.setItemMatrix(it, Math.max(0, 1 - it.t));
      } else {
        const k = smooth(Math.min(1, it.t));
        _p.set(lerp(it.x, mouth.x, k), it.y + Math.sin(k * Math.PI) * 0.4, lerp(it.z, mouth.z, k));
        this.setItemMatrix(it, Math.max(0.01, 1 - k * 0.9), 0, _p);
      }
      if (it.t >= 1) { it.state = 2; this.setItemMatrix(it, 0); }
    }
    // 扬尘 + 水雾
    if (moving) {
      this.dustT += dt;
      while (this.dustT > 0.03) {
        this.dustT -= 0.03;
        for (const sd of [1, -1]) {
          const bp = v.localToWorld(sd * (half - 0.4), L / 2 - 0.3);
          this.fx.emit(bp.x + (Math.random() - 0.5) * 0.6, 0.15, bp.z + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 1.5, 0.6 + Math.random() * 0.6, (Math.random() - 0.5) * 1.5,
            0xb8a58a, 0.55 + Math.random() * 0.5, 1.1, { g: 0.25, drag: 1.8, grow: 1.3, alpha: 0.2 });
          if (Math.random() < 0.5) this.fx.emit(bp.x, 0.5, bp.z, (Math.random() - 0.5) * 0.8, -0.5, (Math.random() - 0.5) * 0.8, 0xdff2ff, 0.08, 0.35, { alpha: 0.7 });
        }
      }
    }
    this.snd.setTool('brush', moving ? 1 : 0.5);
    // 卸料
    let inZone = null;
    for (const z of this.dumpZones) if (Math.hypot(z.x - v.pos.x, z.z - v.pos.z) < z.r + 2) inZone = z;
    const parts = v.model.parts;
    if (this.unloading > 0) {
      this.unloading -= dt;
      const k = 1 - this.unloading / 2.6;
      parts.rearDoor.rotation.x = Math.sin(Math.min(1, k * 1.1) * Math.PI) * 1.1;
      if (k > 0.2 && k < 0.8) {
        const rp = v.localToWorld(0, -L / 2 - 0.3);
        for (let i = 0; i < 3; i++) this.fx.emit(rp.x + (Math.random() - 0.5) * 1.2, 1.2, rp.z, -s * 1.5 + (Math.random() - 0.5), 0.5, -c * 1.5 + (Math.random() - 0.5), [0x8a6a4a, 0xd9822b, 0xe8e2d0, 0x6a5a40][i], 0.18, 1.2);
      }
      this.prompt = '正在卸料…';
      if (this.unloading <= 0) { this.unloading = 0; v.locked = false; parts.rearDoor.rotation.x = 0; this.game.ui.toast('✅ 料斗已清空', 'good'); }
    } else if (inZone && this.load > 0) {
      if (!this.speedOk()) this.prompt = '停稳后按 <b>E</b> 卸料';
      else {
        this.prompt = `按 <b>E</b> 在${inZone.name}卸料`;
        if (this.input.pressed('KeyE')) {
          this.unloading = 2.6; v.locked = true; this.load = 0; this.snd.play('dump');
        }
      }
    } else if (full) {
      this.prompt = '⚠️ 料斗已满！前往卸料点（绿色光圈）清空';
      if (!this.fullWarned) { this.fullWarned = true; this.game.ui.toast('料斗已满，请前往卸料点', 'warn'); this.snd.play('error'); }
    }
    if (!full) this.fullWarned = false;
    for (const b of this.dumpBeacons) b.visible = this.load >= this.cap * 0.7;
    this.segs.forEach((sg, i) => { this.segBeacons[i].visible = sg.left > sg.total * 0.05; });
    if (this.collected >= this.total * 0.95) this.done = true;
    this.nearT -= dt;
    if (this.nearT <= 0) {
      this.nearT = 0.3;
      let best = null, bd = Infinity;
      for (const it of this.items) {
        if (it.state !== 0 || it.type === 'stain') continue;
        const d = (it.x - v.pos.x) ** 2 + (it.z - v.pos.z) ** 2;
        if (d < bd) { bd = d; best = it; }
      }
      this.nearest = best;
    }
  }
  progress() { return Math.min(1, this.collected / (this.total * 0.95)); }
  objective() { return `清扫 ${this.segs.length} 段道路上的落叶与垃圾`; }
  progressText() { return `清扫进度 ${Math.floor(this.progress() * 100)}%`; }
  targets() {
    if (this.load >= this.cap * 0.95) return this.dumpZones.map(z => ({ x: z.x, z: z.z, color: '#3ecf6e', kind: 'dump', prio: 2 }));
    return this.nearest ? [{ x: this.nearest.x, z: this.nearest.z, color: '#ff9a3c', kind: 'litter', prio: 1 }] : [];
  }
  gauges() { return [{ label: '料斗', value: this.load, max: this.cap, color: this.load >= this.cap ? '#ff5252' : '#ff9a3c', unit: '件' }]; }
  keys() { return [['WASD', '驾驶'], ['E', '卸料'], ['V', '视角']]; }
  drawMinimap(ctx, toScreen) {
    for (const it of this.items) {
      if (it.state !== 0 || it.type === 'stain') continue;
      const p = toScreen(it.x, it.z);
      ctx.fillStyle = '#ffb35c';
      ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
    }
  }
}

// ============================================================
// 洒水降尘
// ============================================================
let wetTex = null;
class WaterMission extends Mission {
  start() {
    if (!wetTex) wetTex = canvasTexture(128, 128, (g, w, h) => {
      for (let i = 0; i < 30; i++) {
        const x = 24 + Math.random() * 80, y = 24 + Math.random() * 80, r = 24 + Math.random() * 30;
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      }
    }, { wrap: false });
    this.segs = this.def.cfg.segs.map(([d, i, j]) => this.world.segment(d, i, j));
    const tiles = [];
    for (const seg of this.segs) {
      seg.dry = 0;
      for (let p = seg.a + 1; p < seg.b - 0.5; p += 2) {
        for (let tt = -5; tt <= 5; tt += 2) {
          const x = seg.dir === 'h' ? p : seg.c + tt, z = seg.dir === 'h' ? seg.c + tt : p;
          tiles.push({ x, z, seg, wet: false, rot: ((this.rng() * 4) | 0) * Math.PI / 2, sc: 2.2 + this.rng() * 0.6 });
          seg.dry++;
        }
      }
      seg.total = seg.dry;
    }
    this.tiles = tiles; this.total = tiles.length; this.wetCount = 0;
    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const dustMat = new THREE.MeshStandardMaterial({ map: Tex.dust, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 1, color: 0xf2ece2, opacity: 0.8 });
    const wetMat = new THREE.MeshStandardMaterial({ map: wetTex, color: 0x0d1013, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, roughness: 0.08, metalness: 0.0, envMapIntensity: 1.6 });
    this.disposables.push(dustMat, wetMat, plane);
    this.dust = new THREE.InstancedMesh(plane, dustMat, tiles.length);
    this.wet = new THREE.InstancedMesh(plane, wetMat, tiles.length);
    this.dust.receiveShadow = true; this.wet.receiveShadow = true;
    tiles.forEach((tl, i) => {
      _m4.compose(_p.set(tl.x, 0.012, tl.z), _q.setFromAxisAngle(UP, tl.rot), _s.set(tl.sc, 1, tl.sc));
      this.dust.setMatrixAt(i, _m4);
      _m4.makeScale(0, 0, 0);
      this.wet.setMatrixAt(i, _m4);
    });
    this.group.add(this.dust, this.wet);
    this.cap = this.v.stats.capacity;
    this.water = this.cap;
    this.sprayOn = false;
    this.rate = 3.2;
    this.segBeacons = this.segs.map(s => this.addBeacon(0x3aa8ff, (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, { radius: 1.5, height: 12 }));
    this.waterBeacons = this.world.waterPoints.map(w => { const b = this.addBeacon(0x2f80ff, w.x, w.z, { radius: 2.5, height: 10 }); b.visible = false; return b; });
    this.nearest = null; this.nearT = 0; this.emptyWarned = false;
    this.game.ui.toast('按 <b>F</b> 开启 / 关闭喷淋', 'info');
  }
  update(dt) {
    const v = this.v, st = v.stats, L = v.model.dims.L, W = v.model.dims.W;
    this.cap = st.capacity;
    this.prompt = null;
    if (this.input.pressed('KeyF')) {
      if (this.water <= 0.01) { this.game.ui.toast('水罐已空，请到取水点补水', 'warn'); this.snd.play('error'); }
      else { this.sprayOn = !this.sprayOn; this.snd.play('toggle'); }
    }
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    if (this.sprayOn && this.water > 0) {
      this.water = Math.max(0, this.water - this.rate * dt);
      const half = st.tool / 2;
      const zA = -L / 2 - 5.5, zB = -L / 2 + 0.8;
      let changed = false;
      for (let i = 0; i < this.tiles.length; i++) {
        const tl = this.tiles[i];
        if (tl.wet) continue;
        const dx = tl.x - v.pos.x, dz = tl.z - v.pos.z;
        if (dx * dx + dz * dz > 120) continue;
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (Math.abs(lx) < half && lz > zA && lz < zB) {
          tl.wet = true; this.wetCount++; tl.seg.dry--; changed = true;
          _m4.compose(_p.set(tl.x, 0.014, tl.z), _q.setFromAxisAngle(UP, tl.rot + 0.7), _s.set(tl.sc * 1.05, 1, tl.sc * 1.05));
          this.wet.setMatrixAt(i, _m4);
          _m4.makeScale(0, 0, 0);
          this.dust.setMatrixAt(i, _m4);
        }
      }
      if (changed) { this.wet.instanceMatrix.needsUpdate = true; this.dust.instanceMatrix.needsUpdate = true; }
      // 喷淋粒子
      const spread = st.tool / W;
      for (let i = 0; i < 26; i++) { // 细密水珠
        const nx = (Math.random() * 2 - 1) * (W / 2 - 0.1);
        const p = v.localToWorld(nx, -L / 2 - 0.15);
        const lvx = nx * spread * (2.2 + Math.random()), lvz = -(2.2 + Math.random() * 3.2);
        this.fx.emit(p.x, 0.82, p.z, lvx * c + lvz * s, 0.5 + Math.random() * 1.9, -lvx * s + lvz * c,
          Math.random() < 0.4 ? 0xf4fbff : 0xb6dcf2, 0.028 + Math.random() * 0.045, 0.55 + Math.random() * 0.35, { alpha: 0.75, drag: 0.5, splat: true });
      }
      for (let i = 0; i < 3; i++) { // 水雾
        const nx = (Math.random() * 2 - 1) * W * 0.5, p = v.localToWorld(nx, -L / 2 - 0.5), lvx = nx * spread * 1.6, lvz = -(1.5 + Math.random() * 2);
        this.fx.emit(p.x, 0.6 + Math.random() * 0.5, p.z, lvx * c + lvz * s, 0.3, -lvx * s + lvz * c, 0xe6f1f8, 0.6 + Math.random() * 0.4, 0.8 + Math.random() * 0.4, { g: 0.1, alpha: 0.13, drag: 1.4, grow: 1.6 });
      }
      for (const sd of [1, -1]) {
        const p = v.localToWorld(sd * (W / 2 + 0.2), -L / 2 + 0.4);
        const lvx = sd * (st.tool * 0.45 + Math.random() * 1.5), lvz = -0.5 - Math.random();
        this.fx.emit(p.x, 0.8, p.z, lvx * c + lvz * s, 1 + Math.random(), -lvx * s + lvz * c, 0xd4ecfa, 0.05, 0.6, { alpha: 0.7, drag: 0.4, splat: true });
      }
      this.snd.setTool('spray', 1);
      v.toolActive = true;
      if (this.water <= 0) {
        this.sprayOn = false;
        this.game.ui.toast('💧 水罐已空！前往蓝色光柱的取水点补水', 'warn');
        this.snd.play('error');
      }
    } else {
      this.snd.setTool(this.refilling ? 'refill' : null);
      v.toolActive = false;
    }
    if (!this.handleRefill(dt, 22) && !this.sprayOn && this.water < this.cap * 0.05) this.prompt = '水罐已空，前往取水点（蓝色光柱）补水';
    if (this.refilling) this.snd.setTool('refill', 1);
    const low = this.water < this.cap * 0.3;
    for (const b of this.waterBeacons) b.visible = low;
    this.segs.forEach((sg, i) => { this.segBeacons[i].visible = sg.dry > sg.total * 0.04; });
    if (this.wetCount >= this.total * 0.96) this.done = true;
    this.nearT -= dt;
    if (this.nearT <= 0) {
      this.nearT = 0.3;
      let best = null, bd = Infinity;
      for (const tl of this.tiles) {
        if (tl.wet) continue;
        const d = (tl.x - v.pos.x) ** 2 + (tl.z - v.pos.z) ** 2;
        if (d < bd) { bd = d; best = tl; }
      }
      this.nearest = best;
    }
  }
  progress() { return Math.min(1, this.wetCount / (this.total * 0.96)); }
  objective() { return `为 ${this.segs.length} 段扬尘道路洒水（尾部喷淋，可往返两次覆盖全幅）`; }
  progressText() { return `洒水覆盖 ${Math.floor(this.progress() * 100)}%`; }
  targets() {
    const w = this.waterTargets(0.12);
    if (w.length) return w;
    return this.nearest ? [{ x: this.nearest.x, z: this.nearest.z, color: '#3aa8ff', kind: 'dust', prio: 1 }] : [];
  }
  gauges() {
    return [{ label: '水罐', value: this.water, max: this.cap, color: this.water < this.cap * 0.2 ? '#ff5252' : '#3aa8ff', unit: '', pct: true },
      { label: '喷淋', text: this.sprayOn ? '开启' : '关闭', color: this.sprayOn ? '#3ecf6e' : '#888' }];
  }
  keys() { return [['F', '喷淋开关'], ['E', '补水(按住)'], ['V', '视角']]; }
  drawMinimap(ctx, toScreen) {
    ctx.fillStyle = 'rgba(214,170,110,0.9)';
    for (let i = 0; i < this.tiles.length; i += 2) {
      const tl = this.tiles[i];
      if (tl.wet) continue;
      const p = toScreen(tl.x, tl.z);
      ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
    }
    ctx.fillStyle = '#3aa8ff';
    for (const w of this.world.waterPoints) { const p = toScreen(w.x, w.z); ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, 7); ctx.fill(); }
  }
}

// ============================================================
// 垃圾收运
// ============================================================
class GarbageMission extends Mission {
  start() {
    this.bins = this.def.cfg.bins.map(([d, i, j, t, side], k) => {
      const p = this.world.curbPoint(d, i, j, t, side);
      const model = makeBin(k % 3 === 1);
      model.group.position.set(p.x, 0.15, p.z);
      model.group.rotation.y = p.rot;
      this.group.add(model.group);
      const col = { x: p.x, z: p.z, r: 0.45, mission: true };
      this.world.dynCircles.push(col);
      const beacon = this.addBeacon(0xffc23a, p.x, p.z, { radius: 1.1, height: 14 });
      return { x: p.x, z: p.z, rot: p.rot, model, state: 'full', col, beacon };
    });
    this.total = this.bins.length; this.emptied = 0; this.load = 0; this.delivered = 0;
    this.anim = null;
    const rz = this.world.zones.recycle;
    this.recycleBeacon = this.addBeacon(0x3ecf6e, rz.x, rz.z, { radius: rz.r, height: 20 });
    this.recycleBeacon.visible = false;
  }
  armBaseWorld() {
    const ab = this.v.model.parts.armBase;
    return this.v.localToWorld(ab.x, ab.z);
  }
  update(dt) {
    const v = this.v, cap = v.stats.capacity;
    this.prompt = null;
    if (this.anim) { this.updateAnim(dt); return; }
    this.snd.setTool(null);
    // 寻找最近的满桶
    const ab = this.armBaseWorld();
    let best = null, bd = 7;
    for (const b of this.bins) {
      if (b.state !== 'full') continue;
      const d = Math.hypot(b.x - ab.x, b.z - ab.z);
      if (d < bd) { bd = d; best = b; }
    }
    if (best) {
      const loc = v.toLocal(best.x, best.z);
      const armZ = v.model.parts.armBase.z;
      const onRight = loc.lx < -0.6 && Math.abs(loc.lz - armZ) < 3.2;
      if (!onRight) this.prompt = '垃圾桶需位于车辆<b>右侧</b>机械臂旁';
      else if (bd > 4.8) this.prompt = '再靠近一点（机械臂够不着）';
      else if (!this.speedOk()) this.prompt = '停稳车辆后可抓取';
      else if (this.load >= cap) this.prompt = '⚠️ 车厢已满，先去回收中心卸货';
      else {
        this.prompt = '按 <b>E</b> 启动机械臂抓取垃圾桶';
        if (this.input.pressed('KeyE')) this.startGrab(best);
      }
    }
    const rz = this.world.zones.recycle;
    const inRecycle = Math.hypot(rz.x - v.pos.x, rz.z - v.pos.z) < rz.r + 2.5;
    if (inRecycle && this.load > 0) {
      if (!this.speedOk()) this.prompt = '停稳后按 <b>E</b> 卸货';
      else {
        this.prompt = '按 <b>E</b> 打开尾门卸货';
        if (this.input.pressed('KeyE')) this.startUnload();
      }
    } else if (!best && this.load >= cap) this.prompt = '⚠️ 车厢已满！前往回收中心（绿色光柱）卸货';
    this.recycleBeacon.visible = this.load > 0 && (this.load >= cap || this.emptied === this.total);
    if (this.emptied === this.total && this.load === 0) this.done = true;
  }
  startGrab(bin) {
    const v = this.v;
    v.locked = true;
    const loc = v.toLocal(bin.x, bin.z);
    this.anim = { kind: 'grab', bin, t: 0, dur: 3.8 / v.stats.tool, loc, dumped: false };
    this.snd.play('beep');
    bin.beacon.visible = false;
    this.world.dynCircles = this.world.dynCircles.filter(c => c !== bin.col);
  }
  startUnload() {
    this.v.locked = true;
    this.anim = { kind: 'unload', t: 0, dur: 3.2 };
    this.snd.play('dump');
  }
  updateAnim(dt) {
    const a = this.anim, v = this.v, m = v.model, parts = m.parts;
    a.t += dt / a.dur;
    const t = Math.min(1, a.t);
    if (a.kind === 'unload') {
      const k = t < 0.25 ? smooth(t / 0.25) : t > 0.75 ? smooth((1 - t) / 0.25) : 1;
      parts.tailgate.rotation.x = k * 1.15;
      this.prompt = '正在卸货…';
      this.snd.setTool('hydraulic', 1);
      if (t > 0.25 && t < 0.75) {
        const s = Math.sin(v.heading), c = Math.cos(v.heading);
        const rp = v.localToWorld(0, -m.dims.L / 2 - 0.4);
        for (let i = 0; i < 3; i++) {
          this.fx.emit(rp.x + (Math.random() - 0.5) * 1.6, 1.6 + Math.random(), rp.z, -s * 2 + (Math.random() - 0.5), 0, -c * 2 + (Math.random() - 0.5),
            [0x3a3a3a, 0x8a6a4a, 0x2463a6, 0xe8e2d0, 0x6a8a3a][(Math.random() * 5) | 0], 0.25, 1.3);
        }
      }
      if (t >= 1) {
        parts.tailgate.rotation.x = 0;
        this.delivered += this.load;
        this.game.ui.toast(`♻️ 已卸货 ${this.load} 桶垃圾`, 'good');
        this.load = 0; this.anim = null; v.locked = false;
        this.snd.play('coin');
      }
      return;
    }
    // —— 抓取动画（车身局部坐标）——
    const W = m.dims.W, base = parts.armBase, rest = m.restArm;
    const groundY = 0.15 - v.y;
    const grab = new V3(a.loc.lx + 0.36, groundY + 0.72, a.loc.lz);
    const lift = new V3(-W / 2 - 0.7, 2.9, base.z);
    const dump = new V3(-W / 2 + 0.05, 3.85, base.z);
    let gp = new V3(), tilt = 0, attached = false, claw = 0;
    const seg = (t0, t1) => smooth(clamp((t - t0) / (t1 - t0), 0, 1));
    if (t < 0.18) gp.lerpVectors(rest, grab, seg(0, 0.18));
    else if (t < 0.26) { gp.copy(grab); claw = seg(0.18, 0.26); }
    else if (t < 0.5) {
      attached = true; claw = 1;
      const k = seg(0.26, 0.5);
      if (k < 0.5) gp.lerpVectors(grab, lift, k * 2); else gp.lerpVectors(lift, dump, (k - 0.5) * 2);
      tilt = -2.3 * smooth(Math.max(0, k - 0.3) / 0.7);
    } else if (t < 0.66) {
      attached = true; claw = 1; gp.copy(dump);
      tilt = -2.3 + Math.sin((t - 0.5) * 60) * 0.12;
      if (!a.dumped) { a.dumped = true; this.snd.play('dump'); a.bin.model.bag.visible = false; }
      const hp = m.body.localToWorld(new V3(-W / 2 + 0.4, 3.6, base.z));
      for (let i = 0; i < 2; i++) this.fx.emit(hp.x, hp.y, hp.z, (Math.random() - 0.5), -1, (Math.random() - 0.5), [0x2a2a2a, 0x8a6a4a, 0xe8e2d0][(Math.random() * 3) | 0], 0.22, 0.6);
    } else if (t < 0.88) {
      attached = true; claw = 1;
      const k = seg(0.66, 0.88);
      if (k < 0.5) gp.lerpVectors(dump, lift, k * 2); else gp.lerpVectors(lift, grab, (k - 0.5) * 2);
      tilt = -2.3 * (1 - smooth(Math.min(1, k / 0.7)));
    } else if (t < 0.94) { gp.copy(grab); claw = 1 - seg(0.88, 0.94); }
    else gp.lerpVectors(grab, rest, seg(0.94, 1));
    this.snd.setTool('hydraulic', 1);
    m.setArm(gp);
    for (let i = 0; i < 2; i++) parts.claws[i].rotation.y = (i ? -1 : 1) * (0.5 - claw * 0.5);
    const bin = a.bin.model;
    if (attached) {
      m.body.updateMatrixWorld();
      const off = new V3(-0.36, -0.72, 0).applyAxisAngle(new V3(0, 0, 1), tilt);
      const wp = m.body.localToWorld(gp.clone().add(off));
      bin.group.position.copy(wp);
      const qYaw = new THREE.Quaternion().setFromAxisAngle(UP, v.heading);
      const qTilt = new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), tilt);
      const qRel = new THREE.Quaternion().setFromAxisAngle(UP, a.bin.rot - v.heading);
      bin.group.quaternion.copy(qYaw).multiply(qTilt).multiply(qRel);
      bin.lid.rotation.x = tilt < -1.2 ? -1.9 : -0.45 * (a.dumped ? 0 : 1);
    } else if (t >= 0.88) {
      bin.group.position.set(a.bin.x, 0.15, a.bin.z);
      bin.group.quaternion.setFromAxisAngle(UP, a.bin.rot);
      bin.lid.rotation.x = 0;
    }
    if (t >= 1) {
      m.setArm(rest);
      a.bin.state = 'empty';
      this.world.dynCircles.push(a.bin.col);
      this.emptied++; this.load++;
      this.anim = null; v.locked = false;
      this.snd.play('clang');
      this.game.ui.toast(`🗑️ 收运 ${this.emptied}/${this.total}`, 'good');
    }
  }
  progress() { return (this.emptied + this.delivered) / (this.total * 2); }
  objective() {
    if (this.emptied === this.total) return '所有垃圾桶已收运，送往再生资源回收中心卸货';
    return `收运 ${this.total} 个满溢的垃圾桶（黄色光柱），并运往回收中心`;
  }
  progressText() { return `已收 ${this.emptied}/${this.total} · 已送达 ${this.delivered}/${this.total}`; }
  targets() {
    const cap = this.v.stats.capacity;
    const rz = this.world.zones.recycle;
    if (this.load >= cap || (this.emptied === this.total && this.load > 0)) return [{ x: rz.x, z: rz.z, color: '#3ecf6e', kind: 'recycle', prio: 2 }];
    return this.bins.filter(b => b.state === 'full').map(b => ({ x: b.x, z: b.z, color: '#ffc23a', kind: 'bin', prio: 1 }));
  }
  gauges() { const cap = this.v.stats.capacity; return [{ label: '车厢', value: this.load, max: cap, color: this.load >= cap ? '#ff5252' : '#2ecc71', unit: '桶' }]; }
  keys() { return [['E', '抓取 / 卸货'], ['WASD', '驾驶'], ['V', '视角']]; }
  drawMinimap(ctx, toScreen) {
    const rz = this.world.zones.recycle;
    const p = toScreen(rz.x, rz.z);
    ctx.strokeStyle = '#3ecf6e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, 7); ctx.stroke();
  }
}

// ============================================================
// 管道疏通
// ============================================================
class SewerMission extends Mission {
  start() {
    const cfg = this.def.cfg;
    const nm = Tex.waterNormal.clone(); nm.wrapS = nm.wrapT = THREE.RepeatWrapping; nm.repeat.set(3, 3);
    this.waterMat = new THREE.MeshStandardMaterial({ color: 0x4d5a4a, roughness: 0.04, metalness: 0.15, normalMap: nm, normalScale: new THREE.Vector2(0.6, 0.6), transparent: true, opacity: 0.88, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, envMapIntensity: 1.5 });
    this.nm = nm;
    this.disposables.push(this.waterMat, nm);
    const coverMat = new THREE.MeshStandardMaterial({ map: Tex.manhole, roughness: 0.5, metalness: 0.5 });
    this.disposables.push(coverMat);
    const debrisCols = [0x2a2a2a, 0xd9822b, 0xe8e2d0, 0x3a7bd5, 0x7a9a3a];
    this.holes = cfg.holes.map(([d, i, j, t, lat]) => {
      const p = this.world.roadPoint(d, i, j, t, lat);
      const r = 4.2 + this.rng() * 1.2;
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 48), this.waterMat);
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(p.x, 0.035, p.z);
      puddle.scale.setScalar(r);
      puddle.receiveShadow = true;
      this.group.add(puddle);
      const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 40), coverMat);
      cover.position.set(p.x + 0.55, 0.12, p.z + 0.2);
      cover.rotation.set(0.25, 0, -0.35);
      cover.castShadow = true;
      this.group.add(cover);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), new THREE.MeshBasicMaterial({ color: 0x050505 }));
      hole.rotation.x = -Math.PI / 2; hole.position.set(p.x, 0.04, p.z);
      this.group.add(hole);
      const debris = [];
      for (let k = 0; k < 9; k++) {
        const g = k % 3 === 0 ? new THREE.CylinderGeometry(0.04, 0.04, 0.2, 8).rotateZ(Math.PI / 2) : new THREE.BoxGeometry(0.25, 0.02, 0.18);
        const mm = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: debrisCols[k % 5], roughness: 0.7 }));
        const a = this.rng() * 6.28, dd = 0.8 + this.rng() * (r - 1.2);
        mm.userData = { a, dd, ph: this.rng() * 6 };
        mm.position.set(p.x + Math.cos(a) * dd, 0.06, p.z + Math.sin(a) * dd);
        this.group.add(mm); debris.push(mm);
      }
      const beacon = this.addBeacon(0xff5a5a, p.x, p.z, { radius: 1.3, height: 16 });
      return { x: p.x, z: p.z, r, puddle, cover, debris, beacon, hp: cfg.hp, maxHp: cfg.hp, state: 'clogged', drainT: 0 };
    });
    this.cap = this.v.stats.capacity;
    this.water = this.cap;
    this.job = null;
    this.cleared = 0;
    this.waterBeacons = this.world.waterPoints.map(w => { const b = this.addBeacon(0x2f80ff, w.x, w.z, { radius: 2.5, height: 10 }); b.visible = false; return b; });
    this.splashCD = 0;
  }
  hoseOriginWorld() {
    const o = this.v.model.parts.hoseOrigin;
    this.v.model.body.updateMatrixWorld();
    return this.v.model.body.localToWorld(o.clone());
  }
  update(dt, t) {
    const v = this.v, cfg = this.def.cfg;
    this.cap = v.stats.capacity;
    this.prompt = null;
    this.nm.offset.set(t * 0.02, t * 0.015);
    for (const h of this.holes) {
      if (h.state === 'gone') continue;
      for (const d of h.debris) {
        const u = d.userData;
        const sc = h.puddle.scale.x / h.r;
        u.a += dt * (h.state === 'draining' ? 2.5 : 0.05);
        if (h.state === 'draining') u.dd = Math.max(0, u.dd - dt * 1.6);
        d.position.set(h.x + Math.cos(u.a) * u.dd * Math.min(1, sc + 0.1), 0.06 + Math.sin(t * 2 + u.ph) * 0.015, h.z + Math.sin(u.a) * u.dd * Math.min(1, sc + 0.1));
        d.rotation.y = u.a + u.ph;
        d.visible = u.dd > 0.15;
      }
      if (h.state === 'clogged' && Math.random() < dt * 6) {
        this.fx.emit(h.x + (Math.random() - 0.5) * 0.6, 0.05, h.z + (Math.random() - 0.5) * 0.6, 0, 0.5, 0, 0x8fa89a, 0.15, 0.5, { g: 0, alpha: 0.6 });
      }
      if (h.state === 'draining') {
        h.drainT += dt;
        const k = Math.min(1, h.drainT / 3);
        h.puddle.scale.setScalar(h.r * (1 - smooth(k)) + 0.01);
        if (Math.random() < 0.6) {
          const a = Math.random() * 6.28, rr = h.puddle.scale.x * Math.random();
          this.fx.emit(h.x + Math.cos(a) * rr, 0.08, h.z + Math.sin(a) * rr, -Math.cos(a) * 1.5, 0.1, -Math.sin(a) * 1.5, 0xcfe7f0, 0.12, 0.6, { g: 0, alpha: 0.7 });
        }
        if (k >= 1) {
          h.state = 'gone'; h.puddle.visible = false;
          h.cover.position.set(h.x, 0.05, h.z); h.cover.rotation.set(0, 0, 0);
        }
      }
      // 车辆冲过积水
      if ((h.state === 'clogged' || h.state === 'draining') && Math.abs(v.speed) > 3) {
        const d = Math.hypot(v.pos.x - h.x, v.pos.z - h.z);
        if (d < h.puddle.scale.x) {
          for (const w of v.model.wheels) {
            if (Math.random() > 0.5) continue;
            const wp = new V3(); w.steer.getWorldPosition(wp);
            this.fx.emit(wp.x, 0.1, wp.z, (Math.random() - 0.5) * 3, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 3, 0x9fb6a8, 0.18, 0.6, { alpha: 0.7 });
          }
          this.splashCD -= dt;
          if (this.splashCD <= 0) { this.splashCD = 0.8; this.snd.play('splash'); }
        }
      }
    }
    // 疏通作业
    if (this.job) { this.updateJob(dt, t, cfg); }
    else {
      v.model.parts.reel.rotation.x += 0;
      const ho = this.hoseOriginWorld();
      let best = null, bd = 9;
      for (const h of this.holes) {
        if (h.state !== 'clogged') continue;
        const d = Math.hypot(h.x - ho.x, h.z - ho.z);
        if (d < bd) { bd = d; best = h; }
      }
      if (best) {
        if (bd > 6.5) this.prompt = '让<b>车尾</b>（卷管器）靠近井口';
        else if (!this.speedOk()) this.prompt = '停稳车辆后可放管疏通';
        else if (this.water < 1) this.prompt = '水箱已空，先去取水点补水';
        else {
          this.prompt = '按 <b>E</b> 放下高压管开始疏通';
          if (this.input.pressed('KeyE')) this.startJob(best, ho);
        }
      }
      if (!best || bd > 6.5) this.handleRefill(dt, 8);
      this.snd.setTool(this.refilling ? 'refill' : null);
    }
    const low = this.water < 4;
    for (const b of this.waterBeacons) b.visible = low;
    if (this.cleared === this.holes.length && this.holes.every(h => h.state === 'gone')) this.done = true;
  }
  startJob(h, ho) {
    const v = this.v;
    v.locked = true;
    const cfg = this.def.cfg, tool = v.stats.tool;
    const pts = [ho.clone(), new V3(lerp(ho.x, h.x, 0.4), ho.y + 0.6, lerp(ho.z, h.z, 0.4)), new V3(lerp(ho.x, h.x, 0.85), 0.9, lerp(ho.z, h.z, 0.85)), new V3(h.x, 0.3, h.z), new V3(h.x, -1.5, h.z)];
    const curve = new THREE.CatmullRomCurve3(pts);
    const hose = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.06, 8), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.45 }));
    hose.castShadow = true;
    this.group.add(hose);
    this.job = {
      hole: h, hose, p: 0, dir: 1, speed: cfg.speed * 2, zw: cfg.zone * (0.85 + 0.15 * tool),
      zc: 0.3 + Math.random() * 0.4, combo: 0, flash: 0, flashKind: '', deploy: 0,
    };
    this.snd.play('start');
    h.beacon.visible = false;
    this.game.ui.showMinigame(true);
  }
  endJob() {
    if (!this.job) return;
    this.group.remove(this.job.hose);
    this.job.hose.geometry.dispose(); this.job.hose.material.dispose();
    if (this.job.hole.state === 'clogged') this.job.hole.beacon.visible = true;
    this.job = null;
    this.v.locked = false;
    this.game.ui.showMinigame(false);
  }
  updateJob(dt, t, cfg) {
    const j = this.job, h = j.hole, v = this.v;
    j.deploy = Math.min(1, j.deploy + dt * 1.5);
    v.model.parts.reel.rotation.x += dt * (j.deploy < 1 ? 4 : 0.3);
    j.p += j.dir * j.speed * dt;
    if (j.p > 1) { j.p = 1; j.dir = -1; } else if (j.p < 0) { j.p = 0; j.dir = 1; }
    j.flash = Math.max(0, j.flash - dt);
    this.snd.setTool('jet', 0.5);
    if (Math.random() < 0.5) this.fx.emit(h.x + (Math.random() - 0.5) * 0.4, 0.2, h.z + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.8, 1 + Math.random(), (Math.random() - 0.5) * 0.8, 0xd5eef7, 0.15, 0.5, { alpha: 0.6 });
    if (this.input.pressed('KeyE')) { this.endJob(); return; }
    if (this.input.pressed('Space') && j.deploy >= 1) {
      if (this.water < 1) {
        this.game.ui.toast('水箱已空！收管（E）后去取水点补水', 'warn');
        this.snd.play('error');
      } else {
        this.water -= 1;
        const d = Math.abs(j.p - j.zc);
        if (d < j.zw / 2) {
          const perfect = d < j.zw / 6;
          const dmg = (perfect ? 1.5 : 1) * v.stats.tool * (1 + Math.min(j.combo, 4) * 0.1);
          h.hp = Math.max(0, h.hp - dmg);
          j.combo++;
          j.flash = 0.5; j.flashKind = perfect ? 'perfect' : 'hit';
          this.snd.play(perfect ? 'perfect' : 'hit');
          j.zc = j.zw / 2 + 0.05 + Math.random() * (1 - j.zw - 0.1);
          for (let i = 0; i < (perfect ? 40 : 24); i++) {
            const a = Math.random() * 6.28, sp = 1 + Math.random() * 2.5;
            this.fx.emit(h.x, 0.2, h.z, Math.cos(a) * sp, 4 + Math.random() * (perfect ? 6 : 4), Math.sin(a) * sp, Math.random() < 0.4 ? 0xffffff : 0x9fd4ea, 0.2 + Math.random() * 0.15, 1.0, { alpha: 0.7 });
          }
          if (h.hp <= 0) {
            h.state = 'draining'; this.cleared++;
            this.snd.play('drain');
            this.game.ui.toast(`🎉 井口疏通成功！(${this.cleared}/${this.holes.length})`, 'good');
            this.endJob();
            return;
          }
        } else {
          j.combo = 0; j.flash = 0.5; j.flashKind = 'miss';
          this.water = Math.max(0, this.water - 1);
          this.snd.play('miss');
          for (let i = 0; i < 10; i++) this.fx.emit(h.x, 0.2, h.z, (Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2, 0x6d7a6a, 0.2, 0.7);
        }
      }
    }
    this.prompt = null;
  }
  minigameState() {
    if (!this.job) return null;
    const j = this.job;
    return { p: j.p, zc: j.zc, zw: j.zw, hp: j.hole.hp, maxHp: j.hole.maxHp, combo: j.combo, flash: j.flash, flashKind: j.flashKind, water: this.water, cap: this.cap, ready: j.deploy >= 1 };
  }
  progress() {
    let s = 0;
    for (const h of this.holes) s += h.state === 'clogged' ? (1 - h.hp / h.maxHp) * 0.8 : 1;
    return s / this.holes.length;
  }
  objective() { return `疏通 ${this.holes.length} 处堵塞的下水道（红色光柱）`; }
  progressText() { return `已疏通 ${this.cleared}/${this.holes.length}`; }
  targets() {
    const w = this.waterTargets(0.12);
    if (w.length && !this.job) return w;
    return this.holes.filter(h => h.state === 'clogged').map(h => ({ x: h.x, z: h.z, color: '#ff5a5a', kind: 'hole', prio: 1 }));
  }
  gauges() { return [{ label: '水箱', value: this.water, max: this.cap, color: this.water < 4 ? '#ff5252' : '#5b8cff', unit: '次' }]; }
  keys() { return this.job ? [['空格', '加压射流'], ['E', '收管']] : [['E', '放管 / 补水'], ['WASD', '驾驶'], ['V', '视角']]; }
  dispose() { this.endJob(); super.dispose(); }
}

// ============================================================
// 自由驾驶
// ============================================================
class FreeMission extends Mission {
  update() { this.v.toolActive = false; this.snd.setTool(null); }
  objective() { return '自由驾驶：熟悉城市道路与各个作业点'; }
  progressText() { return '按 Esc 返回环卫中心'; }
  keys() { return [['WASD', '驾驶'], ['空格', '刹车'], ['V', '视角'], ['T', '时段天气'], ['R', '复位']]; }
}

export function createMission(game, def) {
  const C = { mow: MowMission, sweep: SweepMission, water: WaterMission, garbage: GarbageMission, sewer: SewerMission, free: FreeMission }[def.type];
  return new C(game, def);
}
