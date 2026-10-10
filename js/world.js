import * as THREE from 'three';
import { Batcher, mat, G, groundPlane, wallPlane, makeRng, V3, clamp } from './utils.js';
import { Tex, signTexture, canvasTexture } from './textures.js';
import * as P from './models.js';
import { rbox, M } from './models.js';

// 5×5 街区布局（行 = Z 方向，列 = X 方向）
export const LAYOUT = [
  ['res', 'com', 'parkA', 'off', 'recycle'],
  ['off', 'parkB', 'com', 'res', 'res'],
  ['com', 'res', 'central', 'off', 'com'],
  ['res', 'off', 'res', 'com', 'res'],
  ['depot', 'res', 'com', 'off', 'res'],
];

const SHOP_NAMES = ['便利店', '咖啡馆', '面包房', '鲜花店', '大药房', '新华书店', '水果店', '小吃店', '五金店',
  '理发店', '洗衣店', '奶茶店', '眼镜店', '超市', '火锅店', '文具店', '烧烤', '面馆', '包子铺', '数码城'];
const SIGN_COLORS = [['#c0392b', '#fff'], ['#1e7d4f', '#fff'], ['#2463a6', '#fff'], ['#f2c12e', '#3a2a00'],
  ['#7d3c98', '#fff'], ['#2c3e50', '#ffd27a'], ['#e67e22', '#fff']];

export const SUN_DIR = new V3(-0.45, 0.8, 0.4).normalize();

export class World {
  constructor(scene) {
    this.scene = scene;
    this.N = 5; this.B = 44; this.R = 12; this.SW = 3.5;
    this.size = this.N * this.B + (this.N + 1) * this.R;
    this.half = this.size / 2;
    this.boxes = []; this.circles = []; this.dynCircles = []; this.parkedCircles = [];
    this.parks = []; this.flowerBeds = []; this.blocks = [];
    this.waterPoints = []; this.fountains = []; this.animated = [];
    this.rng = makeRng(2024);
    this.zones = {};
    this.parking = {};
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

  build(onProgress = () => {}) {
    this.bs = new Batcher();
    this.bg = new Batcher();
    this.buildSky();
    this.buildGround();
    onProgress(0.2);
    this.buildRoads();
    onProgress(0.3);
    for (let r = 0; r < this.N; r++) for (let c = 0; c < this.N; c++) this.buildBlock(r, c, LAYOUT[r][c]);
    onProgress(0.6);
    this.buildTrafficLights();
    this.buildOutskirts();
    const s = this.bs.build({ castShadow: true, receiveShadow: true });
    const g = this.bg.build({ castShadow: false, receiveShadow: true });
    for (const grp of [s, g]) {
      grp.matrixAutoUpdate = false;
      grp.traverse(o => { o.matrixAutoUpdate = false; o.updateMatrix(); });
      this.scene.add(grp);
    }
    onProgress(0.8);
  }

  // ---------------- 天空 ----------------
  buildSky() {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x3f82d9) }, mid: { value: new THREE.Color(0xb3d4f0) },
        bot: { value: new THREE.Color(0xdbe6ee) }, sunDir: { value: SUN_DIR },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 sunDir; varying vec3 vP;
        void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h,0.0,1.0),0.55)) : mix(mid, bot, clamp(-h*5.0,0.0,1.0));
        float s = max(dot(vP, normalize(sunDir)), 0.0);
        c += vec3(1.0,0.92,0.75)*pow(s, 400.0)*3.0 + vec3(1.0,0.85,0.6)*pow(s, 10.0)*0.25;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), m);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
    this.clouds = new THREE.Group();
    const cm = new THREE.SpriteMaterial({ map: Tex.cloud, transparent: true, opacity: 0.9, fog: false, depthWrite: false });
    for (let i = 0; i < 16; i++) {
      const s = new THREE.Sprite(cm);
      const a = this.rng() * Math.PI * 2, d = 250 + this.rng() * 450;
      s.position.set(Math.cos(a) * d, 160 + this.rng() * 120, Math.sin(a) * d);
      const sc = 140 + this.rng() * 160;
      s.scale.set(sc, sc * 0.45, 1);
      this.clouds.add(s);
    }
    this.scene.add(this.clouds);
  }

  // ---------------- 地面 ----------------
  buildGround() {
    const h = this.half;
    this.bg.add(groundPlane(-900, -900, 900, 900, 8), mat(0xc9d6b4, { map: Tex.grass, r: 1 }), 0, -0.04, 0);
    this.asphaltMat = mat(0xffffff, { map: Tex.asphalt, r: 0.92 });
    this.bg.add(groundPlane(-h - 0.02, -h - 0.02, h + 0.02, h + 0.02, 10), this.asphaltMat, 0, 0, 0);
    this.paverMat = mat(0xffffff, { map: Tex.pavers, r: 0.85 });
    this.grassMat = mat(0xffffff, { map: Tex.grass, r: 0.95 });
    this.concreteMat = mat(0xffffff, { map: Tex.concrete, r: 0.9 });
    this.pathMat = mat(0xe8e2d6, { map: Tex.pavers, r: 0.85, po: 1 });
    const W = 6;
    this.slab(-h - W, -h - W, h + W, -h, this.paverMat, 4);
    this.slab(-h - W, h, h + W, h + W, this.paverMat, 4);
    this.slab(-h - W, -h, -h, h, this.paverMat, 4);
    this.slab(h, -h, h + W, h, this.paverMat, 4);
  }

  curb(x0, z0, x1, z1) {
    const hh = 0.15, cm = M.concrete;
    this.bg.add(wallPlane(x1 - x0, hh, 1, 1), cm, (x0 + x1) / 2, hh / 2, z0, 0, Math.PI, 0);
    this.bg.add(wallPlane(x1 - x0, hh, 1, 1), cm, (x0 + x1) / 2, hh / 2, z1, 0, 0, 0);
    this.bg.add(wallPlane(z1 - z0, hh, 1, 1), cm, x0, hh / 2, (z0 + z1) / 2, 0, -Math.PI / 2, 0);
    this.bg.add(wallPlane(z1 - z0, hh, 1, 1), cm, x1, hh / 2, (z0 + z1) / 2, 0, Math.PI / 2, 0);
  }
  slab(x0, z0, x1, z1, topMat, tile) {
    this.curb(x0, z0, x1, z1);
    this.bg.add(groundPlane(x0, z0, x1, z1, tile), topMat, 0, 0.15, 0);
  }

  // ---------------- 道路标线 ----------------
  buildRoads() {
    this.whiteMat = mat(0xeeeee8, { r: 0.7, po: 2 });
    this.yellowMat = mat(0xf0bf2a, { r: 0.7, po: 2 });
    this.manholeMat = mat(0xffffff, { map: Tex.manhole, r: 0.6, m: 0.4, po: 2 });
    for (let i = 0; i <= this.N; i++) for (let j = 0; j < this.N; j++) {
      this.segMarkings(this.segment('h', i, j));
      this.segMarkings(this.segment('v', i, j));
    }
  }
  segMarkings(s) {
    const y = 0.004;
    const rect = (s0, s1, t0, t1, m) => {
      if (s.dir === 'h') this.bg.add(groundPlane(s0, s.c + t0, s1, s.c + t1, 1), m, 0, y, 0);
      else this.bg.add(groundPlane(s.c + t0, s0, s.c + t1, s1, 1), m, 0, y, 0);
    };
    const { a, b } = s;
    for (let t = -5.0; t <= 5.01; t += 1.0) {
      rect(a + 0.6, a + 3.6, t - 0.25, t + 0.25, this.whiteMat);
      rect(b - 3.6, b - 0.6, t - 0.25, t + 0.25, this.whiteMat);
    }
    rect(b - 4.3, b - 3.95, 0.2, 5.6, this.whiteMat);
    rect(a + 3.95, a + 4.3, -5.6, -0.2, this.whiteMat);
    rect(a + 4.4, b - 4.4, 0.06, 0.18, this.yellowMat);
    rect(a + 4.4, b - 4.4, -0.18, -0.06, this.yellowMat);
    for (let p = a + 6; p + 3 < b - 5; p += 7) {
      rect(p, p + 3, 2.94, 3.06, this.whiteMat);
      rect(p, p + 3, -3.06, -2.94, this.whiteMat);
    }
    rect(a + 4.4, b - 4.4, 5.45, 5.6, this.whiteMat);
    rect(a + 4.4, b - 4.4, -5.6, -5.45, this.whiteMat);
    // 装饰井盖 + 雨水篦子
    const disc = new THREE.CircleGeometry(0.42, 20); disc.rotateX(-Math.PI / 2);
    const grate = mat(0x2a2c2f, { r: 0.6, m: 0.5, po: 2 });
    if (this.rng() < 0.45) {
      const t = (this.rng() < 0.5 ? -1 : 1) * 3;
      const along = a + 8 + this.rng() * (b - a - 16);
      const x = s.dir === 'h' ? along : s.c + t, z = s.dir === 'h' ? s.c + t : along;
      this.bg.add(disc, this.manholeMat, x, 0.006, z);
    }
    for (const side of [-1, 1]) {
      const along = (a + b) / 2 + side * 6;
      const t = side * 5.3;
      const x = s.dir === 'h' ? along : s.c + t, z = s.dir === 'h' ? s.c + t : along;
      this.bg.add(G.box, grate, x, 0.003, z, 0, 0, 0, s.dir === 'h' ? 0.9 : 0.45, 0.01, s.dir === 'h' ? 0.45 : 0.9);
    }
  }

  // ---------------- 街区 ----------------
  buildBlock(r, c, type) {
    const rect = this.blockRect(r, c);
    rect.type = type;
    this.blocks.push(rect);
    const rng = makeRng(r * 31 + c * 7 + 5);
    if (type === 'res' || type === 'com' || type === 'off') {
      this.slab(rect.x0, rect.z0, rect.x1, rect.z1, this.paverMat, 4);
      if (type === 'res') this.resBlock(rect, rng);
      if (type === 'com') this.comBlock(rect, rng);
      if (type === 'off') this.offBlock(rect, rng);
      this.sidewalkProps(rect, rng);
    } else if (type.startsWith('park') || type === 'central') {
      this.parkBlock(rect, type, rng);
    } else if (type === 'depot') {
      this.depotBlock(rect, rng);
    } else if (type === 'recycle') {
      this.recycleBlock(rect, rng);
    }
  }

  sides(rect) {
    const { x0, z0, x1, z1 } = rect;
    return [
      { n: 'n', ax: x0, az: z0, dx: 1, dz: 0, nx: 0, nz: -1, len: x1 - x0 },
      { n: 's', ax: x0, az: z1, dx: 1, dz: 0, nx: 0, nz: 1, len: x1 - x0 },
      { n: 'w', ax: x0, az: z0, dx: 0, dz: 1, nx: -1, nz: 0, len: z1 - z0 },
      { n: 'e', ax: x1, az: z0, dx: 0, dz: 1, nx: 1, nz: 0, len: z1 - z0 },
    ];
  }
  sidePt(sd, s, inset) { return { x: sd.ax + sd.dx * s - sd.nx * inset, z: sd.az + sd.dz * s - sd.nz * inset, rot: Math.atan2(sd.nx, sd.nz) }; }

  sidewalkProps(rect, rng, opts = {}) {
    const pitMat = mat(0x3b3229, { r: 1, po: 1 });
    for (const sd of this.sides(rect)) {
      if (opts.skip && opts.skip.includes(sd.n)) continue;
      for (const s of [5.5, 16.5, 27.5, 38.5]) {
        const p = this.sidePt(sd, s, 1.3);
        this.bg.add(G.box, pitMat, p.x, 0.152, p.z, 0, 0, 0, 1.2, 0.01, 1.2);
        P.addTree(this.bs, p.x, 0.15, p.z, 0.85 + rng() * 0.3, rng, 'street');
        this.circles.push({ x: p.x, z: p.z, r: 0.35 });
      }
      const lp = this.sidePt(sd, 22, 0.5);
      P.addLamp(this.bs, lp.x, 0.15, lp.z, lp.rot);
      this.circles.push({ x: lp.x, z: lp.z, r: 0.22 });
      if (rng() < 0.6) {
        const bp = this.sidePt(sd, 19, 2.5);
        P.addBench(this.bs, bp.x, 0.15, bp.z, bp.rot);
        this.circles.push({ x: bp.x, z: bp.z, r: 0.55 });
      }
      if (rng() < 0.5) {
        const bp = this.sidePt(sd, 25.5, 2.6);
        P.addLitterBin(this.bs, bp.x, 0.15, bp.z, bp.rot);
        this.circles.push({ x: bp.x, z: bp.z, r: 0.45 });
      }
      if (rng() < 0.35) {
        const hp = this.sidePt(sd, 35.5, 0.5);
        P.addHydrant(this.bs, hp.x, 0.15, hp.z, hp.rot);
        this.circles.push({ x: hp.x, z: hp.z, r: 0.25 });
      }
    }
  }

  addBuilding(o) {
    const { x0, z0, x1, z1, floors, style, rng } = o;
    const base = o.base ?? 0.15;
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const shopH = o.shops ? 4.2 : 0;
    const wallH = floors * 3.5;
    const top = base + shopH + wallH;
    const isOff = style.kind === 'off';
    const fm = mat(0xffffff, { map: style.tex, r: isOff ? 0.15 : 0.85, m: isOff ? 0.65 : 0, env: isOff ? 1.3 : undefined });
    const b = this.bs;
    const frames = {
      s: { x: cx, z: z1, ry: 0, len: w }, n: { x: cx, z: z0, ry: Math.PI, len: w },
      e: { x: x1, z: cz, ry: Math.PI / 2, len: d }, w: { x: x0, z: cz, ry: -Math.PI / 2, len: d },
    };
    const wy = base + shopH + wallH / 2;
    for (const f of Object.values(frames)) b.add(wallPlane(f.len, wallH, 16, 14), fm, f.x, wy, f.z, 0, f.ry, 0);
    const trim = mat(isOff ? 0x5d6670 : 0xd9d3c7, { r: 0.7, m: isOff ? 0.5 : 0 });
    if (o.shops) {
      const sm = mat(0xffffff, { map: Tex.shops[(rng() * 4) | 0], r: 0.25, m: 0.25 });
      for (const f of Object.values(frames)) b.add(wallPlane(f.len, 4.2, 8, 4.2), sm, f.x, base + 2.1, f.z, 0, f.ry, 0);
      b.add(G.box, trim, cx, base + shopH, cz, 0, 0, 0, w + 0.4, 0.35, d + 0.4);
      for (const fn of (o.shopFaces || [])) {
        const f = frames[fn];
        const n = Math.floor(f.len / 8);
        const off = (f.len - n * 8) / 2;
        b.push(f.x, 0, f.z, 0, f.ry, 0);
        for (let k = 0; k < n; k++) {
          const sx = -f.len / 2 + off + 4 + k * 8;
          const awn = mat(0xffffff, { map: Tex.awnings[(rng() * Tex.awnings.length) | 0], r: 0.8 });
          b.add(G.box, awn, sx, base + 3.25, 0.7, 0.38, 0, 0, 6.6, 0.06, 1.45);
          b.add(G.box, M.iron, sx - 3.2, base + 3.0, 1.2, 0, 0, 0, 0.04, 0.04, 0.04);
          const [bg, fg] = SIGN_COLORS[(rng() * SIGN_COLORS.length) | 0];
          const name = SHOP_NAMES[(rng() * SHOP_NAMES.length) | 0];
          b.add(G.box, M.dark, sx, base + 3.9, 0.06, 0, 0, 0, 5.2, 0.62, 0.1);
          b.add(G.plane, mat(0xffffff, { map: signTexture(name, bg, fg, 512, 96, 'bold 64px'), r: 0.5, e: 0xffffff, ei: 0.15 }), sx, base + 3.9, 0.115, 0, 0, 0, 5.0, 0.56, 1);
        }
        b.pop();
      }
    } else {
      b.add(G.box, trim, cx, base + 0.4, cz, 0, 0, 0, w + 0.15, 0.8, d + 0.15);
    }
    // 阳台
    if (o.balconies) {
      const glassRail = mat(0xcfe0ea, { t: true, op: 0.35, r: 0.05, m: 0.3 });
      for (const fn of ['s', 'n']) {
        const f = frames[fn];
        b.push(f.x, 0, f.z, 0, f.ry, 0);
        const nb = Math.floor(f.len / 4);
        for (let k = 1; k < floors; k++) {
          const yk = base + shopH + k * 3.5;
          for (let n = 0; n < nb; n++) {
            if (rng() > 0.5) continue;
            const bx = -f.len / 2 + 2 + n * 4;
            b.add(G.box, trim, bx, yk, 0.55, 0, 0, 0, 3.0, 0.16, 1.1);
            b.add(G.box, glassRail, bx, yk + 0.55, 1.08, 0, 0, 0, 2.96, 0.9, 0.03);
            b.add(G.box, M.steel, bx, yk + 1.02, 1.08, 0, 0, 0, 3.02, 0.05, 0.06);
            b.add(G.box, M.steel, bx - 1.49, yk + 0.55, 0.55, 0, 0, 0, 0.04, 0.95, 1.1);
            b.add(G.box, M.steel, bx + 1.49, yk + 0.55, 0.55, 0, 0, 0, 0.04, 0.95, 1.1);
          }
        }
        b.pop();
      }
    }
    // 屋顶
    b.add(groundPlane(x0, z0, x1, z1, 4), mat(0xffffff, { map: Tex.roof, r: 0.95 }), 0, top + 0.02, 0);
    const pm = trim;
    b.add(G.box, pm, cx, top + 0.45, z0 + 0.15, 0, 0, 0, w, 0.9, 0.3);
    b.add(G.box, pm, cx, top + 0.45, z1 - 0.15, 0, 0, 0, w, 0.9, 0.3);
    b.add(G.box, pm, x0 + 0.15, top + 0.45, cz, 0, 0, 0, 0.3, 0.9, d - 0.6);
    b.add(G.box, pm, x1 - 0.15, top + 0.45, cz, 0, 0, 0, 0.3, 0.9, d - 0.6);
    this.roofStuff(x0 + 1.5, z0 + 1.5, x1 - 1.5, z1 - 1.5, top, rng, isOff);
    if (!o.noCollide) this.boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, h: top + 1 });
    return top;
  }

  roofStuff(x0, z0, x1, z1, y, rng, isOff) {
    const b = this.bs;
    const ac = mat(0xd5d7d8, { r: 0.6, m: 0.3 });
    const n = 2 + ((rng() * 4) | 0);
    for (let i = 0; i < n; i++) {
      const x = x0 + rng() * (x1 - x0), z = z0 + rng() * (z1 - z0);
      b.add(rbox(1.3, 0.9, 1.0, 0.06), ac, x, y + 0.45, z);
      b.add(G.cyl, M.dark, x, y + 0.91, z, 0, 0, 0, 0.75, 0.04, 0.75);
      b.add(G.box, M.iron, x, y + 0.93, z, 0, rng() * 3, 0, 0.7, 0.02, 0.06);
    }
    if (!isOff && rng() < 0.6) {
      const x = x0 + 2 + rng() * Math.max(0.1, x1 - x0 - 4), z = z0 + 2 + rng() * Math.max(0.1, z1 - z0 - 4);
      for (const sx of [-0.8, 0.8]) for (const sz of [-0.8, 0.8]) b.add(G.box, M.iron, x + sx, y + 1.0, z + sz, 0, 0, 0, 0.12, 2.0, 0.12);
      b.add(G.cyl24, mat(0x8fa3b3, { r: 0.5, m: 0.5 }), x, y + 3.0, z, 0, 0, 0, 2.4, 2.0, 2.4);
      b.add(G.cone, mat(0x5d6d7a, { r: 0.6 }), x, y + 4.3, z, 0, 0, 0, 2.6, 0.6, 2.6);
    }
    if (rng() < 0.7) {
      const x = x0 + 1.5 + rng() * Math.max(0.1, x1 - x0 - 3), z = z0 + 1.5 + rng() * Math.max(0.1, z1 - z0 - 3);
      b.add(G.box, mat(0xb9b5ac, { r: 0.9 }), x, y + 1.4, z, 0, 0, 0, 3, 2.8, 3);
      b.add(G.box, M.dark, x, y + 1.1, z + 1.51, 0, 0, 0, 0.9, 2.0, 0.02);
    }
    if (rng() < 0.5) b.add(G.cyl8, M.steel, x0 + rng() * (x1 - x0), y + 2.5, z0 + rng() * (z1 - z0), 0, 0, 0, 0.08, 5, 0.08);
    if (isOff) {
      b.add(G.box, mat(0x4a525a, { r: 0.5, m: 0.5 }), (x0 + x1) / 2, y + 1.6, (z0 + z1) / 2, 0, 0, 0, (x1 - x0) * 0.4, 3.2, (z1 - z0) * 0.4);
    }
    if (rng() < 0.35) {
      const sp = mat(0x1c2a4a, { r: 0.2, m: 0.7 });
      const x = x0 + 2, z = z0 + 2;
      for (let i = 0; i < 4; i++) b.add(G.box, sp, x + i * 1.8, y + 0.6, z, -0.5, 0, 0, 1.6, 0.05, 1.0);
    }
  }

  pickStyle(rng, kind) {
    const list = Tex.facades.filter(f => f.kind === kind || (kind === 'com' && f.kind === 'res'));
    return list[(rng() * list.length) | 0];
  }

  resBlock(rect, rng) {
    const S = this.SW, x0 = rect.x0 + S, z0 = rect.z0 + S, x1 = rect.x1 - S, z1 = rect.z1 - S;
    if (rng() < 0.55) {
      const st = this.pickStyle(rng, 'res');
      this.addBuilding({ x0, z0, x1, z1: z0 + 12, floors: 5 + ((rng() * 4) | 0), style: st, rng, balconies: true });
      this.addBuilding({ x0, z0: z1 - 12, x1, z1, floors: 5 + ((rng() * 4) | 0), style: this.pickStyle(rng, 'res'), rng, balconies: true });
      const cz = (z0 + z1) / 2;
      for (let i = 0; i < 4; i++) {
        const x = x0 + 5 + i * 9;
        P.addTree(this.bs, x, 0.15, cz + (i % 2 ? 3 : -3), 0.8 + rng() * 0.4, rng);
        this.circles.push({ x, z: cz + (i % 2 ? 3 : -3), r: 0.35 });
      }
      P.addParkedCar(this.bs, x0 + 9.5, 0.15, cz, Math.PI / 2, rng);
      P.addParkedCar(this.bs, x0 + 27.5, 0.15, cz, -Math.PI / 2, rng);
      this.boxes.push({ minX: x0 + 7.3, maxX: x0 + 11.7, minZ: cz - 1, maxZ: cz + 1 });
      this.boxes.push({ minX: x0 + 25.3, maxX: x0 + 29.7, minZ: cz - 1, maxZ: cz + 1 });
    } else {
      const s = 15;
      for (const [bx, bz] of [[x0, z0], [x1 - s, z0], [x0, z1 - s], [x1 - s, z1 - s]]) {
        this.addBuilding({ x0: bx, z0: bz, x1: bx + s, z1: bz + s, floors: 6 + ((rng() * 5) | 0), style: this.pickStyle(rng, 'res'), rng, balconies: true });
      }
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      P.addTree(this.bs, cx, 0.15, cz, 1.2, rng);
      this.circles.push({ x: cx, z: cz, r: 0.4 });
      P.addBench(this.bs, cx + 2.2, 0.15, cz, -Math.PI / 2);
    }
  }

  comBlock(rect, rng) {
    const S = this.SW, x0 = rect.x0 + S, z0 = rect.z0 + S, x1 = rect.x1 - S, z1 = rect.z1 - S;
    const s = 17;
    const defs = [[x0, z0, ['n', 'w']], [x1 - s, z0, ['n', 'e']], [x0, z1 - s, ['s', 'w']], [x1 - s, z1 - s, ['s', 'e']]];
    for (const [bx, bz, faces] of defs) {
      this.addBuilding({ x0: bx, z0: bz, x1: bx + s, z1: bz + s, floors: 2 + ((rng() * 3) | 0), style: this.pickStyle(rng, 'com'), rng, shops: true, shopFaces: faces });
    }
  }

  offBlock(rect, rng) {
    const S = this.SW, x0 = rect.x0 + S + 1, z0 = rect.z0 + S + 1, x1 = rect.x1 - S - 1, z1 = rect.z1 - S - 1;
    const st = this.pickStyle(rng, 'off');
    const podTop = this.addBuilding({ x0, z0, x1, z1, floors: 1, style: this.pickStyle(rng, 'com'), rng, shops: true, shopFaces: ['n', 's', 'e', 'w'] });
    const podBox = this.boxes[this.boxes.length - 1];
    const m = 6;
    podBox.h = 1 + this.addBuilding({ x0: x0 + m, z0: z0 + m, x1: x1 - m, z1: z1 - m, floors: 9 + ((rng() * 8) | 0), style: st, rng, base: podTop + 0.02, noCollide: true });
  }

  // ---------------- 公园 ----------------
  parkBlock(rect, type, rng) {
    const S = this.SW, { x0, z0, x1, z1 } = rect;
    this.curb(x0, z0, x1, z1);
    this.bg.add(groundPlane(x0, z0, x1, z0 + S, 4), this.paverMat, 0, 0.15, 0);
    this.bg.add(groundPlane(x0, z1 - S, x1, z1, 4), this.paverMat, 0, 0.15, 0);
    this.bg.add(groundPlane(x0, z0 + S, x0 + S, z1 - S, 4), this.paverMat, 0, 0.15, 0);
    this.bg.add(groundPlane(x1 - S, z0 + S, x1, z1 - S, 4), this.paverMat, 0, 0.15, 0);
    const gx0 = x0 + S, gz0 = z0 + S, gx1 = x1 - S, gz1 = z1 - S;
    this.bg.add(groundPlane(gx0, gz0, gx1, gz1, 6), this.grassMat, 0, 0.15, 0);
    const edge = mat(0xa8a49b, { r: 0.9 });
    this.bs.add(G.box, edge, (gx0 + gx1) / 2, 0.19, gz0, 0, 0, 0, gx1 - gx0, 0.08, 0.16);
    this.bs.add(G.box, edge, (gx0 + gx1) / 2, 0.19, gz1, 0, 0, 0, gx1 - gx0, 0.08, 0.16);
    this.bs.add(G.box, edge, gx0, 0.19, (gz0 + gz1) / 2, 0, 0, 0, 0.16, 0.08, gz1 - gz0);
    this.bs.add(G.box, edge, gx1, 0.19, (gz0 + gz1) / 2, 0, 0, 0, 0.16, 0.08, gz1 - gz0);
    const park = { x0: gx0, z0: gz0, x1: gx1, z1: gz1, ex: [], name: type };
    this.parks.push(park);
    const cx = rect.cx, cz = rect.cz;
    const tree = (x, z, s = 1, kind = 'round') => {
      P.addTree(this.bs, x, 0.15, z, s, rng, kind);
      this.circles.push({ x, z, r: 0.4 });
      park.ex.push({ t: 'circ', x, z, r: 0.75 });
    };
    const bed = (x, z, r) => {
      P.addFlowerBed(this.bs, x, 0.15, z, r, rng);
      this.flowerBeds.push({ x, z, r });
      park.ex.push({ t: 'circ', x, z, r: r + 0.15 });
    };
    if (type === 'parkA') {
      const inset = 1.6;
      for (let s = 2; s < gx1 - gx0 - 1; s += 7.2) {
        tree(gx0 + s, gz0 + inset, 0.9 + rng() * 0.3, rng() < 0.3 ? 'pine' : 'round');
        tree(gx0 + s + 2, gz1 - inset, 0.9 + rng() * 0.3, rng() < 0.3 ? 'pine' : 'round');
      }
      for (let s = 8; s < gz1 - gz0 - 6; s += 7.5) {
        tree(gx0 + inset, gz0 + s, 0.9 + rng() * 0.3);
        tree(gx1 - inset, gz0 + s + 1, 0.9 + rng() * 0.3, 'pine');
      }
      this.pavilion(cx + 13, cz - 10, park);
      bed(cx + 13, cz + 11, 2.2);
    } else if (type === 'parkB') {
      const ax = gx0, az = gz0, bx = gx1, bz = gz1;
      const len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax);
      const pg = new THREE.PlaneGeometry(len, 2.6); pg.rotateX(-Math.PI / 2);
      this.bg.add(pg, this.pathMat, (ax + bx) / 2, 0.152, (az + bz) / 2, 0, -ang, 0);
      park.ex.push({ t: 'seg', ax, az, bx, bz, w: 1.5 });
      bed(cx - 8, cz + 8, 2.3); bed(cx + 8, cz - 8, 2.3);
      tree(cx - 12, cz - 4, 1.1); tree(cx + 10, cz + 3, 1.0); tree(cx + 2, cz - 12, 1.15, 'pine'); tree(cx - 3, cz + 12, 1.05);
      tree(cx - 15.5, cz + 15.5, 1.0, 'pine'); tree(cx + 15.5, cz - 15.5, 1.0, 'pine');
      for (const t of [0.3, 0.7]) {
        const px = ax + (bx - ax) * t + 1.5, pz = az + (bz - az) * t - 1.5;
        P.addLamp(this.bs, px, 0.15, pz, -Math.PI / 4);
        this.circles.push({ x: px, z: pz, r: 0.22 });
        park.ex.push({ t: 'circ', x: px, z: pz, r: 0.5 });
      }
      const bpx = (ax + bx) / 2 - 1.9, bpz = (az + bz) / 2 + 1.9;
      P.addBench(this.bs, bpx, 0.15, bpz, -Math.PI / 4 + Math.PI);
      this.circles.push({ x: bpx, z: bpz, r: 0.6 });
      park.ex.push({ t: 'circ', x: bpx, z: bpz, r: 1.1 });
    } else {
      // 中央公园：十字步道 + 喷泉广场
      this.bg.add(groundPlane(cx - 1.6, gz0, cx + 1.6, gz1, 4), this.pathMat, 0, 0.152, 0);
      this.bg.add(groundPlane(gx0, cz - 1.6, gx1, cz + 1.6, 4), this.pathMat, 0, 0.153, 0);
      const plaza = new THREE.CircleGeometry(7.5, 48); plaza.rotateX(-Math.PI / 2);
      this.bg.add(plaza, mat(0xd9d2c4, { map: Tex.pavers, r: 0.85, po: 3 }), cx, 0.154, cz);
      park.ex.push({ t: 'rect', x0: cx - 1.75, x1: cx + 1.75, z0: gz0, z1: gz1 });
      park.ex.push({ t: 'rect', x0: gx0, x1: gx1, z0: cz - 1.75, z1: cz + 1.75 });
      park.ex.push({ t: 'circ', x: cx, z: cz, r: 7.7 });
      this.fountain(cx, cz);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        bed(cx + sx * 10.5, cz + sz * 10.5, 2.2);
        tree(cx + sx * 5.5, cz + sz * 14.5, 1.0 + rng() * 0.2);
        tree(cx + sx * 14.5, cz + sz * 5.5, 1.0 + rng() * 0.2, rng() < 0.4 ? 'pine' : 'round');
        tree(cx + sx * 16.2, cz + sz * 16.2, 1.1, 'pine');
        const lx = cx + sx * 5.3, lz = cz + sz * 5.3;
        P.addLamp(this.bs, lx, 0.15, lz, Math.atan2(-sx, -sz));
        this.circles.push({ x: lx, z: lz, r: 0.22 });
      }
      for (let k = 0; k < 8; k++) {
        const a = (k * 90 + (k % 2 ? 62 : 28)) * Math.PI / 180;
        const bx = cx + Math.cos(a) * 6.4, bz = cz + Math.sin(a) * 6.4;
        P.addBench(this.bs, bx, 0.15, bz, Math.atan2(-Math.cos(a), -Math.sin(a)));
        this.circles.push({ x: bx, z: bz, r: 0.55 });
      }
    }
    this.sidewalkProps(rect, rng);
  }

  pavilion(x, z, park) {
    const b = this.bs;
    const red = mat(0xa8322a, { r: 0.6 }), roof = mat(0x3d4a45, { r: 0.7, flat: true });
    b.add(G.box, M.stone, x, 0.3, z, 0, 0, 0, 4.4, 0.3, 4.4);
    for (const sx of [-1.6, 1.6]) for (const sz of [-1.6, 1.6]) b.add(G.cyl8, red, x + sx, 1.85, z + sz, 0, 0, 0, 0.24, 2.8, 0.24);
    b.add(G.box, red, x, 3.2, z, 0, 0, 0, 3.7, 0.25, 3.7);
    b.add(new THREE.ConeGeometry(3.6, 1.8, 4), roof, x, 4.2, z, 0, Math.PI / 4, 0);
    b.add(G.sph8, mat(0xd4a017, { r: 0.4, m: 0.6 }), x, 5.2, z, 0, 0, 0, 0.35);
    b.add(G.box, M.wood, x, 0.85, z + 1.4, 0, 0, 0, 2.6, 0.08, 0.4);
    this.circles.push({ x, z, r: 2.3 });
    park.ex.push({ t: 'circ', x, z, r: 2.6 });
  }

  fountain(x, z) {
    const b = this.bs;
    const prof = [[3.6, 0], [4.0, 0], [4.0, 0.7], [3.7, 0.75], [3.6, 0.2]].map(p => new THREE.Vector2(p[0], p[1]));
    b.add(new THREE.LatheGeometry(prof, 40), M.stone, x, 0.15, z);
    b.add(G.cyl24, M.stone, x, 0.4, z, 0, 0, 0, 7.4, 0.3, 7.4);
    b.add(G.cyl, M.stone, x, 1.2, z, 0, 0, 0, 0.7, 1.6, 0.7);
    const bowl = [[0.3, 0], [1.6, 0.35], [1.7, 0.55], [1.5, 0.5], [0.2, 0.25]].map(p => new THREE.Vector2(p[0], p[1]));
    b.add(new THREE.LatheGeometry(bowl, 32), M.stone, x, 1.9, z);
    b.add(G.cyl, M.stone, x, 2.7, z, 0, 0, 0, 0.35, 1.0, 0.35);
    b.add(G.sph, M.stone, x, 3.25, z, 0, 0, 0, 0.5);
    const water = new THREE.MeshStandardMaterial({ color: 0x5aa9cf, roughness: 0.05, metalness: 0.2, normalMap: Tex.waterNormal, transparent: true, opacity: 0.85 });
    water.normalMap = Tex.waterNormal.clone(); water.normalMap.wrapS = water.normalMap.wrapT = THREE.RepeatWrapping;
    water.normalMap.repeat.set(2, 2);
    const wm = new THREE.Mesh(new THREE.CircleGeometry(3.65, 40), water);
    wm.rotation.x = -Math.PI / 2; wm.position.set(x, 0.62, z);
    this.scene.add(wm);
    const wm2 = new THREE.Mesh(new THREE.CircleGeometry(1.55, 32), water);
    wm2.rotation.x = -Math.PI / 2; wm2.position.set(x, 2.38, z);
    this.scene.add(wm2);
    this.animated.push((t) => { water.normalMap.offset.set(t * 0.03, t * 0.02); });
    this.fountains.push({ x, z, y: 3.5 });
    this.circles.push({ x, z, r: 4.2 });
  }

  // ---------------- 环卫中心 ----------------
  depotBlock(rect, rng) {
    const { x0, z0, x1, z1, cx } = rect;
    const b = this.bs;
    this.slab(x0, z0, x1, z1, this.concreteMat, 8);
    // 围栏（北侧留大门）
    const gateA = -116, gateB = -102;
    this.fence(x0 + 0.5, z0 + 0.5, gateA, z0 + 0.5);
    this.fence(gateB, z0 + 0.5, x1 - 0.5, z0 + 0.5);
    this.fence(x0 + 0.5, z1 - 0.5, x1 - 0.5, z1 - 0.5);
    this.fence(x0 + 0.5, z0 + 0.5, x0 + 0.5, z1 - 0.5);
    this.fence(x1 - 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5);
    // 门卫亭 + 道闸
    const bx = gateA - 2.2, bz = z0 + 2.5;
    b.add(rbox(2.6, 2.6, 2.6, 0.08), mat(0xf2f0ea, { r: 0.6 }), bx, 1.45, bz);
    b.add(G.box, M.glass, bx, 1.9, bz - 1.31, 0, 0, 0, 2.0, 0.9, 0.03);
    b.add(G.box, M.glass, bx + 1.31, 1.9, bz, 0, 0, 0, 0.03, 0.9, 2.0);
    b.add(rbox(3.0, 0.2, 3.0, 0.06), mat(0x1f8a4c, { r: 0.5 }), bx, 2.85, bz);
    b.add(G.box, mat(0xffd21f, { r: 0.5 }), gateA + 0.3, 0.75, z0 + 1.2, 0, 0, 0, 0.4, 1.2, 0.4);
    for (let i = 0; i < 8; i++) b.add(G.box, i % 2 ? M.white : M.red, gateA + 0.3, 2.2 + i * 0.75, z0 + 1.2, 0, 0, 0, 0.12, 0.75, 0.12);
    this.boxes.push({ minX: bx - 1.3, maxX: bx + 1.3, minZ: bz - 1.3, maxZ: bz + 1.3 });
    // 车库
    const gx0 = x0 + 3, gx1 = x1 - 7, gz0 = z1 - 15, gz1 = z1 - 1.5;
    this.garage(gx0, gz0, gx1, gz1);
    const bays = 5, bw = (gx1 - gx0) / bays;
    const types = ['sweeper', 'water', 'mower', 'garbage', 'jetter'];
    const lineMat = mat(0xf2c12e, { r: 0.7, po: 2 });
    for (let i = 0; i <= bays; i++) {
      const lx = gx0 + i * bw;
      this.bg.add(groundPlane(lx - 0.08, gz0 - 9.5, lx + 0.08, gz0 - 0.3, 1), lineMat, 0, 0.152, 0);
    }
    for (let i = 0; i < bays; i++) {
      const px = gx0 + (i + 0.5) * bw;
      this.parking[types[i]] = { x: px, z: gz0 - 5.2, heading: Math.PI };
      this.bg.add(G.plane, mat(0xffffff, { map: signTexture(String(i + 1), 'rgba(0,0,0,0)', '#f2c12e', 128, 128, 'bold 100px'), t: true, op: 0.9, po: 2 }), px, 0.153, gz0 - 1.4, -Math.PI / 2, 0, Math.PI, 1.4, 1.4, 1);
    }
    // 办公楼
    this.addBuilding({ x0: x0 + 1.5, z0: z0 + 3, x1: x0 + 10.5, z1: z0 + 17, floors: 2, style: Tex.facades[3], rng, shops: false });
    b.add(G.plane, mat(0xffffff, { map: signTexture('城市环卫中心', '#1f8a4c', '#ffffff', 1024, 160, 'bold 100px'), e: 0xffffff, ei: 0.2 }), x0 + 10.53, 6.3, z0 + 10, 0, Math.PI / 2, 0, 8, 1.25, 1);
    P.addStandingWorker(this.scene, x0 + 12, 0.15, z0 + 8, Math.PI / 2 + 0.4);
    P.addStandingWorker(this.scene, x0 + 12.8, 0.15, z0 + 9.2, -Math.PI / 2 - 0.6);
    // 旗杆
    b.add(G.cyl8, M.steel, x0 + 12, 4.5, z0 + 3.5, 0, 0, 0, 0.12, 9, 0.12);
    b.add(G.box, M.red, x0 + 12.8, 8.3, z0 + 3.5, 0, 0, 0, 1.5, 1.0, 0.03);
    this.circles.push({ x: x0 + 12, z: z0 + 3.5, r: 0.2 });
    // 供水塔
    const wx = x1 - 4.5, wz = z0 + 6;
    for (const sx of [-1.4, 1.4]) for (const sz of [-1.4, 1.4]) b.add(G.box, M.iron, wx + sx, 3.5, wz + sz, 0, 0, 0, 0.2, 7, 0.2);
    b.add(G.cyl24, mat(0x2a6fb8, { r: 0.35, m: 0.4 }), wx, 8.6, wz, 0, 0, 0, 4, 3.2, 4);
    b.add(G.cone, mat(0x1d5590, { r: 0.4, m: 0.4 }), wx, 10.6, wz, 0, 0, 0, 4.3, 0.9, 4.3);
    b.add(G.plane, mat(0xffffff, { map: signTexture('供水点', '#2a6fb8', '#fff', 512, 160, 'bold 110px') }), wx, 8.6, wz - 2.02, 0, Math.PI, 0, 2.6, 0.8, 1);
    b.between(G.cyl8, M.steel, new V3(wx - 1.4, 1.5, wz - 1.4), new V3(wx - 4, 1.5, wz - 1.4), 0.2);
    b.between(G.cyl8, M.steel, new V3(wx - 4, 0.15, wz - 1.4), new V3(wx - 4, 3.2, wz - 1.4), 0.24);
    b.between(G.cyl8, M.steel, new V3(wx - 4, 3.2, wz - 1.4), new V3(wx - 5.4, 3.0, wz - 1.4), 0.16);
    this.circles.push({ x: wx, z: wz, r: 2.2 }, { x: wx - 4, z: wz - 1.4, r: 0.3 });
    this.waterPoints.push({ x: wx - 6, z: wz - 1.4, name: '环卫中心供水点' });
    // 卸料仓（扫路车）
    const dx = x1 - 3.5, dz = z0 + 15;
    const wallM = mat(0x9c9a94, { r: 0.9 });
    b.add(G.box, wallM, dx + 1.8, 0.9, dz, 0, 0, 0, 0.4, 1.8, 6);
    b.add(G.box, wallM, dx, 0.9, dz - 3, 0, 0, 0, 4, 1.8, 0.4);
    b.add(G.box, wallM, dx, 0.9, dz + 3, 0, 0, 0, 4, 1.8, 0.4);
    b.add(G.sph, M.dirt, dx + 0.6, 0.3, dz, 0, 0, 0, 3.4, 1.2, 4.6);
    this.boxes.push({ minX: dx + 1.6, maxX: dx + 2.0, minZ: dz - 3, maxZ: dz + 3 });
    this.boxes.push({ minX: dx - 2, maxX: dx + 2, minZ: dz - 3.2, maxZ: dz - 2.8 });
    this.boxes.push({ minX: dx - 2, maxX: dx + 2, minZ: dz + 2.8, maxZ: dz + 3.2 });
    this.zones.depotDump = { x: dx - 4.5, z: dz, r: 4, name: '环卫中心卸料仓' };
    // 杂物
    for (let i = 0; i < 6; i++) P.addCone(b, x0 + 13 + i * 1.2, 0.15, z1 - 17.5);
    P.addBarrel(b, x0 + 2.5, 0.15, z1 - 17, 0x2463a6); P.addBarrel(b, x0 + 3.3, 0.15, z1 - 17.4, 0xc0392b);
    P.addBarrel(b, x0 + 2.7, 0.15, z1 - 17.9, 0x2463a6);
    P.addPallet(b, x0 + 5.5, 0.15, z1 - 17.5, 0.2, rng);
    this.circles.push({ x: x0 + 3, z: z1 - 17.4, r: 1.1 }, { x: x0 + 5.5, z: z1 - 17.5, r: 0.8 });
    // 安全生产看板 + 地面标识
    const bbx = x0 + 2.2, bbz = z1 - 22;
    b.add(G.box, M.iron, bbx, 1.6, bbz - 2.2, 0, 0, 0, 0.15, 3.2, 0.15);
    b.add(G.box, M.iron, bbx, 1.6, bbz + 2.2, 0, 0, 0, 0.15, 3.2, 0.15);
    b.add(G.box, mat(0x1f8a4c, { r: 0.5 }), bbx, 2.4, bbz, 0, 0, 0, 0.12, 1.8, 4.8);
    b.add(G.plane, mat(0xffffff, { map: signTexture('安全作业 365 天', '#1f8a4c', '#ffffff', 1024, 360, 'bold 120px'), e: 0xffffff, ei: 0.2 }), bbx + 0.07, 2.4, bbz, 0, Math.PI / 2, 0, 4.6, 1.6, 1);
    this.circles.push({ x: bbx, z: bbz - 2.2, r: 0.3 }, { x: bbx, z: bbz + 2.2, r: 0.3 });
    const slow = mat(0xffffff, { map: signTexture('慢 行', 'rgba(0,0,0,0)', '#f2c12e', 512, 256, 'bold 200px'), t: true, op: 0.9, po: 2 });
    this.bg.add(G.plane, slow, -109, 0.153, z0 + 4.5, -Math.PI / 2, 0, Math.PI, 5, 2.5, 1);
    P.addStandingWorker(this.scene, x0 + 17, 0.15, z1 - 18.5, 0.3);
    P.addStandingWorker(this.scene, x1 - 6.5, 0.15, z0 + 10.5, -2.2);
    this.circles.push({ x: x0 + 17, z: z1 - 18.5, r: 0.35 }, { x: x1 - 6.5, z: z0 + 10.5, r: 0.35 },
      { x: x0 + 12, z: z0 + 8, r: 0.35 }, { x: x0 + 12.8, z: z0 + 9.2, r: 0.35 });
    this.zones.showcase = { x: -110, z: z0 + 11, heading: Math.PI * 0.85 };
    this.zones.depotSpawn = { x: -109, z: z0 + 12, heading: Math.PI };
    this.depotRect = rect;
  }

  garage(x0, z0, x1, z1) {
    const b = this.bs;
    const H = 7.5, w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const wallM = mat(0xe3ddd0, { map: Tex.concrete, r: 0.85 });
    const trim = mat(0x1f8a4c, { r: 0.5 });
    b.add(wallPlane(w, H, 8, 8), wallM, cx, 0.15 + H / 2, z1, 0, 0, 0);
    b.add(wallPlane(d, H, 8, 8), wallM, x0, 0.15 + H / 2, cz, 0, -Math.PI / 2, 0);
    b.add(wallPlane(d, H, 8, 8), wallM, x1, 0.15 + H / 2, cz, 0, Math.PI / 2, 0);
    const bays = 5, bw = w / bays, dw = bw - 1.4;
    for (let i = 0; i <= bays; i++) {
      const px = x0 + i * bw;
      const pw = (i === 0 || i === bays) ? 0.7 : 1.4;
      b.add(G.box, wallM, px + (i === 0 ? 0.35 : i === bays ? -0.35 : 0), 0.15 + H / 2, z0 + 0.3, 0, 0, 0, pw, H, 0.6);
    }
    b.add(G.box, wallM, cx, 0.15 + 5.1 + (H - 5.1) / 2, z0 + 0.3, 0, 0, 0, w, H - 5.1, 0.6);
    b.add(G.box, trim, cx, 0.15 + 5.05, z0 + 0.0, 0, 0, 0, w + 0.1, 0.25, 0.1);
    const interior = mat(0x2a2c2e, { r: 0.9 });
    const door = mat(0xffffff, { map: Tex.corrugated, r: 0.5, m: 0.5 });
    for (let i = 0; i < bays; i++) {
      const px = x0 + (i + 0.5) * bw;
      b.add(G.plane, interior, px, 0.15 + 2.6, z0 + 2.0, 0, 0, 0, dw, 5.0, 1);
      b.add(G.box, interior, px - dw / 2, 0.15 + 2.5, z0 + 1.2, 0, 0, 0, 0.05, 5, 1.8);
      b.add(G.box, interior, px + dw / 2, 0.15 + 2.5, z0 + 1.2, 0, 0, 0, 0.05, 5, 1.8);
      b.add(G.box, door, px, 0.15 + 4.4, z0 + 0.35, 0, 0, 0, dw, 1.3, 0.05);
      b.add(G.box, M.dark, px, 0.15 + 5.0, z0 + 0.45, 0, 0, 0, dw + 0.2, 0.3, 0.4);
      b.add(G.box, mat(0xffd21f, { r: 0.5 }), px - dw / 2 - 0.05, 0.15 + 0.6, z0 - 0.02, 0, 0, 0, 0.12, 1.2, 0.12);
      b.add(G.box, mat(0xffd21f, { r: 0.5 }), px + dw / 2 + 0.05, 0.15 + 0.6, z0 - 0.02, 0, 0, 0, 0.12, 1.2, 0.12);
      b.add(G.box, M.lampGlow, px, 0.15 + 5.4, z0 - 0.2, 0, 0, 0, 0.8, 0.08, 0.3);
    }
    b.add(G.plane, mat(0xffffff, { map: signTexture('城市环卫 · 车辆调度中心', '#1f8a4c', '#ffffff', 1024, 128, 'bold 76px'), e: 0xffffff, ei: 0.25 }), cx, 0.15 + 6.3, z0 - 0.01, 0, Math.PI, 0, 16, 2.0, 1);
    b.add(groundPlane(x0, z0, x1, z1, 4), mat(0xffffff, { map: Tex.roof, r: 0.95 }), 0, 0.15 + H + 0.01, 0);
    b.add(G.box, trim, cx, 0.15 + H + 0.3, z0 + 0.15, 0, 0, 0, w, 0.6, 0.3);
    b.add(G.box, trim, cx, 0.15 + H + 0.3, z1 - 0.15, 0, 0, 0, w, 0.6, 0.3);
    this.roofStuff(x0 + 2, z0 + 2, x1 - 2, z1 - 2, 0.15 + H, makeRng(9), false);
    this.boxes.push({ minX: x0, maxX: x1, minZ: z0 + 0.5, maxZ: z1, h: 9 });
  }

  fence(ax, az, bx, bz) {
    if (!this.fenceMat) {
      const t = canvasTexture(128, 128, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.strokeStyle = 'rgba(70,90,80,1)'; g.lineWidth = 3;
        for (let i = -h; i < w + h; i += 16) {
          g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
          g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke();
        }
      });
      this.fenceMat = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4, color: 0x7d9a8a });
    }
    const len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax);
    const H = 2.2;
    const g = wallPlane(len, H, 1.2, 1.2);
    this.bs.add(g, this.fenceMat, (ax + bx) / 2, 0.15 + H / 2, (az + bz) / 2, 0, -ang, 0);
    const n = Math.max(1, Math.round(len / 3));
    const post = mat(0x2f4f3f, { r: 0.5, m: 0.5 });
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.bs.add(G.cyl8, post, ax + (bx - ax) * t, 0.15 + H / 2 + 0.1, az + (bz - az) * t, 0, 0, 0, 0.09, H + 0.2, 0.09);
    }
    this.bs.add(G.cyl8, post, (ax + bx) / 2, 0.15 + H, (az + bz) / 2, 0, -ang, Math.PI / 2, 0.06, len, 0.06);
    this.boxes.push({ minX: Math.min(ax, bx) - 0.15, maxX: Math.max(ax, bx) + 0.15, minZ: Math.min(az, bz) - 0.15, maxZ: Math.max(az, bz) + 0.15, h: 2.6 });
  }

  // ---------------- 再生资源回收中心 ----------------
  recycleBlock(rect, rng) {
    const { x0, z0, x1, z1, cx } = rect;
    const b = this.bs;
    this.slab(x0, z0, x1, z1, this.concreteMat, 8);
    const gateA = cx - 9, gateB = cx + 9;
    this.fence(x0 + 0.5, z1 - 0.5, gateA, z1 - 0.5);
    this.fence(gateB, z1 - 0.5, x1 - 0.5, z1 - 0.5);
    this.fence(x0 + 0.5, z0 + 0.5, x1 - 0.5, z0 + 0.5);
    this.fence(x0 + 0.5, z0 + 0.5, x0 + 0.5, z1 - 0.5);
    this.fence(x1 - 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5);
    // 大棚
    const hx0 = x0 + 5, hx1 = x1 - 5, hz0 = z0 + 2, hz1 = z0 + 20, H = 10;
    const wall = mat(0xffffff, { map: Tex.corrugated, r: 0.5, m: 0.5 });
    const steel = mat(0x5d6d7a, { r: 0.5, m: 0.6 });
    b.add(wallPlane(hx1 - hx0, H, 4, 4), wall, (hx0 + hx1) / 2, 0.15 + H / 2, hz0, 0, Math.PI, 0);
    b.add(wallPlane(hx1 - hx0, H, 4, 4), wall, (hx0 + hx1) / 2, 0.15 + H / 2, hz0 + 0.3, 0, 0, 0);
    b.add(wallPlane(hz1 - hz0, H, 4, 4), wall, hx0, 0.15 + H / 2, (hz0 + hz1) / 2, 0, -Math.PI / 2, 0);
    b.add(wallPlane(hz1 - hz0, H, 4, 4), wall, hx1, 0.15 + H / 2, (hz0 + hz1) / 2, 0, Math.PI / 2, 0);
    b.add(wallPlane(hz1 - hz0, H, 4, 4), wall, hx0 + 0.3, 0.15 + H / 2, (hz0 + hz1) / 2, 0, Math.PI / 2, 0);
    b.add(wallPlane(hz1 - hz0, H, 4, 4), wall, hx1 - 0.3, 0.15 + H / 2, (hz0 + hz1) / 2, 0, -Math.PI / 2, 0);
    b.add(G.box, steel, (hx0 + hx1) / 2, 0.15 + H + 0.15, (hz0 + hz1) / 2, 0, 0, 0, hx1 - hx0 + 0.8, 0.3, hz1 - hz0 + 0.8);
    for (let i = 0; i <= 4; i++) {
      const px = hx0 + 0.3 + i * (hx1 - hx0 - 0.6) / 4;
      b.add(G.box, steel, px, 0.15 + H / 2, hz1, 0, 0, 0, 0.4, H, 0.4);
    }
    b.add(G.box, steel, (hx0 + hx1) / 2, 0.15 + H - 0.4, hz1, 0, 0, 0, hx1 - hx0, 0.8, 0.4);
    b.add(G.plane, mat(0xffffff, { map: signTexture('再生资源回收中心', '#1f8a4c', '#ffffff', 1024, 128, 'bold 80px'), e: 0xffffff, ei: 0.25 }), (hx0 + hx1) / 2, 0.15 + H - 0.4, hz1 + 0.21, 0, 0, 0, 14, 1.6, 1);
    // 垃圾堆 + 压缩包
    const junk = [0x7a6a55, 0x3d5a80, 0x9c8a6a, 0x55704a, 0x8a5a4a, 0xbdb5a5].map(c => mat(c, { r: 0.9, flat: true }));
    for (let i = 0; i < 30; i++) {
      const x = hx0 + 3 + rng() * (hx1 - hx0 - 6), z = hz0 + 2 + rng() * 8;
      const s = 1 + rng() * 2.4;
      b.add(new THREE.IcosahedronGeometry(1, 0), junk[(rng() * junk.length) | 0], x, 0.15 + s * 0.3, z, rng(), rng(), rng(), s, s * 0.6, s);
    }
    const bale = [0x6d8fb3, 0xc9b38a, 0x8aa36b, 0xb36d5a].map(c => mat(c, { r: 0.9 }));
    for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) for (let h = 0; h < 2; h++) {
      b.add(rbox(1.3, 1.1, 1.3, 0.08), bale[(i + k + h) % 4], hx1 - 2.0 - k * 1.4, 0.15 + 0.55 + h * 1.1, hz0 + 12 + i * 1.5);
    }
    this.boxes.push({ minX: hx0, maxX: hx1, minZ: hz0, maxZ: hz1 - 6, h: 11 });
    this.boxes.push({ minX: hx1 - 3.5, maxX: hx1, minZ: hz0, maxZ: hz1 });
    // 集装箱
    const cont = [0x1f8a4c, 0x2463a6, 0xd35400];
    for (let i = 0; i < 3; i++) {
      const z = hz1 + 3 + i * 3.2;
      b.add(G.box, mat(cont[i], { r: 0.6, m: 0.3 }), x0 + 4, 1.4, z, 0, 0, 0, 5.8, 2.5, 2.4);
      b.add(G.box, M.dark, x0 + 4, 2.68, z, 0, 0, 0, 5.4, 0.05, 2.0);
      this.boxes.push({ minX: x0 + 1.1, maxX: x0 + 6.9, minZ: z - 1.2, maxZ: z + 1.2 });
    }
    // 卸货区
    const uz = hz1 + 8, ux = cx + 2;
    this.bg.add(groundPlane(ux - 5, uz - 4, ux + 5, uz + 4, 2.5), mat(0xffffff, { map: Tex.hatch, t: true, op: 0.9, po: 2 }), 0, 0.153, 0);
    this.zones.recycle = { x: ux, z: uz, r: 5, name: '回收中心卸货区' };
    // 地磅房 + 取水点
    b.add(rbox(3, 2.8, 3, 0.08), mat(0xf2f0ea, { r: 0.6 }), x1 - 4, 1.55, z1 - 5);
    b.add(G.box, M.glass, x1 - 5.51, 1.9, z1 - 5, 0, 0, 0, 0.03, 1.0, 2.2);
    this.boxes.push({ minX: x1 - 5.5, maxX: x1 - 2.5, minZ: z1 - 6.5, maxZ: z1 - 3.5 });
    P.addHydrant(b, x1 - 3, 0.15, z1 - 9, 0, 0x2463a6);
    this.circles.push({ x: x1 - 3, z: z1 - 9, r: 0.3 });
    this.waterPoints.push({ x: x1 - 6, z: z1 - 9, name: '回收中心取水点' });
    P.addStandingWorker(this.scene, ux + 6, 0.15, uz - 3, -Math.PI / 2);
  }

  // ---------------- 红绿灯 ----------------
  buildTrafficLights() {
    for (let i = 1; i < this.N; i++) for (let j = 1; j < this.N; j++) {
      const x = this.rc(i), z = this.rc(j), o = this.R / 2 + 0.6;
      if (LAYOUT[j - 1][i - 1] === 'depot') continue;
      P.addTrafficLight(this.bs, x - o, 0.15, z - o, Math.PI / 2);
      P.addTrafficLight(this.bs, x + o, 0.15, z + o, -Math.PI / 2);
      this.circles.push({ x: x - o, z: z - o, r: 0.2 }, { x: x + o, z: z + o, r: 0.2 });
    }
    // 取水点（消防栓 + 蓝色标牌）
    // 公交站（选在没有任务垃圾桶的路段）
    for (const [r, c, side] of [[2, 0, 'e'], [2, 3, 'w']]) {
      const sd = this.sides(this.blockRect(r, c)).find(s => s.n === side);
      const p = this.sidePt(sd, 33, 2.2);
      P.addBusStop(this.bs, p.x, 0.15, p.z, p.rot);
      for (const o of [-1.3, 1.3]) this.circles.push({ x: p.x + sd.dx * o, z: p.z + sd.dz * o, r: 0.9 });
    }
    // r 为朝向马路的方向角
    const pts = [[-34.5, 1.5, Math.PI / 2], [34.5, -54.5, -Math.PI / 2], [57.5, 34.5, Math.PI], [-54.5, -34.5, 0], [1.5, -133.5, Math.PI], [133.5, 57.5, Math.PI / 2]];
    const sign = mat(0xffffff, { map: signTexture('取水点', '#2463a6', '#ffffff', 256, 128, 'bold 64px') });
    for (const [x, z, r] of pts) {
      P.addHydrant(this.bs, x, 0.15, z, r, 0x2463a6);
      const sx = x + 0.7 * Math.cos(r), sz = z - 0.7 * Math.sin(r);
      this.bs.add(G.cyl8, M.steel, sx, 1.1, sz, 0, 0, 0, 0.06, 2.0, 0.06);
      this.bs.push(sx, 2.0, sz, 0, r, 0);
      this.bs.add(G.plane, sign, 0, 0, 0.04, 0, 0, 0, 0.8, 0.4, 1);
      this.bs.add(G.plane, sign, 0, 0, -0.04, 0, Math.PI, 0, 0.8, 0.4, 1);
      this.bs.pop();
      this.circles.push({ x, z, r: 0.3 });
      this.waterPoints.push({ x: x + Math.sin(r) * 3.5, z: z + Math.cos(r) * 3.5, name: '路边取水点' });
    }
  }

  // ---------------- 城市外围 ----------------
  buildOutskirts() {
    const h = this.half + 6, b = this.bs;
    const wallM = mat(0xc9c4b8, { r: 0.9 }), hedge = M.leaves[2];
    const seg = (x0, z0, x1, z1) => {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = Math.abs(x1 - x0) + 0.5, d = Math.abs(z1 - z0) + 0.5;
      b.add(G.box, wallM, cx, 0.5, cz, 0, 0, 0, w, 1.0, d);
      b.add(G.box, hedge, cx, 1.4, cz, 0, 0, 0, w, 0.9, d);
    };
    seg(-h, -h, h, -h); seg(-h, h, h, h); seg(-h, -h, -h, h); seg(h, -h, h, h);
    this.boxes.push({ minX: -h - 1, maxX: h + 1, minZ: -h - 2, maxZ: -h + 0.3 });
    this.boxes.push({ minX: -h - 1, maxX: h + 1, minZ: h - 0.3, maxZ: h + 2 });
    this.boxes.push({ minX: -h - 2, maxX: -h + 0.3, minZ: -h, maxZ: h });
    this.boxes.push({ minX: h - 0.3, maxX: h + 2, minZ: -h, maxZ: h });
    const rng = makeRng(99);
    for (let i = 0; i < 260; i++) {
      const side = i % 4, t = rng() * 2 - 1, d = h + 4 + rng() * 40;
      const x = side < 2 ? t * (h + 40) : (side === 2 ? -d : d);
      const z = side < 2 ? (side === 0 ? -d : d) : t * (h + 40);
      P.addTree(b, x, 0, z, 1 + rng() * 0.8, rng, rng() < 0.45 ? 'pine' : 'round');
    }
    const hill = mat(0x7d9a6a, { r: 1, flat: true });
    for (let i = 0; i < 26; i++) {
      const a = i / 26 * Math.PI * 2 + rng() * 0.2, d = 420 + rng() * 160;
      b.add(new THREE.IcosahedronGeometry(1, 1), hill, Math.cos(a) * d, -5, Math.sin(a) * d, 0, rng() * 3, 0, 90 + rng() * 80, 30 + rng() * 40, 70 + rng() * 60);
    }
    const sk = mat(0x9fb0bf, { r: 0.9 });
    for (let i = 0; i < 60; i++) {
      const a = rng() * Math.PI * 2, d = 330 + rng() * 80;
      const hh = 20 + rng() * 60;
      b.add(G.box, sk, Math.cos(a) * d, hh / 2, Math.sin(a) * d, 0, a, 0, 14 + rng() * 16, hh, 14 + rng() * 16);
    }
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
    for (const list of [this.circles, this.dynCircles, this.parkedCircles]) {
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

  update(dt, t, camera) {
    this.sky.position.copy(camera.position);
    this.clouds.position.set(camera.position.x * 0.9, 0, camera.position.z * 0.9);
    this.clouds.rotation.y = t * 0.002;
    for (const f of this.animated) f(t);
  }
}
