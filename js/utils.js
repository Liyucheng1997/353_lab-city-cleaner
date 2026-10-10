import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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
 *    side, flat, nm 法线贴图, vc 顶点色, dw depthWrite, env envMapIntensity
 */
export function mat(color, o = {}) {
  const key = [color, o.r, o.m, o.e, o.ei, o.t, o.op, o.map && o.map.uuid, o.side, o.flat,
    o.nm && o.nm.uuid, o.vc, o.dw, o.env, o.po].join('|');
  let m = matCache.get(key);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ color, roughness: o.r ?? 0.7, metalness: o.m ?? 0 });
  if (o.e !== undefined) { m.emissive = new THREE.Color(o.e); m.emissiveIntensity = o.ei ?? 1; }
  if (o.t) { m.transparent = true; m.opacity = o.op ?? 0.5; m.depthWrite = o.dw ?? false; }
  if (o.map) m.map = o.map;
  if (o.nm) m.normalMap = o.nm;
  if (o.side) m.side = o.side;
  if (o.flat) m.flatShading = true;
  if (o.vc) m.vertexColors = true;
  if (o.env !== undefined) m.envMapIntensity = o.env;
  if (o.po) { m.polygonOffset = true; m.polygonOffsetFactor = -o.po; m.polygonOffsetUnits = -o.po; }
  matCache.set(key, m);
  return m;
}

// ---------- 几何体合批器（按材质合并，减少 draw call） ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(),
  _p = new V3(), _s = new V3(), _tmp = new THREE.Matrix4();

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
  add(geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
    this.addM(geo, material, _m);
  }
  addQ(geo, material, pos, quat, scale) {
    _m.compose(pos, quat, scale || _s.set(1, 1, 1));
    this.addM(geo, material, _m);
  }
  addM(geo, material, matrix) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    }
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    g.morphAttributes = {};
    g.clearGroups();
    g.applyMatrix4(_tmp.multiplyMatrices(this.top, matrix));
    let list = this.buckets.get(material);
    if (!list) { list = []; this.buckets.set(material, list); }
    list.push(g);
  }
  // 两点之间放置一个沿 Y 轴的几何体（圆柱/胶囊/盒子），用于管子、四肢、杆件
  between(geo, material, a, b, thick = 1) {
    const dir = new V3().subVectors(b, a);
    const len = dir.length();
    const mid = new V3().addVectors(a, b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), dir.normalize());
    _m.compose(mid, q, _s.set(thick, len, thick));
    this.addM(geo, material, _m);
  }
  build({ castShadow = true, receiveShadow = true } = {}) {
    const group = new THREE.Group();
    for (const [material, list] of this.buckets) {
      const merged = mergeGeometries(list, false);
      list.forEach(g => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = castShadow && !material.transparent;
      mesh.receiveShadow = receiveShadow;
      group.add(mesh);
    }
    this.buckets.clear();
    return group;
  }
}

// 共享的基础几何体（单位尺寸，通过缩放使用）
export const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
  cyl8: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  cyl24: new THREE.CylinderGeometry(0.5, 0.5, 1, 24),
  sph: new THREE.SphereGeometry(0.5, 16, 12),
  sph8: new THREE.SphereGeometry(0.5, 8, 6),
  plane: new THREE.PlaneGeometry(1, 1),
  cone: new THREE.ConeGeometry(0.5, 1, 12),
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
