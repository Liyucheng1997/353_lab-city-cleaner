// 五款环卫车辆：放样驾驶室（真实玻璃 + 内饰 + 司机）、底盘传动、可动作业装置
import * as THREE from 'three';
import { Batcher, mat, G, V3 } from '../utils.js';
import { Tex, canvasTexture } from '../textures.js';
import { pmat } from '../gfx/texgen.js';
import { rbox, surface, lathe, tube, extrude, mod, curve1, v, v2, lerp } from './geo.js';
import { makeWorker } from './human.js';

const DS = THREE.DoubleSide, PI = Math.PI;
export let M = null;
export function initVehicleMaterials() {
  M = {
    tire: pmat('rubber', { world: false }), tread: mat(0x141416, { r: 0.93 }),
    rim: mat(0xd5d8dc, { r: 0.28, m: 0.85 }), rimYellow: mat(0xf2c12e, { r: 0.38, cc: 0.5 }), rimWhite: mat(0xeceeed, { r: 0.35, cc: 0.4 }),
    chrome: mat(0xf0f2f5, { r: 0.08, m: 1 }), steel: pmat('steel', { world: false }), hyd: mat(0xe6e9ee, { r: 0.12, m: 1 }),
    dark: mat(0x2a2d31, { r: 0.55, m: 0.4 }), black: mat(0x101113, { r: 0.62 }), frame: pmat('iron', { world: false, color: 0xb0b4ba }), plastic: mat(0x1a1b1e, { r: 0.78 }),
    glass: mat(0x0c1418, { r: 0.03, m: 0, t: true, op: 0.3, env: 1.7, glass: true }), glassDark: mat(0x0a0f13, { r: 0.04, m: 0.2, env: 1.5 }), mirror: mat(0xdfe6ea, { r: 0.02, m: 1, env: 1.3 }),
    lens: mat(0xf4f8fa, { r: 0.04, t: true, op: 0.22, env: 1.8, glass: true }), refl: mat(0xf4f6f8, { r: 0.12, m: 1 }),
    head: mat(0xffffff, { e: 0xfff3d6, ei: 1.6, r: 0.1 }), tail: mat(0xb01010, { e: 0xff1010, ei: 0.9, r: 0.18, cc: 1 }), amber: mat(0xf59218, { e: 0xff8a00, ei: 0.7, r: 0.2, cc: 1 }), drl: mat(0xffffff, { e: 0xeaf3ff, ei: 3 }),
    seat: pmat('fabric', { world: false, color: 0x2d3036, n: 0.4 }), trimIn: mat(0x4a4d50, { r: 0.85, side: DS }), dash: mat(0x3a3e43, { r: 0.78 }), screen: (() => { const m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, emissiveMap: Tex.navi, emissiveIntensity: 0.8, roughness: 0.2 }); return m; })(),
    gV: new THREE.MeshStandardMaterial({ map: Tex.gaugeV, emissive: 0xffffff, emissiveMap: Tex.gaugeV, emissiveIntensity: 0.45, roughness: 0.4 }), gR: new THREE.MeshStandardMaterial({ map: Tex.gaugeR, emissive: 0xffffff, emissiveMap: Tex.gaugeR, emissiveIntensity: 0.45, roughness: 0.4 }), needle: mat(0xff3b20, { r: 0.4, e: 0xff2a10, ei: 0.8 }),
    logo: mat(0xffffff, { map: Tex.logo, r: 0.4, t: true, op: 1, po: 2 }), plate: mat(0xffffff, { map: Tex.plate, r: 0.35 }), diamond: pmat('diamond', { world: false }),
    yellow: mat(0xf4bd1c, { r: 0.36, cc: 0.5 }), white: mat(0xf1f1ed, { r: 0.35, cc: 0.6 }), red: mat(0xc0291f, { r: 0.36, cc: 0.6 }), hose: mat(0x1c1d1f, { r: 0.7 }), hoseO: mat(0xe46a17, { r: 0.45 }), brass: mat(0xc79a48, { r: 0.28, m: 0.95 }),
    chev: mat(0xffffff, { map: Tex.chevron, r: 0.3, e: 0x331100, ei: 0.2 }), logoG: mat(0x1f8a4c, { r: 0.4 }), under: mat(0x141517, { r: 0.8, side: DS }),
  };
  return M;
}
const paint = (c, cc = 1, side) => pmat('paint', { world: false, color: c, r: 0.8, cc, ...(side ? { side } : {}) });
const beaconMats = () => [2, 0.1].map(i => new THREE.MeshStandardMaterial({ color: 0xff9a1a, emissive: 0xff7a00, emissiveIntensity: i, roughness: 0.2, transparent: true, opacity: 0.92 }));
const latheX = (pts, seg, crease) => { const g = lathe(pts, seg, crease); g.rotateZ(-PI / 2); return g; };
const bowl = (pts, seg = 24) => new THREE.LatheGeometry([...pts].reverse().map(p => v2(Math.max(p[0], 0.0001), p[1])), seg);

// ======================= 车轮 =======================
const rimR = (r, kind) => r * (kind === 'turf' ? 0.5 : 0.6);
function wheelGeo(r, w, kind) {
  return mod(`wh${r}|${w}|${kind}`, (b) => {
    const ri = rimR(r, kind), c = Math.min(w * 0.28, r * 0.16), p = [[ri, -w * 0.36], [ri + (r - ri) * 0.12, -w * 0.46], [ri + (r - ri) * 0.45, -w * 0.52]];
    for (let i = 0; i <= 5; i++) { const a = -PI / 2 + i / 5 * PI / 2; p.push([r - c + Math.cos(a) * c, -w / 2 + c + Math.sin(a) * c]); }
    for (let i = 0; i <= 5; i++) { const a = i / 5 * PI / 2; p.push([r - c + Math.cos(a) * c, w / 2 - c + Math.sin(a) * c]); }
    p.push([ri + (r - ri) * 0.45, w * 0.52], [ri + (r - ri) * 0.12, w * 0.46], [ri, w * 0.36]);
    b.add(latheX(p, 48), null);
    for (const s of [-1, 1]) for (const k of [0.28, 0.5, 0.72]) b.add(new THREE.TorusGeometry(ri + (r - ri) * k, 0.0045, 5, 48), null, s * w * (k < 0.4 ? 0.49 : 0.512), 0, 0, 0, PI / 2, 0);
  });
}
function treadGeo(r, w, kind) {
  return mod(`tr${r}|${w}|${kind}`, (b) => {
    const turf = kind === 'turf', n = turf ? 22 : Math.round(r * 84), L = r * 6.28 / n;
    for (let i = 0; i < n; i++) for (const row of turf ? [-1, 1] : [-1, 0, 1]) {
      const a = (i + (row ? 0 : 0.5)) / n * PI * 2;
      b.add(rbox(w * (turf ? 0.42 : 0.27), 0.02, L * 0.68, 0.005, 1), null, row * w * (turf ? 0.22 : 0.335), Math.cos(a) * r, Math.sin(a) * r, a, turf ? row * 0.5 : row * 0.12, 0);
      if (row && !turf) b.add(G.box, null, row * w * 0.485, Math.cos(a) * (r - 0.03), Math.sin(a) * (r - 0.03), a, 0, row * 0.7, 0.04, 0.012, L * 0.5);
    }
  });
}
function rimGeo(r, w, kind, concave) {
  const ri = rimR(r, kind);
  return mod(`rim${r}|${w}|${kind}|${concave}`, (b) => {
    const s = new THREE.Shape(); s.absarc(0, 0, ri * 0.93, 0, PI * 2, false);
    const n = kind === 'turf' ? 5 : 10;
    for (let i = 0; i < n; i++) { const a = i / n * 6.2832, h = new THREE.Path(), R = ri * (kind === 'turf' ? 0.13 : 0.095); h.absellipse(Math.cos(a) * ri * 0.69, Math.sin(a) * ri * 0.69, R * 1.15, R * 0.85, 0, PI * 2, true, a); s.holes.push(h); }
    const x = concave ? w * 0.02 : w * 0.2, disc = extrude(s, 0.014, 0.004, 1, 24); disc.rotateY(PI / 2);
    b.add(disc, null, x, 0, 0);
    b.add(latheX([[ri * 1.0, -w * 0.37], [ri * 1.03, w * 0.36], [ri * 1.06, w * 0.39], [ri * 1.04, w * 0.41], [ri * 0.97, w * 0.38], [ri * 0.94, w * 0.3], [ri * 0.93, x]], 40, true), null);
    b.add(new THREE.CylinderGeometry(ri * 0.93, ri * 0.93, w * 0.72, 40, 1, true).rotateZ(PI / 2).scale(-1, 1, 1), null);
    b.add(latheX(concave ? [[ri * 0.44, x], [ri * 0.4, x + w * 0.06], [ri * 0.24, x + w * 0.09], [ri * 0.22, x + w * 0.26], [ri * 0.17, x + w * 0.3], [0.001, x + w * 0.3]] : [[ri * 0.46, x], [ri * 0.4, x + w * 0.1], [ri * 0.24, x + w * 0.14], [ri * 0.21, x + w * 0.24], [ri * 0.12, x + w * 0.27], [0.001, x + w * 0.27]], 28), null);
  });
}
function rimBolts(r, w, kind, concave) {
  const ri = rimR(r, kind), x = concave ? w * 0.02 : w * 0.2;
  return mod(`rb${r}|${w}|${kind}|${concave}`, (b) => {
    const n = kind === 'turf' ? 5 : 10, nut = new THREE.CylinderGeometry(0.5, 0.56, 1, 6);
    for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 6.2832; b.add(nut, null, x + w * 0.05, Math.cos(a) * ri * 0.47, Math.sin(a) * ri * 0.47, a, 0, -PI / 2, ri * 0.085, w * 0.13, ri * 0.085); }
    b.add(G.cyl8, null, x + w * 0.05, ri * 0.84, 0, 0.3, 0, -PI / 2, 0.009, 0.06, 0.009);
  });
}
/** side=+1 左侧(+X 朝外)，-1 右侧 */
export function makeWheel(r, w, rimMat, side = 1, { kind = 'truck', dual = false } = {}) {
  const steer = new THREE.Group(), mirror = new THREE.Group(), spin = new THREE.Group();
  steer.add(mirror); mirror.add(spin);
  if (side < 0) mirror.rotation.y = PI;
  const b = new Batcher();
  b.add(wheelGeo(r, w, kind), M.tire); b.add(treadGeo(r, w, kind), M.tread);
  b.add(rimGeo(r, w, kind, dual), rimMat || M.rim); b.add(rimBolts(r, w, kind, dual), M.chrome);
  b.add(latheX([[r * 0.42, -w * 0.3], [r * 0.42, -w * 0.12], [0.001, -w * 0.12]], 24), M.frame);
  if (dual) { b.add(wheelGeo(r, w, kind), M.tire, -w * 1.12); b.add(treadGeo(r, w, kind), M.tread, -w * 1.12); }
  spin.add(b.build());
  return { steer, spin, r, sign: side };
}

// ======================= 平头驾驶室 =======================
// 周长参数 s：0 前脸中线 → 1 前角起 → 2 侧面起 → 3 后角起 → 4 后墙 → 5 后墙中线；负值为右侧镜像
function cabShape({ hw, zf, zb, tab, RF = 0.2, RB = 0.07, BU = 0.07 }) {
  const HW = curve1(tab.map(t => [t[0], hw * t[1]]), true), ZF = curve1(tab.map(t => [t[0], zf - t[2]]), true);
  return (s0, y) => {
    const sg = s0 < 0 ? -1 : 1, s = Math.abs(s0), w = HW(y), z = ZF(y), zc = z - BU; let x, zz;
    if (s <= 1) { x = (w - RF) * s; zz = z - BU * s * s; }
    else if (s <= 2) { const a = (s - 1) * PI / 2; x = w - RF + Math.sin(a) * RF; zz = zc - RF + Math.cos(a) * RF; }
    else if (s <= 3) { x = w; zz = lerp(zc - RF, zb + RB, s - 2); }
    else if (s <= 4) { const a = (s - 3) * PI / 2; x = w - RB + Math.cos(a) * RB; zz = zb + RB - Math.sin(a) * RB; }
    else { x = (w - RB) * (5 - s); zz = zb; }
    return [sg * x, y, zz];
  };
}
const cabPatch = (P) => (b, m, s0, s1, y0, y1, { off = 0, flip = false, nu = null, ny = null } = {}) =>
  b.add(surface(P, nu || Math.max(2, Math.ceil(Math.abs(s1 - s0) * 9)), ny || Math.max(1, Math.ceil((y1 - y0) * 9)), { u0: s0, u1: s1, v0: y0, v1: y1, offset: off, flip, eps: 0.0015, uv: (s, y, p) => [(Math.abs(s) < 1.5 ? p[0] : p[2]) / 1.6, y / 1.6] }), m);

const decal = (tex) => mat(0xffffff, { map: tex, t: true, op: 1, r: 0.4, po: 2 });
const sideText = (b, tex, x, y, z, w, h, s) => b.add(G.plane, decal(tex), x, y, z, 0, s * PI / 2, 0, w, h, 1);
/** 车身涂装：流线色带 + 文字 */
const livCache = new Map();
function livery(title, sub, c1, c2, fg = '#ffffff') {
  const k = title + sub + c1 + c2 + fg; if (livCache.has(k)) return livCache.get(k);
  const t = canvasTexture(1024, 384, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const wave = (y0, a, th, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, y0); g.bezierCurveTo(w * 0.3, y0 - a, w * 0.6, y0 + a, w, y0 - a * 0.8); g.lineTo(w, y0 - a * 0.8 + th); g.bezierCurveTo(w * 0.6, y0 + a + th * 1.4, w * 0.3, y0 - a + th * 0.8, 0, y0 + th * 0.3); g.fill(); };
    wave(h * 0.72, 60, 70, c1); wave(h * 0.84, 46, 22, c2);
    g.fillStyle = fg; g.textBaseline = 'middle'; g.font = '900 108px "Microsoft YaHei","PingFang SC",sans-serif'; g.fillText(title, 40, h * 0.27);
    g.font = '600 34px Arial, sans-serif'; g.globalAlpha = 0.85; g.fillText(sub, 46, h * 0.5);
  }, { wrap: false });
  livCache.set(k, t); return t;
}

function truckBase(spec) {
  const { L, W, cabL, cabH, cabY, wheelR, wheelW, color, accent } = spec;
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const b = new Batcher(), zf = L / 2, zb = zf - cabL, cy0 = cabY, cy1 = cabY + cabH, hw = W / 2;
  const cabMat = paint(color), accMat = paint(accent);
  const yw0 = cy0 + cabH * 0.43, yw1 = cy0 + cabH * 0.86, yt = cy1 - 0.12;
  const P = cabShape({ hw, zf, zb, tab: [[cy0 - 0.02, 0.975, 0], [cy0 + 0.12, 1, 0], [yw0, 1, 0.02], [yw1, 0.955, 0.2], [yt, 0.93, 0.27], [cy1, 0.9, 0.3]] });
  const put = cabPatch(P), Q = (s, a, c) => s > 0 ? [a, c] : [-c, -a];
  // —— 外壳 ——
  put(b, cabMat, -5, 5, cy0 - 0.02, yw0); put(b, cabMat, -5, 5, yw1, yt, { ny: 2 });
  for (const s of [1, -1]) {
    put(b, cabMat, ...Q(s, 1.52, 2.05), yw0, yw1); put(b, cabMat, ...Q(s, 2.66, 5), yw0, yw1);
    put(b, M.glass, ...Q(s, 2.05, 2.66), yw0, yw1, { off: -0.012 });
    for (const [a, c] of [[2.05, 2.075], [2.635, 2.66]]) put(b, M.black, ...Q(s, a, c), yw0, yw1, { off: 0.004 });
    put(b, M.black, ...Q(s, 2.05, 2.66), yw0 - 0.012, yw0 + 0.018, { off: 0.006, ny: 1 }); put(b, M.black, ...Q(s, 2.05, 2.66), yw1 - 0.02, yw1 + 0.008, { off: 0.004, ny: 1 });
    // 车门缝、腰线、把手、徽标
    for (const a of [1.93, 2.745]) put(b, M.black, ...Q(s, a, a + 0.008), cy0 + 0.02, yw1 + 0.05, { off: 0.0025 });
    put(b, M.black, ...Q(s, 1.93, 2.75), cy0 + 0.02, cy0 + 0.028, { off: 0.0025, ny: 1 });
    put(b, accMat, ...Q(s, 1.25, 3.02), cy0 + 0.07, cy0 + 0.2, { off: 0.004, ny: 1 }); put(b, M.white, ...Q(s, 1.25, 3.02), cy0 + 0.215, cy0 + 0.235, { off: 0.004, ny: 1 });
    const hz = P(2.62, yw0)[2];
    b.add(rbox(0.012, 0.075, 0.2, 0.005), M.black, s * hw, yw0 - 0.13, hz); b.add(rbox(0.026, 0.028, 0.17, 0.011), M.chrome, s * (hw + 0.02), yw0 - 0.12, hz);
    b.add(G.plane, M.logo, s * (hw + 0.006), cy0 + cabH * 0.32, P(2.36, cy0)[2], 0, s * PI / 2, 0, 0.56, 0.28, 1);
    b.add(tube([v(s * (hw + 0.005), cy0 + 0.35, zb + 0.09), v(s * (hw + 0.05), cy0 + 0.39, zb + 0.09), v(s * (hw + 0.05), yw1 - 0.18, zb + 0.09), v(s * (hw * 0.97), yw1 - 0.14, zb + 0.09)], 0.015, { radial: 8 }), M.chrome);
    // 后视镜：双臂 + 主镜 + 广角镜
    const p0 = P(s * 1.75, yw1 - 0.05), p1 = P(s * 1.8, yw0 + 0.02), mx = s * (hw + 0.2), mz = zf - 0.02;
    b.add(tube([v(...p0), v(mx - s * 0.05, yw1 + 0.02, mz), v(mx, yw1 - 0.04, mz)], 0.014, { radial: 8 }), M.black);
    b.add(tube([v(...p1), v(mx - s * 0.05, yw0 + 0.06, mz), v(mx, yw0 + 0.12, mz)], 0.012, { radial: 8 }), M.black);
    b.add(rbox(0.19, 0.4, 0.075, 0.035, 3), M.plastic, mx, yw0 + 0.44, mz, 0, s * 0.16, 0); b.add(rbox(0.165, 0.27, 0.008, 0.003), M.mirror, mx - s * 0.006, yw0 + 0.49, mz - 0.038, 0, s * 0.16, 0); b.add(rbox(0.165, 0.09, 0.008, 0.003), M.mirror, mx - s * 0.006, yw0 + 0.29, mz - 0.038, 0, s * 0.16, 0);
    b.add(rbox(0.012, 0.03, 0.05, 0.005), M.amber, mx + s * 0.095, yw0 + 0.5, mz + 0.01);
  }
  put(b, M.glass, -1.52, 1.52, yw0, yw1, { off: -0.012 });
  put(b, M.black, -1.54, 1.54, yw0 - 0.05, yw0 + 0.028, { off: 0.005, ny: 1 }); put(b, M.black, -1.54, 1.54, yw1 - 0.03, yw1 + 0.01, { off: 0.004, ny: 1 });
  for (const s of [1, -1]) put(b, M.black, ...Q(s, 1.49, 1.53), yw0, yw1, { off: 0.005 });
  // 顶盖
  b.add(surface((s, k) => {
    const p = P(s, yt), rr = 0.11, cz = (zf + zb) / 2 - 0.12, d = Math.hypot(p[0], p[2] - cz) || 1; let f, h;
    if (k < 0.4) { const a = k / 0.4 * PI / 2; f = rr * (1 - Math.cos(a)) / d; h = rr * Math.sin(a); } else { const t = (k - 0.4) / 0.6, f0 = rr / d; f = f0 + (1 - f0) * t; h = rr + 0.045 * t * (2 - t); }
    return [lerp(p[0], 0, f), yt + h, lerp(p[2], cz, f)];
  }, 70, 12, { u0: -5, u1: 5, v1: 0.995, eps: 0.002, uv: (s, k, p) => [p[0] / 1.6, p[2] / 1.6] }), cabMat);
  // 遮阳板、雨刷
  b.add(surface((s, t) => { const p = P(s, yw1 + 0.03 - t * 0.11); return [p[0] * (1 + 0.02 * t), p[1], p[2] + 0.05 + t * 0.12]; }, 20, 3, { u0: -1.35, u1: 1.35, eps: 0.002 }), mat(0x1b2024, { r: 0.25, side: DS }));
  for (const s of [0.62, -0.28]) {
    const a = P(s, yw0 - 0.02), c = P(s - 0.42, yw0 + 0.2), e0 = P(s - 0.75, yw0 + 0.06), e1 = P(s - 0.1, yw0 + 0.34), o = (p, d) => v(p[0], p[1], p[2] + d);
    b.add(G.cyl8, M.black, a[0], a[1], a[2] + 0.02, PI / 2, 0, 0, 0.04, 0.03, 0.04); b.between(G.box, M.black, o(a, 0.035), o(c, 0.03), 0.014); b.between(G.box, M.black, o(e0, 0.02), o(e1, 0.02), 0.012);
  }
  // —— 前脸：格栅 + 徽标 ——
  put(b, M.black, -0.98, 0.98, cy0 + 0.05, cy0 + cabH * 0.27, { off: 0.004 });
  for (let i = 0; i < 5; i++) { const y = cy0 + 0.085 + i * cabH * 0.045; put(b, i === 4 ? M.chrome : M.frame, -0.95, 0.95, y, y + 0.024, { off: 0.022, ny: 1 }); }
  for (const s of [-0.62, 0, 0.62]) put(b, M.dark, s - 0.02, s + 0.02, cy0 + 0.06, cy0 + cabH * 0.26, { off: 0.016 });
  put(b, accMat, -0.97, 0.97, cy0 + cabH * 0.285, cy0 + cabH * 0.305, { off: 0.006, ny: 1 });
  b.add(G.plane, M.logo, 0, cy0 + cabH * 0.355, P(0, cy0 + cabH * 0.355)[2] + 0.006, 0, 0, 0, 0.42, 0.21, 1);
  // —— 保险杠 + 灯组 ——
  const by0 = 0.4, by1 = cy0 - 0.035, BP = cabShape({ hw: hw + 0.015, zf: zf + 0.055, zb: zf - 0.62, RF: 0.2, BU: 0.075, tab: [[by0, 0.975, 0.05], [by0 + 0.09, 1, 0], [by1, 1, 0.02]] }), bp = cabPatch(BP);
  bp(b, cabMat, -3, 3, by0 + 0.12, by1); bp(b, M.plastic, -3, 3, by0, by0 + 0.12); bp(b, M.black, -0.52, 0.52, by0 + 0.16, by1 - 0.1, { off: 0.004 });
  b.add(surface((s, t) => { const p = BP(s, by1); return [p[0] * (1 - t * 0.12), by1 + t * 0.02, p[2] - t * 0.25]; }, 30, 2, { u0: -3, u1: 3, eps: 0.002 }), M.plastic);
  const lh = Math.min(0.17, (by1 - by0) * 0.42), ly = by1 - lh * 0.72;
  const reflG = mod('refl', () => bowl([[0.15, -0.5], [0.6, -0.3], [0.9, 0.05], [1, 0.35]]).rotateX(PI / 2));
  for (const s of [1, -1]) {
    bp(b, M.black, ...Q(s, 0.62, 1.72), ly - lh / 2, ly + lh / 2, { off: 0.005 }); bp(b, M.lens, ...Q(s, 0.62, 1.72), ly - lh / 2, ly + lh / 2, { off: 0.03 });
    bp(b, M.drl, ...Q(s, 0.66, 1.6), ly - lh / 2 + 0.008, ly - lh / 2 + 0.02, { off: 0.014, ny: 1 });
    for (const [k, r] of [[0.78, 0.062], [1.05, 0.052]]) {
      const p = BP(s * k, ly + 0.01); b.add(reflG, M.refl, p[0], p[1], p[2] + 0.008, 0, s * (k > 1 ? 0.3 : 0.12), 0, r, r, r * 0.8); b.add(G.sph8, M.head, p[0], p[1], p[2] + 0.004, 0, 0, 0, r * 0.7);
      b.add(new THREE.TorusGeometry(r * 1.02, 0.006, 6, 24), M.chrome, p[0], p[1], p[2] + 0.014, 0, s * (k > 1 ? 0.3 : 0.12), 0);
    }
    bp(b, M.amber, ...Q(s, 1.4, 1.68), ly - lh * 0.22, ly + lh * 0.4, { off: 0.013 });
    const f = BP(s * 0.8, by0 + 0.08); b.add(G.cyl, M.refl, f[0], f[1] + 0.01, f[2], PI / 2, 0, 0, 0.09, 0.02, 0.09); b.add(G.cyl, M.lens, f[0], f[1] + 0.01, f[2] + 0.012, PI / 2, 0, 0, 0.1, 0.008, 0.1);
  }
  b.add(rbox(0.46, 0.16, 0.012, 0.005), M.black, 0, by0 + 0.21, zf + 0.06); b.add(G.plane, M.plate, 0, by0 + 0.21, zf + 0.0675, 0, 0, 0, 0.44, 0.14, 1);
  for (const s of [-0.35, 0.35]) b.add(new THREE.TorusGeometry(0.035, 0.011, 6, 14), M.yellow, s * hw, by0 + 0.03, zf + 0.05, 0, PI / 2, 0);
  // —— 前轮拱裙板 + 踏步 ——
  const fz = spec.axles[0].z, ar = wheelR + 0.11;
  for (const s of [1, -1]) {
    const sh = new THREE.Shape(), z0 = zb + 0.02, z1 = zf - 0.56, yb = 0.42, yT = cy0 - 0.03, h = Math.sqrt(Math.max(0.01, ar * ar - (yb - wheelR) ** 2));
    const top = Math.min(yT - 0.03, wheelR + ar), A0 = Math.asin((yb - wheelR) / ar), arcY = (a, R) => Math.min(wheelR + Math.sin(a) * R, cy0 - 0.03);
    sh.moveTo(z0, yb); if (fz - h > z0) sh.lineTo(fz - h, yb);
    for (let i = 0; i <= 24; i++) { const a = PI - A0 - (PI - 2 * A0) * i / 24, x = fz + Math.cos(a) * ar, y = wheelR + Math.sin(a) * ar; if (x > z0 + 0.01 && x < z1 - 0.01) sh.lineTo(x, Math.min(y, top)); }
    if (fz + h < z1) sh.lineTo(z1, yb); sh.lineTo(z1, yT); sh.lineTo(z0, yT); sh.closePath();
    const g = extrude(sh, 0.05, 0.008, 1); g.rotateY(-PI / 2); b.add(g, M.plastic, s * (hw - 0.035), 0, 0);
    b.add(surface((u, t) => { const a = lerp(PI - A0, A0, u), R = ar + 0.02 - Math.abs(t - 0.5) * 0.03; return [s * (hw - 0.02 + (t - 0.5) * 0.07), arcY(a, R), fz + Math.cos(a) * R]; }, 24, 4, { flip: s < 0 }), M.black);
    b.add(surface((u, t) => { const a = lerp(PI - A0, A0, u); return [s * (hw - 0.05 - t * (wheelW + 0.2)), arcY(a, ar), fz + Math.cos(a) * ar]; }, 20, 1), M.under);
    for (const y of [0.46, cy0 - 0.13]) b.add(rbox(0.12, 0.03, 0.3, 0.008), M.diamond, s * (hw - 0.02), y, zf - 0.42);
  }
  // —— 顶灯架 + 警灯 ——
  b.add(rbox(W * 0.74, 0.05, 0.26, 0.02), M.plastic, 0, cy1 + 0.035, zf - 0.62); b.add(rbox(W * 0.22, 0.1, 0.22, 0.03), M.white, 0, cy1 + 0.1, zf - 0.62);
  const bm = beaconMats(), lights = [];
  for (const s of [1, -1]) {
    const m = new THREE.Mesh(rbox(W * 0.24, 0.12, 0.22, 0.05, 3), s > 0 ? bm[0] : bm[1]); m.position.set(s * W * 0.235, cy1 + 0.115, zf - 0.62); body.add(m); lights.push(m);
    b.add(rbox(W * 0.2, 0.05, 0.1, 0.02), M.refl, s * W * 0.235, cy1 + 0.09, zf - 0.62);
  }
  for (let i = 0; i < 5; i++) b.add(rbox(0.085, 0.032, 0.05, 0.014), M.amber, (i - 2) * W * 0.17, yt + 0.06, P(0, yt)[2] - 0.05 - Math.abs(i - 2) * 0.012);
  b.between(G.cyl8, M.black, v(-hw * 0.7, cy1 - 0.06, zf - 0.5), v(-hw * 0.72, cy1 + 0.75, zf - 0.75), 0.009);
  // —— 内饰 ——
  put(b, M.trimIn, -5, 5, cy0, yw0, { off: 0.035, flip: true });
  for (const s of [1, -1]) { put(b, M.trimIn, ...Q(s, 1.53, 2.04), yw0, yw1, { off: 0.03, flip: true }); put(b, M.trimIn, ...Q(s, 2.67, 5), yw0, yw1, { off: 0.035, flip: true }); }
  b.add(G.box, M.trimIn, 0, yt - 0.02, (zf + zb) / 2 - 0.1, 0, 0, 0, W * 0.9, 0.02, cabL - 0.42); b.add(G.box, M.dash, 0, cy0 + 0.01, (zf + zb) / 2, 0, 0, 0, W - 0.1, 0.03, cabL - 0.1);
  b.add(rbox(W - 0.16, 0.34, 0.4, 0.08, 3), M.dash, 0, yw0 - 0.17, zf - 0.34); b.add(rbox(0.5, 0.13, 0.22, 0.05), M.dash, 0.47, yw0 + 0.02, zf - 0.42, 0.2, 0, 0);
  for (const x of [0.37, 0.57]) { b.add(new THREE.CircleGeometry(0.058, 32), x > 0.5 ? M.gV : M.gR, x, yw0 + 0.02, zf - 0.534, 0.2, PI, 0); b.add(new THREE.TorusGeometry(0.059, 0.005, 8, 32), M.chrome, x, yw0 + 0.02, zf - 0.538, 0.2, 0, 0); }
  const needles = [0.57, 0.37].map((x) => { const g = new THREE.Group(), n = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.046, 0.002).translate(0, 0.019, 0), M.needle); n.userData.noCast = true; g.position.set(x, yw0 + 0.02, zf - 0.539); g.rotation.set(0.2, PI, 0); g.add(n); body.add(g); return n; });
  b.add(rbox(0.26, 0.16, 0.02, 0.008), M.black, 0.02, yw0 + 0.04, zf - 0.5, 0.2, 0, 0); b.add(G.plane, M.screen, 0.02, yw0 + 0.04, zf - 0.512, 0.2, PI, 0, 0.23, 0.13, 1);
  for (let i = 0; i < 6; i++) b.add(rbox(0.03, 0.02, 0.01, 0.004), i % 3 ? M.dark : M.amber, -0.08 + i * 0.04, yw0 - 0.09, zf - 0.542);
  for (const x of [-0.75, -0.3, 0.78]) b.add(rbox(0.13, 0.06, 0.02, 0.008), M.black, x * hw, yw0 - 0.08, zf - 0.545);
  const sy = yw0 - 0.38, dx = 0.47, dz = zb + 0.42;
  for (const x of [dx, -dx]) {
    b.add(rbox(0.5, 0.14, 0.5, 0.05, 3), M.seat, x, sy - 0.15, dz + 0.08); b.add(rbox(0.48, 0.62, 0.13, 0.05, 3), M.seat, x, sy + 0.2, dz - 0.21, -0.12, 0, 0); b.add(rbox(0.27, 0.17, 0.09, 0.035, 3), M.seat, x, sy + 0.63, dz - 0.26, -0.08, 0, 0);
    b.add(rbox(0.4, Math.max(0.06, sy - 0.22 - cy0), 0.4, 0.02), M.dash, x, (sy - 0.22 + cy0) / 2, dz + 0.05);
  }
  b.add(rbox(0.28, 0.3, 0.7, 0.04), M.dash, 0, cy0 + 0.16, dz + 0.05); b.between(G.cyl8, M.chrome, v(0.08, cy0 + 0.3, dz + 0.3), v(0.1, cy0 + 0.52, dz + 0.24), 0.02); b.add(G.sph8, M.black, 0.1, cy0 + 0.54, dz + 0.24, 0, 0, 0, 0.055);
  const swc = v(dx, yw0 - 0.01, dz + 0.5), stw = new THREE.Group(); stw.position.copy(swc); stw.rotation.x = -0.62;
  { const q = new Batcher(); q.add(new THREE.TorusGeometry(0.205, 0.0165, 10, 36), M.black, 0, 0, 0, PI / 2, 0, 0); for (let i = 0; i < 3; i++) { const a = i * 2.094 + PI / 2; q.between(G.box, M.dark, v(0, -0.015, 0), v(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2), 0.02, 0.034); } q.add(G.cyl, M.dash, 0, -0.012, 0, 0, 0, 0, 0.13, 0.04, 0.13); stw.add(q.build()); }
  body.add(stw); b.between(G.cyl8, M.dash, swc, v(dx, yw0 - 0.32, zf - 0.32), 0.06);
  const hy = swc.y - sy, hzz = swc.z - dz + 0.02, worker = makeWorker({ handL: v(0.17, hy, hzz), handR: v(-0.17, hy, hzz) }); worker.position.set(dx, sy, dz); body.add(worker);

  // —— 底盘 ——
  const ry = wheelR + 0.16, rl = L - 0.45;
  for (const s of [1, -1]) {
    b.add(G.box, M.frame, s * 0.42, ry, -0.12, 0, 0, 0, 0.012, 0.24, rl); for (const k of [1, -1]) b.add(G.box, M.frame, s * 0.38, ry + k * 0.115, -0.12, 0, 0, 0, 0.09, 0.012, rl);
    for (let z = zf - 1; z > -L / 2 + 0.4; z -= 0.28) b.add(G.cyl8, M.dark, s * 0.428, ry + 0.06, z, 0, 0, PI / 2, 0.026, 0.012, 0.026);
  }
  for (let z = zf - 0.7; z > -L / 2 + 0.2; z -= 0.9) b.add(G.box, M.frame, 0, ry, z, 0, 0, 0, 0.8, 0.16, 0.08);
  b.add(rbox(0.7, 0.6, 0.9, 0.08), M.dark, 0, wheelR + 0.24, zf - 1.05); b.between(G.cyl8, M.steel, v(0, wheelR + 0.06, zf - 1.5), v(0, wheelR, spec.axles[1].z), 0.09);
  const wheels = [], rimMat = spec.rimMat || M.rimWhite, spring = mat(0x24272b, { r: 0.6, m: 0.5, side: DS });
  for (const ax of spec.axles) {
    b.add(G.cyl8, M.frame, 0, wheelR - 0.02, ax.z, 0, 0, PI / 2, 0.12, W - 0.7, 0.12);
    if (!ax.front) { b.add(G.sph, M.frame, 0, wheelR, ax.z, 0, 0, 0, 0.42, 0.42, 0.36); b.add(G.cyl, M.frame, 0, wheelR, ax.z + 0.2, PI / 2, 0, 0, 0.2, 0.2, 0.2); }
    for (const s of [1, -1]) {
      for (let i = 0; i < 5; i++) b.add(surface((u, t) => { const z = (u - 0.5) * (1.05 - i * 0.16); return [s * 0.52 + (t - 0.5) * 0.07, wheelR + 0.1 + i * 0.016 + z * z * 0.32, ax.z + z]; }, 10, 1), spring);
      const dual = !ax.front, wh = makeWheel(wheelR, wheelW, rimMat, s, { dual });
      wh.steer.position.set(s * (hw - wheelW / 2 - 0.05), wheelR, ax.z); root.add(wh.steer); wheels.push({ ...wh, front: !!ax.front });
      if (dual) {
        const fw = wheelW * 2.15, fx = s * (hw - fw / 2 + 0.02), R = wheelR + 0.1;
        b.add(surface((u, t) => { const a = lerp(-0.12, PI + 0.12, u); return [fx + (t - 0.5) * fw, wheelR + Math.sin(a) * R, ax.z + Math.cos(a) * R]; }, 22, 1), M.under);
        b.add(surface((u, t) => { const a = lerp(-0.12, PI + 0.12, u); return [s * (hw + 0.02), wheelR + Math.sin(a) * (R - t * 0.05), ax.z + Math.cos(a) * (R - t * 0.05)]; }, 22, 1), M.under);
      }
    }
  }
  const last = spec.axles[spec.axles.length - 1].z;
  for (const s of [1, -1]) { b.add(rbox(wheelW * 2 + 0.06, 0.5, 0.015, 0.006), M.black, s * (hw - wheelW - 0.02), 0.4, last - wheelR - 0.17, 0.05, 0, 0); b.add(G.plane, M.logo, s * (hw - wheelW - 0.02), 0.36, last - wheelR - 0.18, 0.05, PI, 0, 0.3, 0.15, 1); }
  // 轴间：油箱、储气罐、电瓶箱、防护栏
  const g0 = fz - wheelR - 0.28, g1 = spec.axles[1].z + wheelR + 0.24, gl = g0 - g1;
  if (gl > 0.7) {
    const tl = Math.min(1.1, gl * 0.55);
    b.add(rbox(0.46, 0.46, tl, 0.1, 3), M.steel, hw - 0.3, 0.68, g0 - tl / 2 - 0.05); for (const k of [-0.3, 0.3]) b.add(rbox(0.49, 0.49, 0.05, 0.02, 3), M.dark, hw - 0.3, 0.68, g0 - tl / 2 - 0.05 + k * tl); b.add(G.cyl, M.black, hw - 0.3, 0.93, g0 - tl * 0.75, 0, 0, 0, 0.1, 0.04, 0.1);
    b.add(rbox(0.42, 0.34, 0.5, 0.03), M.plastic, -hw + 0.28, 0.7, g0 - 0.35);
    for (let i = 0; i < 2; i++) b.add(mod('airtank', () => lathe([[0.001, -0.5], [0.3, -0.47], [0.5, -0.36], [0.5, 0.36], [0.3, 0.47], [0.001, 0.5]], 20).rotateX(PI / 2)), M.dark, -hw + 0.4, 0.6 + i * 0.2, g1 + 0.35, 0, 0, 0, 0.2, 0.2, 0.6);
    for (const s of [1, -1]) for (const y of [0.47, 0.68, 0.89]) b.add(rbox(0.03, 0.07, gl, 0.01), y < 0.6 ? M.yellow : M.steel, s * (hw - 0.02), y, (g0 + g1) / 2);
  }
  b.add(tube([v(-0.3, 0.5, zf - 1.3), v(-0.62, 0.48, zf - 1.7), v(-0.62, 0.48, g1), v(-0.7, 0.45, g1 - 0.05)], 0.045, { radial: 10 }), M.steel); b.add(rbox(0.26, 0.24, 0.6, 0.1, 3), M.steel, -0.6, 0.5, (g0 + g1) / 2);
  // —— 尾部灯组 ——
  const zr = -L / 2;
  b.add(rbox(W - 0.04, 0.17, 0.1, 0.02), M.frame, 0, 0.62, zr + 0.06); b.add(G.plane, M.chev, 0, 0.62, zr + 0.008, 0, PI, 0, W * 0.5, 0.13, 1);
  for (const s of [1, -1]) {
    b.add(rbox(0.46, 0.17, 0.05, 0.02), M.black, s * (hw - 0.27), 0.8, zr + 0.04);
    [M.tail, M.amber, M.refl].forEach((m, i) => { b.add(G.cyl, m, s * (hw - 0.14 - i * 0.14), 0.8, zr + 0.01, PI / 2, 0, 0, 0.115, 0.022, 0.115); b.add(new THREE.TorusGeometry(0.06, 0.007, 6, 20), M.chrome, s * (hw - 0.14 - i * 0.14), 0.8, zr + 0.002); });
  }
  b.add(rbox(0.46, 0.16, 0.012, 0.005), M.black, 0, 0.8, zr + 0.02); b.add(G.plane, M.plate, 0, 0.8, zr + 0.012, 0, PI, 0, 0.44, 0.14, 1);
  return { root, body, b, wheels, lights, zf, zb, cy0, cy1, cabMat, accMat, hw, beaconMats: bm, stw, worker, needles, eye: v(dx, yw0 + 0.38, dz + 0.16) };
}

const shadows = (r) => r.traverse(o => { if (o.isMesh) { o.castShadow = !o.material.transparent; o.receiveShadow = true; } });
function finishTruck(t, spec, extra = {}) {
  t.body.add(t.b.build());
  const front = spec.axles[0].z, rear = spec.axles.slice(1).reduce((a, x) => a + x.z, 0) / (spec.axles.length - 1);
  const model = {
    root: t.root, body: t.body, wheels: t.wheels, lights: t.lights, parts: { steeringWheel: t.stw, worker: t.worker, needles: t.needles, ...extra }, eye: t.eye,
    dims: { L: spec.L, W: spec.W, H: t.cy1 + 0.3, wheelBase: front - rear, frontAxle: front, rearAxle: rear },
    colliders: [], camDist: spec.L * 1.25 + 3.4, camHeight: 3.9, beaconMats: t.beaconMats,
  };
  const n = Math.max(2, Math.round(spec.L / 2.2));
  for (let i = 0; i < n; i++) model.colliders.push({ z: -spec.L / 2 + spec.W / 2 + (spec.L - spec.W) * i / (n - 1), r: spec.W / 2 + 0.05 });
  shadows(t.root); return model;
}

/** 液压缸：缸筒 + 活塞杆 + 铰耳 */
function cylinder(b, A, B, r = 0.05, k = 0.58) {
  const mid = A.clone().lerp(B, k), col = A.clone().lerp(B, k - 0.03);
  b.between(G.cyl, M.dark, A, mid, r * 2); b.between(G.cyl, M.hyd, mid, B, r * 1.1); b.between(G.cyl, M.steel, col, mid, r * 2.25);
  for (const p of [A, B]) b.add(G.cyl8, M.steel, p.x, p.y, p.z, 0, 0, PI / 2, r * 2, r * 1.6, r * 2);
}
function ladder(b, x, z, y0, y1, w = 0.36, m = M.steel) {
  for (const s of [-1, 1]) b.add(G.cyl8, m, x + s * w / 2, (y0 + y1) / 2, z, 0, 0, 0, 0.032, y1 - y0, 0.032);
  for (let y = y0 + 0.12; y < y1; y += 0.28) b.add(G.cyl8, m, x, y, z, 0, 0, PI / 2, 0.026, w, 0.026);
}
function workLight(b, x, y, z, ry = 0, tilt = 0.3) {
  b.push(x, y, z, tilt, ry, 0); b.add(rbox(0.17, 0.12, 0.08, 0.02), M.plastic); b.add(G.plane, M.refl, 0, 0, 0.041, 0, 0, 0, 0.15, 0.1, 1);
  for (let i = 0; i < 6; i++) b.add(G.sph8, M.head, (i % 3 - 1) * 0.045, (i < 3 ? 1 : -1) * 0.024, 0.042, 0, 0, 0, 0.03, 0.03, 0.012); b.pop();
}

// ======================= 割草机（驾乘式） =======================
export function makeMower() {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const b = new Batcher(), green = paint(0x1f8f35), green2 = paint(0x17702a);
  // 机罩：沿 Z 放样，前低后高的流线外形
  const hW = curve1([[0.16, 0.36], [0.5, 0.37], [0.9, 0.34], [1.1, 0.285], [1.2, 0.21]], true), hT = curve1([[0.16, 0.72], [0.5, 0.735], [0.85, 0.67], [1.05, 0.575], [1.2, 0.42]], true);
  const hood = (z, a) => { const w = hW(z), t = hT(z), y0 = 0.33, q = a * PI, c = Math.cos(q), s = Math.max(0, Math.sin(q)); return [w * Math.sign(c) * Math.pow(Math.abs(c), 0.42), y0 + (t - y0) * Math.pow(s, 0.5), z]; };
  b.add(surface(hood, 26, 28, { u0: 0.16, u1: 1.2, v0: 0.004, v1: 0.996, eps: 0.003, flip: true }), green);
  b.add(surface((a, k) => { const p = hood(1.2, a); return [p[0] * (1 - k), lerp(p[1], 0.36, k), 1.2 + 0.03 * Math.sin(k * 1.57)]; }, 26, 5, { u0: 0.004, u1: 0.996, eps: 0.003 }), green);
  b.add(rbox(0.7, 0.36, 0.03, 0.012), green2, 0, 0.52, 0.17);
  for (const s of [1, -1]) {
    b.add(surface((z, t) => hood(z, s > 0 ? 0.1 + t * 0.035 : 0.9 - t * 0.035), 16, 1, { u0: 0.2, u1: 1.12, offset: 0.004, flip: s > 0, eps: 0.003 }), M.yellow);
    for (let i = 0; i < 6; i++) b.add(rbox(0.016, 0.02, 0.24, 0.006), M.black, s * 0.366, 0.44 + i * 0.032, 0.45);
    const hp = hood(1.09, s > 0 ? 0.3 : 0.7); b.add(G.sph, M.refl, hp[0] * 0.92, hp[1] - 0.045, 1.13, 0, 0, 0, 0.13, 0.085, 0.09); b.add(G.sph, M.lens, hp[0] * 0.92, hp[1] - 0.045, 1.14, 0, 0, 0, 0.14, 0.095, 0.095); b.add(G.sph8, M.head, hp[0] * 0.92, hp[1] - 0.045, 1.155, 0, 0, 0, 0.05);
  }
  b.add(surface(hood, 14, 3, { u0: 0.2, u1: 1.1, v0: 0.485, v1: 0.515, offset: 0.004, eps: 0.003, flip: true }), M.yellow);
  b.add(rbox(0.36, 0.13, 0.05, 0.02), M.black, 0, 0.39, 1.205); for (let i = 0; i < 5; i++) b.add(rbox(0.34, 0.008, 0.02, 0.003), M.chrome, 0, 0.345 + i * 0.022, 1.235);
  b.add(rbox(0.6, 0.07, 0.07, 0.025), M.dark, 0, 0.27, 1.25); for (const s of [-1, 1]) b.add(tube([v(s * 0.27, 0.27, 1.24), v(s * 0.27, 0.5, 1.31), v(s * 0.2, 0.56, 1.31), v(0, 0.56, 1.32)], 0.014, { radial: 8 }), M.dark);
  // 排气
  b.add(tube([v(0.3, 0.6, 0.36), v(0.33, 0.78, 0.36), v(0.33, 1.0, 0.34), v(0.33, 1.05, 0.28)], 0.02, { radial: 10 }), M.chrome); b.add(G.cyl, M.steel, 0.33, 0.84, 0.355, 0, 0, 0, 0.075, 0.18, 0.075);
  // 车架
  for (const s of [1, -1]) b.add(rbox(0.05, 0.09, 1.9, 0.01), M.dark, s * 0.24, 0.29, 0.18); b.add(rbox(0.5, 0.05, 0.05, 0.01), M.dark, 0, 0.24, 0.75);
  b.add(G.cyl8, M.dark, 0, 0.2, 0.75, 0, 0, PI / 2, 0.05, 0.66, 0.05); b.add(rbox(0.36, 0.26, 0.34, 0.05), M.frame, 0, 0.33, -0.45);
  // 仪表台
  b.add(rbox(0.5, 0.36, 0.2, 0.06, 3), M.plastic, 0, 0.68, 0.12, -0.12, 0, 0); b.add(rbox(0.42, 0.13, 0.12, 0.03, 3), M.plastic, 0, 0.87, 0.07, 0.5, 0, 0);
  for (const s of [-0.1, 0.1]) { b.add(G.cyl, M.white, s, 0.905, 0.03, -0.95, 0, 0, 0.09, 0.01, 0.09); b.add(new THREE.TorusGeometry(0.046, 0.005, 6, 24), M.chrome, s, 0.909, 0.026, 0.62, 0, 0); b.add(G.box, M.red, s, 0.912, 0.024, -0.95, s * 6, 0, 0.004, 0.004, 0.05); }
  b.add(rbox(0.03, 0.02, 0.03, 0.008), M.red, 0.19, 0.88, 0.02); b.add(G.cyl8, M.chrome, -0.19, 0.88, 0.02, -0.9, 0, 0, 0.03, 0.02, 0.03); b.between(G.cyl8, M.black, v(-0.24, 0.62, 0.05), v(-0.3, 0.8, 0), 0.016); b.add(G.sph8, M.red, -0.3, 0.81, 0, 0, 0, 0, 0.04);
  b.between(G.cyl8, M.dark, v(0, 0.86, 0.1), v(0, 0.98, 0.0), 0.04);
  // 踏板
  for (const s of [1, -1]) { b.add(rbox(0.27, 0.025, 0.62, 0.008), M.diamond, s * 0.35, 0.3, 0.08); b.add(rbox(0.1, 0.02, 0.13, 0.006), M.black, s * 0.3, 0.37, 0.24, -0.6, 0, 0); b.add(tube([v(s * 0.48, 0.3, -0.2), v(s * 0.49, 0.28, 0.08), v(s * 0.47, 0.32, 0.38)], 0.014, { radial: 6 }), M.dark); }
  // 后挡泥板（曲面）
  const fenderM = paint(0x1f8f35, 1, DS);
  for (const s of [1, -1]) {
    b.add(surface((u, t) => { const a = lerp(-0.15, PI * 0.93, u), R = 0.415 + 0.03 * Math.sin(t * PI); return [s * (0.36 + t * 0.3), 0.34 + Math.sin(a) * R * (1 - 0.03 * t), -0.45 + Math.cos(a) * R]; }, 26, 8, { flip: s > 0 }), fenderM);
    b.add(rbox(0.1, 0.05, 0.03, 0.012), M.tail, s * 0.5, 0.62, -0.79, 0.5, 0, 0); b.add(rbox(0.035, 0.18, 0.035, 0.014), M.black, s * 0.29, 0.86, -0.42); b.add(rbox(0.05, 0.04, 0.3, 0.016), M.seat, s * 0.29, 0.96, -0.34);
  }
  b.add(rbox(0.74, 0.16, 0.72, 0.06, 3), green, 0, 0.6, -0.42); b.add(rbox(0.66, 0.24, 0.1, 0.03), green2, 0, 0.5, -0.8); b.add(rbox(0.14, 0.05, 0.16, 0.015), M.dark, 0, 0.36, -0.88); b.add(G.cyl8, M.chrome, 0, 0.4, -0.93, 0, 0, 0, 0.03, 0.09, 0.03);
  b.add(rbox(0.28, 0.1, 0.01, 0.004), M.black, 0, 0.52, -0.853); b.add(G.plane, M.plate, 0, 0.52, -0.859, 0, PI, 0, 0.26, 0.085, 1);
  // 座椅
  b.add(rbox(0.46, 0.11, 0.44, 0.05, 3), M.seat, 0, 0.73, -0.32); b.add(rbox(0.46, 0.44, 0.11, 0.05, 3), M.seat, 0, 0.97, -0.565, -0.16, 0, 0); for (let i = -1; i <= 1; i++) b.add(rbox(0.12, 0.36, 0.03, 0.014), M.seat, i * 0.13, 0.98, -0.51, -0.16, 0, 0);
  // 防滚架 + 警示灯
  b.add(tube([v(0.4, 0.55, -0.68), v(0.4, 1.68, -0.7), v(0.34, 1.78, -0.7), v(-0.34, 1.78, -0.7), v(-0.4, 1.68, -0.7), v(-0.4, 0.55, -0.68)], 0.025, { radial: 10, smooth: false }), M.dark); b.add(rbox(0.7, 0.05, 0.03, 0.01), M.yellow, 0, 1.45, -0.7);
  b.add(G.cyl, M.plastic, 0, 1.82, -0.7, 0, 0, 0, 0.13, 0.05, 0.13);
  const bm = beaconMats(), beacon = new THREE.Mesh(lathe([[0.06, 0], [0.06, 0.08], [0.045, 0.12], [0.001, 0.13]], 20), bm[0]); beacon.position.set(0, 1.845, -0.7); body.add(beacon);
  const worker = makeWorker({ handL: v(0.15, 0.17, 0.4), handR: v(-0.15, 0.17, 0.4) }); worker.position.set(0, 0.86, -0.33); body.add(worker);
  const wheelG = new THREE.Group(); wheelG.position.set(0, 1.0, 0.03); wheelG.rotation.x = -0.75;
  { const q = new Batcher(); q.add(new THREE.TorusGeometry(0.165, 0.016, 10, 32), M.black, 0, 0, 0, PI / 2, 0, 0); for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.52; q.between(G.box, M.dark, v(0, -0.02, 0), v(Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16), 0.014, 0.026); } q.add(G.cyl, M.yellow, 0, -0.01, 0, 0, 0, 0, 0.07, 0.02, 0.07); wheelG.add(q.build()); } body.add(wheelG);
  // 刀盘：冲压壳体 + 皮带轮护罩 + 防刮轮 + 侧排草口
  const deck = new THREE.Group(); deck.position.set(0, 0, 0.12);
  const db = new Batcher(), dm = paint(0xe9b012), sh = new THREE.Shape();
  sh.moveTo(-0.64, 0.12); sh.quadraticCurveTo(-0.62, 0.36, -0.36, 0.38); sh.lineTo(-0.1, 0.36); sh.quadraticCurveTo(0, 0.44, 0.1, 0.36); sh.lineTo(0.36, 0.38); sh.quadraticCurveTo(0.64, 0.36, 0.64, 0.05); sh.quadraticCurveTo(0.62, -0.3, 0.36, -0.36); sh.lineTo(-0.36, -0.36); sh.quadraticCurveTo(-0.62, -0.3, -0.64, 0.12);
  const dg = extrude(sh, 0.13, 0.03, 3, 16); dg.rotateX(-PI / 2); db.add(dg, dm, 0, 0.175, 0);
  for (const x of [-0.4, 0, 0.4]) { db.add(lathe([[0.15, 0], [0.145, 0.05], [0.12, 0.075], [0.001, 0.08]], 24), M.black, x, 0.235, x ? 0 : 0.06); db.add(G.cyl8, M.chrome, x, 0.325, x ? 0 : 0.06, 0, 0, 0, 0.035, 0.03, 0.035); }
  db.add(rbox(0.8, 0.03, 0.12, 0.012), M.black, 0, 0.27, 0.03); db.add(G.box, M.black, 0, 0.1, 0, 0, 0, 0, 1.2, 0.02, 0.62);
  db.add(rbox(0.36, 0.03, 0.42, 0.012), M.plastic, -0.78, 0.19, 0.02, 0, 0, 0.32); for (const s of [-1, 1]) db.add(rbox(0.34, 0.12, 0.016, 0.006), M.plastic, -0.77, 0.14, 0.02 + s * 0.2, 0, 0, 0.2);
  for (const x of [0.56, -0.5]) for (const z of [0.43, -0.4]) { db.add(latheX([[0.001, -0.5], [0.4, -0.5], [0.5, -0.3], [0.5, 0.3], [0.4, 0.5], [0.001, 0.5]], 18), M.black, x, 0.055, z, 0, 0, 0, 0.055, 0.11, 0.11); db.add(rbox(0.012, 0.16, 0.04, 0.005), M.steel, x + 0.035, 0.12, z); }
  db.add(G.plane, M.chev, 0, 0.245, -0.28, -PI / 2, 0, 0, 0.4, 0.05, 1); deck.add(db.build()); body.add(deck);
  for (const s of [-0.27, 0.27]) b.between(G.box, M.dark, v(s, 0.32, 0.55), v(s, 0.25, 0.2), 0.03);
  body.add(b.build());
  const wheels = [];
  for (const s of [1, -1]) {
    const rw = makeWheel(0.33, 0.25, M.rimYellow, s, { kind: 'turf' }); rw.steer.position.set(s * 0.5, 0.33, -0.45); root.add(rw.steer); wheels.push({ ...rw, front: false });
    const fw = makeWheel(0.2, 0.15, M.rimYellow, s, { kind: 'turf' }); fw.steer.position.set(s * 0.4, 0.2, 0.75); root.add(fw.steer); wheels.push({ ...fw, front: true });
  }
  shadows(root);
  return {
    root, body, wheels, lights: [beacon], beaconMats: bm, parts: { deck, steeringWheel: wheelG, worker }, eye: v(0, 1.72, -0.2),
    dims: { L: 2.1, W: 1.25, H: 1.95, wheelBase: 1.2, frontAxle: 0.75, rearAxle: -0.45 }, colliders: [{ z: 0.5, r: 0.62 }, { z: -0.4, r: 0.64 }], camDist: 5.6, camHeight: 3.0,
  };
}

// ======================= 扫路车 =======================
function makeBrush() {
  const g = new THREE.Group(), spinner = new THREE.Group(); g.add(spinner);
  const b = new Batcher();
  b.add(lathe([[0.001, 0.09], [0.17, 0.09], [0.2, 0.11], [0.2, 0.14], [0.12, 0.17], [0.08, 0.24], [0.001, 0.25]], 28), M.yellow); for (let i = 0; i < 6; i++) { const a = i * 1.047; b.add(G.cyl8, M.chrome, Math.cos(a) * 0.15, 0.16, Math.sin(a) * 0.15, 0, 0, 0, 0.025, 0.02, 0.025); }
  const br = mod('bristle', (q) => { for (let k = 0; k < 5; k++) q.add(tube([v((k - 2) * 0.008, 0.1, 0.1), v((k - 2) * 0.012 + 0.03, 0.05, 0.3), v((k - 2) * 0.018 + 0.1, -0.045, 0.5 + (k % 2) * 0.03)], 0.0035, { radial: 3, seg: 4, caps: false }), null); });
  const m1 = mat(0x26282b, { r: 0.9 }), m2 = mat(0xe06a1a, { r: 0.75 });
  for (let i = 0; i < 64; i++) { const k = 1 - (i % 3) * 0.06; b.add(br, i % 4 === 0 ? m2 : m1, 0, (i % 3) * 0.008, 0, 0, i / 64 * PI * 2, 0, k, 1, k); }
  spinner.add(b.build());
  const a = new Batcher(); a.add(G.cyl, M.dark, 0, 0.33, 0, 0, 0, 0, 0.15, 0.2, 0.15); a.add(G.cyl, M.steel, 0, 0.45, 0, 0, 0, 0, 0.11, 0.06, 0.11);
  a.add(tube([v(0.05, 0.42, 0), v(0.12, 0.55, -0.1), v(0.02, 0.62, -0.32)], 0.014, { radial: 6 }), M.hose); a.add(tube([v(-0.05, 0.42, 0), v(-0.08, 0.56, -0.12), v(-0.05, 0.62, -0.32)], 0.014, { radial: 6 }), M.hose); g.add(a.build());
  return { g, spinner };
}
export function makeSweeper() {
  const spec = { L: 5.3, W: 2.05, cabL: 1.7, cabH: 1.65, cabY: 0.95, wheelR: 0.42, wheelW: 0.24, color: 0xf4f4f1, accent: 0xf07b1a, axles: [{ z: 1.7, front: true }, { z: -1.35 }] };
  const t = truckBase(spec), { b, hw } = t, orange = paint(0xf06a10), orange2 = paint(0xc9520a), white = t.cabMat;
  const zB = -spec.L / 2 + 0.16, zF = t.zb - 0.1, len = zF - zB, zc = (zF + zB) / 2;
  // 料斗：侧视带斜角的箱体
  const sh = new THREE.Shape(); [[zB, 1.12], [zB + 0.5, 0.98], [zF - 0.42, 0.98], [zF, 1.12], [zF, 2.32], [zF - 0.22, 2.56], [zB + 0.36, 2.56], [zB, 2.3]].forEach((p, i) => i ? sh.lineTo(...p) : sh.moveTo(...p)); sh.closePath();
  const bg = extrude(sh, spec.W - 0.02, 0.06, 4); bg.rotateY(-PI / 2); b.add(bg, orange);
  for (const s of [1, -1]) {
    const x = s * (hw + 0.004), pz = zc - len * 0.13;
    // 冲压凹板 + 百叶检修门 + 铰链锁扣
    b.add(rbox(0.03, 1.14, len * 0.52, 0.012), orange2, s * (hw - 0.004), 1.74, pz); b.add(rbox(0.02, 1.05, len * 0.48, 0.008), orange, x + s * 0.004, 1.74, pz);
    b.add(rbox(0.026, 0.9, len * 0.27, 0.012), orange2, s * (hw - 0.002), 1.8, zF - len * 0.21); for (let i = 0; i < 9; i++) b.add(rbox(0.028, 0.045, len * 0.22, 0.008), M.black, x, 1.46 + i * 0.08, zF - len * 0.21, 0, 0, s * 0.5);
    for (const z of [zc - len * 0.33, zc + len * 0.07]) { b.add(rbox(0.05, 0.1, 0.05, 0.012), M.chrome, x + s * 0.02, 1.3, z); b.add(G.cyl8, M.dark, x + s * 0.012, 2.22, z, 0, 0, 0, 0.03, 0.12, 0.03); }
    b.add(rbox(0.016, 0.07, len - 0.5, 0.006), M.white, x, 1.07, zc); b.add(rbox(0.018, 0.03, len - 0.5, 0.006), M.chev, x, 1.0, zc);
    sideText(b, livery('道路清扫', 'STREET SWEEPER · CITY CLEAN', 'rgba(255,255,255,.92)', 'rgba(30,140,76,.95)'), x + s * 0.017, 1.8, pz, len * 0.46, len * 0.46 * 0.375, s);
    for (let z = zB + 0.3; z < zF; z += 0.55) b.add(rbox(0.02, 0.025, 0.09, 0.006), M.amber, x, 0.93, z);
  }
  // 顶部：水箱 + 检修盖 + 风机排风口 + 护栏
  b.add(rbox(spec.W - 0.34, 0.36, len * 0.46, 0.1, 4), white, 0, 2.7, zc + len * 0.12); b.add(lathe([[0.17, 0], [0.17, 0.05], [0.15, 0.08], [0.001, 0.09]], 28), M.dark, 0.42, 2.87, zc + len * 0.18); b.add(rbox(0.12, 0.02, 0.025, 0.006), M.chrome, 0.42, 2.965, zc + len * 0.18);
  b.add(G.cyl24, M.dark, 0, 2.62, zB + 0.62, 0, 0, 0, 0.62, 0.14, 0.62); for (let i = 0; i < 7; i++) b.add(rbox(0.6, 0.018, 0.016, 0.004), M.steel, 0, 2.7, zB + 0.41 + i * 0.07); b.add(G.cyl, M.black, 0, 2.695, zB + 0.62, 0, 0, 0, 0.55, 0.004, 0.55);
  for (const s of [-1, 1]) b.add(tube([v(s * 0.8, 2.54, zB + 0.95), v(s * 0.8, 2.8, zB + 0.95), v(s * 0.8, 2.8, zB + 0.35), v(s * 0.8, 2.54, zB + 0.35)], 0.014, { smooth: false, radial: 8 }), M.yellow);
  // 后门（可开启）+ LED 箭头导流牌
  const rearDoor = new THREE.Group(); rearDoor.position.set(0, 2.42, zB - 0.01);
  const rb = new Batcher(); rb.add(rbox(spec.W - 0.16, 1.24, 0.1, 0.04, 3), orange2, 0, -0.68, -0.05); rb.add(rbox(spec.W - 0.4, 0.98, 0.03, 0.012), orange, 0, -0.7, -0.105); for (const x of [-0.45, 0, 0.45]) rb.add(rbox(0.06, 0.94, 0.05, 0.014), orange2, x, -0.7, -0.118);
  rb.add(G.plane, M.chev, 0, -1.2, -0.125, 0, PI, 0, spec.W - 0.5, 0.13, 1); rb.add(rbox(1.24, 0.44, 0.06, 0.02), M.black, 0, -0.44, -0.16);
  const led = mat(0xffa020, { e: 0xff9a10, ei: 3.2 }), dots = []; for (let i = 0; i < 12; i++) dots.push([-0.42 + i * 0.066, 0]); for (let i = 1; i < 5; i++) dots.push([0.31 - i * 0.05, i * 0.04], [0.31 - i * 0.05, -i * 0.04]); for (const [x, y] of dots) rb.add(G.sph8, led, x, -0.44 + y, -0.192, 0, 0, 0, 0.034, 0.034, 0.014);
  for (const s of [1, -1]) { rb.add(rbox(0.1, 0.3, 0.05, 0.016), M.tail, s * (hw - 0.17), -0.3, -0.12); rb.add(rbox(0.1, 0.1, 0.05, 0.016), M.amber, s * (hw - 0.17), -0.53, -0.12); rb.add(G.cyl8, M.steel, s * 0.6, 0, 0, 0, 0, PI / 2, 0.06, 0.16, 0.06); rb.add(rbox(0.06, 0.16, 0.06, 0.02), M.chrome, s * 0.62, -1.28, -0.1); }
  rearDoor.add(rb.build()); t.body.add(rearDoor);
  // 吸嘴、波纹吸管、喷水管
  b.add(rbox(1.3, 0.16, 0.5, 0.05, 3), M.dark, 0, 0.2, -0.15); for (let i = 0; i < 12; i++) b.add(rbox(0.1, 0.09, 0.014, 0.004), M.hose, -0.6 + i * 0.11, 0.08, 0.11); for (const s of [-1, 1]) b.add(G.cyl, M.black, s * 0.68, 0.09, -0.35, 0, 0, PI / 2, 0.18, 0.05, 0.18);
  b.add(tube(Array.from({ length: 6 }, (_, i) => v(lerp(0.2, 0.32, i / 5), 0.26 + i * 0.16, -0.18 - i * 0.05)), (q) => 0.13 + Math.sin(q * 90) * 0.012, { radial: 16, seg: 46 }), M.hose);
  for (let i = -4; i <= 4; i++) b.add(G.cyl8, M.brass, i * 0.2, 0.42, t.zf + 0.075 - i * i * 0.005, 0.7, 0, 0, 0.02, 0.05, 0.02);
  workLight(b, 0.6, 2.62, zB + 0.12, PI); workLight(b, -0.6, 2.62, zB + 0.12, PI); b.add(rbox(0.09, 0.07, 0.12, 0.02), M.white, 0, 2.62, zB + 0.05); b.add(G.cyl8, M.black, 0, 2.61, zB - 0.02, PI / 2, 0, 0, 0.045, 0.03, 0.045);
  const brushes = [];
  for (const s of [1, -1]) { const br = makeBrush(); br.g.position.set(s * (hw - 0.15), 0.05, t.zf - 0.22); br.g.rotation.set(-0.05, 0, s * -0.05); t.body.add(br.g); brushes.push(br); b.between(rbox(0.09, 1, 0.07, 0.02), M.yellow, v(s * 0.42, 0.52, t.zf - 0.85), v(s * (hw - 0.17), 0.47, t.zf - 0.24), 1); cylinder(b, v(s * 0.4, 0.68, t.zf - 0.7), v(s * (hw - 0.3), 0.52, t.zf - 0.3), 0.024); }
  return finishTruck(t, spec, { brushes, rearDoor });
}

// ======================= 洒水车 =======================
export function makeWaterTruck() {
  const spec = { L: 7.4, W: 2.35, cabL: 1.85, cabH: 1.8, cabY: 1.05, wheelR: 0.5, wheelW: 0.28, color: 0xf4f5f2, accent: 0x1c84c9, axles: [{ z: 2.7, front: true }, { z: -1.75 }, { z: -2.85 }] };
  const t = truckBase(spec), { b, hw } = t, tank = paint(0x1d7fc4), band = paint(0xeef2f3), dk = paint(0x135e96);
  const zF = t.zb - 0.42, zB = -spec.L / 2 + 0.42, len = zF - zB, zc = (zF + zB) / 2, ty = 2.1, rx = 1.12, ry = 0.84;
  const sec = (a) => { const c = Math.cos(a), s = Math.sin(a), n = 2 / 2.7; return [Math.sign(c) * Math.pow(Math.abs(c), n) * rx, Math.sign(s) * Math.pow(Math.abs(s), n) * ry]; };
  const skin = (a0, a1, z0, z1, off, m, nu = 48) => b.add(surface((u, z) => { const p = sec(u); return [p[0], ty + p[1], z]; }, nu, 1, { u0: a0, u1: a1, v0: z0, v1: z1, offset: off, eps: 0.012, uv: (u, z) => [u * 0.6, z / 1.6] }), m);
  skin(0.013, PI * 2 + 0.013, zB, zF, 0, tank, 72);
  for (const [z, d] of [[zF, 1], [zB, -1]]) b.add(surface((u, k) => { const p = sec(u), q = Math.cos(k * PI / 2); return [p[0] * q, ty + p[1] * q, z + d * 0.2 * Math.sin(k * PI / 2)]; }, 72, 10, { u0: 0.013, u1: PI * 2 + 0.013, v1: 0.99, eps: 0.012, flip: d < 0 }), tank);
  for (let i = 0; i < 5; i++) { const z = zB + 0.12 + i * (len - 0.24) / 4; skin(0.013, PI * 2 + 0.013, z - 0.035, z + 0.035, 0.014, dk, 72); }
  for (const s of [1, -1]) {
    const c = s > 0 ? 0 : PI; skin(c - 0.3, c + 0.3, zB + 0.16, zF - 0.16, 0.006, band, 14);
    sideText(b, livery('洒水降尘', 'WATER SPRINKLER · CITY CLEAN', 'rgba(120,205,250,.95)', 'rgba(255,255,255,.95)', '#0f5d97'), s * (rx + 0.012), ty + 0.02, zc, 2.7, 0.92, s);
    // 软管仓 + 侧灯
    b.add(rbox(0.36, 0.3, len * 0.62, 0.05, 3), band, s * (hw - 0.19), 1.3, zc + 0.2);
    for (let i = 0; i < 3; i++) { const z = zc + 0.2 + (i - 1) * len * 0.2; b.add(rbox(0.012, 0.22, len * 0.18, 0.005), M.steel, s * (hw - 0.005), 1.3, z); b.add(rbox(0.02, 0.03, 0.08, 0.008), M.chrome, s * (hw + 0.004), 1.33, z); }
    for (let z = zB + 0.4; z < zF; z += 0.9) b.add(rbox(0.02, 0.03, 0.1, 0.008), M.amber, s * (hw + 0.004), 1.12, z);
  }
  for (const z of [zF - 0.4, zc, zB + 0.4]) for (const s of [-1, 1]) { const q = new THREE.Shape(); q.moveTo(0.35 * s, 0); q.lineTo(0.95 * s, 0.42); q.lineTo(0.5 * s, 0.2); q.lineTo(0.3 * s, 0.14); q.closePath(); b.add(extrude(q, 0.1), M.frame, 0, 1.0, z); }
  b.add(rbox(1.1, 0.16, len, 0.02), M.frame, 0, 1.17, zc);
  // 顶部人孔、走台、护栏
  const top = ty + ry; b.add(lathe([[0.32, 0], [0.32, 0.1], [0.36, 0.1], [0.36, 0.14], [0.3, 0.16], [0.001, 0.2]], 36), M.steel, 0, top - 0.02, zF - 0.7); for (let i = 0; i < 8; i++) { const a = i * 0.785; b.add(G.cyl8, M.chrome, Math.cos(a) * 0.335, top + 0.13, zF - 0.7 + Math.sin(a) * 0.335, 0, 0, 0, 0.035, 0.05, 0.035); } b.add(new THREE.TorusGeometry(0.09, 0.012, 6, 20), M.red, 0, top + 0.2, zF - 0.7, PI / 2, 0, 0);
  b.add(rbox(0.62, 0.03, len - 1.5, 0.008), M.diamond, 0, top + 0.03, zc - 0.45);
  for (const s of [1, -1]) { const x = s * 0.46, z0 = zB + 0.15, z1 = zF - 1.25; b.add(tube([v(x, top - 0.05, z1), v(x, top + 0.55, z1), v(x, top + 0.62, z1 - 0.07), v(x, top + 0.62, z0 + 0.07), v(x, top + 0.55, z0), v(x, top - 0.05, z0)], 0.018, { smooth: false, radial: 8 }), M.yellow); b.between(G.cyl8, M.yellow, v(x, top + 0.33, z0), v(x, top + 0.33, z1), 0.026); for (let i = 1; i < 4; i++) b.add(G.cyl8, M.yellow, x, top + 0.28, lerp(z0, z1, i / 4), 0, 0, 0, 0.03, 0.66, 0.03); }
  ladder(b, 0.6, zB - 0.3, 0.95, top + 0.55, 0.36, M.yellow);
  // 泵房：水泵、管路、阀门、压力表
  b.add(rbox(spec.W - 0.3, 0.1, 0.4, 0.02), M.diamond, 0, 1.22, zF + 0.2); b.add(rbox(0.62, 0.5, 0.34, 0.06, 3), M.red, 0.35, 1.52, zF + 0.22); b.add(G.cyl24, M.steel, -0.2, 1.52, zF + 0.22, PI / 2, 0, 0, 0.42, 0.22, 0.42);
  b.add(tube([v(-0.2, 1.7, zF + 0.22), v(-0.2, 2.1, zF + 0.24), v(-0.45, 2.25, zF + 0.24), v(-0.9, 2.25, zF + 0.24), v(-0.98, 2.0, zF + 0.24), v(-0.98, 1.2, zF + 0.2)], 0.055, { radial: 12, seg: 40 }), M.brass); for (const y of [1.4, 1.95]) b.add(G.cyl, M.dark, -0.98, y, zF + 0.23, 0, 0, 0, 0.16, 0.03, 0.16); b.add(new THREE.TorusGeometry(0.08, 0.012, 6, 18), M.red, -0.98, 1.65, zF + 0.34); b.add(G.cyl, M.white, 0.35, 1.83, zF + 0.3, PI / 2 - 0.4, 0, 0, 0.12, 0.03, 0.12);
  // 尾部喷淋架
  const zr = -spec.L / 2; b.add(tube([v(-hw + 0.02, 0.92, zr - 0.1), v(hw - 0.02, 0.92, zr - 0.1)], 0.045, { radial: 14 }), M.steel); for (const s of [-0.5, 0.5]) b.add(tube([v(s, 0.92, zr - 0.1), v(s, 1.05, zr - 0.02), v(s, 1.2, zr + 0.3)], 0.032, { radial: 10 }), M.steel);
  const fan = mod('fan', (q) => { q.add(G.cyl, null, 0, 0.03, 0, 0, 0, 0, 0.055, 0.07, 0.055); q.add(rbox(0.12, 0.05, 0.035, 0.01), null, 0, -0.02, 0); q.add(rbox(0.15, 0.012, 0.1, 0.004), null, 0, -0.05, -0.03, 0.5, 0, 0); });
  for (let i = 0; i < 8; i++) b.add(fan, M.brass, -0.98 + i * 0.28, 0.86, zr - 0.13, 0.25, 0, 0); for (const s of [1, -1]) { b.add(tube([v(s * (hw - 0.02), 0.92, zr - 0.1), v(s * (hw + 0.04), 0.92, zr + 0.1), v(s * (hw + 0.06), 0.9, zr + 0.4)], 0.032, { radial: 10 }), M.steel); b.add(fan, M.brass, s * (hw + 0.09), 0.86, zr + 0.4, 0, -s * PI / 2, 0); }
  // 雾炮：尾部平台上的风送喷雾机
  b.push(-0.62, 2.0, zB - 0.42, 0.12, PI, 0, 0.62);
  b.add(lathe([[0.42, -0.3], [0.46, -0.28], [0.44, 0.1], [0.36, 0.42], [0.38, 0.45]], 36).rotateX(PI / 2), M.yellow); b.add(bowl([[0.41, -0.3], [0.4, 0.08], [0.32, 0.4], [0.38, 0.45]], 36).rotateX(PI / 2), M.dark); b.add(G.sph, M.dark, 0, 0, 0.02, 0, 0, 0, 0.24, 0.24, 0.5);
  for (let i = 0; i < 7; i++) { const a = i * 0.8976; b.add(rbox(0.1, 0.34, 0.012, 0.005), M.steel, Math.cos(a) * 0.22, Math.sin(a) * 0.22, -0.08, 0, 0.5, a - PI / 2); } b.add(new THREE.TorusGeometry(0.4, 0.016, 8, 36), M.brass, 0, 0, 0.45); for (let i = 0; i < 18; i++) b.add(G.cyl8, M.brass, Math.cos(i * 0.349) * 0.39, Math.sin(i * 0.349) * 0.39, 0.48, PI / 2, 0, 0, 0.02, 0.05, 0.02); b.pop();
  b.add(rbox(0.5, 0.05, 0.4, 0.01), M.diamond, -0.62, 1.6, zB - 0.36); b.between(G.cyl, M.frame, v(-0.62, 1.6, zB - 0.4), v(-0.62, 1.78, zB - 0.42), 0.16); b.between(G.box, M.frame, v(-0.62, 1.58, zB - 0.2), v(-0.62, 1.1, zB + 0.05), 0.08);
  // 侧面卷盘
  const rz = zF - 0.35; b.add(G.cyl24, M.frame, -hw + 0.24, 0.8, rz, 0, 0, PI / 2, 0.24, 0.3, 0.24); for (const s of [-1, 1]) b.add(new THREE.TorusGeometry(0.27, 0.014, 8, 32), M.red, -hw + 0.24 + s * 0.16, 0.8, rz, 0, PI / 2, 0); for (let i = 0; i < 8; i++) b.add(new THREE.TorusGeometry(0.17 + (i % 2) * 0.025, 0.02, 6, 24), M.hoseO, -hw + 0.12 + i * 0.034, 0.8, rz, 0, PI / 2, 0);
  workLight(b, 0.95, 2.55, zB - 0.22, PI); return finishTruck(t, spec, {});
}

// ======================= 垃圾收运车（侧装式机械臂） =======================
export function makeGarbageTruck() {
  const spec = { L: 7.6, W: 2.4, cabL: 1.85, cabH: 1.8, cabY: 1.05, wheelR: 0.5, wheelW: 0.28, color: 0xf4f5f2, accent: 0x1f8a4c, axles: [{ z: 2.8, front: true }, { z: -2.1 }] };
  const t = truckBase(spec), { b, hw } = t, green = paint(0x1e8c49), dg = paint(0x14693a);
  const zF = t.zb - 0.15, zB = -spec.L / 2 + 0.75, len = zF - zB, zc = (zF + zB) / 2, hz = zF - 0.75;
  // 箱体：圆角微鼓截面，前段为开口料斗
  const y0 = 1.18, y1 = 3.42, zBody = zF - 1.55, box = (z0, z1, m, top = true) => {
    const s = new THREE.Shape(), w = hw - 0.03, r = 0.16; s.moveTo(-w + 0.1, y0); s.lineTo(w - 0.1, y0); s.quadraticCurveTo(w, y0, w, y0 + 0.12);
    if (top) { s.quadraticCurveTo(w + 0.03, (y0 + y1) / 2, w, y1 - r); s.quadraticCurveTo(w, y1, w - r, y1); s.quadraticCurveTo(0, y1 + 0.07, -w + r, y1); s.quadraticCurveTo(-w, y1, -w, y1 - r); }
    else { s.quadraticCurveTo(w + 0.03, (y0 + y1) / 2, w, y1); s.lineTo(w - 0.09, y1); s.lineTo(w - 0.09, y0 + 0.2); s.lineTo(-w + 0.09, y0 + 0.2); s.lineTo(-w + 0.09, y1); s.lineTo(-w, y1); }
    s.quadraticCurveTo(-w - 0.03, (y0 + y1) / 2, -w, y0 + 0.12); s.quadraticCurveTo(-w, y0, -w + 0.1, y0);
    b.add(extrude(s, z1 - z0, 0.02, 2, 10), m, 0, 0, (z0 + z1) / 2);
  };
  box(zB, zBody, green); box(zBody - 0.01, zF - 0.02, green, false);
  b.add(rbox(spec.W - 0.1, y1 - y0, 0.08, 0.02), green, 0, (y0 + y1) / 2, zF - 0.05); b.add(rbox(spec.W - 0.24, 1.1, 0.05, 0.01), M.steel, 0, 2.1, zBody + 0.12, 0.25, 0, 0); b.add(rbox(spec.W - 0.24, 0.1, 1.3, 0.02), M.steel, 0, 1.6, hz);
  // 加强筋、棱线、涂装
  for (let i = 0; i < 9; i++) { const z = zB + 0.2 + i * (zBody - zB - 0.35) / 8; for (const s of [1, -1]) b.add(rbox(0.06, 1.98, 0.09, 0.018), dg, s * (hw + 0.012), 2.3, z); b.add(rbox(spec.W - 0.36, 0.05, 0.08, 0.014), dg, 0, y1 + 0.05, z); }
  for (const s of [1, -1]) {
    b.add(rbox(0.07, 0.12, len, 0.02), dg, s * (hw + 0.008), 1.27, zc); b.add(rbox(0.06, 0.1, len, 0.02), dg, s * hw, 3.36, zc); b.add(rbox(0.012, 0.055, len - 0.2, 0.004), M.chev, s * (hw + 0.045), 1.27, zc);
    const pz = (zB + zBody) / 2 - 0.05, pw = zBody - zB - 0.55; b.add(rbox(0.05, 1.16, pw, 0.012), t.cabMat, s * (hw + 0.035), 2.42, pz);
    sideText(b, livery(s > 0 ? '垃圾分类' : '城市环卫', s > 0 ? 'KEEP OUR CITY CLEAN' : 'REFUSE COLLECTION', 'rgba(38,160,84,.95)', 'rgba(247,178,40,.95)', '#156b3b'), s * (hw + 0.063), 2.42, pz, pw * 0.94, Math.min(1.1, pw * 0.94 * 0.375), s);
    for (let z = zB + 0.3; z < zF; z += 0.95) b.add(rbox(0.02, 0.035, 0.11, 0.008), M.amber, s * (hw + 0.045), 1.12, z);
  }
  // 右侧料口导板 + 料斗沿
  b.add(rbox(0.36, 0.05, 1.42, 0.014), M.steel, -hw - 0.12, 3.5, hz, 0, 0, -0.55); for (const s of [-1, 1]) b.add(rbox(0.4, 0.3, 0.03, 0.01), M.steel, -hw - 0.02, 3.42, hz + s * 0.72, 0, 0, -0.4);
  b.add(rbox(0.1, 0.09, 1.52, 0.02), M.yellow, hw - 0.06, 3.46, hz); b.add(rbox(spec.W, 0.09, 0.09, 0.02), M.yellow, 0, 3.46, zF - 0.06);
  // 顶部推铲液压缸 + 摄像头 + 爬梯
  for (const s of [-0.5, 0.5]) cylinder(b, v(s, y1 + 0.13, zBody + 0.05), v(s, y1 + 0.13, zBody - 1.5), 0.055, 0.6); b.add(rbox(0.12, 0.09, 0.14, 0.02), M.white, 0, y1 + 0.12, zB + 0.12); ladder(b, hw - 0.35, zF + 0.02, 1.3, 3.4, 0.32, M.yellow);
  // 尾门（可开启）
  const tailgate = new THREE.Group(); tailgate.position.set(0, 3.42, zB);
  const tb = new Batcher(), ts = new THREE.Shape(); [[0, 0.04], [-0.42, -0.08], [-0.72, -0.62], [-0.74, -1.6], [-0.5, -2.3], [0, -2.32]].forEach((p, i) => i ? ts.lineTo(...p) : ts.moveTo(...p)); ts.closePath(); const tg = extrude(ts, spec.W + 0.02, 0.05, 4); tg.rotateY(-PI / 2); tb.add(tg, dg);
  for (const s of [1, -1]) {
    tb.add(rbox(0.05, 1.7, 0.1, 0.02), green, s * (hw + 0.025), -1.1, -0.36); tb.add(rbox(0.05, 0.1, 0.62, 0.02), green, s * (hw + 0.025), -1.1, -0.36); tb.add(rbox(0.17, 0.52, 0.05, 0.02), M.black, s * (hw - 0.14), -1.12, -0.77);
    [M.tail, M.tail, M.amber, M.refl].forEach((m, i) => tb.add(rbox(0.13, 0.1, 0.03, 0.014), m, s * (hw - 0.14), -0.93 - i * 0.125, -0.795)); cylinder(tb, v(s * (hw + 0.07), -1.5, -0.12), v(s * (hw + 0.07), -0.16, 0.34), 0.05);
  }
  tb.add(rbox(1.5, 0.62, 0.03, 0.012), green, 0, -1.0, -0.765); tb.add(G.plane, decal(livery('城市环卫', 'CITY CLEAN SERVICE', 'rgba(60,190,110,.9)', 'rgba(247,178,40,.95)')), 0, -1.0, -0.785, 0, PI, 0, 1.4, 0.52, 1);
  tb.add(G.plane, M.chev, 0, -1.5, -0.775, 0, PI, 0, spec.W - 0.4, 0.2, 1); tb.add(rbox(0.46, 0.16, 0.014, 0.005), M.black, 0, -1.78, -0.7, 0.32, 0, 0); tb.add(G.plane, M.plate, 0, -1.78, -0.712, -0.32, PI, 0, 0.44, 0.14, 1); tb.add(rbox(spec.W * 0.7, 0.05, 0.05, 0.02), M.chrome, 0, -1.95, -0.68);
  tailgate.add(tb.build()); t.body.add(tailgate);
  // —— 机械臂：底座 + 大臂 + 伸缩小臂 + 夹爪 ——
  const armBase = v(-hw - 0.05, 1.55, hz), ab = new Batcher();
  ab.add(rbox(0.26, 0.56, 0.7, 0.04), M.dark, armBase.x + 0.14, armBase.y - 0.02, armBase.z); for (const s of [-1, 1]) ab.add(rbox(0.3, 0.32, 0.05, 0.02), M.yellow, armBase.x, armBase.y, armBase.z + s * 0.19); ab.add(G.cyl, M.steel, armBase.x, armBase.y, armBase.z, PI / 2, 0, 0, 0.12, 0.52, 0.12); ab.add(tube([v(armBase.x + 0.05, 1.3, hz + 0.3), v(armBase.x - 0.05, 1.1, hz + 0.42), v(armBase.x + 0.2, 0.95, hz + 0.5)], 0.02, { radial: 6 }), M.hose); t.body.add(ab.build());
  const L1 = 1.5, L2 = 1.45;
  const link = (l, w, h, extra) => { const g = new THREE.Group(), q = new Batcher(); q.add(rbox(w, h, l, 0.03), M.yellow, 0, 0, l / 2); for (const s of [-1, 1]) q.add(rbox(0.018, h * 1.35, l * 0.24, 0.008), M.dark, s * (w / 2 + 0.006), 0, l * 0.05); q.add(G.cyl, M.steel, 0, 0, 0, 0, 0, PI / 2, h * 0.9, w * 1.5, h * 0.9); if (extra) extra(q); g.add(q.build()); t.body.add(g); return g; };
  const boom = link(L1, 0.17, 0.21, (q) => { cylinder(q, v(0, 0.17, 0.15), v(0, 0.17, L1 - 0.15), 0.035); q.add(tube([v(0.1, 0.05, 0.1), v(0.12, 0.09, 0.7), v(0.1, 0.05, L1 - 0.05)], 0.012, { radial: 5 }), M.hose); for (const s of [-1, 1]) q.add(rbox(0.004, 0.1, 0.7, 0.001), M.chev, s * 0.088, 0, L1 * 0.55); });
  const boom2 = link(L2, 0.14, 0.17, (q) => q.add(rbox(0.16, 0.19, 0.1, 0.02), M.dark, 0, 0, L2 - 0.06)), boom3 = new THREE.Group();
  { const q = new Batcher(); q.add(rbox(0.095, 0.12, 1.3, 0.015), M.hyd, 0, 0, -0.65); q.add(G.cyl, M.steel, 0, 0, 0, 0, 0, PI / 2, 0.13, 0.16, 0.13); boom3.add(q.build()); } t.body.add(boom3);
  const gripper = new THREE.Group(), gb = new Batcher(); gb.add(rbox(0.1, 0.42, 0.78, 0.03), M.dark, 0.02, 0, 0); gb.add(rbox(0.05, 0.3, 0.6, 0.02), M.yellow, -0.05, 0, 0); for (const y of [-0.12, 0.12]) gb.add(rbox(0.05, 0.05, 0.56, 0.02), M.hose, -0.085, y, 0);
  for (const s of [-1, 1]) { gb.add(G.cyl, M.steel, -0.03, 0, s * 0.35, 0, 0, 0, 0.1, 0.4, 0.1); cylinder(gb, v(0.09, 0, s * 0.05), v(0.03, 0, s * 0.33), 0.028); } gripper.add(gb.build());
  const claws = []; for (const s of [1, -1]) { const c = new THREE.Group(); c.position.set(-0.05, 0, s * 0.35); const cb = new Batcher(); for (const y of [-0.1, 0.1]) { cb.add(tube([v(0, y, 0), v(-0.18, y, s * 0.07), v(-0.42, y, s * 0.05), v(-0.6, y, -s * 0.1)], 0.028, { radial: 8, seg: 16 }), M.yellow); cb.add(G.sph8, M.hose, -0.6, y, -s * 0.1, 0, 0, 0, 0.075); } cb.add(rbox(0.04, 0.24, 0.05, 0.012), M.dark, -0.32, 0, s * 0.07); c.add(cb.build()); gripper.add(c); claws.push(c); } t.body.add(gripper);
  const model = finishTruck(t, spec, { tailgate, boom, gripper, claws, armBase, hopperPoint: v(-hw + 0.3, 3.9, hz) });
  const _z = v(0, 0, 1), d = v(0, 0, 0), h = v(0, 0, 0), E = v(0, 0, 0), wr = v(0, 0, 0);
  const aim = (g, A, B) => { g.position.copy(A); g.quaternion.setFromUnitVectors(_z, h.subVectors(B, A).normalize()); };
  model.setArm = (gp) => {
    gripper.position.copy(gp); wr.set(gp.x + 0.1, gp.y, gp.z); d.subVectors(wr, armBase);
    const D = Math.max(0.12, d.length()), ext = Math.max(0, D - (L1 + L2 - 0.12)), l2 = L2 + ext, a = Math.max(-L1, Math.min(L1, (L1 * L1 - l2 * l2 + D * D) / (2 * D)));
    d.normalize(); const perp = v(-0.55, 1, 0.001); perp.addScaledVector(d, -perp.dot(d)).normalize();
    E.copy(armBase).addScaledVector(d, a).addScaledVector(perp, Math.sqrt(Math.max(0, L1 * L1 - a * a)));
    aim(boom, armBase, E); aim(boom2, E, wr); boom3.position.copy(wr); boom3.quaternion.copy(boom2.quaternion); boom3.visible = ext > 0.02;
  };
  model.restArm = v(-hw - 0.36, 1.2, hz); model.setArm(model.restArm); return model;
}

// ======================= 管道疏通车 =======================
export function makeJetter() {
  const spec = { L: 7.2, W: 2.35, cabL: 1.85, cabH: 1.8, cabY: 1.05, wheelR: 0.5, wheelW: 0.28, color: 0xf6c21a, accent: 0x1d5fb8, axles: [{ z: 2.6, front: true }, { z: -2.0 }] };
  const t = truckBase(spec), { b, hw } = t, blue = paint(0x1a56ab), dk = paint(0x123e7d), yel = t.cabMat;
  const zF = t.zb - 0.18, tl = 2.75, tz = zF - tl / 2, ty = 2.12, R = 0.98;
  // 圆柱水罐 + 封头 + 箍带
  b.add(lathe([[0.001, -tl / 2 - 0.02], [R * 0.55, -tl / 2 + 0.02], [R * 0.9, -tl / 2 + 0.14], [R, -tl / 2 + 0.28], [R, tl / 2 - 0.28], [R * 0.9, tl / 2 - 0.14], [R * 0.55, tl / 2 - 0.02], [0.001, tl / 2 + 0.02]], 64).rotateX(PI / 2), blue, 0, ty, tz, 0, 0, 0, 1.12, 0.94, 1);
  for (const k of [-0.9, 0, 0.9]) b.add(lathe([[R, -0.05], [R + 0.02, -0.04], [R + 0.02, 0.04], [R, 0.05]], 64).rotateX(PI / 2), M.steel, 0, ty, tz + k, 0, 0, 0, 1.12, 0.94, 1);
  for (const s of [1, -1]) {
    b.add(rbox(0.04, 0.72, tl - 0.65, 0.015), yel, s * (R * 1.12 - 0.01), ty + 0.02, tz); sideText(b, livery('管道疏通', 'HIGH PRESSURE JETTING', 'rgba(29,95,184,.95)', 'rgba(20,60,120,.95)', '#17418a'), s * (R * 1.12 + 0.014), ty + 0.02, tz, 2.0, 0.7, s);
    // 铝合金工具箱
    b.add(rbox(0.44, 0.52, tl + 0.05, 0.03), M.steel, s * (hw - 0.23), 1.0, tz);
    for (let i = 0; i < 3; i++) { const z = tz + (i - 1) * tl / 3.05; b.add(rbox(0.02, 0.44, tl / 3.3, 0.008), M.diamond, s * hw, 1.0, z); b.add(rbox(0.026, 0.05, 0.11, 0.01), M.black, s * (hw + 0.008), 1.13, z); b.add(rbox(0.03, 0.022, 0.08, 0.008), M.chrome, s * (hw + 0.018), 1.13, z); } b.add(rbox(0.012, 0.05, tl, 0.004), M.chev, s * (hw + 0.004), 0.71, tz);
  }
  b.add(lathe([[0.26, 0], [0.26, 0.09], [0.3, 0.09], [0.3, 0.13], [0.24, 0.15], [0.001, 0.18]], 30), M.steel, 0, ty + R * 0.93, tz + 0.6); b.add(rbox(0.5, 0.03, tl - 0.4, 0.008), M.diamond, 0, ty + R * 0.94 + 0.02, tz - 0.05); for (const s of [-0.42, 0.42]) b.add(tube([v(s, ty + 0.85, tz + 1), v(s, ty + 1.4, tz + 1), v(s, ty + 1.4, tz - 1), v(s, ty + 0.85, tz - 1)], 0.017, { smooth: false, radial: 8 }), M.yellow);
  b.add(rbox(1.0, 0.24, tl, 0.02), M.frame, 0, 1.08, tz);
  // 后甲板 + 控制柜 + 高压泵
  const dz0 = zF - tl - 0.05, dz1 = -spec.L / 2 + 0.05, dzc = (dz0 + dz1) / 2; b.add(rbox(spec.W, 0.08, dz0 - dz1, 0.015), M.diamond, 0, 1.3, dzc); b.add(rbox(spec.W, 0.14, 0.06, 0.015), blue, 0, 1.24, dz1); b.add(G.plane, M.chev, 0, 1.24, dz1 - 0.032, 0, PI, 0, spec.W - 0.05, 0.12, 1);
  b.add(rbox(0.36, 0.86, 0.34, 0.04, 3), yel, hw - 0.24, 1.77, dz0 - 0.24); b.add(rbox(0.28, 0.32, 0.01, 0.004), M.black, hw - 0.24, 1.98, dz0 - 0.415);
  for (let i = 0; i < 4; i++) b.add(G.cyl, i < 2 ? M.white : [M.red, M.logoG][i - 2], hw - 0.31 + (i % 2) * 0.14, 2.06 - (i >> 1) * 0.15, dz0 - 0.425, PI / 2, 0, 0, i < 2 ? 0.095 : 0.05, 0.014, i < 2 ? 0.095 : 0.05);
  for (let i = 0; i < 3; i++) { b.between(G.cyl8, M.chrome, v(hw - 0.32 + i * 0.08, 1.72, dz0 - 0.42), v(hw - 0.32 + i * 0.08, 1.78, dz0 - 0.5), 0.016); b.add(G.sph8, M.black, hw - 0.32 + i * 0.08, 1.785, dz0 - 0.51, 0, 0, 0, 0.035); }
  b.add(rbox(0.42, 0.38, 0.4, 0.05, 3), M.red, -hw + 0.3, 1.53, dz0 - 0.26); for (let i = 0; i < 3; i++) b.add(G.cyl, M.steel, -hw + 0.17 + i * 0.13, 1.78, dz0 - 0.26, 0, 0, 0, 0.09, 0.14, 0.09); b.add(tube([v(-hw + 0.3, 1.86, dz0 - 0.26), v(-hw + 0.3, 2.02, dz0 - 0.3), v(-0.7, 2.0, dz0 - 0.5), v(-0.76, 2.2, dz1 + 1.05)], 0.028, { radial: 8 }), M.hose);
  // 卷管器：螺旋缠绕的高压软管
  const reel = new THREE.Group(), reelZ = dz1 + 1.0, reelY = 2.24; reel.position.set(0, reelY, reelZ); const rb = new Batcher(); rb.add(G.cyl24, M.dark, 0, 0, 0, 0, 0, PI / 2, 0.66, 1.24, 0.66);
  for (const s of [1, -1]) { rb.add(new THREE.TorusGeometry(0.8, 0.026, 10, 56), M.yellow, s * 0.64, 0, 0, 0, PI / 2, 0); rb.add(new THREE.TorusGeometry(0.5, 0.016, 8, 40), M.yellow, s * 0.64, 0, 0, 0, PI / 2, 0); for (let k = 0; k < 8; k++) { const a = k * 0.7854; rb.between(rbox(0.03, 1, 0.06, 0.01), M.yellow, v(s * 0.64, Math.cos(a) * 0.12, Math.sin(a) * 0.12), v(s * 0.64, Math.cos(a) * 0.79, Math.sin(a) * 0.79), 1); } rb.add(G.cyl, M.steel, s * 0.68, 0, 0, 0, 0, PI / 2, 0.26, 0.09, 0.26); }
  { const N = 3, turns = 18, pts = []; for (let l = 0; l < N; l++) for (let i = 0; i <= turns * 14; i++) { const q = i / (turns * 14), a = q * turns * 6.2832, r = 0.37 + l * 0.062; pts.push(v((l % 2 ? 1 - q : q) * 1.16 - 0.58, Math.cos(a) * r, Math.sin(a) * r)); } rb.add(tube(pts, 0.031, { radial: 6, smooth: false }), M.hoseO); } reel.add(rb.build()); t.body.add(reel);
  for (const s of [1, -1]) { for (const k of [-0.55, 0.55]) b.between(rbox(0.09, 1, 0.09, 0.02), dk, v(s * 0.8, 1.34, reelZ + k), v(s * 0.8, reelY, reelZ), 1); b.add(G.cyl, M.steel, s * 0.8, reelY, reelZ, 0, 0, PI / 2, 0.2, 0.12, 0.2); b.add(rbox(0.12, 0.05, 1.3, 0.015), dk, s * 0.8, 1.37, reelZ); } b.add(rbox(0.22, 0.24, 0.3, 0.04), M.dark, -0.95, reelY, reelZ);
  // 导管臂 + 导轮 + 喷头
  const tipZ = dz1 - 0.25; b.between(rbox(0.13, 1, 0.13, 0.025), M.yellow, v(0, 1.36, dz1 + 0.15), v(0, 3.1, tipZ), 1); cylinder(b, v(0.12, 1.42, dz1 + 0.34), v(0.08, 2.4, dz1 + 0.0), 0.04); for (const s of [-1, 1]) b.add(rbox(0.02, 0.3, 0.34, 0.008), M.dark, s * 0.085, 3.1, tipZ);
  b.add(latheX([[0.001, -0.5], [1, -0.5], [1, -0.36], [0.78, -0.1], [0.78, 0.1], [1, 0.36], [1, 0.5], [0.001, 0.5]], 32, true), M.steel, 0, 3.1, tipZ, 0, 0, 0, 0.12, 0.19, 0.19); b.add(tube([v(0.1, reelY + 0.5, reelZ), v(0.05, 2.95, reelZ - 0.5), v(0, 3.29, tipZ + 0.04), v(0, 3.16, tipZ - 0.19), v(0, 2.6, tipZ - 0.2)], 0.031, { radial: 8, seg: 30 }), M.hoseO); b.add(lathe([[0.001, -0.09], [0.03, -0.08], [0.045, -0.02], [0.045, 0.07], [0.03, 0.09], [0.001, 0.09]], 18), M.brass, 0, 2.52, tipZ - 0.2);
  // 锥桶 + 工作灯
  const mc = mod('minicone', () => lathe([[0.001, 0.42], [0.03, 0.42], [0.11, 0.03], [0.16, 0.03], [0.16, 0], [0.001, 0]], 20));
  for (const x of [-0.98, 0.98]) for (let i = 0; i < 3; i++) b.add(mc, M.hoseO, x, 1.35 + i * 0.09, dz1 + 0.24);
  workLight(b, 0.55, 2.75, dz0 - 0.05, PI, 0.5); workLight(b, -0.55, 2.75, dz0 - 0.05, PI, 0.5); return finishTruck(t, spec, { reel, hoseOrigin: v(0, 3.0, tipZ - 0.2) });
}
