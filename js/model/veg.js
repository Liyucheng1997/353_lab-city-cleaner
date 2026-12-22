// 植被：递归分枝树木（双 LOD、叶片卡片、风摆、透光）、绿篱、花坛、草坪
import * as THREE from 'three';
import { makeRng, G, V3, Batcher } from '../utils.js';
import { patchMaterial } from '../gfx/core.js';
import { pmat } from '../gfx/texgen.js';
import { tube, make, v, mod, surface, rbox, lerp, lathe } from './geo.js';

// ---------------- 叶片贴图 ----------------
function leafTexture(draw, base) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  draw(g, S);
  const img = g.getImageData(0, 0, S, S), d = img.data, out = new Uint8Array(S * S * 4);
  // 透明处填入平均叶色，避免 mipmap 黑边
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, o = ((S - 1 - y) * S + x) * 4, a = d[i + 3];
    for (let k = 0; k < 3; k++) out[o + k] = a > 24 ? d[i + k] : base[k];
    out[o + 3] = a;
  }
  const t = new THREE.DataTexture(out, S, S);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
function leaf(g, x, y, a, l, w, col, vein, shape = 'oval') {
  g.save(); g.translate(x, y); g.rotate(a);
  g.fillStyle = col; g.beginPath();
  if (shape === 'fan') { g.moveTo(0, 0); g.quadraticCurveTo(l * 0.3, -w * 0.3, l * 0.8, -w); g.quadraticCurveTo(l * 1.12, -w * 0.45, l * 0.94, 0); g.quadraticCurveTo(l * 1.12, w * 0.45, l * 0.8, w); g.quadraticCurveTo(l * 0.3, w * 0.3, 0, 0); }
  else if (shape === 'lobed') {
    g.moveTo(0, 0);
    for (const [px, py] of [[0.12, -0.55], [0.3, -0.42], [0.42, -1], [0.62, -0.5], [1, 0], [0.62, 0.5], [0.42, 1], [0.3, 0.42], [0.12, 0.55]]) g.lineTo(l * px, w * py);
  } else { g.moveTo(0, 0); g.bezierCurveTo(l * 0.25, -w, l * 0.7, -w * 0.8, l, 0); g.bezierCurveTo(l * 0.7, w * 0.8, l * 0.25, w, 0, 0); }
  g.closePath(); g.fill();
  g.strokeStyle = vein; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, 0); g.lineTo(l * 0.92, 0); g.stroke();
  g.fillStyle = 'rgba(255,255,220,0.12)'; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * 0.25, -w, l * 0.7, -w * 0.8, l, 0); g.closePath(); g.fill();
  g.restore();
}
const hsl = (h, s, l) => `hsl(${h},${s}%,${l}%)`;
function sprig(seed, shape, hue, sat, lit, n = 34, L = 92, W = 26) {
  return (g, S) => {
    const r = makeRng(seed);
    g.strokeStyle = '#5b4a33'; g.lineCap = 'round';
    const tips = [];
    const br = (x, y, a, l, w, lv) => {
      const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l;
      g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + x2) / 2 + (r() - 0.5) * 20, (y + y2) / 2, x2, y2); g.stroke();
      for (let k = 0; k < 5; k++) tips.push([lerp(x, x2, 0.25 + k * 0.17), lerp(y, y2, 0.25 + k * 0.17), a]);
      if (lv < 2) for (const s of [-1, 1, 0]) br(lerp(x, x2, 0.55 + r() * 0.4), lerp(y, y2, 0.55 + r() * 0.4), a + s * (0.55 + r() * 0.35), l * 0.62, w * 0.6, lv + 1);
    };
    br(S / 2, S - 4, -Math.PI / 2, S * 0.4, 7, 0);
    for (let i = 0; i < n * 2.4; i++) {
      const t = tips[(r() * tips.length) | 0], a = t[2] + (r() - 0.5) * 2.6;
      const k = r(), l = L * (0.7 + r() * 0.5), w = W * (0.8 + r() * 0.5);
      const ex = t[0] + Math.cos(a) * l, ey = t[1] + Math.sin(a) * l;
      if (ex < 6 || ex > S - 6 || ey < 6 || ey > S - 6) continue;
      leaf(g, t[0], t[1], a, l, w, hsl(hue + (k - 0.5) * 20, sat + (r() - 0.5) * 12, lit * (0.72 + k * 0.6)), hsl(hue, sat * 0.7, lit * 1.45), shape);
    }
  };
}
const drawNeedle = (g, S) => {
  const r = makeRng(41);
  const st = (x, y, a, l, w) => {
    const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l;
    g.strokeStyle = '#4b3a28'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
    for (let i = 0; i < l * 0.9; i++) for (const s of [-1, 1]) {
      const t = i / (l * 0.9), na = a + s * (0.6 + r() * 0.35), nl = (34 + r() * 16) * (1 - t * 0.45);
      g.strokeStyle = hsl(118 + r() * 24, 30 + r() * 14, 15 + r() * 20); g.lineWidth = 2.6;
      const bx = lerp(x, x2, t), by = lerp(y, y2, t); g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + Math.cos(na) * nl, by + Math.sin(na) * nl); g.stroke();
    }
  };
  st(S / 2, S - 6, -Math.PI / 2, S * 0.86, 8);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) st(S / 2, S * (0.86 - i * 0.15), -Math.PI / 2 + s * 0.95, S * (0.36 - i * 0.045), 5);
};
const drawBlossom = (g, S) => {
  const r = makeRng(23);
  sprig(23, 'oval', 95, 30, 30, 5, 60, 16)(g, S);
  for (let i = 0; i < 120; i++) {
    const x = S / 2 + (r() - 0.5) * S * 0.84, y = S * 0.44 + (r() - 0.5) * S * 0.78, R = 15 + r() * 12;
    if (Math.hypot(x - S / 2, (y - S * 0.44) * 1.05) > S * 0.42) continue;
    const l = 80 + r() * 14, a0 = r() * 6;
    for (let k = 0; k < 5; k++) { const a = a0 + k * 1.2566; g.fillStyle = hsl(342 + r() * 8, 72, l); g.beginPath(); g.ellipse(x + Math.cos(a) * R * 0.55, y + Math.sin(a) * R * 0.55, R * 0.55, R * 0.4, a, 0, 7); g.fill(); }
    g.fillStyle = hsl(338, 60, 60); g.beginPath(); g.arc(x, y, R * 0.22, 0, 7); g.fill();
  }
};

const LEAFTEX = {};
const leafMats = new Map();
export const windPatch = (flutter) => (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    #ifdef USE_INSTANCING
      vec3 wip = instanceMatrix[ 3 ].xyz;
    #else
      vec3 wip = modelMatrix[ 3 ].xyz;
    #endif
    float wh = max( position.y - 0.6, 0.0 );
    float gust = 0.65 + 0.35 * sin( uTime * 0.35 + wip.x * 0.021 + wip.z * 0.017 );
    transformed.x += sin( uTime * 1.15 + wip.x * 0.31 + wip.z * 0.2 ) * 0.0035 * wh * wh * gust;
    transformed.z += cos( uTime * 0.93 + wip.x * 0.17 + wip.z * 0.33 ) * 0.0028 * wh * wh * gust;
    ${flutter ? `float fp = position.x * 3.1 + position.z * 3.7 + position.y * 2.3 + wip.x;
    transformed += vec3( sin( uTime * 3.1 + fp ), sin( uTime * 2.6 + fp * 1.3 ) * 0.7, cos( uTime * 2.9 + fp ) ) * ${flutter} * gust;` : ''}
  }`);
};
function leafMat(kind) {
  if (leafMats.has(kind)) return leafMats.get(kind);
  const m = new THREE.MeshStandardMaterial({ map: LEAFTEX[kind], alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: kind === 'blossom' ? 0.8 : 0.62, envMapIntensity: 0.75 });
  m.alphaToCoverage = true; m.defines.LEAF = 1;
  patchMaterial(m, 'leaf' + kind, windPatch('0.022'));
  leafMats.set(kind, m);
  return m;
}
let barkM = null, bark2 = null;
export function initVeg() {
  LEAFTEX.broad = leafTexture(sprig(3, 'oval', 96, 42, 27, 38, 84, 25), [62, 92, 38]);
  LEAFTEX.plane = leafTexture(sprig(7, 'lobed', 88, 44, 32, 30, 96, 50), [84, 112, 48]);
  LEAFTEX.ginkgo = leafTexture(sprig(11, 'fan', 48, 82, 50, 36, 66, 36), [214, 170, 48]);
  LEAFTEX.needle = leafTexture(drawNeedle, [38, 58, 34]);
  LEAFTEX.blossom = leafTexture(drawBlossom, [238, 190, 205]);
  barkM = patchMaterial(pmat('bark', { world: false }), 'bark', windPatch(''));
  bark2 = patchMaterial(pmat('bark', { world: false, color: 0xd9d2c0 }), 'bark', windPatch(''));
}

// ---------------- 树木生成 ----------------
class Cards {
  constructor() { this.P = []; this.N = []; this.U = []; this.C = []; this.I = []; }
  add(p, up, face, s, ctr, R, shade, w = 1) {
    const x = new V3().crossVectors(up, face).normalize(), n = new V3().crossVectors(x, up).normalize();
    const k0 = this.P.length / 3;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) {
      const t = j / 2, q = p.clone().addScaledVector(up, s * t).addScaledVector(x, (i - 0.5) * s * w).addScaledVector(n, -s * 0.22 * t * t);
      this.P.push(q.x, q.y, q.z);
      const nn = q.clone().sub(ctr).normalize().multiplyScalar(0.85).addScaledVector(n, 0.25); nn.y += 0.18; nn.normalize();
      this.N.push(nn.x, nn.y, nn.z); this.U.push(i, t);
      const d = Math.min(1, q.distanceTo(ctr) / R), a = shade * lerp(0.56, 1.05, d * d) * lerp(0.82, 1.06, Math.min(1, Math.max(0, (q.y - ctr.y) / R * 0.5 + 0.5)));
      this.C.push(a, a, a);
    }
    this.I.push(k0, k0 + 1, k0 + 2, k0 + 1, k0 + 3, k0 + 2, k0 + 2, k0 + 3, k0 + 4, k0 + 3, k0 + 5, k0 + 4);
  }
  geo() { const g = make(this.P, this.N, this.U, this.I); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); return g; }
}

function growTree(o) {
  const r = makeRng(o.seed), hiB = new Batcher(), loB = new Batcher(), hi = new Cards(), lo = new Cards();
  const ctr = v(0, o.th + o.crown * 0.55, 0), R = o.spread;
  let nCard = 0;
  const leafAt = (p, out, sMul = 1) => {
    const up = out.clone().add(v((r() - 0.5) * 1.3, (r() - 0.35) * 1.1, (r() - 0.5) * 1.3)).normalize();
    const face = p.clone().sub(ctr).normalize().add(v((r() - 0.5) * 1.2, r() * 0.9, (r() - 0.5) * 1.2)).normalize();
    const s = o.card * (0.75 + r() * 0.5) * sMul, sh = 0.86 + r() * 0.28;
    hi.add(p, up, face, s, ctr, R, sh);
    if (nCard++ % 3 === 0) lo.add(p, up, face, s * 1.65, ctr, R, sh * 0.97);
  };
  const branch = (p0, dir, len, rad, lv) => {
    const pts = [p0.clone()], d = dir.clone(); let p = p0.clone();
    const n = lv === 0 ? 5 : 4;
    for (let i = 0; i < n; i++) {
      d.add(v((r() - 0.5) * o.wob, (lv ? o.up : 0.1) * 0.25 + (r() - 0.5) * o.wob * 0.5, (r() - 0.5) * o.wob)).normalize();
      p = p.clone().addScaledVector(d, len / n); pts.push(p);
    }
    const flare = lv === 0;
    const R1 = (t) => rad * (1 - t * (lv === 0 ? 0.42 : 0.72)) * (flare ? 1 + 0.75 * Math.exp(-t * 16) : 1);
    hiB.add(tube(pts, R1, { radial: [10, 7, 5, 4][lv], seg: [10, 6, 4, 3][lv], caps: false }), barkM);
    if (lv < 2) loB.add(tube(pts, R1, { radial: [6, 4][lv], seg: [4, 2][lv], caps: false }), barkM);
    const at = (t) => { const f = t * (pts.length - 1), i = Math.min(pts.length - 2, f | 0); return pts[i].clone().lerp(pts[i + 1], f - i); };
    if (lv >= o.lv - 1) {
      const k = Math.round(o.cards * (0.8 + r() * 0.4));
      for (let i = 0; i < k; i++) leafAt(at(0.25 + 0.75 * (i + r()) / k), d);
      leafAt(p, d);
    } else {
      const kids = o.kids[lv], off = r() * 6.28;
      for (let i = 0; i < kids; i++) {
        const t = lv === 0 ? lerp(o.first, 1, i / Math.max(1, kids - 1)) : lerp(0.32, 1, (i + 0.4) / kids);
        const a = off + i * 2.399963, pitch = lerp(o.angle[0], o.angle[1], lv === 0 ? i / kids : r());
        const base = lv === 0 ? v(0, 1, 0) : d.clone();
        const side = v(Math.cos(a), 0, Math.sin(a)); side.addScaledVector(base, -side.dot(base)).normalize();
        const nd = side.multiplyScalar(Math.sin(pitch)).addScaledVector(base, Math.cos(pitch));
        if (lv) nd.y += o.up * 0.35; nd.normalize();
        const ll = len * o.ratio[lv] * (0.8 + r() * 0.4) * (lv === 0 && o.taperTop ? lerp(1, o.taperTop, i / kids) : 1);
        branch(at(t), nd, ll, rad * (lv === 0 ? 0.46 : 0.55) * (1 - t * 0.3), lv + 1);
      }
    }
  };
  branch(v(0, -0.15, 0), v((r() - 0.5) * 0.06, 1, (r() - 0.5) * 0.06), o.th + o.crown * 0.35, o.tr, 0);
  return { hiBark: hiB.toGeometry(), loBark: loB.toGeometry(), hiLeaf: hi.geo(), loLeaf: lo.geo() };
}
function growPine(seed, H) {
  const r = makeRng(seed), hiB = new Batcher(), loB = new Batcher(), hi = new Cards(), lo = new Cards();
  const tr = (t) => 0.17 * (1 - t * 0.9) * (1 + 0.7 * Math.exp(-t * 20));
  const pts = [0, 0.25, 0.5, 0.75, 1].map(t => v(Math.sin(t * 3 + seed) * 0.08, -0.1 + t * H, Math.cos(t * 2.4) * 0.06));
  hiB.add(tube(pts, tr, { radial: 9, seg: 10, caps: false }), barkM); loB.add(tube(pts, tr, { radial: 5, seg: 3, caps: false }), barkM);
  const tiers = 23; let n = 0;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y = lerp(H * 0.16, H * 0.97, t), len = lerp(H * 0.29, H * 0.05, Math.pow(t, 0.8)), k = Math.round(lerp(9, 4, t)), a0 = r() * 6;
    const ctr = v(0, y - len * 0.6, 0);
    for (let j = 0; j < k; j++) {
      const a = a0 + j / k * 6.283 + (r() - 0.5) * 0.4, l = len * (0.8 + r() * 0.35), d = v(Math.cos(a), -0.32 + t * 0.5 + (r() - 0.5) * 0.18, Math.sin(a)).normalize();
      if (t < 0.8) hiB.between(G.cyl8, barkM, v(0, y, 0), v(0, y, 0).addScaledVector(d, l * 0.8), 0.035);
      const steps = Math.max(1, Math.round(l / 0.42));
      for (let q = 0; q < steps; q++) {
        const p = v(0, y, 0).addScaledVector(d, l * (q + 0.15) / steps * 0.85);
        const up = d.clone().add(v((r() - 0.5) * 0.7, (r() - 0.6) * 0.25, (r() - 0.5) * 0.7)).normalize(), s = Math.max(0.5, l * 0.56), sh = 0.8 + r() * 0.35;
        hi.add(p, up, v((r() - 0.5) * 0.6, 1, (r() - 0.5) * 0.6).normalize(), s, ctr, len * 1.3, sh, 0.95);
        hi.add(p, up, v(-d.z, 0.35, d.x).normalize(), s * 0.8, ctr, len * 1.3, sh * 0.9, 0.7);
        if (n++ % 2 === 0) lo.add(p, up, v(0, 1, 0), s * 1.45, ctr, len * 1.3, sh, 1.1);
      }
    }
  }
  return { hiBark: hiB.toGeometry(), loBark: loB.toGeometry(), hiLeaf: hi.geo(), loLeaf: lo.geo() };
}
function growShrub(seed, card) {
  const r = makeRng(seed), hi = new Cards(), lo = new Cards(), hiB = new Batcher();
  for (let i = 0; i < 110; i++) {
    const a = i * 2.4, y = 1 - (i + 0.5) / 110 * 1.15, rr = Math.sqrt(Math.max(0, 1 - y * y)), n = v(Math.cos(a) * rr, Math.max(y, -0.1), Math.sin(a) * rr);
    const p = v(n.x * 0.42, 0.42 + n.y * 0.34, n.z * 0.42), up = n.clone().add(v((r() - 0.5) * 1.2, r() * 0.8, (r() - 0.5) * 1.2)).normalize();
    hi.add(p, up, n, card * (0.8 + r() * 0.5), v(0, 0.3, 0), 0.85, 0.85 + r() * 0.3); if (i % 3 === 0) lo.add(p, up, n, card * 1.7, v(0, 0.3, 0), 0.85, 0.95);
  }
  for (let i = 0; i < 5; i++) hiB.between(G.cyl8, barkM, v(0, -0.02, 0), v(Math.cos(i * 1.3) * 0.2, 0.35, Math.sin(i * 1.3) * 0.2), 0.035);
  const bk = hiB.toGeometry();
  return { hiBark: bk, loBark: bk, hiLeaf: hi.geo(), loLeaf: lo.geo() };
}

const SPECIES = {
  street: { leaf: 'plane', bark: 1, vars: [101, 102, 103].map(seed => () => growTree({ seed, th: 3.0, tr: 0.15, crown: 3.2, spread: 2.5, card: 0.92, cards: 8, lv: 3, kids: [10, 5], angle: [1.25, 0.3], ratio: [0.44, 0.5], first: 0.5, wob: 0.24, up: 0.42 })) },
  round: { leaf: 'broad', vars: [201, 202, 203].map(seed => () => growTree({ seed, th: 2.2, tr: 0.19, crown: 3.4, spread: 2.8, card: 0.96, cards: 8, lv: 3, kids: [11, 5], angle: [1.35, 0.25], ratio: [0.56, 0.5], first: 0.4, wob: 0.3, up: 0.36 })) },
  ginkgo: { leaf: 'ginkgo', vars: [301].map(seed => () => growTree({ seed, th: 2.3, tr: 0.15, crown: 4.2, spread: 2.2, card: 0.8, cards: 7, lv: 3, kids: [13, 5], angle: [1.05, 0.4], ratio: [0.42, 0.5], first: 0.36, wob: 0.2, up: 0.6, taperTop: 0.55 })) },
  cherry: { leaf: 'blossom', vars: [401, 402].map(seed => () => growTree({ seed, th: 1.7, tr: 0.16, crown: 2.6, spread: 2.7, card: 0.86, cards: 7, lv: 3, kids: [9, 5], angle: [1.25, 0.45], ratio: [0.78, 0.5], first: 0.5, wob: 0.38, up: 0.2 })) },
  pine: { leaf: 'needle', vars: [() => growPine(1, 5.4), () => growPine(2, 6.2)] },
  shrub: { leaf: 'broad', vars: [() => growShrub(5, 0.42)] },
  shrubPink: { leaf: 'blossom', vars: [() => growShrub(6, 0.42)] },
};

/** 按网格分区实例化的“森林”，自动切换高低 LOD */
export class Forest {
  constructor(cell = 56) { this.cell = cell; this.items = []; this.cells = []; }
  add(kind, x, y, z, s, rng, { sy = 1, tint = null, far = false } = {}) {
    const sp = SPECIES[kind], vi = (rng() * sp.vars.length) | 0, m = new THREE.Matrix4();
    m.compose(new V3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), rng() * 6.283), new V3(s, s * sy, s));
    const k = 0.88 + rng() * 0.22, c = tint ? new THREE.Color(tint) : new THREE.Color(k * (0.94 + rng() * 0.14), k, k * (0.9 + rng() * 0.14));
    this.items.push({ kind, vi, m, c, x, z, far });
  }
  build(parent) {
    const map = new Map();
    for (const it of this.items) {
      const cs = it.far ? this.cell * 2.5 : this.cell, key = `${it.far}|${Math.floor(it.x / cs)}|${Math.floor(it.z / cs)}`;
      if (!map.has(key)) map.set(key, { far: it.far, list: [], cx: 0, cz: 0 });
      map.get(key).list.push(it);
    }
    for (const c of map.values()) {
      for (const it of c.list) { c.cx += it.x / c.list.length; c.cz += it.z / c.list.length; }
      const groups = new Map();
      for (const it of c.list) { const k = it.kind + it.vi; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
      c.hi = new THREE.Group(); c.lo = new THREE.Group();
      for (const list of groups.values()) {
        const sp = SPECIES[list[0].kind]; let g = sp.vars[list[0].vi];
        if (typeof g === 'function') g = sp.vars[list[0].vi] = g();
        const mk = (geo, mt, dst, col) => {
          const im = new THREE.InstancedMesh(geo, mt, list.length);
          list.forEach((it, i) => { im.setMatrixAt(i, it.m); if (col) im.setColorAt(i, it.c); });
          im.computeBoundingSphere(); im.castShadow = !c.far; im.receiveShadow = true; dst.add(im);
        };
        const bk = sp.bark ? bark2 : barkM;
        if (!c.far) { mk(g.hiBark, bk, c.hi, false); mk(g.hiLeaf, leafMat(sp.leaf), c.hi, true); }
        mk(g.loBark, bk, c.lo, false); mk(g.loLeaf, leafMat(sp.leaf), c.lo, true);
      }
      c.lo.visible = c.far; c.hi.visible = !c.far;
      parent.add(c.hi, c.lo); this.cells.push(c);
    }
    this.items = [];
  }
  update(cam, dist) {
    for (const c of this.cells) {
      if (c.far) continue;
      const d = Math.hypot(c.cx - cam.x, c.cz - cam.z, cam.y * 0.8), hi = c.hi.visible ? d < dist + 8 : d < dist;
      c.hi.visible = hi; c.lo.visible = !hi;
    }
  }
}

// ---------------- 绿篱 / 花坛 ----------------
let hedgeCard = null;
export function addHedge(b, x, y, z, w, h, d, lite = false) {
  const m = pmat('hedge', { n: 1.3 });
  b.add(rbox(w, h, d, Math.min(0.12, h * 0.25), 2), m, x, y + h / 2, z);
  if (!hedgeCard) {
    const r = makeRng(8), c = new Cards();
    for (let i = 0; i < 40; i++) { const px = (r() - 0.5) * 0.98, pz = (r() - 0.5) * 0.98; c.add(v(px, -0.05, pz), v((r() - 0.5) * 1.4, 1, (r() - 0.5) * 1.4).normalize(), v(r() - 0.5, 0.4, r() - 0.5).normalize(), 0.17 + r() * 0.09, v(px, -1, pz), 0.9, 0.9 + r() * 0.3); }
    hedgeCard = c.geo();
  }
  const lm = leafMat('broad'), u = lite ? 2 : 1, nx = Math.max(1, Math.round(w / u)), nz = Math.max(1, Math.round(d / u));
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) b.add(hedgeCard, lm, x - w / 2 + (i + 0.5) * w / nx, y + h, z - d / 2 + (k + 0.5) * d / nz, 0, ((i + k) % 4) * Math.PI / 2, 0, w / nx, 1, d / nz);
  if (lite) return;
  if (w > d) for (let i = 0; i < nx; i++) for (const s of [-1, 1]) b.add(hedgeCard, lm, x - w / 2 + (i + 0.5) * w / nx, y + h / 2, z + s * d / 2, s * Math.PI / 2, 0, 0, w / nx, 1, h);
  else for (let k = 0; k < nz; k++) for (const s of [-1, 1]) b.add(hedgeCard, lm, x + s * w / 2, y + h / 2, z - d / 2 + (k + 0.5) * d / nz, 0, 0, -s * Math.PI / 2, h, 1, d / nz);
}

const petalMat = () => petalMat.m || (petalMat.m = (() => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 }); patchMaterial(m, 'petal', (sh) => { windPatch('0.006')(sh);
  sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', 'vColor = color;\n#ifdef USE_INSTANCING_COLOR\n if ( min( color.r, min( color.g, color.b ) ) > 0.9 ) vColor *= instanceColor;\n#endif'); }); return m; })());
function flowerGeo(kind) {
  return mod('flower' + kind, () => {
    const b = new Batcher(), m = null, wht = new THREE.Color(1, 1, 1), grn = new THREE.Color(0.1, 0.2, 0.04), yel = new THREE.Color(1.0, 0.55, 0.05);
    const col = (g, c) => { const a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    b.add(col(tube([v(0, 0, 0), v(0.012, 0.16, 0), v(0, 0.3, 0.01)], 0.006, { radial: 4, seg: 3, caps: false }), grn), m);
    const lf = col(surface((s, t) => [(s - 0.5) * 0.05 * Math.sin(t * 3.0 + 0.1), t * 0.2, t * t * 0.1 + Math.abs(s - 0.5) * 0.02], 2, 4), grn);
    for (let i = 0; i < 4; i++) b.add(lf, m, 0, 0.01, 0, 0, i * 1.7, 0, 1);
    if (kind === 'tulip') {
      const pt = col(surface((s, t) => { const w = Math.sin(Math.min(1, t * 1.02) * 2.75 + 0.3) * 0.033; return [(s - 0.5) * 2 * w, t * 0.085, 0.034 * Math.sin(t * 2.2 + 0.35) - Math.pow(s - 0.5, 2) * 0.03]; }, 3, 5), wht);
      for (let i = 0; i < 6; i++) b.add(pt, m, 0, 0.295, 0, 0, i * 1.047, 0, i % 2 ? 1 : 0.92);
    } else {
      const pt = col(surface((s, t) => [(s - 0.5) * 0.042 * Math.sin(t * 2.6 + 0.35), 0.012 * Math.sin(t * 3) - t * 0.006, 0.012 + t * 0.062], 2, 3), wht);
      for (let i = 0; i < 9; i++) b.add(pt, m, 0, 0.3, 0, 0, i * 0.698, 0, 1);
      const cg = new THREE.SphereGeometry(0.017, 8, 5); b.add(col(cg, yel), m, 0, 0.303, 0, 0, 0, 0, 1, 0.6, 1);
    }
    return b.toGeometry();
  });
}
const FLOWER = [0xe23b3b, 0xffc21a, 0xff6fae, 0x9a55d6, 0xffffff, 0xff7a1f].map(c => new THREE.Color(c));
export function addFlowerBed(b, x, y, z, r, rng) {
  b.add(mod('bedrim' + r, () => lathe([[r - 0.14, 0], [r - 0.14, 0.2], [r - 0.1, 0.24], [r + 0.08, 0.24], [r + 0.13, 0.19], [r + 0.13, 0]], 48)), pmat('granite'), x, y, z);
  b.add(mod('bedsoil' + r, () => surface((s, t) => { const a = s * 6.28318, q = t * (r - 0.12); return [Math.cos(a) * q, 0.12 + 0.12 * (1 - t * t), -Math.sin(a) * q]; }, 32, 6, { flip: true, v0: 0.01 })), pmat('dirt'), x, y, z);
  const n = Math.round(r * r * 34), rings = 3, scheme = (rng() * 6) | 0;
  for (let i = 0; i < n; i++) {
    const a = i * 2.399963, d = Math.sqrt((i + 0.5) / n), q = d * (r - 0.24);
    const ring = Math.min(rings - 1, (d * d * rings) | 0), c = FLOWER[(scheme + ring * 2) % 6];
    b.add(flowerGeo(ring % 2 ? 'daisy' : 'tulip'), petalMat(), x + Math.cos(a) * q + (rng() - 0.5) * 0.08, y + 0.12 + 0.12 * (1 - d * d), z + Math.sin(a) * q + (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.3, rng() * 6, (rng() - 0.5) * 0.3, 1.0 + rng() * 0.4, undefined, undefined, c);
  }
}

// ---------------- 草坪草叶 ----------------
/** 一簇草：blades 片叶子，h 高度。颜色属性存放 (根→尖) 渐变 */
export function tuftGeo(blades, h, spread, seed = 5, segs = 2) {
  const r = makeRng(seed), P = [], N = [], C = [], I = [];
  for (let i = 0; i < blades; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * spread, bx = Math.cos(a) * d, bz = Math.sin(a) * d, f = r() * 6.283, w = 0.011 + r() * 0.009, hh = h * (0.65 + r() * 0.5), lx = Math.cos(f + 1.57) * hh * (0.15 + r() * 0.4), lz = Math.sin(f + 1.57) * hh * (0.15 + r() * 0.4);
    const k0 = P.length / 3;
    for (let j = 0; j <= segs; j++) {
      const t = j / segs, ww = w * (1 - t * t * 0.92);
      for (const s of [-1, 1]) {
        P.push(bx + Math.cos(f) * ww * s + lx * t * t, hh * t, bz + Math.sin(f) * ww * s + lz * t * t); N.push(lx * 0.4, 1, lz * 0.4);
        const c = 0.28 + t * 0.78; C.push(c, c, c * (1 - t * 0.12));
      }
      if (j) { const q = k0 + (j - 1) * 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
  }
  const g = make(P, N, null, I); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g;
}
export const grassWind = (fade) => (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
  {
    vec4 ip = instanceMatrix[ 3 ];
    float gu = cNoise( ip.xz * 0.09 - vec2( uTime * 0.8, uTime * 0.35 ) );
    float sw = ( sin( uTime * 2.2 + ip.x * 0.7 + ip.z * 0.5 ) * 0.05 + sin( uTime * 3.9 + ip.z * 1.3 ) * 0.025 ) + ( gu - 0.35 ) * 0.34;
    transformed.x += sw * position.y * position.y * 2.6; transformed.z += sw * 0.5 * position.y * position.y * 2.2;
    ${fade ? `float gd = distance( ip.xyz, cameraPosition ); transformed *= smoothstep( ${fade.toFixed(1)}, ${(fade * 0.68).toFixed(1)}, gd );` : ''}
  }
  #endif`);
};
export class Lawns {
  constructor() {
    this.list = [];
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.75, envMapIntensity: 0.7 });
    this.mat.defines.LEAF = 1;
    patchMaterial(this.mat, 'lawn', grassWind(52));
    this.geo = tuftGeo(7, 0.085, 0.13, 9);
  }
  add(parent, park, test, density = 1) {
    const r = makeRng(77), st = 0.2 / Math.sqrt(density), pts = [];
    for (let x = park.x0 + 0.15; x < park.x1 - 0.1; x += st) for (let z = park.z0 + 0.15; z < park.z1 - 0.1; z += st) {
      const px = x + (r() - 0.5) * st, pz = z + (r() - 0.5) * st;
      if (test(px, pz)) pts.push(px, pz);
    }
    // 切成 3×3 小块便于视锥剔除
    const N = 3, W = (park.x1 - park.x0) / N, D = (park.z1 - park.z0) / N, cells = Array.from({ length: N * N }, () => []);
    for (let i = 0; i < pts.length; i += 2) cells[Math.min(N - 1, ((pts[i] - park.x0) / W) | 0) * N + Math.min(N - 1, ((pts[i + 1] - park.z0) / D) | 0)].push(pts[i], pts[i + 1]);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new V3(0, 1, 0), p = new V3(), s = new V3(), c = new THREE.Color();
    for (const cell of cells) {
      if (!cell.length) continue;
      const n = cell.length / 2, im = new THREE.InstancedMesh(this.geo, this.mat, n);
      for (let i = 0; i < n; i++) {
        const k = 0.8 + r() * 0.5; m.compose(p.set(cell[i * 2], 0.15, cell[i * 2 + 1]), q.setFromAxisAngle(Y, r() * 6.283), s.set(1.15, k, 1.15)); im.setMatrixAt(i, m);
        const t = r(); c.setRGB(0.36 + t * 0.14, 0.5 + t * 0.12, 0.19 + t * 0.06, THREE.SRGBColorSpace); im.setColorAt(i, c);
      }
      im.computeBoundingSphere(); im.receiveShadow = true; im.castShadow = false; im.visible = false;
      parent.add(im); this.list.push(im);
    }
  }
  update(cam) { for (const m of this.list) { const s = m.boundingSphere; m.visible = s.center.distanceTo(cam) - s.radius < 52; } }
}
