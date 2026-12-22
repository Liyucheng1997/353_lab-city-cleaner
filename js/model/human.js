// 人物建模：放样躯干、雕刻头部、带手指的手；环卫工人（静态姿势）与行人（分部件实例化）
import * as THREE from 'three';
import { Batcher, mat, G, V3 } from '../utils.js';
import { pmat } from '../gfx/texgen.js';
import { surface, lathe, tube, mod, v, rbox, curve1 } from './geo.js';

const se = (c, n) => Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
/** 躯干截面放样：tab = [y, rx, rz, zOffset] */
function bodyLoft(tab, n = 2.5) {
  const X = curve1(tab.map(t => [t[0], t[1]]), true), Z = curve1(tab.map(t => [t[0], t[2]]), true), O = curve1(tab.map(t => [t[0], t[3] || 0]), true);
  return (s, y) => { const a = s * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); return [se(q, n) * X(y), y, se(c, n) * Z(y) + O(y)]; };
}
const TORSO = bodyLoft([[-0.1, 0.05, 0.05, 0], [-0.07, 0.15, 0.105, 0], [0.04, 0.172, 0.122, -0.005], [0.16, 0.158, 0.108, 0.002], [0.27, 0.158, 0.11, 0.008], [0.4, 0.182, 0.128, 0.012], [0.5, 0.192, 0.12, 0.004], [0.565, 0.178, 0.098, -0.004], [0.605, 0.125, 0.082, -0.006], [0.635, 0.066, 0.064, 0], [0.67, 0.054, 0.056, 0.006], [0.72, 0.052, 0.055, 0.012]]);
const torso = (y0, y1, off = 0, nu = 28, nv = 18) => surface((s, t) => TORSO(s, t), nu, nv, { v0: y0, v1: y1, offset: off, eps: 0.004, uv: (s, t) => [s * 4, t * 3.5] });

function headGeo() {
  const g2 = (x, s) => Math.exp(-(x * x) / (s * s));
  return surface((s, t) => {
    const a = s * Math.PI * 2, p = (t - 0.5) * Math.PI * 0.999, y = Math.sin(p), c = Math.cos(p), x = Math.sin(a) * c, z = Math.cos(a) * c;
    const lowf = Math.max(0, -y), front = Math.max(0, z);
    let px = x * 0.079 * (1 - 0.36 * lowf * lowf), py = y * 0.122, pz = z * (z > 0 ? 0.094 : 0.102) * (1 - 0.22 * lowf * (z < 0 ? 1.4 : 0));
    pz += front * lowf * 0.012;                                           // 下颌
    pz += front * g2(x, 0.17) * g2(y + 0.16, 0.24) * (0.013 + 0.017 * Math.max(0, -y * 2.6));   // 鼻
    pz += front * g2(y - 0.22, 0.12) * g2(x, 0.5) * 0.006;               // 眉弓
    pz -= front * (g2(x - 0.4, 0.17) + g2(x + 0.4, 0.17)) * g2(y - 0.05, 0.13) * 0.009;     // 眼窝
    pz += front * g2(x, 0.24) * g2(y + 0.5, 0.07) * 0.006 - front * g2(x, 0.3) * g2(y + 0.555, 0.022) * 0.004 + front * g2(x, 0.22) * g2(y + 0.61, 0.06) * 0.005; // 唇
    px += Math.sign(x) * g2(y + 0.12, 0.2) * g2(z - 0.45, 0.3) * 0.004;  // 颧骨
    return [px, py, pz];
  }, 30, 24, { eps: 0.004 });
}
const HEAD = () => mod('head', headGeo);
const EAR = () => mod('ear', (b) => { b.add(new THREE.TorusGeometry(0.018, 0.006, 6, 12, 5), null, 0, 0, 0, 0, Math.PI / 2, 0, 1, 1.35, 1); b.add(G.sph8, null, 0, 0, 0, 0, 0, 0, 0.01, 0.036, 0.026); });
const HAIR = (long) => mod('hair' + long, () => surface((s, t) => {
  const a = s * Math.PI * 2, f = Math.cos(a), low = long ? -1.25 + 0.95 * Math.pow(Math.max(0, f), 0.6) * 1.75 : -0.42 + 0.9 * Math.pow(Math.max(0, f), 0.5);
  const p = low + (Math.PI / 2 - low) * t, y = Math.sin(p), c = Math.cos(p), w = 0.004 * Math.sin(a * 16) * (1 - t);
  const drop = long && y < -0.2 ? (-0.2 - y) * 0.12 : 0;
  return [Math.sin(a) * Math.max(c, long ? 0.75 * (y < 0 ? 1 : 0) : 0) * (0.09 + w), y * 0.134 + 0.006 - drop, f * Math.max(c, long && f < 0 ? 0.8 * (y < 0 ? 1 : 0) : 0) * (f > 0 ? 0.102 : 0.115 + w) - 0.004];
}, 40, 12, { eps: 0.004 }));
const HAND = () => mod('hand', (b) => {
  b.add(rbox(0.032, 0.085, 0.078, 0.014), null, 0, -0.045, 0);
  for (let i = 0; i < 4; i++) { const z = -0.029 + i * 0.0192; b.between(G.cyl8, null, v(0, -0.082, z), v(0.006, -0.128 + Math.abs(i - 1.4) * 0.007, z), 0.017); b.between(G.cyl8, null, v(0.006, -0.126 + Math.abs(i - 1.4) * 0.007, z), v(0.022, -0.155 + Math.abs(i - 1.4) * 0.009, z), 0.0155); }
  b.between(G.cyl8, null, v(0, -0.03, 0.036), v(0.014, -0.078, 0.06), 0.02);
});
const SHOE = () => mod('shoe', (b) => {
  b.add(surface((s, t) => { const a = s * 6.2832, z = Math.cos(a), x = Math.sin(a), h = Math.pow(1 - t * t, 0.5); const len = z > 0 ? 0.165 : 0.085; return [x * 0.05 * (0.35 + 0.65 * h) * (1 + 0.12 * z), t * (z > 0 ? 0.075 - 0.02 * z : 0.095), z * len * (0.2 + 0.8 * h) + 0.01]; }, 24, 8, { eps: 0.003, v1: 0.97 }), null);
  b.add(rbox(0.1, 0.022, 0.256, 0.01), null, 0, 0.006, 0.05);
});
const limb = (key, pts) => mod('limb' + key, () => lathe(pts, 16));
const UARM = () => limb('ua', [[0.004, 0.052], [0.044, 0.035], [0.056, 0], [0.05, -0.1], [0.043, -0.2], [0.042, -0.27], [0.03, -0.3], [0.004, -0.305]]);
const FARM = () => limb('fa', [[0.004, 0.036], [0.036, 0.022], [0.042, 0], [0.04, -0.07], [0.031, -0.19], [0.027, -0.24], [0.004, -0.245]]);
const THIGH = () => limb('th', [[0.004, 0.07], [0.07, 0.05], [0.088, 0], [0.082, -0.14], [0.064, -0.34], [0.058, -0.42], [0.04, -0.455], [0.004, -0.46]]);
const SHIN = () => limb('sh', [[0.004, 0.05], [0.045, 0.035], [0.057, 0], [0.059, -0.1], [0.05, -0.25], [0.046, -0.38], [0.054, -0.405], [0.052, -0.42], [0.004, -0.42]]);

const _y = new V3(0, -1, 0);
/** 把以原点为关节、沿 -Y 方向的肢体放到 A→B */
function seg(b, geo, m, A, B, len, roll = 0) {
  const d = new V3().subVectors(B, A), L = d.length(), q = new THREE.Quaternion().setFromUnitVectors(_y, d.normalize());
  if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), roll));
  b.addQ(geo, m, A, q, new V3(1, L / len, 1));
}

let MM = null;
const M_ = () => MM || (MM = {
  skin: mat(0xc98d66, { r: 0.55 }), skin2: mat(0xd9a57f, { r: 0.55 }), eyeW: mat(0xf2efe9, { r: 0.25 }), eyeB: mat(0x20140d, { r: 0.15 }), hair: mat(0x17120f, { r: 0.62 }), brow: mat(0x1c1512, { r: 0.8 }), lip: mat(0xa35f4c, { r: 0.55 }),
  orange: pmat('fabric', { world: false, color: 0xff6a13, r: 0.9, n: 0.22 }), navy: pmat('fabric', { world: false, color: 0x25324d, r: 0.95, n: 0.22 }), refl: mat(0xe9eef0, { r: 0.22, m: 0.55, e: 0x9aa4a8, ei: 0.35 }), lime: mat(0xd7f03a, { r: 0.6, e: 0x5a6a00, ei: 0.35 }),
  glove: mat(0xb9ae97, { r: 0.9 }), boot: mat(0x1b1a1a, { r: 0.6 }), helmet: mat(0xffc814, { r: 0.28, cc: 0.6 }), strap: mat(0x222222, { r: 0.8 }), brush: mat(0x8a5a2b, { r: 0.9 }), metal: mat(0xb9bec4, { r: 0.3, m: 0.9 }), green: mat(0x2c7d43, { r: 0.6 }),
});

/** 环卫工人。原点在骨盆；handL/handR 为手的目标位置；prop: 'broom' | 'clipboard' */
export function makeWorker({ handL = v(0.16, 0.5, 0.42), handR = v(-0.16, 0.5, 0.42), seated = true, hat = 'cap', prop = null, look = 0 } = {}) {
  const M = M_(), b = new Batcher();
  b.add(torso(-0.1, 0.17), M.navy); b.add(torso(0.1, 0.62, 0.008), M.orange); b.add(torso(0.6, 0.72), M.skin);
  b.add(mod('collar', () => surface((s, t) => { const p = TORSO(s, 0.612 + t * 0.03); return [p[0] * 1.13, p[1] + t * 0.012, p[2] * 1.13 + 0.004]; }, 24, 2)), M.orange);
  for (const [y0, y1] of [[0.2, 0.245], [0.36, 0.405]]) { b.add(torso(y0, y1, 0.0125, 28, 2), M.refl); b.add(torso(y0 - 0.012, y0, 0.0115, 28, 1), M.lime); b.add(torso(y1, y1 + 0.012, 0.0115, 28, 1), M.lime); }
  for (const s of [1, -1]) for (const fr of [1, -1]) b.add(surface((q, t) => { const p = TORSO((fr > 0 ? 0 : 0.5) + s * fr * (0.088 + (q - 0.5) * 0.03), t); return p; }, 2, 8, { v0: 0.4, v1: 0.6, offset: 0.0128, eps: 0.004, flip: s * fr < 0 }), M.refl);
  b.add(rbox(0.008, 0.38, 0.012, 0.003), M.strap, 0, 0.36, 0.137);
  // 头
  b.push(0, 0.806, 0.018, 0, look, 0);
  b.add(HEAD(), M.skin);
  for (const s of [1, -1]) {
    b.add(EAR(), M.skin, s * 0.08, -0.006, -0.008);
    b.add(G.sph8, M.eyeW, s * 0.031, 0.01, 0.0745, 0, 0, 0, 0.024, 0.017, 0.02); b.add(G.sph8, M.eyeB, s * 0.031, 0.0095, 0.0825, 0, 0, 0, 0.0115, 0.0125, 0.007);
    b.add(rbox(0.032, 0.0065, 0.008, 0.003), M.brow, s * 0.032, 0.0305, 0.0845, 0.2, s * 0.25, -s * 0.12);
  }
  b.add(rbox(0.038, 0.007, 0.008, 0.003), M.lip, 0, -0.068, 0.0905);
  b.add(HAIR(false), M.hair);
  if (hat === 'helmet') {
    b.add(mod('helm', () => lathe([[0.128, 0], [0.127, 0.03], [0.117, 0.075], [0.09, 0.115], [0.05, 0.136], [0.004, 0.142]], 32)), M.helmet, 0, 0.04, 0, -0.06, 0, 0, 0.95, 0.88, 1.08);
    b.add(mod('helmb', () => lathe([[0.122, 0.004], [0.142, -0.002], [0.143, -0.006], [0.12, -0.004]], 32)), M.helmet, 0, 0.042, 0.012, -0.06, 0, 0, 0.94, 1, 1.17);
    for (const x of [-0.035, 0, 0.035]) b.add(new THREE.TorusGeometry(0.118, 0.006, 6, 20, Math.PI * 0.72), M.helmet, x, 0.044, 0, 0, -Math.PI / 2, 0.42, 1.05, 0.96, 1.5);
  } else {
    b.add(mod('capd', () => lathe([[0.104, -0.002], [0.108, 0.02], [0.104, 0.05], [0.084, 0.082], [0.045, 0.1], [0.004, 0.104]], 32)), M.orange, 0, 0.046, -0.004, -0.05, 0, 0, 0.92, 1, 1.06);
    b.add(surface((s, t) => { const a = (s - 0.5) * 2.0; return [Math.sin(a) * (0.094 + t * 0.012), 0.05 - t * 0.016 - Math.pow(Math.abs(s - 0.5) * 2, 2) * 0.014, Math.cos(a) * 0.1 + t * 0.075 * Math.cos(a)]; }, 14, 3), mat(0xe85a08, { r: 0.8, side: THREE.DoubleSide }));
    b.add(mod('capr', () => lathe([[0.1085, 0], [0.1095, 0.01], [0.1085, 0.02]], 32)), M.refl, 0, 0.052, -0.004, -0.05, 0, 0, 0.93, 1, 1.07);
  }
  b.pop();
  for (const s of [1, -1]) {
    const S = v(0.19 * s, 0.522, 0), H = s > 0 ? handL : handR;
    // 两段 IK：上臂 0.3 + 前臂 0.27
    const d = new V3().subVectors(H, S), D = Math.min(d.length(), 0.565), dir = d.clone().normalize();
    const a = (0.3 * 0.3 - 0.27 * 0.27 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, 0.09 - a * a));
    const hint = v(0.55 * s, -1, -0.35); hint.addScaledVector(dir, -hint.dot(dir)).normalize();
    const E = S.clone().addScaledVector(dir, a).addScaledVector(hint, h), W = S.clone().addScaledVector(dir, D);
    seg(b, UARM(), M.orange, S, E, 0.29); seg(b, FARM(), M.orange, E, W, 0.24);
    b.add(G.sph8, M.orange, S.x - s * 0.012, S.y + 0.004, S.z, 0, 0, 0, 0.112, 0.112, 0.112);
    const wq = new THREE.Quaternion().setFromUnitVectors(_y, new V3().subVectors(W, E).normalize());
    for (const k of [0.62]) b.addQ(mod('cuff', () => lathe([[0.039, 0], [0.041, 0.015], [0.0395, 0.04]], 16)), M.refl, E.clone().lerp(W, k), wq, v(1, 1, 1));
    b.addQ(HAND(), M.glove, W, wq.multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), s > 0 ? Math.PI : 0)), v(1.12, 1.05, 1.12));
    const Hp = v(0.088 * s, -0.03, 0.01), K = seated ? v(0.13 * s, 0.03, 0.44) : v(0.1 * s, -0.46, 0.035), A = seated ? v(0.13 * s, -0.36, 0.54) : v(0.105 * s, -0.875, -0.01);
    seg(b, THIGH(), M.navy, Hp, K, 0.44); seg(b, SHIN(), M.navy, K, A, 0.4);
    const sq = new THREE.Quaternion().setFromUnitVectors(_y, new V3().subVectors(A, K).normalize());
    b.addQ(mod('legband', () => lathe([[0.056, 0], [0.058, 0.02], [0.056, 0.045]], 16)), M.refl, K.clone().lerp(A, 0.55), sq, v(1, 1, 1));
    b.add(SHOE(), M.boot, A.x, A.y - 0.075, A.z, seated ? -0.35 : 0, s * 0.12, 0, 1.12);
  }
  if (prop === 'broom') {
    const P = handR; b.between(G.cyl8, M.brush, v(P.x, -0.9, P.z + 0.14), v(P.x + 0.02, 0.62, P.z - 0.05), 0.028);
    b.add(mod('broomhead', (q) => { q.add(rbox(0.36, 0.05, 0.05, 0.01), null, 0, 0, 0); for (let i = 0; i < 90; i++) { const x = (i % 30) / 29 - 0.5, z = ((i / 30 | 0) - 1) * 0.016; q.between(G.box, null, v(x * 0.34, -0.01, z), v(x * 0.42, -0.1, z * 1.8), 0.006); } }), M.green, P.x, -0.83, P.z + 0.15);
  } else if (prop === 'clipboard') { b.add(rbox(0.22, 0.3, 0.012, 0.005), M.brush, handL.x - 0.08, handL.y + 0.05, handL.z + 0.06, 1.0, 0, 0); b.add(rbox(0.19, 0.25, 0.004, 0.001), mat(0xf4f2ea, { r: 0.8 }), handL.x - 0.08, handL.y + 0.057, handL.z + 0.055, 1.0, 0, 0); }
  return b.build();
}

export function addStandingWorker(scene, x, y, z, rot, opt = {}) {
  const w = makeWorker({ seated: false, hat: 'helmet', handL: v(0.27, 0.02, 0.09), handR: opt.prop === 'broom' ? v(-0.2, 0.2, 0.26) : v(-0.27, 0.02, 0.09), look: 0.2, ...opt, ...(opt.prop === 'clipboard' ? { handL: v(0.1, 0.24, 0.3), handR: v(-0.08, 0.26, 0.28) } : {}) });
  w.position.set(x, y + 0.95, z); w.rotation.y = rot;
  scene.add(w); return w;
}

// ---------------- 行人（分部件实例化） ----------------
/** 关节定义：供 traffic.js 每帧计算矩阵 */
export function pedestrianParts() {
  const pm = () => new THREE.MeshStandardMaterial({ roughness: 0.75 });
  const cloth = pm(), skin = new THREE.MeshStandardMaterial({ roughness: 0.55 }), hair = new THREE.MeshStandardMaterial({ roughness: 0.6 }), shoe = new THREE.MeshStandardMaterial({ roughness: 0.5 });
  const faceB = new Batcher();
  for (const s of [1, -1]) { faceB.add(G.sph8, null, s * 0.031, 0.009, 0.08, 0, 0, 0, 0.013, 0.014, 0.012); faceB.add(rbox(0.032, 0.0065, 0.008, 0.003), null, s * 0.032, 0.0305, 0.0845, 0.2, s * 0.25, -s * 0.12); }
  const headB = new Batcher(); headB.add(HEAD(), null); for (const s of [1, -1]) headB.add(EAR(), null, s * 0.08, -0.006, -0.008); headB.add(G.cyl8, null, 0, -0.12, -0.012, 0, 0, 0, 0.105, 0.12, 0.105);
  const bag = mod('pack', (b) => { b.add(rbox(0.29, 0.4, 0.15, 0.05), null, 0, 0.36, -0.185); b.add(rbox(0.22, 0.18, 0.05, 0.02), null, 0, 0.27, -0.27); for (const s of [1, -1]) b.add(new THREE.TorusGeometry(0.13, 0.014, 6, 14, Math.PI), null, s * 0.1, 0.44, -0.06, 0, -Math.PI / 2, 0, 1, 1.25, 1.25); });
  return {
    torso: { geo: torso(0.06, 0.63, 0.006), mat: cloth }, hips: { geo: torso(-0.1, 0.12), mat: cloth }, head: { geo: headB.toGeometry(), mat: skin }, face: { geo: faceB.toGeometry(), mat: hair },
    hairS: { geo: HAIR(false), mat: hair }, hairL: { geo: HAIR(true), mat: hair }, uarm: { geo: UARM(), mat: cloth, n: 2 }, farm: { geo: FARM(), mat: cloth, n: 2 }, hand: { geo: HAND(), mat: skin, n: 2 },
    thigh: { geo: THIGH(), mat: cloth, n: 2 }, shin: { geo: SHIN(), mat: cloth, n: 2 }, shoe: { geo: SHOE(), mat: shoe, n: 2 }, pack: { geo: bag, mat: cloth },
    skirt: { geo: surface((s, t) => { const a = s * 6.2832, r = 0.165 + (1 - t) * 0.1, w = 1 + 0.06 * Math.sin(a * 9) * (1 - t); return [Math.sin(a) * r * w, 0.1 - (1 - t) * 0.5, Math.cos(a) * r * 0.78 * w]; }, 48, 6), mat: Object.assign(cloth.clone(), { side: THREE.DoubleSide }) },
  };
}
