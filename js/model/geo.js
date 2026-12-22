// 建模工具箱：放样、扫掠、车削、网格曲面、倒角盒、矩形环线脚等
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Batcher, V3 } from '../utils.js';

export const v = (x, y, z) => new V3(x, y, z);
export const v2 = (x, y) => new THREE.Vector2(x, y);

const rbCache = new Map();
export function rbox(w, h, d, r = 0.05, seg = 2) {
  const k = `${w.toFixed(4)}|${h.toFixed(4)}|${d.toFixed(4)}|${r}|${seg}`;
  let g = rbCache.get(k);
  if (!g) { g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)); rbCache.set(k, g); }
  return g;
}

/** 参数曲面 fn(u,v)->[x,y,z]；法线由有限差分求得，接缝处连续 */
export function surface(fn, nu, nv, { flip = false, uv = null, eps = 0.0005, u0 = 0, u1 = 1, v0 = 0, v1 = 1, offset = 0 } = {}) {
  const P = [], N = [], U = [], I = [];
  const a = new V3(), b = new V3(), n = new V3();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const s = u0 + (u1 - u0) * i / nu, t = v0 + (v1 - v0) * j / nv;
    const p = fn(s, t), ok = (q) => (Number.isNaN(q[0] + q[1] + q[2]) ? p : q); // 定义域边界外取单侧差分
    const pa = ok(fn(s + eps, t)), pb = ok(fn(s - eps, t)), qa = ok(fn(s, t + eps)), qb = ok(fn(s, t - eps));
    a.set(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]); b.set(qa[0] - qb[0], qa[1] - qb[1], qa[2] - qb[2]);
    n.crossVectors(a, b); if (n.lengthSq() < 1e-16) n.set(0, 1, 0); n.normalize(); if (flip) n.negate();
    P.push(p[0] + n.x * offset, p[1] + n.y * offset, p[2] + n.z * offset); N.push(n.x, n.y, n.z);
    const w = uv ? uv(s, t, p) : [i / nu, j / nv]; U.push(w[0], w[1]);
  }
  const W = nu + 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const k = j * W + i;
    if (flip) I.push(k, k + W, k + 1, k + 1, k + W, k + W + 1); else I.push(k, k + 1, k + W, k + 1, k + W + 1, k + W);
  }
  return make(P, N, U, I);
}
export function make(P, N, U, I) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  if (N) g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U || new Array(P.length / 3 * 2).fill(0), 2));
  if (I) g.setIndex(I);
  if (!N) g.computeVertexNormals();
  return g;
}

/** 车削：pts 为 [r, y]，自动判定朝外；crease 时每段独立法线（硬边） */
export function lathe(pts, seg = 32, crease = false) {
  const q = [...pts, [0, pts[pts.length - 1][1]], [0, pts[0][1]]]; let A = 0;
  for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; A += a[0] * b[1] - b[0] * a[1]; }
  if (A < 0) pts = [...pts].reverse();
  if (!crease) return new THREE.LatheGeometry(pts.map(p => v2(Math.max(p[0], 0.0001), p[1])), seg);
  const b = new Batcher();
  for (let i = 0; i + 1 < pts.length; i++) b.add(new THREE.LatheGeometry([pts[i], pts[i + 1]].map(p => v2(Math.max(p[0], 0.0001), p[1])), seg), null);
  return b.toGeometry();
}

/** 沿折线/曲线的变径管；radius 可为数值或 t=>r */
export function tube(points, radius, { radial = 10, seg = null, smooth = true, caps = true } = {}) {
  const curve = smooth && points.length > 2 ? new THREE.CatmullRomCurve3(points, false, 'centripetal') : null;
  const n = seg || (curve ? points.length * 6 : points.length - 1);
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(curve ? curve.getPoint(i / n) : points[i].clone());
  const R = typeof radius === 'function' ? radius : () => radius;
  const P = [], N = [], U = [], I = [];
  const T = new V3(), nrm = new V3(), bin = new V3(), prev = new V3();
  let len = 0;
  for (let i = 0; i <= n; i++) {
    T.subVectors(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    if (i === 0) { nrm.set(Math.abs(T.y) < 0.9 ? 0 : 1, Math.abs(T.y) < 0.9 ? 1 : 0, 0); }
    nrm.addScaledVector(T, -nrm.dot(T)).normalize(); bin.crossVectors(T, nrm);
    if (i) len += prev.distanceTo(pts[i]); prev.copy(pts[i]);
    const r = R(i / n);
    for (let k = 0; k <= radial; k++) {
      const a = k / radial * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const nx = nrm.x * c + bin.x * s, ny = nrm.y * c + bin.y * s, nz = nrm.z * c + bin.z * s;
      P.push(pts[i].x + nx * r, pts[i].y + ny * r, pts[i].z + nz * r); N.push(nx, ny, nz); U.push(k / radial * Math.max(1, Math.round(R(0) * 6.28 / 0.5)), len);
    }
  }
  const W = radial + 1;
  for (let i = 0; i < n; i++) for (let k = 0; k < radial; k++) { const a = i * W + k; I.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
  if (caps) for (const e of [0, n]) {
    const c = P.length / 3; T.subVectors(pts[Math.min(n, e + 1)], pts[Math.max(0, e - 1)]).normalize().multiplyScalar(e ? 1 : -1);
    P.push(pts[e].x, pts[e].y, pts[e].z); N.push(T.x, T.y, T.z); U.push(0, 0);
    for (let k = 0; k <= radial; k++) { const o = (e * W + k) * 3; P.push(P[o], P[o + 1], P[o + 2]); N.push(T.x, T.y, T.z); U.push(0, 0); }
    for (let k = 0; k < radial; k++) e ? I.push(c, c + k + 1, c + k + 2) : I.push(c, c + k + 2, c + k + 1);
  }
  return make(P, N, U, I);
}

/** 沿 w×d 矩形外轮廓扫掠线脚（檐口、腰线、路缘），profile 为 [外挑, 高度] 列表，转角 45° 拼接 */
export function rectSweep(profile, w, d) {
  const P = [], N = [], U = [], I = [];
  const cs = [[-1, 1], [1, 1], [1, -1], [-1, -1]], ns = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  for (let s = 0; s < 4; s++) {
    const a = cs[s], b = cs[(s + 1) % 4], n = ns[s];
    for (let i = 0; i + 1 < profile.length; i++) {
      const p = profile[i], q = profile[i + 1];
      let nx = q[1] - p[1], ny = -(q[0] - p[0]); const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const k = P.length / 3;
      for (const [pt, c] of [[p, a], [p, b], [q, b], [q, a]]) {
        P.push(c[0] * (w / 2 + pt[0]), pt[1], c[1] * (d / 2 + pt[0])); N.push(n[0] * nx, ny, n[1] * nx); U.push(0, 0);
      }
      I.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  }
  return make(P, N, U, I);
}

/** 挤出 2D 轮廓（XY 平面，沿 Z 居中），可带倒角 */
export function extrude(shape, depth, bevel = 0, seg = 2, curve = 12) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: curve });
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  return g;
}
export function polyShape(pts) { const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); s.closePath(); return s; }
export function roundRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}

/** 缓存构建一次的模块几何体 */
const modCache = new Map();
export function mod(key, build) {
  let g = modCache.get(key);
  if (!g) { const b = new Batcher(); const r = build(b); g = r && r.isBufferGeometry ? r : b.toGeometry(); modCache.set(key, g); }
  return g;
}
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 分段线性/平滑插值表 [[x,y],...] */
export function curve1(tab, smooth = false) {
  return (x) => {
    if (x <= tab[0][0]) return tab[0][1];
    for (let i = 0; i + 1 < tab.length; i++) if (x <= tab[i + 1][0]) { let t = (x - tab[i][0]) / (tab[i + 1][0] - tab[i][0]); if (smooth) t = t * t * (3 - 2 * t); return lerp(tab[i][1], tab[i + 1][1], t); }
    return tab[tab.length - 1][1];
  };
}
