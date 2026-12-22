// 社会车辆：曲面车身（真实轮拱、玻璃座舱、内饰）——轿车 / SUV / 两厢车 / 面包车 / 出租车 / 公交车
import * as THREE from 'three';
import { mat, G, Batcher } from '../utils.js';
import { Tex, signTexture } from '../textures.js';
import { nightMat } from './buildings.js';
import { rbox, surface, lathe, tube, mod, curve1, v, lerp } from './geo.js';

const PI = Math.PI;
let C = null;
export function initCars() {
  C = {
    paint: (() => { const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05, vertexColors: false }); return m; })(),
    glass: mat(0x0b1216, { r: 0.03, t: true, op: 0.5, env: 1.7, glass: true }), dark: mat(0x141518, { r: 0.75 }), chrome: mat(0xeceff2, { r: 0.1, m: 1 }), tire: mat(0x131315, { r: 0.92 }), rim: mat(0xb9bfc5, { r: 0.25, m: 0.9 }),
    head: nightMat(0xffffff, { day: 0.6, night: 5, r: 0.08, emissive: 0xfff4de }), tail: nightMat(0x9a0c0c, { day: 0.35, night: 2.4, r: 0.12, emissive: 0xff1810 }), seat: mat(0x3a3734, { r: 0.85 }), plate: mat(0xffffff, { map: Tex.plate, r: 0.4 }), sign: nightMat(0xffffff, { map: signTexture('TAXI', '#f5d13a', '#1a1a1a', 256, 96, '900 64px'), day: 0.25, night: 1.4 }),
    amber: mat(0xf08a18, { r: 0.2, e: 0xff8a00, ei: 0.4 }), led: nightMat(0x101010, { map: signTexture('353 环卫路', '#0a0a0a', '#ff9a20', 512, 80, 'bold 60px'), day: 1.1, night: 1.6 }),
  };
}
const SPEC = {
  sedan: { L: 4.7, W: 1.84, belt: [[-2.35, 0.86], [-1.6, 0.93], [0.4, 0.9], [1.4, 0.8], [2.35, 0.66]], deck: [[-2.35, 0.94], [-1.7, 1.03], [-0.9, 1.02], [0.8, 0.98], [1.5, 0.9], [2.35, 0.7]], ax: [1.42, -1.38], r: 0.34, gh: { y0: 0.94, y1: 1.42, f0: 1.05, f1: 0.3, b0: -1.72, b1: -1.0 } },
  hatch: { L: 4.15, W: 1.78, belt: [[-2.08, 0.92], [0.4, 0.92], [1.2, 0.83], [2.08, 0.68]], deck: [[-2.08, 1.0], [-1.2, 1.02], [0.8, 1.0], [1.4, 0.92], [2.08, 0.72]], ax: [1.28, -1.24], r: 0.33, gh: { y0: 0.95, y1: 1.48, f0: 1.02, f1: 0.28, b0: -1.98, b1: -1.62 } },
  suv: { L: 4.65, W: 1.9, belt: [[-2.32, 1.02], [0.6, 1.04], [1.4, 0.98], [2.32, 0.82]], deck: [[-2.32, 1.1], [0.8, 1.13], [1.5, 1.08], [2.32, 0.88]], ax: [1.4, -1.36], r: 0.38, gh: { y0: 1.07, y1: 1.68, f0: 1.05, f1: 0.42, b0: -2.2, b1: -1.88 } },
  van: { L: 4.9, W: 1.86, belt: [[-2.45, 1.08], [1.0, 1.08], [1.7, 1.0], [2.45, 0.76]], deck: [[-2.45, 1.14], [1.2, 1.14], [1.8, 1.08], [2.45, 0.84]], ax: [1.5, -1.5], r: 0.34, gh: { y0: 1.08, y1: 1.88, f0: 1.86, f1: 1.02, b0: -2.4, b1: -2.28 } },
};
export const CAR_TYPES = ['sedan', 'hatch', 'suv', 'van', 'taxi'];
export const CAR_COLORS = [0xe9ebec, 0x16181b, 0x8d949b, 0xa8231c, 0x1d3f78, 0x2a6f86, 0xc9c2b2, 0x4d5358, 0x5a2430, 0x2c5e45, 0xd8881e].map(c => new THREE.Color(c));

const parts = new Map();
/** 返回 {材质槽: 几何体}，所有实例共享 */
export function carParts(type) {
  if (parts.has(type)) return parts.get(type);
  const taxi = type === 'taxi', S = SPEC[taxi ? 'sedan' : type], { L, W, gh } = S, hl = L / 2, hw = W / 2;
  const B = {}, bat = (k) => B[k] || (B[k] = new Batcher());
  const belt = curve1(S.belt, true), deck = curve1(S.deck, true), ar = S.r + 0.055;
  const bottom = (z) => { let y = 0.2 + 0.05 * Math.pow(Math.abs(z) / hl, 6); for (const a of S.ax) { const q = ar * ar - (z - a) ** 2; if (q > 0) y = Math.max(y, S.r + Math.sqrt(q)); } return Math.min(y, belt(z) - 0.06); };
  const width = (z) => hw * (1 - 0.13 * Math.pow(Math.abs(z) / hl, 5)) * (1 - 0.015 * Math.cos(z * 2.2));
  const sec = (z, t) => {
    const yb = bottom(z), yt = belt(z), yd = deck(z), w = width(z);
    if (t < 0.6) { const q = t / 0.6, y = lerp(yb, yt, q), h = (y - 0.2) / (yt - 0.2); return [w * (0.935 + 0.065 * Math.sin(PI * (0.12 + 0.76 * h)) - 0.012 * Math.exp(-Math.pow((h - 0.62) * 14, 2))), y, z]; }
    const a = (t - 0.6) / 0.4 * PI / 2; return [w * 0.9576 * Math.pow(Math.max(0, Math.cos(a)), 0.5), yt + (yd - yt) * Math.pow(Math.sin(a), 0.62), z];
  };
  const p = bat('paint'), dk = bat('dark'), ch = bat('chrome');
  for (const s of [1, -1]) {
    p.add(surface((z, t) => { const q = sec(z, t); return [q[0] * s, q[1], q[2]]; }, 64, 12, { u0: -hl + 0.12, u1: hl - 0.12, eps: 0.004, flip: s > 0 }), null);
    // 前后围：由端面截面向中心收拢并外鼓
    for (const e of [1, -1]) p.add(surface((t, k) => { const q = sec(e * (hl - 0.12), t), a = k * PI / 2; return [q[0] * s * Math.pow(Math.cos(a), 0.35), lerp(q[1], 0.5, (1 - Math.cos(a)) * 0.15), e * (hl - 0.12 + 0.12 * Math.sin(a) + 0.05 * (1 - Math.pow(q[0] / hw, 2)))]; }, 16, 8, { v1: 0.985, eps: 0.004, flip: s * e < 0 }), null);
    for (const a of S.ax) { dk.add(surface((u, t) => { const g = lerp(-0.15, PI + 0.15, u); return [s * (hw - 0.05 - t * 0.34), S.r + Math.sin(g) * ar, a + Math.cos(g) * ar]; }, 20, 1, { flip: s > 0 }), null); dk.add(surface((u, t) => { const g = lerp(0, PI, u), R = ar + 0.012 - t * 0.035; return [s * (width(a + Math.cos(g) * ar) * 0.985 + 0.012), S.r + Math.sin(g) * R, a + Math.cos(g) * R]; }, 24, 1, { flip: s > 0 }), null); }
    dk.add(rbox(0.07, 0.12, S.ax[0] - S.ax[1] - ar * 2, 0.03), null, s * (hw - 0.075), 0.24, (S.ax[0] + S.ax[1]) / 2);
    // 车门缝 + 把手 + 后视镜
    for (const z of [gh.f0 - 0.22, (gh.f0 + gh.b0) / 2 + 0.05, gh.b0 + 0.45]) { const y0 = Math.max(bottom(z) + 0.02, 0.3); dk.add(surface((u, t) => { const y = lerp(y0, belt(z), t), h = (y - 0.2) / (belt(z) - 0.2); return [s * (width(z) * (0.935 + 0.065 * Math.sin(PI * (0.12 + 0.76 * h)) - 0.012 * Math.exp(-Math.pow((h - 0.62) * 14, 2))) + 0.0025), y, z + (u - 0.5) * 0.01]; }, 1, 10, { flip: s > 0 }), null); }
    for (const z of [(gh.f0 + gh.b0) / 2 + 0.2, gh.b0 + 0.62]) ch.add(rbox(0.022, 0.022, 0.15, 0.009), null, s * (hw - 0.012), belt(z) - 0.1, z);
    p.add(rbox(0.19, 0.12, 0.09, 0.04, 3), null, s * (hw + 0.09), gh.y0 + 0.07, gh.f0 - 0.36, 0, s * 0.2, 0); ch.add(rbox(0.15, 0.09, 0.008, 0.003), null, s * (hw + 0.092), gh.y0 + 0.07, gh.f0 - 0.41, 0, s * 0.2, 0);
    // 灯组
    const fy = belt(hl) - 0.02; bat('head').add(surface((u, t) => { const x = lerp(0.34, 0.88, u) * hw, zz = hl - 0.0 - Math.pow(u, 3) * 0.34; return [s * x, fy - 0.075 + t * 0.13 * (0.65 + 0.35 * u), zz + 0.004 - t * 0.05]; }, 12, 4, { flip: s < 0 }), null); ch.add(surface((u, t) => { const x = lerp(0.33, 0.89, u) * hw, zz = hl - Math.pow(u, 3) * 0.34; return [s * x, fy - 0.092 + t * 0.017, zz + 0.012]; }, 12, 1, { flip: s < 0 }), null);
    bat('tail').add(surface((u, t) => { const x = lerp(0.42, 0.9, u) * hw, zz = -hl + 0.0 + Math.pow(u, 3) * 0.32; return [s * x, belt(-hl) - 0.13 + t * 0.15, zz - 0.012 + t * 0.03]; }, 12, 4, { flip: s > 0 }), null);
    // 侧窗镀铬线
    ch.add(tube([v(s * (hw * 0.93), gh.y0 + 0.012, gh.b0 + 0.3), v(s * (hw * 0.945), gh.y0 + 0.008, 0), v(s * (hw * 0.93), gh.y0 + 0.0, gh.f0 - 0.3)], 0.009, { radial: 5 }), null);
  }
  // 座舱
  const HW = (y) => lerp(hw * 0.925, hw * 0.74, Math.pow(Math.max(0, (y - gh.y0) / (gh.y1 - gh.y0)), 1.15)), ZF = (y) => lerp(gh.f0, gh.f1, (y - gh.y0) / (gh.y1 - gh.y0)), ZB = (y) => lerp(gh.b0, gh.b1, (y - gh.y0) / (gh.y1 - gh.y0)), R = 0.17;
  const Pn = (s0, y) => { const sg = s0 < 0 ? -1 : 1, s = Math.abs(s0), w = HW(y), zf = ZF(y), zb = ZB(y); let x, z; if (s <= 1) { x = (w - R) * s; z = zf - 0.07 * s * s; } else if (s <= 2) { const a = (s - 1) * PI / 2; x = w - R + Math.sin(a) * R; z = zf - 0.07 - R + Math.cos(a) * R; } else if (s <= 3) { x = w; z = lerp(zf - 0.07 - R, zb + 0.05 + R, s - 2); } else if (s <= 4) { const a = (s - 3) * PI / 2; x = w - R + Math.cos(a) * R; z = zb + 0.05 + R - Math.sin(a) * R; } else { x = (w - R) * (5 - s); z = zb + 0.05 * Math.pow(5 - s, 2); } return [sg * x, y, z]; };
  const gl = bat('glass'), pt = (k, a, c, o = 0, y0 = gh.y0, y1 = gh.y1 - 0.02) => bat(k).add(surface(Pn, Math.max(2, Math.ceil((c - a) * 8)), 6, { u0: a, u1: c, v0: y0, v1: y1, offset: o, eps: 0.003 }), null);
  pt('glass', -1.62, 1.62, -0.004); pt('glass', -5, -3.5, -0.004); pt('glass', 3.5, 5, -0.004);
  for (const s of [1, -1]) { const q = (a, c) => s > 0 ? [a, c] : [-c, -a]; pt('paint', ...q(1.6, 2.02), 0.004); const m0 = 2.44, m1 = 2.52; pt('glass', ...q(2.02, m0), -0.004); pt('dark', ...q(m0, m1), 0.002); if (type === 'van') { pt('glass', ...q(m1, 2.98), -0.004); } else pt('glass', ...q(m1, 2.94), -0.004); pt('paint', ...q(type === 'van' ? 2.98 : 2.94, 3.55), 0.004); pt('dark', ...q(1.98, 3.0), 0.003, gh.y0 - 0.004, gh.y0 + 0.02); }
  p.add(surface((s, k) => { const q = Pn(s, gh.y1 - 0.025), cz = (gh.f1 + gh.b1) / 2, a = k * PI / 2, f = 1 - Math.pow(Math.cos(a), 0.5); return [q[0] * (1 - f), gh.y1 - 0.025 + 0.085 * Math.sin(a), lerp(q[2], cz, f)]; }, 44, 7, { u0: -5, u1: 5, v1: 0.985, eps: 0.003 }), null);
  if (type === 'suv' || type === 'van') for (const s of [1, -1]) dk.add(tube([v(s * HW(gh.y1) * 0.88, gh.y1 + 0.03, gh.f1 - 0.35), v(s * HW(gh.y1) * 0.9, gh.y1 + 0.1, gh.f1 - 0.5), v(s * HW(gh.y1) * 0.9, gh.y1 + 0.1, gh.b1 + 0.4), v(s * HW(gh.y1) * 0.88, gh.y1 + 0.03, gh.b1 + 0.25)], 0.016, { radial: 6 }), null);
  // 前后细节
  const fy = belt(hl); dk.add(rbox(hw * 0.62, 0.11, 0.03, 0.02), null, 0, fy - 0.05, hl + 0.035); for (let i = 0; i < 3; i++) ch.add(rbox(hw * 0.58, 0.008, 0.02, 0.003), null, 0, fy - 0.08 + i * 0.03, hl + 0.05); dk.add(rbox(W * 0.72, 0.13, 0.05, 0.03), null, 0, 0.36, hl + 0.02); dk.add(rbox(W * 0.8, 0.14, 0.08, 0.03), null, 0, 0.3, -hl + 0.0); ch.add(G.cyl, null, 0, fy - 0.05, hl + 0.055, PI / 2, 0, 0, 0.09, 0.01, 0.09);
  bat('plate').add(G.plane, null, 0, 0.42, hl + 0.056, 0, 0, 0, 0.44, 0.13, 1); bat('plate').add(G.plane, null, 0, belt(-hl) - 0.12, -hl - 0.066, 0, PI, 0, 0.44, 0.13, 1); for (const s of [-1, 1]) ch.add(G.cyl8, null, s * 0.5, 0.25, -hl + 0.02, PI / 2, 0, 0, 0.07, 0.12, 0.07);
  for (const x of [0.15, -0.5]) { const y = gh.y0 + 0.02, a = Pn(x > 0 ? 0.4 : -0.35, y); dk.between(G.box, null, v(a[0], y, a[2] + 0.02), v(a[0] - 0.42, y + 0.12, Pn(-0.5, y + 0.12)[2] + 0.015), 0.012); }
  // 内饰
  const it = bat('seat'); for (const z of [0.15, -0.85]) { if (z < gh.b0 + 0.5) continue; for (const s of [1, -1]) { it.add(rbox(0.5, 0.14, 0.5, 0.05), null, s * 0.38, gh.y0 - 0.36, z); it.add(rbox(0.48, 0.55, 0.12, 0.05), null, s * 0.38, gh.y0 - 0.08, z - 0.26, -0.2, 0, 0); it.add(rbox(0.24, 0.15, 0.08, 0.03), null, s * 0.38, gh.y0 + 0.24, z - 0.33, -0.15, 0, 0); } } it.add(rbox(W - 0.34, 0.2, 0.4, 0.06), null, 0, gh.y0 - 0.12, gh.f0 - 0.42); dk.add(new THREE.TorusGeometry(0.17, 0.014, 8, 24), null, 0.38, gh.y0 - 0.02, gh.f0 - 0.62, -0.4, 0, 0); dk.add(G.box, null, 0, 0.3, 0, 0, 0, 0, W - 0.3, 0.2, L - 0.5);
  if (taxi) { bat('sign').add(rbox(0.6, 0.16, 0.2, 0.03), null, 0, gh.y1 + 0.13, (gh.f1 + gh.b1) / 2); }
  const out = { slots: {}, dims: S };
  for (const k in B) out.slots[k] = B[k].toGeometry();
  parts.set(type, out); return out;
}
export const carMat = (k) => C[k];

// ---------------- 轮子 ----------------
export function carWheel(r) {
  return mod('cwT' + r, () => { const w = 0.21, ri = r * 0.66, g = lathe([[ri, -w * 0.42], [r * 0.9, -w * 0.5], [r, -w * 0.36], [r, -w * 0.06], [r - 0.012, -w * 0.05], [r - 0.012, w * 0.05], [r, w * 0.06], [r, w * 0.36], [r * 0.9, w * 0.5], [ri, w * 0.42]], 36); return g.rotateZ(-PI / 2); });
}
export function carRim(r) {
  return mod('cwR' + r, (b) => { const ri = r * 0.67; b.add(lathe([[ri * 0.97, 0.0], [ri * 0.98, 0.07], [ri * 1.02, 0.09], [ri * 1.0, 0.095], [ri * 0.92, 0.075], [ri * 0.9, 0.0]], 36, true).rotateZ(-PI / 2), null); for (let i = 0; i < 10; i++) { const a = i * 0.6283 + (i % 2 ? 0.1 : -0.1); b.between(rbox(0.035, 1, 0.032, 0.01, 1), null, v(0.062, Math.cos(a) * ri * 0.16, Math.sin(a) * ri * 0.16), v(0.07, Math.cos(a) * ri * 0.95, Math.sin(a) * ri * 0.95), 1); } b.add(lathe([[0.001, 0.085], [ri * 0.14, 0.08], [ri * 0.22, 0.06], [ri * 0.22, 0.03]], 18).rotateZ(-PI / 2), null); });
}
export const carHub = (r) => mod('cwH' + r, () => lathe([[r * 0.63, 0.012], [r * 0.4, 0.02], [0.001, 0.02]], 24).rotateZ(-PI / 2));

/** 静态停放车辆写入批次 */
export function addParkedCar(b, x, y, z, rot, rng, type = null) {
  const t = type || CAR_TYPES[(rng() * 4) | 0], cp = carParts(t), S = cp.dims, col = CAR_COLORS[(rng() * CAR_COLORS.length) | 0]; b.push(x, y, z, 0, rot, 0);
  const pm = mat(col.getHex(), { r: 0.42, m: 0.35, cc: 1 }); for (const k in cp.slots) b.add(cp.slots[k], k === 'paint' ? pm : C[k]);
  for (const s of [1, -1]) for (const a of S.ax) { b.push(s * (S.W / 2 - 0.125), S.r, a, 0, s > 0 ? 0 : PI, 0); b.add(carWheel(S.r), C.tire); b.add(carRim(S.r), C.rim); b.add(carHub(S.r), C.dark); b.pop(); }
  b.pop();
}

// ---------------- 公交车 ----------------
export function busParts() {
  if (parts.has('bus')) return parts.get('bus');
  const L = 10.2, W = 2.46, H = 2.95, hl = L / 2, hw = W / 2, y0 = 0.34, B = {}, bat = (k) => B[k] || (B[k] = new Batcher()), ax = [3.0, -2.7], r = 0.48;
  const P = (s0, y) => { const sg = s0 < 0 ? -1 : 1, s = Math.abs(s0), R = 0.22, rf = Math.max(0, (y - 1.2) / 1.8), zf = hl - 0.12 * rf * rf, w = hw * (1 - 0.035 * Math.max(0, (y - 1.2) / 1.8)); let x, z; if (s <= 1) { x = (w - R) * s; z = zf - 0.09 * s * s; } else if (s <= 2) { const a = (s - 1) * PI / 2; x = w - R + Math.sin(a) * R; z = zf - 0.09 - R + Math.cos(a) * R; } else if (s <= 3) { x = w; z = lerp(zf - 0.09 - R, -hl + 0.12, s - 2); } else if (s <= 4) { const a = (s - 3) * PI / 2; x = w - 0.12 + Math.cos(a) * 0.12; z = -hl + 0.12 - Math.sin(a) * 0.12; } else { x = (w - 0.12) * (5 - s); z = -hl; } return [sg * x, y, z]; };
  const pt = (k, a, c, ya, yb, o = 0) => bat(k).add(surface(P, Math.max(2, Math.ceil((c - a) * 9)), Math.max(1, Math.ceil((yb - ya) * 4)), { u0: a, u1: c, v0: ya, v1: yb, offset: o, eps: 0.003 }), null);
  const yw = 1.32, yh = 2.5; pt('paint', -5, 5, 0.9, yw); pt('paint', -5, 5, yh, H - 0.1); pt('white', -5, 5, 0.98, 1.08, 0.004);
  const zs = (z) => 2 + (P(2, 1)[2] - z) / (P(2, 1)[2] + hl - 0.12); // z -> s
  for (const s of [1, -1]) { const q = (a, c) => s > 0 ? [a, c] : [-c, -a]; // 裙板避让轮拱
    const cuts = [hl - 0.3, ax[0] + r + 0.1, ax[0] - r - 0.1, ax[1] + r + 0.1, ax[1] - r - 0.1, -hl + 0.13]; for (let i = 0; i < 6; i += 2) pt('paint', ...q(zs(cuts[i]), zs(cuts[i + 1])), y0, 0.9); for (const a of ax) { bat('dark').add(surface((u, t) => { const g = lerp(-0.1, PI + 0.1, u), R = r + 0.1; return [s * (hw - 0.02 - t * 0.5), Math.min(0.92, r + Math.sin(g) * R), a + Math.cos(g) * R]; }, 18, 1, { flip: s > 0 }), null); bat('paint').add(surface((u, t) => { const x = lerp(-r - 0.1, r + 0.1, u), yy = r + Math.sqrt(Math.max(0, (r + 0.1) ** 2 - x * x)); return [s * hw, lerp(Math.min(yy, 0.9), 0.9, t), a + x]; }, 16, 1, { flip: s > 0 }), null); }
    for (let i = 0; i < 6; i++) pt('glass', ...q(2.06 + i * 0.152, 2.06 + (i + 1) * 0.152 - 0.012), yw, yh); for (let i = 0; i <= 6; i++) pt('dark', ...q(2.045 + i * 0.152, 2.063 + i * 0.152), yw, yh, 0.003); pt('dark', ...q(1.6, 2.05), yw, yh, 0.002); pt('dark', ...q(2.96, 3.6), yw, yh, 0.002);
  }
  for (const z of [3.95, -0.2]) { const s = -1; bat('dark').add(rbox(0.03, 2.2, 1.25, 0.02), null, s * (hw + 0.004), 1.45, z > 3 ? 4.05 : z); for (const k of [-0.29, 0.29]) bat('glassD').add(rbox(0.02, 1.9, 0.5, 0.02), null, s * (hw + 0.02), 1.5, (z > 3 ? 4.05 : z) + k); }
  pt('glass', -1.6, 1.6, 1.12, yh, -0.004); pt('glass', -5, -3.7, 1.6, yh, -0.004); pt('glass', 3.7, 5, 1.6, yh, -0.004); pt('paint', -2, 2, y0, 0.92); pt('paint', -5, -3, y0, 0.92); pt('paint', 3, 5, y0, 0.92); bat('led').add(G.plane, null, 0, yh + 0.17, hl - 0.045, -0.12, 0, 0, 1.9, 0.27, 1);
  bat('white').add(surface((s, k) => { const q = P(s, H - 0.1), a = k * PI / 2, f = 1 - Math.pow(Math.cos(a), 0.4); return [q[0] * (1 - f), H - 0.1 + 0.12 * Math.sin(a), q[2] * (1 - f)]; }, 60, 8, { u0: -5, u1: 5, v1: 0.98, eps: 0.003 }), null); bat('white').add(rbox(1.7, 0.24, 2.4, 0.08, 3), null, 0, H + 0.1, -1.6); bat('white').add(rbox(1.5, 0.18, 1.6, 0.06, 3), null, 0, H + 0.07, 2.0); for (let i = 0; i < 6; i++) bat('dark').add(rbox(1.4, 0.02, 0.05, 0.005), null, 0, H + 0.23, -2.3 + i * 0.28);
  for (const s of [1, -1]) { bat('head').add(rbox(0.44, 0.15, 0.05, 0.05, 3), null, s * 0.82, 0.72, hl - 0.06, 0, s * 0.18, 0); bat('tail').add(rbox(0.12, 0.5, 0.04, 0.02), null, s * 1.06, 1.15, -hl - 0.005); bat('amber').add(rbox(0.12, 0.14, 0.04, 0.02), null, s * 1.06, 0.8, -hl - 0.005); bat('dark').add(tube([v(s * 1.05, 2.55, hl - 0.15), v(s * 1.32, 2.6, hl + 0.18), v(s * 1.36, 2.3, hl + 0.22)], 0.025, { radial: 6 }), null); bat('dark').add(rbox(0.2, 0.42, 0.1, 0.04, 3), null, s * 1.36, 2.1, hl + 0.22); }
  bat('dark').add(rbox(1.3, 0.2, 0.04, 0.02), null, 0, 0.55, hl + 0.0); bat('plate').add(G.plane, null, 0, 0.55, hl + 0.025, 0, 0, 0, 0.44, 0.13, 1); bat('dark').add(rbox(1.6, 0.6, 0.04, 0.02), null, 0, 1.0, -hl - 0.005); bat('dark').add(G.box, null, 0, 0.5, 0, 0, 0, 0, W - 0.3, 0.3, L - 0.6); for (const s of [0.55, -0.35]) bat('dark').between(G.box, null, v(s, 1.14, hl + 0.01), v(s - 0.7, 1.5, hl + 0.0), 0.016);
  for (let z = -4.2; z < 3.4; z += 0.85) for (const s of [1, -1]) { bat('seatB').add(rbox(0.85, 0.12, 0.42, 0.04), null, s * 0.68, 0.98, z); bat('seatB').add(rbox(0.85, 0.62, 0.09, 0.04), null, s * 0.68, 1.3, z - 0.22, -0.12, 0, 0); } for (let z = -3.8; z < 4; z += 1.7) for (const s of [1, -1]) bat('amber').add(G.cyl8, null, s * 0.28, 1.7, z, 0, 0, 0, 0.032, 1.9, 0.032);
  bat('int').add(G.box, null, 0, H - 0.16, 0, 0, 0, 0, 1.4, 0.03, L - 1.2);
  const out = { slots: {}, dims: { L, W, ax, r, H } }; for (const k in B) out.slots[k] = B[k].toGeometry();
  Object.assign(C, { white: mat(0xf0f2f0, { r: 0.35, cc: 0.8 }), glassD: mat(0x10181c, { r: 0.04, env: 1.5 }), seatB: mat(0x2b62a8, { r: 0.7 }), int: nightMat(0xffffff, { day: 0.25, night: 2.2, emissive: 0xfff2d8 }) });
  parts.set('bus', out); return out;
}
