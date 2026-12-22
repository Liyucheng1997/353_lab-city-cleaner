// 街道设施与道具：路灯、信号灯、公交站、长椅、消防栓、分类垃圾桶、共享单车、岗亭、遮阳伞座……
import * as THREE from 'three';
import { mat, G, Batcher } from '../utils.js';
import { Tex, signTexture, canvasTexture } from '../textures.js';
import { pmat } from '../gfx/texgen.js';
import { nightMat } from './buildings.js';
import { rbox, surface, lathe, tube, mod, v, extrude, lerp } from './geo.js';

const PI = Math.PI, DS = THREE.DoubleSide;
let P = null;
export function initProps() {
  P = {
    pole: mat(0x3a4247, { r: 0.42, m: 0.55 }), iron: mat(0x1f2427, { r: 0.45, m: 0.5 }), alu: mat(0xc3c9ce, { r: 0.32, m: 0.85 }), steel: pmat('steel', { world: false }), dark: mat(0x1b1d20, { r: 0.7 }), black: mat(0x0d0e10, { r: 0.5 }),
    wood: pmat('wood', { world: false }), red: mat(0xb8271c, { r: 0.35, cc: 0.6 }), white: mat(0xf0f0ec, { r: 0.4 }), yellow: mat(0xf2bd1d, { r: 0.4, cc: 0.4 }), green: mat(0x1f8a4c, { r: 0.42, cc: 0.4 }), blue: mat(0x1f5fa8, { r: 0.4, cc: 0.4 }), grey: mat(0x8a9197, { r: 0.55 }),
    granite: pmat('granite'), concrete: pmat('concrete'), rubber: mat(0x141416, { r: 0.92 }), brass: mat(0xb98a3c, { r: 0.35, m: 0.9 }), glass: mat(0xbfd6e0, { r: 0.03, t: true, op: 0.2, env: 1.6, glass: true }),
    lamp: nightMat(0xfffaf0, { day: 0.12, night: 9, emissive: 0xffdcaa }), orange: mat(0xff6410, { r: 0.5 }), refl: mat(0xf2f4f4, { r: 0.25, m: 0.3 }),
  };
  return P;
}
const at = (b, x, y, z, r, f) => { b.push(x, y, z, 0, r, 0); f(); b.pop(); };

// ---------------- 路灯 ----------------
const BAN = [['洁净城市', '#1c7f49'], ['文明出行', '#c4511c'], ['绿色家园', '#2a7d3a'], ['垃圾分类', '#1d5b9e']];
export function addLamp(b, d, x, y, z, rot, { banner = -1, park = false } = {}) {
  at(b, x, y, z, rot, () => {
    b.add(mod('lampb', () => lathe([[0.2, 0], [0.2, 0.06], [0.17, 0.09], [0.15, 0.35], [0.13, 0.42], [0.1, 0.5], [0.085, 0.9], [0.06, 5.9], [0.001, 5.95]], 20)), P.pole);
    b.add(mod('lampa', () => tube([v(0, 5.7, 0), v(0, 6.25, 0.08), v(0, 6.5, 0.5), v(0, 6.52, 1.1), v(0, 6.44, 1.35)], (t) => 0.05 - t * 0.018, { radial: 10, seg: 24 })), P.pole);
    b.add(mod('lamph', (q) => { q.add(surface((s, t) => { const a = s * 6.283, f = Math.cos(t * PI / 2); return [Math.sin(a) * 0.15 * f, 0.075 * Math.sin(t * PI / 2), Math.cos(a) * 0.36 * f]; }, 28, 6, { v1: 0.98 }), null, 0, 6.32, 1.6); q.add(rbox(0.29, 0.05, 0.7, 0.02), null, 0, 6.305, 1.6); }), P.pole);
    b.add(rbox(0.22, 0.02, 0.56, 0.008), P.lamp, 0, 6.275, 1.6);
  });
  at(d, x, y, z, rot, () => {
    d.add(mod('lampd', (q) => { for (const [yy, r] of [[0.95, 0.1], [2.6, 0.08], [4.2, 0.078]]) q.add(lathe([[r, 0], [r + 0.012, 0.015], [r + 0.012, 0.05], [r, 0.065]], 12), null, 0, yy, 0); for (let i = 0; i < 4; i++) q.add(G.cyl8, null, Math.cos(i * 1.57 + 0.78) * 0.17, 0.09, Math.sin(i * 1.57 + 0.78) * 0.17, 0, 0, 0, 0.03, 0.04, 0.03); }), P.alu); d.add(rbox(0.1, 0.34, 0.012, 0.005), P.grey, 0, 0.72, 0.09);
    if (banner >= 0) { const [t, c] = BAN[banner % 4]; for (const s of [-1, 1]) { for (const yy of [3.05, 4.5]) d.between(G.cyl8, P.alu, v(0, yy, 0), v(s * 0.62, yy, 0), 0.025); for (const f of [1, -1]) d.add(surface((q, w) => [(s > 0 ? 0.1 : -0.6) + (f > 0 ? q : 1 - q) * 0.5, 3.08 + w * 1.4, 0.03 * Math.sin(w * 5 + q * 2) * f + f * 0.004], 6, 10), mat(0xffffff, { map: bannerTex(t, c), r: 0.8 })); } }
  });
}
const banC = new Map();
function bannerTex(t, c) { if (banC.has(t)) return banC.get(t); const x = canvasTexture(160, 448, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.arc(w, h, 170, 0, 7); g.fill(); g.beginPath(); g.arc(0, h * 0.9, 90, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '900 76px "Microsoft YaHei"'; g.textAlign = 'center'; [...t].forEach((k, i) => g.fillText(k, w / 2, 96 + i * 84)); g.fillRect(40, 406, 80, 4); }, { wrap: false }); banC.set(t, x); return x; }

// ---------------- 信号灯（材质随相位变化） ----------------
/** SIG.mats[phase][0红 1黄 2绿]；phase 0=东西向 1=南北向 */
export const SIG = { mats: null, ped: null };
export function initSignals() {
  const mk = (c) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c).multiplyScalar(0.16), emissive: c, emissiveIntensity: 0, roughness: 0.3 });
  SIG.mats = [0, 1].map(() => [mk(0xff2010), mk(0xffb010), mk(0x18ff70)]); SIG.ped = [0, 1].map(() => [mk(0xff2010), mk(0x18ff70)]);
}
export function setSignal(phase, st) { SIG.mats[phase].forEach((m, i) => { m.emissiveIntensity = i === st ? 3.4 : 0; }); SIG.ped[phase].forEach((m, i) => { m.emissiveIntensity = (st === 2 ? 1 : 0) === i ? 2.4 : 0; }); }
export function addTrafficLight(b, d, x, y, z, rot, phase, arm = 5.2) {
  at(b, x, y, z, rot, () => {
    b.add(mod('tlp', () => lathe([[0.24, 0], [0.24, 0.05], [0.15, 0.09], [0.12, 0.5], [0.105, 5.9], [0.001, 5.95]], 20)), P.pole);
    b.add(mod('tla' + arm, () => tube([v(0, 5.2, 0), v(0, 5.55, 0.18), v(0, 5.72, 0.9), v(0, 5.8, arm)], (t) => 0.085 - t * 0.04, { radial: 10, seg: 20 })), P.pole);
    for (const pz of [arm - 0.35, arm - 3.0]) {
      b.add(mod('tlh', (q) => { q.add(rbox(0.2, 1.16, 0.4, 0.05, 2), null, 0, 0, 0); for (let i = 0; i < 3; i++) q.add(surface((s, t) => { const a = lerp(-0.35, PI + 0.35, s), r = 0.155 + t * 0.008; return [0.1 + t * 0.2 * (0.55 + 0.45 * Math.sin(Math.max(0, a))), 0.36 - i * 0.36 + Math.sin(a) * r, Math.cos(a) * r]; }, 14, 2), null); q.between(G.cyl8, null, v(0, 0.55, 0), v(0, 0.75, 0), 0.06); }), mat(0x15181a, { r: 0.6, side: DS }), 0, 5.02, pz);
      for (let i = 0; i < 3; i++) b.add(mod('tll', () => surface((s, t) => { const a = s * 6.283; return [0.035 * Math.cos(t * PI / 2), Math.sin(a) * t * 0.135, Math.cos(a) * t * 0.135]; }, 18, 4, { v0: 0.02 })), SIG.mats[phase][i], 0.1, 5.38 - i * 0.36, pz);
    }
  });
  at(d, x, y, z, rot, () => {
    d.add(rbox(0.2, 0.62, 0.3, 0.04, 2), P.dark, 0.0, 2.75, 0.22); for (let i = 0; i < 2; i++) d.add(rbox(0.012, 0.22, 0.2, 0.004), SIG.ped[1 - phase][i], 0.104, 2.89 - i * 0.28, 0.22);
    d.add(rbox(0.12, 0.2, 0.12, 0.02), P.yellow, 0, 1.15, 0.14); d.add(G.cyl, P.alu, 0, 1.15, 0.21, PI / 2, 0, 0, 0.06, 0.02, 0.06); d.add(rbox(0.32, 0.6, 0.24, 0.02), P.grey, 0, 0.8, -0.2);
    d.add(rbox(0.02, 0.42, 1.5, 0.008), P.blue, 0.06, 5.35, 1.7); d.add(G.plane, mat(0xffffff, { map: roadSign(phase), r: 0.4 }), 0.072, 5.35, 1.7, 0, PI / 2, 0, 1.46, 0.38, 1); d.add(rbox(0.12, 0.1, 0.22, 0.03), P.white, 0, 5.98, 2.9); d.add(G.cyl8, P.black, 0.08, 5.97, 2.9, 0, 0, PI / 2, 0.06, 0.06, 0.06);
  });
}
const roadSign = (p) => signTexture(p ? '环卫南北路' : '清洁大道', '#1b56a5', '#ffffff', 512, 134, 'bold 70px');

// ---------------- 消防栓 / 取水栓 ----------------
export function addHydrant(b, x, y, z, rot = 0, color = null) {
  const m = color ? mat(color, { r: 0.35, cc: 0.6 }) : P.red;
  at(b, x, y, z, rot, () => {
    b.add(mod('hyd', (q) => {
      q.add(lathe([[0.2, 0], [0.2, 0.05], [0.14, 0.06], [0.125, 0.12], [0.12, 0.48], [0.15, 0.5], [0.155, 0.53], [0.15, 0.56], [0.13, 0.58], [0.128, 0.66], [0.1, 0.75], [0.05, 0.8], [0.045, 0.86], [0.001, 0.87]], 28), null);
      for (const s of [-1, 1]) q.add(lathe([[0.06, 0], [0.06, 0.13], [0.078, 0.135], [0.078, 0.19], [0.03, 0.2], [0.03, 0.235], [0.001, 0.235]], 16).rotateZ(-PI / 2), null, 0, 0.44, 0, 0, s < 0 ? PI : 0, 0);
      q.add(lathe([[0.085, 0], [0.085, 0.14], [0.105, 0.145], [0.105, 0.2], [0.035, 0.21], [0.035, 0.25], [0.001, 0.25]], 20).rotateX(PI / 2), null, 0, 0.38, 0);
      for (let i = 0; i < 8; i++) q.add(G.cyl8, null, Math.cos(i * 0.785) * 0.17, 0.065, Math.sin(i * 0.785) * 0.17, 0, 0, 0, 0.03, 0.035, 0.03);
    }), m); b.add(new THREE.TorusGeometry(0.17, 0.006, 5, 24, PI), P.iron, 0, 0.36, 0.07, 0.4, 0, PI); b.add(lathe([[0.129, 0], [0.131, 0.01], [0.129, 0.035]], 24), P.refl, 0, 0.3, 0);
  });
}

// ---------------- 长椅 / 果皮箱 ----------------
export function addBench(b, x, y, z, rot) {
  at(b, x, y, z, rot, () => {
    b.add(mod('benchw', (q) => { for (let i = 0; i < 5; i++) q.add(rbox(1.7, 0.035, 0.075, 0.012), null, 0, 0.44 + Math.pow(i - 2.4, 2) * 0.003, -0.2 + i * 0.09); for (let i = 0; i < 4; i++) q.add(rbox(1.7, 0.075, 0.032, 0.012), null, 0, 0.56 + i * 0.09, -0.29 - i * 0.025, -0.24, 0, 0); }), P.wood);
    b.add(mod('benchi', (q) => { for (const s of [-0.72, 0.72]) { q.add(tube([v(s, 0.0, 0.22), v(s, 0.25, 0.14), v(s, 0.42, 0.2)], 0.022, { radial: 8 }), null); q.add(tube([v(s, 0, -0.34), v(s, 0.26, -0.24), v(s, 0.42, -0.25), v(s, 0.88, -0.38)], 0.022, { radial: 8 }), null); q.add(tube([v(s, 0.41, 0.2), v(s, 0.405, 0), v(s, 0.42, -0.25)], 0.02, { radial: 8 }), null); q.add(tube([v(s, 0.42, 0.18), v(s, 0.62, 0.22), v(s, 0.66, 0.05), v(s, 0.64, -0.3)], 0.018, { radial: 8 }), null); for (const zz of [0.22, -0.34]) q.add(rbox(0.09, 0.02, 0.1, 0.006), null, s, 0.01, zz); } }), P.iron);
  });
}
export function addLitterBin(b, x, y, z, rot) {
  at(b, x, y, z, rot, () => {
    for (const [s, m, t] of [[-1, P.blue, '可回收物'], [1, P.grey, '其他垃圾']]) { b.add(rbox(0.42, 0.78, 0.38, 0.045, 3), m, s * 0.235, 0.52, 0); b.add(rbox(0.28, 0.11, 0.02, 0.008), P.black, s * 0.235, 0.78, 0.186); b.add(G.plane, mat(0xffffff, { map: signTexture(t, 'rgba(0,0,0,0)', '#ffffff', 256, 128, 'bold 52px'), t: true, op: 1, po: 1 }), s * 0.235, 0.52, 0.192, 0, 0, 0, 0.34, 0.17, 1); b.add(rbox(0.34, 0.28, 0.008, 0.003), m, s * 0.235, 0.32, 0.19); }
    b.add(mod('ltop', () => surface((s, t) => [(s - 0.5) * 1.06, 1.0 + 0.07 * Math.sin(t * PI) + 0.015 * Math.sin(s * PI), (t - 0.5) * 0.52], 12, 10, { flip: true })), mat(0x24292d, { r: 0.4, side: DS })); b.add(rbox(1.0, 0.06, 0.4, 0.02), P.iron, 0, 0.94, 0); for (const s of [-0.48, 0, 0.48]) b.add(rbox(0.035, 1.0, 0.05, 0.01), P.iron, s, 0.5, -0.17); b.add(rbox(0.98, 0.05, 0.36, 0.015), P.iron, 0, 0.1, 0);
    b.add(G.cyl, P.steel, 0, 1.03, 0.06, 0, 0, 0, 0.16, 0.05, 0.16);
  });
}

// ---------------- 任务垃圾桶（240L 两轮桶） ----------------
export function makeBin(recycle = false) {
  const g = new THREE.Group(), b = new Batcher(), pm = mat(recycle ? 0x1c5fa8 : 0x2b7a35, { r: 0.52 }), lm = mat(recycle ? 0x164a86 : 0x205f28, { r: 0.5 });
  b.add(mod('wbin', (q) => {
    const sec = (s, y) => { const t = (y - 0.12) / 0.86, W = lerp(0.24, 0.29, t), D0 = lerp(0.24, 0.35, t), D1 = lerp(0.3, 0.36, t), a = s * 6.283, c = Math.cos(a), n = Math.sin(a), p = 2 / 7; return [Math.sign(n) * Math.pow(Math.abs(n), p) * W, y, Math.sign(c) * Math.pow(Math.abs(c), p) * (c > 0 ? D0 : D1)]; };
    q.add(surface(sec, 56, 8, { u0: 0.002, u1: 1.002, v0: 0.12, v1: 0.98, eps: 0.004 }), null); q.add(surface((s, t) => { const p = sec(s, 0.12); return [p[0] * (1 - t), 0.12 - t * 0.01, p[2] * (1 - t)]; }, 40, 2, { v1: 0.98, flip: true, eps: 0.004 }), null);
    q.add(surface((s, t) => { const p = sec(s, 0.97), k = 1 + 0.09 * Math.sin(t * PI); return [p[0] * k, 0.95 + t * 0.06, p[2] * k]; }, 56, 4, { u0: 0.002, u1: 1.002, eps: 0.004 }), null);
    for (const x of [-0.16, 0.16]) q.add(rbox(0.05, 0.62, 0.03, 0.012), null, x, 0.6, 0.31, 0.115, 0, 0); for (const s of [-1, 1]) q.add(rbox(0.05, 0.09, 0.16, 0.02), null, s * 0.2, 1.0, -0.42); q.add(rbox(0.5, 0.05, 0.05, 0.015), null, 0, 0.86, 0.355); q.add(rbox(0.46, 0.14, 0.16, 0.03), null, 0, 0.17, -0.26);
  }), pm);
  b.add(G.cyl8, P.dark, 0, 1.02, -0.47, 0, 0, PI / 2, 0.034, 0.44, 0.034); b.add(G.plane, mat(0xffffff, { map: recycle ? Tex.binRecycle : Tex.binGeneral, r: 0.5, po: 1 }), 0, 0.56, 0.325, -0.12, 0, 0, 0.27, 0.34, 1);
  for (const s of [1, -1]) { b.add(mod('bw', () => lathe([[0.001, -0.5], [0.8, -0.5], [1, -0.35], [1, 0.35], [0.8, 0.5], [0.001, 0.5]], 22).rotateZ(-PI / 2)), P.rubber, s * 0.26, 0.1, -0.33, 0, 0, 0, 0.055, 0.1, 0.1); b.add(G.cyl, P.grey, s * 0.29, 0.1, -0.33, 0, 0, PI / 2, 0.09, 0.01, 0.09); } b.add(G.cyl8, P.iron, 0, 0.1, -0.33, 0, 0, PI / 2, 0.022, 0.5, 0.022);
  g.add(b.build());
  const lid = new THREE.Group(), lb = new Batcher(); lid.position.set(0, 1.03, -0.4);
  lb.add(mod('wlid', (q) => { q.add(surface((s, t) => { const x = (s - 0.5) * 2, z = t * 2 - 1; return [x * 0.31, 0.055 * (1 - Math.pow(Math.abs(x), 4)) * (1 - Math.pow(Math.abs(z), 4)), 0.4 + z * 0.42]; }, 18, 18, { flip: true }), null); q.add(surface((s, t) => { const a = s * 6.283, c = Math.cos(a), n = Math.sin(a), p = 2 / 12; return [Math.sign(n) * Math.pow(Math.abs(n), p) * 0.312, 0.005 - t * 0.05, 0.4 + Math.sign(c) * Math.pow(Math.abs(c), p) * 0.422]; }, 48, 1, { u0: 0.002, u1: 1.002, flip: true, eps: 0.004 }), null); q.add(rbox(0.26, 0.03, 0.05, 0.012), null, 0, -0.02, 0.84); }), Object.assign(lm, { side: DS }));
  lid.add(lb.build()); g.add(lid);
  const bag = new THREE.Group(), bb = new Batcher(), bagG = (k) => mod('bag' + k, () => surface((s, t) => { const a = s * 6.283, f = t * PI, y = -Math.cos(f), r = Math.sin(f) * (1 + 0.12 * Math.sin(a * 5 + y * 4 + k) + 0.06 * Math.sin(a * 11 + k * 2)), n = y > 0.72 ? 1 - (y - 0.72) * 2.4 : 1; return [Math.sin(a) * r * n * 0.5, y * 0.42 + (y > 0.8 ? (y - 0.8) * 0.9 : 0), Math.cos(a) * r * n * 0.5]; }, 34, 20, { v0: 0.01, v1: 0.99 }));
  bb.add(bagG(0), mat(0x17181b, { r: 0.28, cc: 0.4 }), 0.06, 1.1, 0.05, 0.1, 0, 0.1, 0.52, 0.5, 0.56); bb.add(bagG(1), mat(0xe4e4df, { r: 0.35 }), -0.13, 1.16, -0.12, 0, 1, -0.2, 0.36, 0.4, 0.38); bb.add(bagG(2), mat(0x2a66b0, { r: 0.35 }), 0.1, 1.24, -0.12, 0.2, 2, 0.1, 0.28, 0.3, 0.28);
  bb.add(rbox(0.12, 0.2, 0.09, 0.004), mat(0xb98b56, { r: 0.85 }), -0.08, 1.22, 0.2, 0.5, 0.4, 0.3); bb.add(mod('bottle', () => lathe([[0.001, 0], [0.03, 0.002], [0.033, 0.02], [0.033, 0.13], [0.026, 0.165], [0.012, 0.19], [0.012, 0.215], [0.001, 0.215]], 14)), mat(0x8fd0b0, { r: 0.08, t: true, op: 0.6, glass: true }), 0.2, 1.14, 0.18, 0.9, 0.3, 0.4); bag.add(bb.build()); g.add(bag); lid.rotation.x = -0.85;
  g.traverse(o => { if (o.isMesh) { o.castShadow = !o.material.transparent; o.receiveShadow = true; } });
  return { group: g, lid, bag };
}

// ---------------- 公交站 ----------------
export function addBusStop(b, x, y, z, rot) {
  at(b, x, y, z, rot, () => {
    b.add(rbox(4.5, 0.06, 1.8, 0.02), P.granite, 0, 0.03, -0.05); b.add(mod('bsr', () => surface((s, t) => [(s - 0.5) * 4.5, 2.72 + 0.16 * Math.sin(t * 2.2), -0.85 + t * 1.85], 6, 12, { flip: true })), mat(0x2b7d52, { r: 0.35, side: DS })); b.add(rbox(4.5, 0.12, 0.06, 0.02), P.pole, 0, 2.85, 0.98); b.add(rbox(4.5, 0.08, 0.06, 0.02), P.pole, 0, 2.7, -0.85);
    for (const s of [-2.1, 0, 2.1]) { b.add(rbox(0.09, 2.75, 0.12, 0.02), P.pole, s, 1.38, -0.74); b.add(tube([v(s, 2.55, -0.74), v(s, 2.82, -0.3), v(s, 2.88, 0.9)], 0.035, { radial: 8 }), P.pole); }
    for (const s of [-1.05]) { b.add(G.box, P.glass, s, 1.45, -0.74, 0, 0, 0, 1.95, 2.0, 0.02); b.add(rbox(1.98, 0.04, 0.05, 0.01), P.alu, s, 0.44, -0.74); } b.add(G.box, P.glass, -2.1, 1.45, -0.1, 0, 0, 0, 0.02, 2.0, 1.05); b.add(rbox(0.05, 0.05, 1.1, 0.01), P.alu, -2.1, 2.46, -0.1); b.add(rbox(0.05, 0.05, 1.1, 0.01), P.alu, -2.1, 0.44, -0.1);
    // 灯箱广告 + 线路牌
    b.add(rbox(1.5, 2.1, 0.2, 0.03), P.pole, 1.05, 1.42, -0.74); for (const s of [1, -1]) b.add(G.plane, nightMat(0xffffff, { map: adTex(), day: 0.1, night: 0.9 }), 1.05, 1.42, -0.74 + s * 0.105, 0, s > 0 ? 0 : PI, 0, 1.38, 1.96, 1);
    b.add(rbox(1.8, 0.05, 0.42, 0.015), P.wood, -1.05, 0.5, -0.42); for (const s of [-1.75, -0.35]) b.add(tube([v(s, 0.05, -0.3), v(s, 0.42, -0.36), v(s, 0.47, -0.6)], 0.025, { radial: 8 }), P.steel);
    b.add(G.cyl8, P.pole, 2.6, 1.4, 0.6, 0, 0, 0, 0.09, 2.8, 0.09); b.add(rbox(0.62, 0.95, 0.05, 0.02), P.green, 2.6, 2.25, 0.6); for (const s of [1, -1]) b.add(G.plane, mat(0xffffff, { map: busSign(), r: 0.4 }), 2.6, 2.25, 0.6 + s * 0.028, 0, s > 0 ? 0 : PI, 0, 0.58, 0.9, 1);
    b.add(rbox(2.6, 0.2, 0.03, 0.01), P.green, 0, 2.86, 1.02); b.add(G.plane, nightMat(0xffffff, { map: signTexture('公交站 · 环卫路', '#1f8a4c', '#fff', 512, 48, 'bold 34px'), day: 0.1, night: 0.9 }), 0, 2.86, 1.037, 0, 0, 0, 2.5, 0.2, 1);
  });
}
let _ad = null, _bs = null;
function adTex() { return _ad || (_ad = canvasTexture(512, 728, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#8fd3f4'); gr.addColorStop(0.55, '#d7f3e3'); gr.addColorStop(1, '#3fae6a'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.7)'; for (const [x, y, r] of [[100, 120, 40], [150, 110, 54], [210, 124, 38], [380, 190, 30], [420, 180, 40]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } g.fillStyle = '#2f8f57'; g.beginPath(); g.moveTo(0, 560); g.quadraticCurveTo(150, 470, 300, 540); g.quadraticCurveTo(420, 590, w, 520); g.lineTo(w, h); g.lineTo(0, h); g.fill(); for (let i = 0; i < 7; i++) { const x = 40 + i * 70, hh = 90 + (i * 53) % 110; g.fillStyle = ['#ffffff', '#f3e2c4', '#cfe2ee'][i % 3]; g.fillRect(x, 520 - hh, 50, hh); g.fillStyle = 'rgba(60,110,150,.6)'; for (let a = 0; a < 3; a++) for (let k = 0; k < hh / 24 - 1; k++) g.fillRect(x + 7 + a * 14, 520 - hh + 8 + k * 22, 8, 12); } g.fillStyle = '#0f5b34'; g.textAlign = 'center'; g.font = '900 78px "Microsoft YaHei"'; g.fillText('城市更清洁', w / 2, 300); g.font = '700 40px "Microsoft YaHei"'; g.fillText('生活更美好', w / 2, 360); g.fillStyle = '#fff'; g.font = '600 30px "Microsoft YaHei"'; g.fillText('致敬每一位城市清理工', w / 2, 680); }, { wrap: false })); }
function busSign() { return _bs || (_bs = canvasTexture(232, 360, (g, w, h) => { g.fillStyle = '#1f8a4c'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(12, 96, w - 24, h - 110); g.textAlign = 'center'; g.font = '900 52px "Microsoft YaHei"'; g.fillText('环卫路', w / 2, 66); [['353', '#c4511c'], ['12', '#1d5b9e'], ['88', '#1f8a4c'], ['夜 6', '#2b3138']].forEach(([t, c], i) => { g.fillStyle = c; g.fillRect(24, 112 + i * 58, 72, 42); g.fillStyle = '#fff'; g.font = 'bold 30px Arial,"Microsoft YaHei"'; g.fillText(t, 60, 144 + i * 58); g.strokeStyle = '#777'; g.lineWidth = 2; g.beginPath(); g.moveTo(108, 133 + i * 58); g.lineTo(204, 133 + i * 58); g.stroke(); for (let k = 0; k < 5; k++) { g.fillStyle = k === 2 ? '#d22' : '#555'; g.beginPath(); g.arc(112 + k * 23, 133 + i * 58, 5, 0, 7); g.fill(); } }); }, { wrap: false })); }

// ---------------- 共享单车 ----------------
export function addBikes(b, x, y, z, rot, n, rng) {
  const cols = [0xf6c51b, 0x2f9be0, 0x35b46a];
  const c = cols[(rng() * 3) | 0];
  const frame = mod('bikef', (q) => { const t = (a, c2, r = 0.017) => q.between(G.cyl8, null, a, c2, r * 2); const bb = v(0, 0.3, -0.02), st = v(0, 0.78, -0.2), hd = v(0, 0.82, 0.36), ra = v(0, 0.33, -0.5), fa = v(0, 0.33, 0.54); t(bb, st, 0.02); t(bb, hd, 0.026); t(v(0, 0.62, -0.13), hd, 0.02); for (const s of [-0.05, 0.05]) { t(v(s, 0.3, -0.02), v(s, 0.33, -0.5), 0.011); t(v(s * 0.6, 0.7, -0.17), v(s, 0.33, -0.5), 0.009); t(v(s, 0.74, 0.4), v(s, 0.33, 0.54), 0.014); } t(hd, v(0, 0.98, 0.31), 0.018); q.add(rbox(0.26, 0.17, 0.2, 0.02), null, 0, 0.83, 0.56); for (const [zz] of [[-0.5], [0.54]]) q.add(surface((s, k) => { const a = lerp(0.3, 2.5, s) + (zz > 0 ? 0 : 0.35); return [(k - 0.5) * 0.06, 0.33 + Math.sin(a) * 0.35, zz + Math.cos(a) * 0.35]; }, 14, 1), null); });
  const dk = mod('biked', (q) => { for (const zz of [-0.5, 0.54]) { q.add(new THREE.TorusGeometry(0.315, 0.022, 8, 32), null, 0, 0.33, zz, 0, PI / 2, 0); q.add(G.cyl8, null, 0, 0.33, zz, 0, 0, PI / 2, 0.06, 0.1, 0.06); } q.add(rbox(0.15, 0.05, 0.25, 0.022, 3), null, 0, 0.92, -0.24); q.between(G.cyl8, null, v(0, 0.76, -0.2), v(0, 0.92, -0.23), 0.026); q.add(tube([v(-0.27, 1.0, 0.18), v(-0.2, 1.01, 0.3), v(0, 0.99, 0.32), v(0.2, 1.01, 0.3), v(0.27, 1.0, 0.18)], 0.013, { radial: 6 }), null); q.add(G.cyl, null, 0.05, 0.3, -0.02, 0, 0, PI / 2, 0.17, 0.012, 0.17); q.between(G.box, null, v(0.07, 0.3, -0.02), v(0.07, 0.16, 0.08), 0.02); q.between(G.box, null, v(-0.07, 0.3, -0.02), v(-0.07, 0.44, -0.12), 0.02); q.between(G.cyl8, null, v(-0.07, 0.3, -0.42), v(-0.19, 0.01, -0.36), 0.016); });
  const sp = mod('bikes', (q) => { for (const zz of [-0.5, 0.54]) { q.add(new THREE.TorusGeometry(0.29, 0.01, 6, 32), null, 0, 0.33, zz, 0, PI / 2, 0); for (let i = 0; i < 9; i++) q.add(G.box, null, 0, 0.33, zz, i * PI / 9, 0, 0, 0.004, 0.58, 0.004); } });
  at(b, x, y, z, rot, () => { for (let i = 0; i < n; i++) { const px = (i - (n - 1) / 2) * 0.62, l = 0.1 + rng() * 0.08, st = 0.35 + rng() * 0.15; b.add(frame, mat(c, { r: 0.35, cc: 0.4 }), px, 0, 0, 0, st, l); b.add(dk, P.rubber, px, 0, 0, 0, st, l); b.add(sp, P.alu, px, 0, 0, 0, st, l); } });
}

// ---------------- 其他街道小品 ----------------
export function addPlanter(b, forest, x, y, z, rot, rng) {
  at(b, x, y, z, rot, () => { b.add(mod('plt', (q) => { q.add(rbox(1.9, 0.5, 0.62, 0.04, 3), null, 0, 0.27, 0); q.add(rbox(1.98, 0.08, 0.7, 0.025), null, 0, 0.52, 0); }), P.concrete); b.add(G.box, pmat('dirt'), 0, 0.55, 0, 0, 0, 0, 1.78, 0.04, 0.5); });
  const c = Math.cos(rot), s = Math.sin(rot); for (const k of [-0.6, 0, 0.6]) forest.add(rng() < 0.35 ? 'shrubPink' : 'shrub', x + k * c, y + 0.5, z - k * s, 0.62 + rng() * 0.12, rng);
}
export function addCabinet(b, x, y, z, rot) {
  at(b, x, y, z, rot, () => { b.add(rbox(1.0, 1.25, 0.42, 0.02), mat(0x7f9a86, { r: 0.5, m: 0.2 }), 0, 0.72, 0); b.add(rbox(1.08, 0.06, 0.5, 0.015), P.grey, 0, 1.37, 0); b.add(rbox(1.04, 0.1, 0.46, 0.01), P.concrete, 0, 0.05, 0); b.add(G.box, P.dark, 0, 0.72, 0.212, 0, 0, 0, 0.012, 1.18, 0.005); for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) b.add(G.box, P.dark, s * 0.25, 1.1 + i * 0.025, 0.213, 0, 0, 0, 0.3, 0.01, 0.004); b.add(rbox(0.02, 0.12, 0.03, 0.006), P.alu, s * 0.06, 0.75, 0.22); } b.add(G.plane, mat(0xffffff, { map: signTexture('有电危险', '#f2bd1d', '#222', 256, 128, 'bold 52px'), r: 0.5 }), -0.25, 0.7, 0.2125, 0, 0, 0, 0.24, 0.12, 1); });
}
export function addMailbox(b, x, y, z, rot) { at(b, x, y, z, rot, () => { b.add(mod('mail', () => lathe([[0.24, 0], [0.24, 0.12], [0.21, 0.14], [0.21, 1.1], [0.25, 1.12], [0.25, 1.17], [0.2, 1.24], [0.1, 1.31], [0.001, 1.33]], 28)), mat(0x1d7a44, { r: 0.35, cc: 0.6 })); b.add(rbox(0.26, 0.04, 0.03, 0.01), P.black, 0, 0.98, 0.205); b.add(G.plane, mat(0xffffff, { map: signTexture('邮政', 'rgba(0,0,0,0)', '#f5d34a', 256, 128, 'bold 84px'), t: true, op: 1, po: 2 }), 0, 0.72, 0.215, 0, 0, 0, 0.28, 0.14, 1); }); }
export function addBollard(b, x, y, z) { b.add(mod('boll', () => lathe([[0.1, 0], [0.1, 0.05], [0.07, 0.08], [0.065, 0.62], [0.08, 0.65], [0.08, 0.7], [0.05, 0.76], [0.001, 0.78]], 18)), P.pole, x, y, z); b.add(mod('bollr', () => lathe([[0.067, 0], [0.069, 0.01], [0.067, 0.07]], 18)), P.refl, x, y + 0.48, z); }
export function addCafeSet(b, x, y, z, rng) {
  const c = [0xb8332a, 0x1f7a4a, 0xf0e8d8, 0x2a5f9a][(rng() * 4) | 0];
  at(b, x, y, z, rng() * 3, () => {
    b.add(mod('para', () => surface((s, t) => { const a = s * 6.283, k = 8, w = Math.cos(((a * k / 6.283) % 1 - 0.5) * 6.283 / k) , r = t * 1.45 * (Math.cos(PI / k) / Math.cos((((a / 6.283 * k) % 1) - 0.5) * 2 * PI / k)); return [Math.cos(a) * r, 2.75 - t * t * 0.42 - (t > 0.94 ? (t - 0.94) * 2.2 : 0) + 0 * w, -Math.sin(a) * r]; }, 64, 10, { eps: 0.002 })), mat(c, { r: 0.85, side: DS })); b.add(G.cyl8, P.wood, 0, 1.38, 0, 0, 0, 0, 0.05, 2.76, 0.05); b.add(G.sph8, P.brass, 0, 2.78, 0, 0, 0, 0, 0.07); b.add(G.cyl, P.concrete, 0, 0.05, 0, 0, 0, 0, 0.6, 0.1, 0.6);
    b.add(mod('ctab', (q) => { q.add(lathe([[0.001, 0.7], [0.4, 0.7], [0.42, 0.715], [0.42, 0.73], [0.4, 0.745], [0.001, 0.745]], 32), null); }), P.white);
    for (let i = 0; i < 3; i++) at(b, Math.cos(i * 2.09) * 0.78, 0, Math.sin(i * 2.09) * 0.78, -i * 2.09 - PI / 2, () => { b.add(mod('chr', (q) => { q.add(surface((s, t) => [(s - 0.5) * 0.4, 0.45 + 0.012 * Math.cos((s - 0.5) * 6), (t - 0.5) * 0.4], 6, 6, { flip: true }), null); q.add(surface((s, t) => [(s - 0.5) * (0.4 - t * 0.05), 0.52 + t * 0.34, -0.2 - t * 0.09 - 0.04 * Math.cos((s - 0.5) * 3)], 8, 5), null); for (const a of [-1, 1]) { q.add(tube([v(a * 0.18, 0, 0.21), v(a * 0.17, 0.44, 0.17)], 0.012, { radial: 6 }), null); q.add(tube([v(a * 0.18, 0, -0.24), v(a * 0.17, 0.44, -0.19), v(a * 0.165, 0.84, -0.29)], 0.012, { radial: 6 }), null); } }), mat(0x3c4247, { r: 0.45, m: 0.3, side: DS })); });
    b.add(mod('cup', () => lathe([[0.001, 0], [0.025, 0], [0.036, 0.07], [0.03, 0.07], [0.02, 0.01]], 14)), P.white, 0.16, 0.745, 0.1); b.add(mod('cup'), P.white, -0.14, 0.745, -0.12);
  });
}
export function addKiosk(b, d, x, y, z, rot) { // 报刊亭
  at(b, x, y, z, rot, () => {
    b.add(rbox(3.0, 2.5, 1.7, 0.05), P.green, 0, 1.3, 0); b.add(mod('kr', () => { const s = new THREE.Shape(); s.moveTo(-1.1, 0); s.lineTo(1.35, 0); s.lineTo(1.35, 0.12); s.quadraticCurveTo(0, 0.62, -1.1, 0.12); s.closePath(); return extrude(s, 3.4, 0.03).rotateY(-PI / 2); }), mat(0x175c38, { r: 0.4 }), 0, 2.55, 0); b.add(rbox(2.5, 1.15, 0.1, 0.02), P.black, 0, 1.55, 0.84); b.add(rbox(2.7, 0.06, 0.55, 0.02), P.steel, 0, 0.98, 1.05);
    b.add(G.plane, nightMat(0xffffff, { map: signTexture('报刊亭', '#c4511c', '#fff', 512, 96, 'bold 66px'), day: 0.1, night: 1 }), 0, 2.36, 0.862, 0, 0, 0, 2.6, 0.36, 1); for (let r = 0; r < 2; r++) for (let i = 0; i < 9; i++) b.add(rbox(0.23, 0.31, 0.012, 0.003), mat([0xd8412f, 0x2a66b0, 0xf0a52a, 0xf2efe6, 0x35a062, 0x8d5aa8][(i * 5 + r * 3) % 6], { r: 0.4 }), -1.12 + i * 0.28, 1.36 + r * 0.38, 0.905, -0.12, 0, 0); for (let i = 0; i < 8; i++) b.add(rbox(0.26, 0.05 + (i % 3) * 0.02, 0.36, 0.006), mat([0xe8e4d8, 0xcfd6da, 0xf0d9a8][i % 3], { r: 0.8 }), -1.1 + i * 0.31, 1.05, 1.08);
    b.add(rbox(1.6, 0.04, 0.02, 0.005), nightMat(0xffffff, { day: 0.3, night: 5, emissive: 0xfff0d8 }), 0, 2.1, 0.9);
  });
}
export function addCone(b, x, y, z) { b.add(mod('cone', () => lathe([[0.001, 0.7], [0.028, 0.7], [0.035, 0.68], [0.145, 0.045], [0.16, 0.04]], 24)), P.orange, x, y, z); b.add(rbox(0.38, 0.045, 0.38, 0.015), P.rubber, x, y + 0.022, z); b.add(mod('coner', (q) => { q.add(lathe([[0.083, 0.36], [0.113, 0.25], [0.111, 0.25]], 24), null, 0, 0.012, 0); q.add(lathe([[0.05, 0.56], [0.068, 0.49], [0.066, 0.49]], 24), null, 0, 0.012, 0); }), P.refl, x, y, z); }
export function addBarrel(b, x, y, z, color) { b.add(mod('barrel', () => lathe([[0.001, 0], [0.29, 0], [0.3, 0.02], [0.29, 0.05], [0.29, 0.28], [0.31, 0.3], [0.29, 0.32], [0.29, 0.58], [0.31, 0.6], [0.29, 0.62], [0.29, 0.86], [0.3, 0.89], [0.28, 0.9], [0.27, 0.87], [0.001, 0.87]], 32)), pmat('paint', { world: false, color, r: 1 }), x, y, z); b.add(G.cyl8, P.steel, x + 0.14, y + 0.88, z, 0, 0, 0, 0.06, 0.03, 0.06); }
export function addPallet(b, x, y, z, rot, rng) {
  at(b, x, y, z, rot, () => { b.add(mod('pal', (q) => { for (let i = 0; i < 6; i++) q.add(rbox(1.2, 0.022, 0.12, 0.004, 1), null, 0, 0.135, -0.5 + i * 0.2); for (let i = 0; i < 3; i++) { q.add(rbox(0.1, 0.022, 1.12, 0.004, 1), null, -0.55 + i * 0.55, 0.113, 0); q.add(rbox(0.1, 0.02, 1.12, 0.004, 1), null, -0.55 + i * 0.55, 0.01, 0); for (const k of [-0.48, 0, 0.48]) q.add(rbox(0.1, 0.085, 0.14, 0.004, 1), null, -0.55 + i * 0.55, 0.06, k); } }), P.wood); const n = 2 + (rng() * 4 | 0), cb = mat(0xbe945e, { r: 0.85 }), tp = mat(0xd9c08a, { r: 0.4 }); for (let i = 0; i < n; i++) { const px = -0.29 + (i % 2) * 0.58, pz = -0.26 + ((i >> 1) % 2) * 0.52, py = 0.36 + (i >> 2) * 0.44, r = (rng() - 0.5) * 0.12; b.add(rbox(0.54, 0.42, 0.48, 0.008, 1), cb, px, py, pz, 0, r, 0); b.add(rbox(0.545, 0.425, 0.06, 0.002, 1), tp, px, py, pz, 0, r, 0); } });
}
export function addStreetSign(b, x, y, z, rot, text, col = '#1b56a5') { at(b, x, y, z, rot, () => { b.add(G.cyl8, P.alu, 0, 1.35, 0, 0, 0, 0, 0.065, 2.7, 0.065); b.add(rbox(1.25, 0.36, 0.035, 0.012), P.blue, 0.0, 2.5, 0); for (const s of [1, -1]) b.add(G.plane, mat(0xffffff, { map: signTexture(text, col, '#ffffff', 512, 140, 'bold 72px'), r: 0.4 }), 0, 2.5, s * 0.0195, 0, s > 0 ? 0 : PI, 0, 1.2, 0.33, 1); }); }
