import * as THREE from 'three';

export const V3 = THREE.Vector3;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export const angleDamp = (a, b, k, dt) => a + wrapAngle(b - a) * (1 - Math.exp(-k * dt));
export const smooth = (t) => t * t * (3 - 2 * t);

export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fmtTime(sec) {
  sec = Math.max(0, sec);
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ---------- 材质缓存 ----------
const matCache = new Map();
/**
 * o: r 粗糙度, m 金属度, e 自发光色, ei 自发光强度, t 透明, op 不透明度, map 贴图,
 *    side, flat, nm 法线贴图, vc 顶点色, dw depthWrite, env envMapIntensity, cc 清漆(车漆), glass 玻璃高光保留
 */
export function mat(color, o = {}) {
  const key = [color, o.r, o.m, o.e, o.ei, o.t, o.op, o.map && o.map.uuid, o.side, o.flat,
    o.nm && o.nm.uuid, o.vc, o.dw, o.env, o.po, o.glass, o.fog, o.cc].join('|');
  let m = matCache.get(key);
  if (m) return m;
  m = o.cc ? new THREE.MeshPhysicalMaterial({ color, roughness: o.r ?? 0.5, metalness: o.m ?? 0, clearcoat: o.cc, clearcoatRoughness: 0.06 })
    : new THREE.MeshStandardMaterial({ color, roughness: o.r ?? 0.7, metalness: o.m ?? 0 });
  if (o.e !== undefined) { m.emissive = new THREE.Color(o.e); m.emissiveIntensity = o.ei ?? 1; }
  if (o.t) { m.transparent = true; m.opacity = o.op ?? 0.5; m.depthWrite = o.dw ?? false; }
  if (o.map) m.map = o.map;
  if (o.nm) m.normalMap = o.nm;
  if (o.side) m.side = o.side;
  if (o.flat) m.flatShading = true;
  if (o.vc) m.vertexColors = true;
  if (o.env !== undefined) m.envMapIntensity = o.env;
  if (o.glass) m.defines.GLASS = 1;
  if (o.fog === false) m.fog = false;
  if (o.po) { m.polygonOffset = true; m.polygonOffsetFactor = -o.po; m.polygonOffsetUnits = -o.po; }
  matCache.set(key, m);
  return m;
}

// ---------- 几何体合批器 ----------
// 记录 (几何体, 材质, 矩阵)，构建时：重复多的走 InstancedMesh，其余按材质合并，减少 draw call 与内存
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(),
  _p = new V3(), _s = new V3(), _n3 = new THREE.Matrix3(), _v = new V3();

const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

function mergeEntries(entries, useColor) {
  let nv = 0, ni = 0;
  for (const e of entries) { const c = e.mats.length; nv += e.geo.attributes.position.count * c; ni += triCount(e.geo) * 3 * c; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), C = useColor ? new Float32Array(nv * 3) : null;
  const I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const { geo, mats, cols } of entries) {
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv, gc = geo.attributes.color, ix = geo.index, cnt = p.count;
    for (let k = 0; k < mats.length; k++) {
      const m = mats[k], el = m.elements; _n3.getNormalMatrix(m);
      const ne = _n3.elements, c = cols[k];
      for (let i = 0; i < cnt; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), o = (vo + i) * 3;
        P[o] = el[0] * x + el[4] * y + el[8] * z + el[12];
        P[o + 1] = el[1] * x + el[5] * y + el[9] * z + el[13];
        P[o + 2] = el[2] * x + el[6] * y + el[10] * z + el[14];
        const a = n.getX(i), b = n.getY(i), d = n.getZ(i);
        const nx = ne[0] * a + ne[3] * b + ne[6] * d, ny = ne[1] * a + ne[4] * b + ne[7] * d, nz = ne[2] * a + ne[5] * b + ne[8] * d;
        const l = 1 / (Math.hypot(nx, ny, nz) || 1);
        N[o] = nx * l; N[o + 1] = ny * l; N[o + 2] = nz * l;
        if (u) { U[(vo + i) * 2] = u.getX(i); U[(vo + i) * 2 + 1] = u.getY(i); }
        if (C) {
          C[o] = (gc ? gc.getX(i) : 1) * (c ? c.r : 1); C[o + 1] = (gc ? gc.getY(i) : 1) * (c ? c.g : 1); C[o + 2] = (gc ? gc.getZ(i) : 1) * (c ? c.b : 1);
        }
      }
      const flip = m.determinant() < 0, tn = ix ? ix.count : cnt;
      for (let i = 0; i < tn; i += 3) {
        const a = ix ? ix.getX(i) : i, b = ix ? ix.getX(i + 1) : i + 1, d = ix ? ix.getX(i + 2) : i + 2;
        I[io++] = vo + a; I[io++] = vo + (flip ? d : b); I[io++] = vo + (flip ? b : d);
      }
      vo += cnt;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  if (C) g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeBoundingSphere();
  return g;
}

export class Batcher {
  constructor() {
    this.buckets = new Map();
    this.stack = [new THREE.Matrix4()];
  }
  get top() { return this.stack[this.stack.length - 1]; }
  push(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
    const m = new THREE.Matrix4().compose(new V3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(s, s, s));
    this.stack.push(this.top.clone().multiply(m));
  }
  pop() { this.stack.pop(); }
  add(geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx, color = null) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
    this.addM(geo, material, _m, color);
  }
  addQ(geo, material, pos, quat, scale) {
    _m.compose(pos, quat, scale || _s.set(1, 1, 1));
    this.addM(geo, material, _m);
  }
  addM(geo, material, matrix, color = null) {
    let list = this.buckets.get(material);
    if (!list) { list = new Map(); this.buckets.set(material, list); }
    let e = list.get(geo);
    if (!e) { e = { geo, mats: [], cols: [] }; list.set(geo, e); }
    e.mats.push(new THREE.Matrix4().multiplyMatrices(this.top, matrix));
    e.cols.push(color);
  }
  // 两点之间放置一个沿 Y 轴的几何体（圆柱/胶囊/盒子），用于管子、四肢、杆件
  between(geo, material, a, b, thick = 1, thick2 = thick) {
    const dir = new V3().subVectors(b, a);
    const len = dir.length();
    if (len < 1e-5) return;
    const mid = new V3().addVectors(a, b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), dir.normalize());
    _m.compose(mid, q, _s.set(thick, len, thick2));
    this.addM(geo, material, _m);
  }
  /** instance: 同一几何体出现次数 ≥ instance 且总面数够多时使用实例化；0 = 全部合并 */
  build({ castShadow = true, receiveShadow = true, instance = 0 } = {}) {
    const group = new THREE.Group();
    const setup = (mesh, material) => {
      mesh.castShadow = castShadow && !material.transparent && !material.userData.noCast;
      mesh.receiveShadow = receiveShadow;
      group.add(mesh);
    };
    for (const [material, list] of this.buckets) {
      const merge = [];
      for (const e of list.values()) {
        const tc = triCount(e.geo);
        if (material.userData.forceInstance || (instance && e.mats.length >= instance && tc >= 24 && e.mats.length * tc > 500)) {
          const im = new THREE.InstancedMesh(e.geo, material, e.mats.length);
          const useC = e.cols.some(c => c);
          e.mats.forEach((m, i) => { im.setMatrixAt(i, m); if (useC) im.setColorAt(i, e.cols[i] || WHITE); });
          im.computeBoundingSphere();
          setup(im, material);
        } else merge.push(e);
      }
      if (merge.length) setup(new THREE.Mesh(mergeEntries(merge, !!material.vertexColors), material), material);
    }
    this.buckets.clear();
    return group;
  }
  /** 合并成单个几何体（忽略材质），用于制作可复用的“模块” */
  toGeometry() {
    const all = [];
    for (const list of this.buckets.values()) all.push(...list.values());
    const g = mergeEntries(all, all.some(e => e.cols.some(c => c) || e.geo.attributes.color));
    this.buckets.clear();
    return g;
  }
}
const WHITE = new THREE.Color(1, 1, 1);

// 共享的基础几何体（单位尺寸，通过缩放使用）
export const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 24),
  cyl8: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
  cyl24: new THREE.CylinderGeometry(0.5, 0.5, 1, 40),
  sph: new THREE.SphereGeometry(0.5, 28, 18),
  sph8: new THREE.SphereGeometry(0.5, 14, 10),
  plane: new THREE.PlaneGeometry(1, 1),
  cone: new THREE.ConeGeometry(0.5, 1, 24),
};

// 平面几何体，UV 采用世界坐标（便于地面贴图无缝衔接）
export function groundPlane(x0, z0, x1, z1, tile) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, -p.getZ(i) / tile);
  return g;
}

// 竖直墙面，UV 按米缩放（tw, th 为贴图一块对应的米数）
export function wallPlane(w, h, tw, th, u0 = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * w / tw, uv.getY(i) * h / th);
  return g;
}
