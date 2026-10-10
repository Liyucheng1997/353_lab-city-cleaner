import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Batcher, mat, G, V3, makeRng } from './utils.js';
import { Tex, signTexture } from './textures.js';

const rbCache = new Map();
export function rbox(w, h, d, r = 0.05, seg = 2) {
  const k = `${w}|${h}|${d}|${r}|${seg}`;
  let g = rbCache.get(k);
  if (!g) { g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)); rbCache.set(k, g); }
  return g;
}
const halfSphere = new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const v = (x, y, z) => new V3(x, y, z);

export let M = null;
export function initMaterials() {
  M = {
    tire: mat(0x1d1d1f, { r: 0.92 }),
    rim: mat(0xd5d8dc, { r: 0.28, m: 0.85 }),
    rimYellow: mat(0xf2c12e, { r: 0.4, m: 0.3 }),
    rimWhite: mat(0xf1f1ee, { r: 0.35, m: 0.3 }),
    chrome: mat(0xf0f2f5, { r: 0.12, m: 1 }),
    steel: mat(0x8d939a, { r: 0.4, m: 0.85 }),
    dark: mat(0x2b2e32, { r: 0.6, m: 0.35 }),
    black: mat(0x151618, { r: 0.7 }),
    fender: mat(0x18191b, { r: 0.6, side: THREE.DoubleSide }),
    glass: mat(0x1a2733, { r: 0.05, m: 0.7, env: 1.8 }),
    head: mat(0xffffff, { e: 0xfff3d6, ei: 1.4, r: 0.1 }),
    tail: mat(0xc81414, { e: 0xff1010, ei: 0.8, r: 0.3 }),
    amber: mat(0xffa21a, { e: 0xff8a00, ei: 0.9, r: 0.3 }),
    skin: mat(0xe2ae88, { r: 0.6 }),
    vest: mat(0xff7a12, { r: 0.55, e: 0x3a1600, ei: 0.4 }),
    reflect: mat(0xeef3f5, { r: 0.2, m: 0.5, e: 0x666666, ei: 0.5 }),
    shirt: mat(0x2d4a6b, { r: 0.8 }),
    pants: mat(0x27334a, { r: 0.85 }),
    boots: mat(0x3b2a1e, { r: 0.7 }),
    helmet: mat(0xffd21f, { r: 0.3 }),
    glove: mat(0xd9c49a, { r: 0.8 }),
    eye: mat(0x1a1a1a, { r: 0.3 }),
    seat: mat(0x1d1f22, { r: 0.55 }),
    logo: mat(0xffffff, { map: Tex.logo, r: 0.5 }),
    plate: mat(0xffffff, { map: Tex.plate, r: 0.4 }),
    diamond: mat(0xffffff, { map: Tex.diamondPlate, r: 0.35, m: 0.8 }),
    yellow: mat(0xf2c12e, { r: 0.45 }),
    white: mat(0xf4f4f1, { r: 0.4 }),
    red: mat(0xc0392b, { r: 0.45 }),
    trunk: mat(0x5b4030, { r: 0.95 }),
    leaves: [mat(0x4f8f3a, { r: 0.9, flat: true }), mat(0x5fa040, { r: 0.9, flat: true }),
      mat(0x3f7a30, { r: 0.9, flat: true }), mat(0x6aa84a, { r: 0.9, flat: true }), mat(0x467f2f, { r: 0.9, flat: true })],
    autumn: mat(0xd08a2a, { r: 0.9, flat: true }),
    pine: mat(0x2f5f34, { r: 0.9, flat: true }),
    wood: mat(0x9a6a3c, { r: 0.8 }),
    iron: mat(0x33373c, { r: 0.5, m: 0.6 }),
    lampGlow: mat(0xfff6e0, { e: 0xfff1cc, ei: 0.7, r: 0.2 }),
    concrete: mat(0xbdbab3, { r: 0.9 }),
    dirt: mat(0xffffff, { map: Tex.dirt, r: 1 }),
    stone: mat(0x9c9890, { r: 0.85 }),
  };
  return M;
}

// 每辆车独立的警示灯材质（用于闪烁）
function beaconMats() {
  return [
    new THREE.MeshStandardMaterial({ color: 0xffa21a, emissive: 0xff7a00, emissiveIntensity: 2, roughness: 0.3 }),
    new THREE.MeshStandardMaterial({ color: 0xffa21a, emissive: 0xff7a00, emissiveIntensity: 0.1, roughness: 0.3 }),
  ];
}

// ======================= 车轮 =======================
const wheelCache = new Map();
function wheelGeos(r, w) {
  const k = r + '|' + w;
  if (wheelCache.has(k)) return wheelCache.get(k);
  const ri = r * 0.62, c = Math.min(w * 0.32, r * 0.2);
  const pts = [new THREE.Vector2(ri, -w / 2)];
  for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + i / 5 * Math.PI / 2; pts.push(new THREE.Vector2(r - c + Math.cos(a) * c, -w / 2 + c + Math.sin(a) * c)); }
  for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; pts.push(new THREE.Vector2(r - c + Math.cos(a) * c, w / 2 - c + Math.sin(a) * c)); }
  pts.push(new THREE.Vector2(ri, w / 2));
  const tire = new THREE.LatheGeometry(pts, 28); tire.rotateZ(-Math.PI / 2);
  const rp = [
    [ri * 1.02, w * 0.36], [ri * 0.96, w * 0.40], [ri * 0.9, w * 0.24], [ri * 0.5, w * 0.22],
    [ri * 0.36, w * 0.33], [ri * 0.18, w * 0.37], [0.001, w * 0.38]].map(p => new THREE.Vector2(p[0], p[1]));
  const rim = new THREE.LatheGeometry(rp, 24); rim.rotateZ(-Math.PI / 2);
  const back = new THREE.CircleGeometry(ri, 20); back.rotateY(-Math.PI / 2); back.translate(-w * 0.2, 0, 0);
  const res = { tire, rim, back, ri };
  wheelCache.set(k, res);
  return res;
}

export function makeWheel(r, w, rimMat, side = 1) {
  const steer = new THREE.Group();
  const mirror = new THREE.Group();
  const spin = new THREE.Group();
  steer.add(mirror); mirror.add(spin);
  if (side < 0) mirror.rotation.y = Math.PI;
  const b = new Batcher();
  const { tire, rim, back, ri } = wheelGeos(r, w);
  b.add(tire, M.tire);
  const n = Math.round(r * 50);
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    b.add(G.box, M.tire, 0, Math.cos(a) * (r - 0.006), Math.sin(a) * (r - 0.006), a, 0, 0, w * 0.82, r * 0.07, r * 0.15);
  }
  b.add(rim, rimMat || M.rim);
  b.add(back, M.dark);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + 0.3;
    b.add(G.cyl8, M.dark, w * 0.235, Math.cos(a) * ri * 0.68, Math.sin(a) * ri * 0.68, 0, 0, Math.PI / 2, ri * 0.22, w * 0.02, ri * 0.22);
    b.add(G.cyl8, M.chrome, w * 0.37, Math.cos(a) * ri * 0.25, Math.sin(a) * ri * 0.25, 0, 0, Math.PI / 2, ri * 0.08, w * 0.06, ri * 0.08);
  }
  b.add(G.cyl, M.chrome, w * 0.385, 0, 0, 0, 0, Math.PI / 2, ri * 0.24, w * 0.04, ri * 0.24);
  spin.add(b.build());
  return { steer, spin, r, sign: side };
}

// ======================= 工人 =======================
export function makeWorker({ handL = v(0.16, 0.5, 0.42), handR = v(-0.16, 0.5, 0.42), seated = true, vest = true } = {}) {
  const b = new Batcher();
  b.add(rbox(0.34, 0.18, 0.24, 0.06), M.pants, 0, 0.08, 0);
  b.add(rbox(0.36, 0.46, 0.22, 0.08), M.shirt, 0, 0.4, 0);
  if (vest) {
    b.add(rbox(0.385, 0.36, 0.245, 0.08), M.vest, 0, 0.42, 0);
    b.add(G.box, M.reflect, 0, 0.33, 0, 0, 0, 0, 0.392, 0.035, 0.252);
    b.add(G.box, M.reflect, 0, 0.45, 0, 0, 0, 0, 0.392, 0.035, 0.252);
    b.add(G.box, M.reflect, 0.09, 0.53, 0.123, 0, 0, 0, 0.035, 0.16, 0.006);
    b.add(G.box, M.reflect, -0.09, 0.53, 0.123, 0, 0, 0, 0.035, 0.16, 0.006);
  }
  b.add(G.cyl, M.skin, 0, 0.66, 0, 0, 0, 0, 0.1, 0.08, 0.1);
  b.add(G.sph, M.skin, 0, 0.78, 0, 0, 0, 0, 0.2, 0.23, 0.21);
  b.add(G.sph8, M.skin, 0.1, 0.78, 0, 0, 0, 0, 0.04, 0.06, 0.04);
  b.add(G.sph8, M.skin, -0.1, 0.78, 0, 0, 0, 0, 0.04, 0.06, 0.04);
  b.add(G.sph8, M.skin, 0, 0.765, 0.105, 0, 0, 0, 0.04, 0.045, 0.04);
  b.add(G.sph8, M.eye, 0.042, 0.8, 0.095, 0, 0, 0, 0.024, 0.024, 0.02);
  b.add(G.sph8, M.eye, -0.042, 0.8, 0.095, 0, 0, 0, 0.024, 0.024, 0.02);
  b.add(G.box, M.eye, 0, 0.732, 0.1, 0, 0, 0, 0.06, 0.01, 0.01);
  b.add(halfSphere, M.helmet, 0, 0.82, 0, 0, 0, 0, 0.245, 0.2, 0.255);
  b.add(G.cyl, M.helmet, 0, 0.826, 0.025, 0, 0, 0, 0.29, 0.016, 0.33);
  b.add(G.box, M.helmet, 0, 0.918, 0, 0, 0, 0, 0.035, 0.03, 0.2);
  for (const s of [1, -1]) {
    const S = v(0.2 * s, 0.58, 0);
    const H = s > 0 ? handL : handR;
    const E = new V3().addVectors(S, H).multiplyScalar(0.5).add(v(0.07 * s, -0.12, -0.04));
    b.add(G.sph8, M.shirt, S.x, S.y, S.z, 0, 0, 0, 0.11);
    b.between(G.cyl8, vest ? M.vest : M.shirt, S, E, 0.1);
    b.add(G.sph8, M.shirt, E.x, E.y, E.z, 0, 0, 0, 0.085);
    b.between(G.cyl8, M.shirt, E, H, 0.08);
    b.add(G.sph8, M.glove, H.x, H.y, H.z, 0, 0, 0, 0.09);
    const Hp = v(0.1 * s, 0.03, 0.03);
    const K = seated ? v(0.11 * s, 0.06, 0.44) : v(0.1 * s, -0.42, 0.03);
    const A = seated ? v(0.12 * s, -0.38, 0.5) : v(0.1 * s, -0.86, 0);
    b.between(G.cyl8, M.pants, Hp, K, 0.14);
    b.add(G.sph8, M.pants, K.x, K.y, K.z, 0, 0, 0, 0.13);
    b.between(G.cyl8, M.pants, K, A, 0.12);
    b.add(rbox(0.11, 0.1, 0.24, 0.03), M.boots, A.x, A.y - 0.04, A.z + 0.05);
  }
  return b.build();
}

// ======================= 卡车底盘 + 平头驾驶室 =======================
function truckBase(spec) {
  const { L, W, cabL, cabH, cabY, wheelR, wheelW, color, accent } = spec;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const b = new Batcher();
  const zf = L / 2, cy0 = cabY, cy1 = cabY + cabH, czc = zf - cabL / 2;
  const cabMat = mat(color, { r: 0.32, m: 0.2 });
  const accMat = mat(accent, { r: 0.4, m: 0.1 });
  const hw = W / 2;

  // 驾驶室外壳
  b.add(rbox(W, cabH, cabL, 0.16, 3), cabMat, 0, cy0 + cabH / 2, czc);
  b.add(rbox(W - 0.04, cy0 - 0.72, 0.5, 0.05), cabMat, 0, (cy0 + 0.72) / 2 + 0.02, zf - 0.27);
  // 保险杠 + 大灯
  b.add(rbox(W + 0.06, 0.34, 0.3, 0.06), M.dark, 0, 0.62, zf - 0.02);
  for (const s of [1, -1]) {
    b.add(rbox(0.36, 0.17, 0.06, 0.03), M.head, s * (hw - 0.33), 0.66, zf + 0.13);
    b.add(rbox(0.13, 0.12, 0.05, 0.02), M.amber, s * (hw - 0.6), 0.66, zf + 0.13);
    b.add(G.box, M.chrome, s * (hw - 0.33), 0.66, zf + 0.1, 0, 0, 0, 0.42, 0.22, 0.04);
  }
  b.add(G.plane, M.plate, 0, 0.55, zf + 0.135, 0, 0, 0, 0.44, 0.14, 1);
  // 格栅
  b.add(G.box, M.dark, 0, cy0 + cabH * 0.17, zf + 0.005, 0, 0, 0, W * 0.56, cabH * 0.22, 0.04);
  for (let i = 0; i < 4; i++) b.add(G.box, M.chrome, 0, cy0 + cabH * (0.09 + i * 0.054), zf + 0.025, 0, 0, 0, W * 0.54, 0.022, 0.03);
  b.add(G.plane, M.logo, 0, cy0 + cabH * 0.37, zf + 0.012, 0, 0, 0, 0.56, 0.28, 1);
  // 挡风玻璃
  b.add(G.box, M.black, 0, cy0 + cabH * 0.715, zf + 0.004, 0, 0, 0, W - 0.16, cabH * 0.45, 0.03);
  b.add(G.box, M.glass, 0, cy0 + cabH * 0.715, zf + 0.014, 0, 0, 0, W - 0.26, cabH * 0.39, 0.03);
  b.add(G.box, M.black, 0.32, cy0 + cabH * 0.56, zf + 0.04, 0, 0, 0.28, 0.6, 0.025, 0.02);
  b.add(G.box, M.black, -0.42, cy0 + cabH * 0.56, zf + 0.04, 0, 0, 0.28, 0.6, 0.025, 0.02);
  b.add(rbox(W - 0.08, 0.06, 0.24, 0.02), M.dark, 0, cy1 - 0.05, zf + 0.06, -0.12, 0, 0);
  // 后窗
  b.add(G.box, M.glass, 0, cy0 + cabH * 0.72, zf - cabL - 0.004, 0, 0, 0, W * 0.5, cabH * 0.24, 0.03);
  for (const s of [1, -1]) {
    const sx = s * hw;
    // 侧窗
    b.add(G.box, M.black, sx + s * 0.002, cy0 + cabH * 0.715, zf - cabL * 0.42, 0, 0, 0, 0.03, cabH * 0.42, cabL * 0.6);
    b.add(G.box, M.glass, sx + s * 0.012, cy0 + cabH * 0.715, zf - cabL * 0.42, 0, 0, 0, 0.03, cabH * 0.36, cabL * 0.54);
    // 门缝 + 门把手 + 车门标志
    b.add(G.box, M.black, sx + s * 0.006, cy0 + cabH * 0.47, zf - cabL * 0.1, 0, 0, 0, 0.012, cabH * 0.86, 0.018);
    b.add(G.box, M.black, sx + s * 0.006, cy0 + cabH * 0.47, zf - cabL * 0.78, 0, 0, 0, 0.012, cabH * 0.86, 0.018);
    b.add(G.box, M.chrome, sx + s * 0.02, cy0 + cabH * 0.5, zf - cabL * 0.7, 0, 0, 0, 0.03, 0.04, 0.18);
    b.add(G.plane, M.logo, sx + s * 0.01, cy0 + cabH * 0.3, zf - cabL * 0.44, 0, s * Math.PI / 2, 0, 0.72, 0.36, 1);
    b.add(G.box, accMat, sx + s * 0.004, cy0 + 0.09, czc, 0, 0, 0, 0.012, 0.13, cabL * 0.92);
    // 踏板 + 扶手
    b.add(rbox(0.3, 0.05, 0.44, 0.02), M.dark, s * (hw - 0.14), cy0 - 0.32, zf - cabL * 0.55);
    b.add(rbox(0.3, 0.05, 0.44, 0.02), M.dark, s * (hw - 0.14), cy0 - 0.08, zf - cabL * 0.55);
    b.between(G.cyl8, M.chrome, v(sx + s * 0.03, cy0 + 0.25, zf - cabL + 0.1), v(sx + s * 0.03, cy0 + cabH * 0.6, zf - cabL + 0.1), 0.035);
    // 后视镜
    const mz = zf + 0.08, mx = sx + s * 0.34;
    b.between(G.cyl8, M.dark, v(sx, cy0 + cabH * 0.8, zf - 0.18), v(mx, cy0 + cabH * 0.8, mz), 0.035);
    b.between(G.cyl8, M.dark, v(sx, cy0 + cabH * 0.45, zf - 0.14), v(mx, cy0 + cabH * 0.5, mz), 0.035);
    b.add(rbox(0.07, 0.42, 0.2, 0.03), M.black, mx + s * 0.02, cy0 + cabH * 0.65, mz);
    b.add(G.box, M.glass, mx + s * 0.02, cy0 + cabH * 0.65, mz - 0.102, 0, 0, 0, 0.055, 0.38, 0.005);
    b.add(rbox(0.06, 0.18, 0.15, 0.03), M.black, mx - s * 0.05, cy0 + cabH * 0.95, mz + 0.06);
  }
  // 顶灯架
  b.add(rbox(W * 0.78, 0.08, 0.3, 0.03), M.dark, 0, cy1 + 0.04, zf - 0.45);
  b.add(G.box, M.white, 0, cy1 + 0.13, zf - 0.45, 0, 0, 0, W * 0.3, 0.1, 0.22);
  const bm = beaconMats();
  const lights = [];
  for (const s of [1, -1]) {
    const m = new THREE.Mesh(rbox(0.32, 0.14, 0.24, 0.05), s > 0 ? bm[0] : bm[1]);
    m.position.set(s * W * 0.28, cy1 + 0.15, zf - 0.45);
    body.add(m); lights.push(m);
  }

  // 底盘大梁
  b.add(G.box, M.dark, 0.48, wheelR + 0.12, -0.1, 0, 0, 0, 0.14, 0.26, L - 0.5);
  b.add(G.box, M.dark, -0.48, wheelR + 0.12, -0.1, 0, 0, 0, 0.14, 0.26, L - 0.5);

  const wheels = [];
  const rimMat = spec.rimMat || M.rimWhite;
  for (const ax of spec.axles) {
    for (const s of [1, -1]) {
      const wh = makeWheel(wheelR, wheelW, rimMat, s);
      wh.steer.position.set(s * (hw - wheelW / 2 - 0.06), wheelR, ax.z);
      root.add(wh.steer);
      wheels.push({ ...wh, front: !!ax.front });
      if (!ax.front) {
        const fg = new THREE.CylinderGeometry(wheelR + 0.1, wheelR + 0.1, wheelW + 0.14, 18, 1, true, Math.PI, Math.PI);
        fg.rotateZ(-Math.PI / 2);
        b.add(fg, M.fender, s * (hw - wheelW / 2 - 0.06), wheelR, ax.z);
        b.add(G.box, M.black, s * (hw - wheelW / 2 - 0.06), 0.42, ax.z - wheelR - 0.2, 0, 0, 0, wheelW + 0.1, 0.55, 0.02);
      }
    }
  }
  // 轴距中间的侧防护栏
  const frontZ = spec.axles[0].z, rearZ = spec.axles[1].z;
  const g0 = frontZ - wheelR - 0.25, g1 = rearZ + wheelR + 0.25;
  if (g0 - g1 > 0.6) {
    for (const s of [1, -1]) {
      for (const y of [0.5, 0.8]) {
        b.add(G.box, M.yellow, s * (hw - 0.04), y, (g0 + g1) / 2, 0, 0, 0, 0.04, 0.08, g0 - g1);
      }
    }
  }
  // 尾灯
  const zr = -L / 2;
  b.add(G.box, M.dark, 0, 0.6, zr + 0.06, 0, 0, 0, W - 0.1, 0.16, 0.14);
  for (const s of [1, -1]) {
    b.add(rbox(0.3, 0.14, 0.05, 0.02), M.tail, s * (hw - 0.25), 0.72, zr - 0.005);
    b.add(rbox(0.12, 0.12, 0.05, 0.02), M.amber, s * (hw - 0.5), 0.72, zr - 0.005);
  }
  b.add(G.plane, M.plate, 0, 0.5, zr - 0.012, 0, Math.PI, 0, 0.44, 0.14, 1);
  return { root, body, b, wheels, lights, zf, cy0, cy1, cabMat, accMat, hw, beaconMats: bm };
}

function finishTruck(t, spec, extra = {}) {
  t.body.add(t.b.build());
  const front = spec.axles[0].z, rear = spec.axles.slice(1).reduce((a, x) => a + x.z, 0) / (spec.axles.length - 1);
  const model = {
    root: t.root, body: t.body, wheels: t.wheels, lights: t.lights, parts: extra,
    dims: { L: spec.L, W: spec.W, H: t.cy1 + 0.3, wheelBase: front - rear, frontAxle: front, rearAxle: rear },
    colliders: [], camDist: spec.L * 1.35 + 4, camHeight: 4.2,
  };
  const n = Math.max(2, Math.round(spec.L / 2.2));
  for (let i = 0; i < n; i++) model.colliders.push({ z: -spec.L / 2 + spec.W / 2 + (spec.L - spec.W) * i / (n - 1), r: spec.W / 2 + 0.05 });
  t.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return model;
}

function addTextPanel(b, text, bg, fg, x, y, z, w, h, ry) {
  const m = mat(0xffffff, { map: signTexture(text, bg, fg, 1024, 160, 'bold 96px'), r: 0.5 });
  b.add(G.plane, m, x, y, z, 0, ry, 0, w, h, 1);
}

// ======================= 割草机（驾乘式） =======================
export function makeMower() {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const b = new Batcher();
  const green = mat(0x2f9a3e, { r: 0.35, m: 0.15 });
  const yellow = M.yellow;
  // 车架
  b.add(G.box, M.dark, 0, 0.24, 0.1, 0, 0, 0, 0.62, 0.08, 1.75);
  // 发动机罩
  b.add(rbox(0.78, 0.36, 0.82, 0.1, 3), green, 0, 0.47, 0.62);
  b.add(rbox(0.72, 0.28, 0.3, 0.1, 3), green, 0, 0.4, 1.02, 0.25, 0, 0);
  b.add(G.box, yellow, 0, 0.66, 0.62, 0, 0, 0, 0.06, 0.01, 0.8);
  for (const s of [1, -1]) {
    b.add(G.box, yellow, s * 0.392, 0.46, 0.62, 0, 0, 0, 0.01, 0.05, 0.75);
    for (let i = 0; i < 4; i++) b.add(G.box, M.black, s * 0.392, 0.5 - i * 0.045, 0.45 + 0.08, 0, 0, 0, 0.012, 0.022, 0.3);
    b.add(rbox(0.1, 0.07, 0.04, 0.02), M.head, s * 0.2, 0.58, 0.96 + 0.06, 0.6, 0, 0);
  }
  b.add(G.box, M.black, 0, 0.34, 1.15, 0.25, 0, 0, 0.5, 0.18, 0.02);
  for (let i = 0; i < 4; i++) b.add(G.box, M.chrome, 0, 0.29 + i * 0.04, 1.165 - i * 0.01, 0.25, 0, 0, 0.48, 0.012, 0.02);
  // 排气管
  b.add(G.cyl8, M.chrome, 0.3, 0.72, 0.35, 0, 0, 0, 0.05, 0.3, 0.05);
  b.add(G.cyl8, M.black, 0.3, 0.88, 0.35, 0, 0, 0, 0.055, 0.03, 0.055);
  // 仪表台
  b.add(rbox(0.5, 0.32, 0.22, 0.05), M.dark, 0, 0.62, 0.2);
  b.add(G.cyl, M.white, 0.1, 0.76, 0.27, 1.1, 0, 0, 0.08, 0.01, 0.08);
  b.add(G.cyl, M.white, -0.1, 0.76, 0.27, 1.1, 0, 0, 0.08, 0.01, 0.08);
  b.add(G.box, M.red, 0.18, 0.7, 0.31, 0, 0, 0, 0.04, 0.04, 0.02);
  b.between(G.cyl8, M.dark, v(0, 0.66, 0.24), v(0, 0.88, 0.1), 0.05);
  // 踏板
  for (const s of [1, -1]) {
    b.add(rbox(0.26, 0.04, 0.6, 0.02), M.diamond, s * 0.33, 0.24, 0.1);
  }
  // 后挡泥板 + 座椅平台
  b.add(rbox(0.96, 0.1, 0.72, 0.04), green, 0, 0.62, -0.42);
  for (const s of [1, -1]) {
    const fg = new THREE.CylinderGeometry(0.4, 0.4, 0.27, 20, 1, true, Math.PI, Math.PI);
    fg.rotateZ(-Math.PI / 2);
    b.add(fg, mat(0x2f9a3e, { r: 0.35, m: 0.15, side: THREE.DoubleSide }), s * 0.5, 0.33, -0.45);
    b.add(rbox(0.06, 0.06, 0.05, 0.02), M.tail, s * 0.42, 0.6, -0.8);
  }
  b.add(G.box, M.dark, 0, 0.5, -0.8, 0, 0, 0, 0.6, 0.18, 0.06);
  b.add(G.cyl8, M.chrome, 0, 0.35, -0.86, Math.PI / 2, 0, 0, 0.05, 0.12, 0.05);
  // 座椅
  b.add(rbox(0.46, 0.1, 0.42, 0.05), M.seat, 0, 0.73, -0.32);
  b.add(rbox(0.46, 0.4, 0.1, 0.05), M.seat, 0, 0.95, -0.55, -0.18, 0, 0);
  b.add(rbox(0.06, 0.06, 0.3, 0.02), M.dark, 0.26, 0.85, -0.3);
  b.add(rbox(0.06, 0.06, 0.3, 0.02), M.dark, -0.26, 0.85, -0.3);
  // 防滚架 + 警示灯
  for (const s of [1, -1]) b.between(G.cyl8, M.dark, v(s * 0.42, 0.62, -0.66), v(s * 0.42, 1.75, -0.66), 0.06);
  b.between(G.cyl8, M.dark, v(-0.42, 1.75, -0.66), v(0.42, 1.75, -0.66), 0.06);
  b.add(G.cyl, M.dark, 0, 1.8, -0.66, 0, 0, 0, 0.14, 0.06, 0.14);
  const bm = beaconMats();
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.14, 12), bm[0]);
  beacon.position.set(0, 1.9, -0.66); body.add(beacon);
  b.add(G.box, M.plate, 0, 0.5, -0.835, 0, Math.PI, 0, 0.26, 0.09, 0.01);
  // 驾驶员
  const worker = makeWorker({ handL: v(0.14, 0.13, 0.4), handR: v(-0.14, 0.13, 0.4) });
  worker.position.set(0, 0.78, -0.33);
  body.add(worker);
  // 方向盘（可转动）
  const wheelG = new THREE.Group();
  wheelG.position.set(0, 0.9, 0.08);
  wheelG.rotation.x = -0.9;
  const swb = new Batcher();
  swb.add(new THREE.TorusGeometry(0.15, 0.018, 8, 24), M.black, 0, 0, 0, Math.PI / 2, 0, 0);
  swb.add(G.box, M.black, 0, 0, 0, 0, 0, 0, 0.3, 0.02, 0.02);
  swb.add(G.cyl, M.dark, 0, 0, 0, 0, 0, 0, 0.06, 0.04, 0.06);
  wheelG.add(swb.build());
  body.add(wheelG);
  // 割草刀盘
  const deck = new THREE.Group();
  deck.position.set(0, 0, 0.12);
  const db = new Batcher();
  const deckMat = mat(0x3a3f44, { r: 0.45, m: 0.5 });
  db.add(rbox(1.3, 0.14, 0.78, 0.06), deckMat, 0, 0.17, 0);
  db.add(G.box, yellow, 0, 0.245, 0.3, 0, 0, 0, 1.0, 0.012, 0.04);
  db.add(rbox(0.32, 0.12, 0.3, 0.04), deckMat, -0.75, 0.14, 0.05, 0, 0.25, -0.15);
  for (const sx of [0.6, -0.6]) for (const sz of [0.36, -0.3]) {
    db.add(G.cyl, M.black, sx, 0.05, sz, 0, 0, Math.PI / 2, 0.1, 0.05, 0.1);
  }
  db.add(G.box, M.white, 0.3, 0.244, 0, 0, 0, 0, 0.18, 0.01, 0.1);
  deck.add(db.build());
  body.add(deck);
  b.between(G.cyl8, M.dark, v(0.25, 0.25, 0.4), v(0.25, 0.22, 0.12), 0.04);
  b.between(G.cyl8, M.dark, v(-0.25, 0.25, 0.4), v(-0.25, 0.22, 0.12), 0.04);
  body.add(b.build());

  const wheels = [];
  for (const s of [1, -1]) {
    const rw = makeWheel(0.33, 0.24, M.rimYellow, s);
    rw.steer.position.set(s * 0.5, 0.33, -0.45);
    root.add(rw.steer); wheels.push({ ...rw, front: false });
    const fw = makeWheel(0.2, 0.14, M.rimYellow, s);
    fw.steer.position.set(s * 0.4, 0.2, 0.75);
    root.add(fw.steer); wheels.push({ ...fw, front: true });
  }
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return {
    root, body, wheels, lights: [beacon], beaconMats: bm,
    parts: { deck, steeringWheel: wheelG, worker },
    dims: { L: 2.1, W: 1.25, H: 1.95, wheelBase: 1.2, frontAxle: 0.75, rearAxle: -0.45 },
    colliders: [{ z: 0.5, r: 0.62 }, { z: -0.4, r: 0.64 }],
    camDist: 7, camHeight: 3.9,
  };
}

// ======================= 扫路车 =======================
function makeBrush() {
  const g = new THREE.Group();
  const spinner = new THREE.Group();
  g.add(spinner);
  const b = new Batcher();
  b.add(G.cyl, M.dark, 0, 0.1, 0, 0, 0, 0, 0.3, 0.12, 0.3);
  b.add(G.cyl, M.yellow, 0, 0.17, 0, 0, 0, 0, 0.36, 0.03, 0.36);
  const bris1 = mat(0x2a2a2a, { r: 0.9 }), bris2 = mat(0xd9661c, { r: 0.8 });
  for (let i = 0; i < 44; i++) {
    const a = i / 44 * Math.PI * 2;
    const r0 = 0.12, r1 = 0.52 + (i % 2) * 0.04;
    b.between(G.box, i % 4 === 0 ? bris2 : bris1, v(Math.cos(a) * r0, 0.08, Math.sin(a) * r0), v(Math.cos(a + 0.18) * r1, -0.04, Math.sin(a + 0.18) * r1), 0.022);
  }
  spinner.add(b.build());
  const ab = new Batcher();
  ab.add(G.cyl8, M.dark, 0, 0.3, 0, 0, 0, 0, 0.1, 0.3, 0.1);
  ab.add(G.cyl8, M.chrome, 0.12, 0.22, 0.12, 0, 0, 0, 0.04, 0.12, 0.04);
  g.add(ab.build());
  return { g, spinner };
}

export function makeSweeper() {
  const spec = {
    L: 5.3, W: 2.05, cabL: 1.7, cabH: 1.65, cabY: 0.95, wheelR: 0.42, wheelW: 0.28,
    color: 0xf4f4f1, accent: 0xf07b1a,
    axles: [{ z: 1.7, front: true }, { z: -1.35 }],
  };
  const t = truckBase(spec);
  const { b, hw } = t;
  const orange = mat(0xf07b1a, { r: 0.35, m: 0.15 });
  const zBack = -spec.L / 2 + 0.08, zFront = t.zf - spec.cabL - 0.12;
  const len = zFront - zBack, zc = (zFront + zBack) / 2;
  // 料斗
  b.add(rbox(spec.W, 1.5, len, 0.18, 3), orange, 0, 1.0 + 0.75, zc);
  b.add(G.box, M.white, hw + 0.004, 1.55, zc, 0, 0, 0, 0.012, 0.16, len - 0.3);
  b.add(G.box, M.white, -hw - 0.004, 1.55, zc, 0, 0, 0, 0.012, 0.16, len - 0.3);
  for (const s of [1, -1]) {
    b.add(G.box, M.dark, s * (hw + 0.006), 1.75, zc + 0.3, 0, 0, 0, 0.012, 1.0, 0.02);
    b.add(G.box, M.dark, s * (hw + 0.006), 1.75, zc - 0.7, 0, 0, 0, 0.012, 1.0, 0.02);
    b.add(G.box, M.chrome, s * (hw + 0.02), 1.6, zc - 0.2, 0, 0, 0, 0.03, 0.04, 0.2);
  }
  addTextPanel(b, '道路清扫 · 城市环卫', '#ffffff', '#e2681a', hw + 0.012, 2.0, zc - 0.1, 2.4, 0.38, Math.PI / 2);
  addTextPanel(b, '道路清扫 · 城市环卫', '#ffffff', '#e2681a', -hw - 0.012, 2.0, zc - 0.1, 2.4, 0.38, -Math.PI / 2);
  // 顶部水箱
  b.add(rbox(spec.W - 0.3, 0.45, len * 0.55, 0.12), M.white, 0, 2.72, zc + 0.3);
  b.add(G.cyl, M.dark, 0.4, 2.98, zc + 0.6, 0, 0, 0, 0.3, 0.06, 0.3);
  // 后门（可开启）
  const rearDoor = new THREE.Group();
  rearDoor.position.set(0, 2.45, zBack);
  const rb = new Batcher();
  rb.add(rbox(spec.W - 0.12, 1.4, 0.14, 0.08), mat(0xd96a12, { r: 0.4 }), 0, -0.72, -0.06);
  rb.add(G.box, M.black, 0, -0.72, -0.135, 0, 0, 0, spec.W - 0.3, 1.2, 0.01);
  rb.add(G.box, orange, 0, -0.72, -0.14, 0, 0, 0, spec.W - 0.4, 1.1, 0.01);
  for (let i = 0; i < 5; i++) rb.add(G.box, i % 2 ? M.white : M.red, -0.6 + i * 0.3, -1.25, -0.15, 0, 0, 0.6, 0.12, 0.3, 0.01);
  for (const s of [1, -1]) rb.add(rbox(0.12, 0.25, 0.05, 0.02), M.tail, s * (hw - 0.2), -0.25, -0.15);
  rearDoor.add(rb.build());
  t.body.add(rearDoor);
  // 吸嘴 + 吸管
  b.add(rbox(1.1, 0.18, 0.6, 0.06), M.dark, 0, 0.22, -0.25);
  b.between(G.cyl8, M.dark, v(0.3, 0.3, -0.25), v(0.3, 1.0, -0.6), 0.22);
  // 喷雾喷嘴
  for (const s of [1, -1]) b.add(G.cyl8, M.chrome, s * (hw - 0.2), 0.45, t.zf + 0.05, Math.PI / 2, 0, 0, 0.04, 0.1, 0.04);
  // 后部工作灯
  b.add(rbox(0.25, 0.12, 0.1, 0.03), M.head, 0, 2.6, zBack - 0.02);
  // 侧刷
  const brushes = [];
  for (const s of [1, -1]) {
    const br = makeBrush();
    br.g.position.set(s * (hw - 0.15), 0.05, t.zf - 0.25);
    t.body.add(br.g);
    brushes.push(br);
    b.between(G.box, M.dark, v(s * 0.45, 0.5, t.zf - 0.8), v(s * (hw - 0.2), 0.35, t.zf - 0.3), 0.08);
  }
  // 驾驶员（可从玻璃隐约看到）
  return finishTruck(t, spec, { brushes, rearDoor });
}

// ======================= 洒水车 =======================
export function makeWaterTruck() {
  const spec = {
    L: 7.4, W: 2.35, cabL: 1.85, cabH: 1.8, cabY: 1.05, wheelR: 0.5, wheelW: 0.34,
    color: 0xf3f3f0, accent: 0x1f8a4c,
    axles: [{ z: 2.7, front: true }, { z: -1.75 }, { z: -2.85 }],
  };
  const t = truckBase(spec);
  const { b, hw } = t;
  const green = mat(0x1f8a4c, { r: 0.28, m: 0.25 });
  const darkGreen = mat(0x176b3a, { r: 0.4, m: 0.2 });
  const zFront = t.zf - spec.cabL - 0.45, zBack = -spec.L / 2 + 0.45;
  const len = zFront - zBack, zc = (zFront + zBack) / 2;
  const ty = 2.1, rx = 1.1, ry = 0.82;
  // 罐体（椭圆截面）
  b.add(G.cyl24, green, 0, ty, zc, Math.PI / 2, 0, 0, rx * 2, len, ry * 2);
  b.add(G.sph, green, 0, ty, zFront, 0, 0, 0, rx * 2, ry * 2, 0.7);
  b.add(G.sph, green, 0, ty, zBack, 0, 0, 0, rx * 2, ry * 2, 0.7);
  for (let i = 0; i < 4; i++) {
    const z = zBack + 0.5 + i * (len - 1) / 3;
    b.add(G.cyl24, darkGreen, 0, ty, z, Math.PI / 2, 0, 0, rx * 2 + 0.05, 0.1, ry * 2 + 0.05);
  }
  b.add(G.cyl24, M.white, 0, ty, zc, Math.PI / 2, 0, 0, rx * 2 + 0.012, len - 0.4, 0.22);
  addTextPanel(b, '洒水降尘 · 城市环卫', '#1f8a4c', '#ffffff', hw - 0.02, ty - 0.42, zc, 2.6, 0.4, Math.PI / 2);
  addTextPanel(b, '洒水降尘 · 城市环卫', '#1f8a4c', '#ffffff', -hw + 0.02, ty - 0.42, zc, 2.6, 0.4, -Math.PI / 2);
  // 鞍座
  for (const z of [zFront - 0.4, zBack + 0.4, zc]) b.add(G.box, M.dark, 0, 1.3, z, 0, 0, 0, 1.4, 0.2, 0.25);
  b.add(G.box, M.dark, 0, 1.22, zc, 0, 0, 0, 1.2, 0.12, len);
  // 顶部人孔 + 走台 + 护栏
  b.add(G.cyl, M.steel, 0, ty + ry + 0.02, zFront - 0.6, 0, 0, 0, 0.62, 0.16, 0.62);
  b.add(G.cyl, M.dark, 0, ty + ry + 0.11, zFront - 0.6, 0, 0, 0, 0.5, 0.03, 0.5);
  b.add(G.box, M.diamond, 0, ty + ry + 0.02, zc - 0.4, 0, 0, 0, 0.6, 0.04, len - 1.8);
  for (const s of [1, -1]) {
    const rxp = s * 0.45;
    for (let i = 0; i < 4; i++) {
      const z = zc - 0.4 - (len - 2) / 2 + i * (len - 2) / 3;
      b.add(G.cyl8, M.yellow, rxp, ty + ry + 0.32, z, 0, 0, 0, 0.04, 0.6, 0.04);
    }
    b.add(G.cyl8, M.yellow, rxp, ty + ry + 0.6, zc - 0.4, Math.PI / 2, 0, 0, 0.04, len - 1.9, 0.04);
  }
  // 后梯子
  for (const s of [1, -1]) b.add(G.cyl8, M.steel, 0.55 + s * 0.2, 1.8, zBack - 0.42, 0, 0, 0, 0.04, 1.8, 0.04);
  for (let i = 0; i < 6; i++) b.add(G.cyl8, M.steel, 0.55, 1.0 + i * 0.3, zBack - 0.42, 0, 0, Math.PI / 2, 0.035, 0.4, 0.035);
  // 泵房
  b.add(rbox(spec.W - 0.25, 1.05, 0.38, 0.06), M.dark, 0, 1.65, zFront + 0.15);
  b.add(G.cyl8, M.steel, -0.5, 1.4, zFront + 0.15, Math.PI / 2, 0, 0, 0.18, 0.45, 0.18);
  // 后喷淋管 + 扇形喷嘴
  const zr = -spec.L / 2;
  b.add(G.cyl8, M.steel, 0, 0.82, zr - 0.08, 0, 0, Math.PI / 2, 0.08, spec.W, 0.08);
  for (let i = 0; i < 7; i++) {
    b.add(rbox(0.1, 0.06, 0.12, 0.02), M.chrome, -0.9 + i * 0.3, 0.76, zr - 0.13, 0.5, 0, 0);
  }
  for (const s of [1, -1]) {
    b.add(G.cyl8, M.steel, s * (hw + 0.05), 0.8, zr + 0.4, 0, 0, Math.PI / 2, 0.08, 0.2, 0.08);
    b.add(rbox(0.12, 0.08, 0.1, 0.02), M.chrome, s * (hw + 0.17), 0.8, zr + 0.4, 0, 0, s * 0.5);
  }
  // 前置水炮
  b.add(G.cyl, M.steel, 0, 0.84, t.zf + 0.06, 0, 0, 0, 0.16, 0.12, 0.16);
  b.between(G.cyl8, M.chrome, v(0, 0.9, t.zf + 0.06), v(0, 1.0, t.zf + 0.45), 0.07);
  // 侧面卷盘
  b.add(G.cyl24, M.red, hw - 0.3, 0.9, zFront - 0.2, 0, 0, Math.PI / 2, 0.55, 0.28, 0.55);
  b.add(G.cyl24, M.dark, hw - 0.3, 0.9, zFront - 0.2, 0, 0, Math.PI / 2, 0.62, 0.04, 0.62);
  return finishTruck(t, spec, {});
}

// ======================= 垃圾收运车（侧装式机械臂） =======================
export function makeGarbageTruck() {
  const spec = {
    L: 7.6, W: 2.4, cabL: 1.85, cabH: 1.8, cabY: 1.05, wheelR: 0.5, wheelW: 0.34,
    color: 0xf3f3f0, accent: 0x1f8a4c,
    axles: [{ z: 2.8, front: true }, { z: -2.1 }],
  };
  const t = truckBase(spec);
  const { b, hw } = t;
  const green = mat(0x228b4d, { r: 0.3, m: 0.25 });
  const dgreen = mat(0x1a6e3c, { r: 0.4, m: 0.2 });
  const zFront = t.zf - spec.cabL - 0.15, zBack = -spec.L / 2 + 0.75;
  const len = zFront - zBack, zc = (zFront + zBack) / 2;
  b.add(rbox(spec.W, 2.3, len, 0.2, 3), green, 0, 1.2 + 1.15, zc);
  for (let i = 0; i < 8; i++) {
    const z = zBack + 0.3 + i * (len - 0.6) / 7;
    b.add(G.box, dgreen, hw + 0.02, 2.35, z, 0, 0, 0, 0.05, 2.1, 0.1);
    if (z < zFront - 1.5) b.add(G.box, dgreen, -hw - 0.02, 2.35, z, 0, 0, 0, 0.05, 2.1, 0.1);
  }
  b.add(G.box, M.white, hw + 0.03, 1.55, zc, 0, 0, 0, 0.012, 0.18, len - 0.2);
  b.add(G.box, M.white, -hw - 0.03, 1.55, zc - 0.7, 0, 0, 0, 0.012, 0.18, len - 1.6);
  addTextPanel(b, '垃圾分类 · 从我做起', '#ffffff', '#1f8a4c', hw + 0.05, 2.75, zc - 0.2, 3.2, 0.5, Math.PI / 2);
  addTextPanel(b, '城市环卫 · 收运专用', '#ffffff', '#1f8a4c', -hw - 0.05, 2.75, zc - 1.1, 2.6, 0.45, -Math.PI / 2);
  // 右侧顶部料口
  b.add(G.box, M.black, -hw - 0.01, 3.1, zFront - 0.75, 0, 0, 0, 0.04, 0.6, 1.2);
  b.add(rbox(0.5, 0.08, 1.3, 0.03), M.steel, -hw - 0.15, 3.42, zFront - 0.75, 0, 0, 0.5);
  // 顶部护栏 + 液压缸
  b.add(G.box, M.dark, 0, 3.52, zc, 0, 0, 0, spec.W - 0.3, 0.05, len - 0.4);
  // 尾门（可开启）
  const tailgate = new THREE.Group();
  tailgate.position.set(0, 3.45, zBack);
  const tb = new Batcher();
  tb.add(rbox(spec.W + 0.04, 2.45, 0.75, 0.15, 3), dgreen, 0, -1.15, -0.36);
  tb.add(G.box, M.dark, 0, -2.1, -0.75, 0, 0, 0, spec.W - 0.2, 0.3, 0.04);
  for (let i = 0; i < 6; i++) tb.add(G.box, i % 2 ? M.white : M.red, -0.85 + i * 0.34, -1.85, -0.745, 0, 0, 0.7, 0.14, 0.4, 0.01);
  for (const s of [1, -1]) {
    tb.add(rbox(0.14, 0.4, 0.05, 0.02), M.tail, s * (hw - 0.15), -1.3, -0.74);
    tb.add(rbox(0.14, 0.14, 0.05, 0.02), M.amber, s * (hw - 0.15), -1.6, -0.74);
    tb.add(G.cyl8, M.chrome, s * (hw + 0.06), -0.6, 0.15, 0.4, 0, 0, 0.09, 1.1, 0.09);
  }
  tb.add(G.plane, M.plate, 0, -1.95, -0.77, 0, Math.PI, 0, 0.44, 0.14, 1);
  tailgate.add(tb.build());
  t.body.add(tailgate);
  // 机械臂（右侧，-X）
  const armBase = v(-hw - 0.05, 1.55, zFront - 0.75);
  const baseB = new Batcher();
  baseB.add(rbox(0.3, 0.5, 0.6, 0.05), M.dark, armBase.x + 0.1, armBase.y, armBase.z);
  baseB.add(G.cyl, M.steel, armBase.x, armBase.y, armBase.z, 0, 0, Math.PI / 2, 0.22, 0.2, 0.22);
  t.body.add(baseB.build());
  const boom = new THREE.Mesh(rbox(0.2, 0.2, 1, 0.05), M.yellow);
  boom.castShadow = true;
  t.body.add(boom);
  const gripper = new THREE.Group();
  const gb = new Batcher();
  gb.add(rbox(0.12, 0.5, 0.7, 0.04), M.dark, 0, 0, 0);
  gripper.add(gb.build());
  const claws = [];
  for (const s of [1, -1]) {
    const c = new THREE.Group();
    c.position.set(-0.05, 0, s * 0.33);
    const cb = new Batcher();
    cb.add(rbox(0.36, 0.12, 0.06, 0.02), M.yellow, -0.18, 0, 0);
    cb.add(rbox(0.06, 0.12, 0.18, 0.02), M.yellow, -0.35, 0, -s * 0.08);
    c.add(cb.build());
    gripper.add(c); claws.push(c);
  }
  t.body.add(gripper);
  const model = finishTruck(t, spec, { tailgate, boom, gripper, claws, armBase, hopperPoint: v(-hw + 0.3, 3.9, zFront - 0.75) });
  const _dir = new V3(), _z = new V3(0, 0, 1);
  model.setArm = (gp) => {
    gripper.position.copy(gp);
    boom.position.addVectors(armBase, gp).multiplyScalar(0.5);
    _dir.subVectors(gp, armBase);
    const len = _dir.length();
    if (len > 1e-4) boom.quaternion.setFromUnitVectors(_z, _dir.multiplyScalar(1 / len));
    boom.scale.z = Math.max(0.2, len);
  };
  model.restArm = v(-hw - 0.32, 1.2, zFront - 0.75);
  return model;
}

// ======================= 管道疏通车 =======================
export function makeJetter() {
  const spec = {
    L: 7.2, W: 2.35, cabL: 1.85, cabH: 1.8, cabY: 1.05, wheelR: 0.5, wheelW: 0.34,
    color: 0xf2f2ef, accent: 0x1d5fb8,
    axles: [{ z: 2.6, front: true }, { z: -2.0 }],
  };
  const t = truckBase(spec);
  const { b, hw } = t;
  const blue = mat(0x1d5fb8, { r: 0.3, m: 0.25 });
  const zFront = t.zf - spec.cabL - 0.2;
  const tankLen = 2.8, tz = zFront - tankLen / 2;
  b.add(rbox(spec.W, 1.55, tankLen, 0.22, 3), blue, 0, 1.3 + 0.78, tz);
  b.add(G.box, M.yellow, hw + 0.004, 1.65, tz, 0, 0, 0, 0.012, 0.14, tankLen - 0.3);
  b.add(G.box, M.yellow, -hw - 0.004, 1.65, tz, 0, 0, 0, 0.012, 0.14, tankLen - 0.3);
  addTextPanel(b, '管道疏通', '#1d5fb8', '#ffffff', hw + 0.012, 2.3, tz, 1.9, 0.42, Math.PI / 2);
  addTextPanel(b, '管道疏通', '#1d5fb8', '#ffffff', -hw - 0.012, 2.3, tz, 1.9, 0.42, -Math.PI / 2);
  b.add(G.cyl, M.steel, 0.5, 2.88, tz + 0.5, 0, 0, 0, 0.5, 0.1, 0.5);
  // 后甲板
  const deckZ0 = zFront - tankLen - 0.05, deckZ1 = -spec.L / 2 + 0.05;
  b.add(G.box, M.diamond, 0, 1.3, (deckZ0 + deckZ1) / 2, 0, 0, 0, spec.W, 0.1, deckZ0 - deckZ1);
  // 工具箱
  for (const s of [1, -1]) {
    b.add(rbox(0.5, 0.65, 2.4, 0.04), M.diamond, s * (hw - 0.25), 0.88, tz);
    for (let i = 0; i < 3; i++) b.add(G.box, M.dark, s * (hw + 0.005), 0.9, tz - 0.8 + i * 0.8, 0, 0, 0, 0.01, 0.55, 0.012);
    for (let i = 0; i < 3; i++) b.add(G.box, M.chrome, s * (hw + 0.012), 1.05, tz - 0.45 + i * 0.8, 0, 0, 0, 0.02, 0.03, 0.14);
  }
  // 卷管器
  const reel = new THREE.Group();
  const reelZ = deckZ1 + 1.05, reelY = 2.25;
  reel.position.set(0, reelY, reelZ);
  const rb = new Batcher();
  rb.add(G.cyl24, M.dark, 0, 0, 0, 0, 0, Math.PI / 2, 0.9, 1.5, 0.9);
  for (const s of [1, -1]) {
    rb.add(G.cyl24, M.yellow, s * 0.78, 0, 0, 0, 0, Math.PI / 2, 1.7, 0.06, 1.7);
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2;
      rb.add(G.box, M.dark, s * 0.82, Math.cos(a) * 0.45, Math.sin(a) * 0.45, a, 0, 0, 0.03, 0.8, 0.05);
    }
  }
  const torus = new THREE.TorusGeometry(0.56, 0.055, 8, 32);
  torus.rotateY(Math.PI / 2);
  const hoseA = mat(0x1a1a1a, { r: 0.6 }), hoseB = mat(0xe8761a, { r: 0.5 });
  for (let i = 0; i < 13; i++) rb.add(torus, i % 4 === 0 ? hoseB : hoseA, -0.66 + i * 0.11, 0, 0, 0, 0, 0, 1, 1 + (i % 2) * 0.05, 1 + (i % 2) * 0.05);
  reel.add(rb.build());
  t.body.add(reel);
  for (const s of [1, -1]) {
    b.between(G.box, M.dark, v(s * 0.86, 1.35, reelZ - 0.6), v(s * 0.86, reelY, reelZ), 0.1);
    b.between(G.box, M.dark, v(s * 0.86, 1.35, reelZ + 0.6), v(s * 0.86, reelY, reelZ), 0.1);
  }
  // 导管臂
  b.between(G.box, M.yellow, v(0, 1.4, deckZ1 + 0.2), v(0, 3.1, deckZ1 - 0.25), 0.14);
  b.add(G.cyl24, M.dark, 0, 3.1, deckZ1 - 0.25, 0, 0, Math.PI / 2, 0.36, 0.12, 0.36);
  for (let i = 0; i < 6; i++) b.add(G.box, i % 2 ? M.white : M.red, -0.9 + i * 0.36, 1.05, -spec.L / 2 - 0.01, 0, 0, 0.6, 0.14, 0.3, 0.01);
  b.add(rbox(0.25, 0.12, 0.1, 0.03), M.head, 0.8, 1.5, deckZ1);
  return finishTruck(t, spec, { reel, hoseOrigin: v(0, 3.1, deckZ1 - 0.25) });
}

// ======================= 垃圾桶（带轮） =======================
let binGeo = null;
export function makeBin(recycle = false) {
  if (!binGeo) {
    binGeo = new THREE.BoxGeometry(0.6, 0.95, 0.72);
    const p = binGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const s = 0.93 + 0.07 * (p.getY(i) / 0.475);
      p.setX(i, p.getX(i) * s); p.setZ(i, p.getZ(i) * s);
    }
    binGeo.computeVertexNormals();
  }
  const g = new THREE.Group();
  const b = new Batcher();
  const col = recycle ? 0x1c5fa8 : 0x2e7d32;
  const bm = mat(col, { r: 0.55 });
  b.add(binGeo, bm, 0, 0.55, 0);
  b.add(rbox(0.66, 0.07, 0.8, 0.02), bm, 0, 1.03, 0);
  b.add(G.plane, mat(0xffffff, { map: recycle ? Tex.binRecycle : Tex.binGeneral, r: 0.6 }), 0, 0.6, 0.346, 0.053, 0, 0, 0.36, 0.45, 1);
  b.add(G.box, M.dark, 0, 0.88, 0.375, 0, 0, 0, 0.5, 0.06, 0.05);
  for (const s of [1, -1]) b.add(G.cyl, M.black, s * 0.27, 0.11, -0.3, 0, 0, Math.PI / 2, 0.22, 0.08, 0.22);
  b.add(G.cyl8, M.dark, 0, 0.11, -0.3, 0, 0, Math.PI / 2, 0.04, 0.6, 0.04);
  b.add(G.cyl8, M.dark, 0, 1.0, -0.43, 0, 0, Math.PI / 2, 0.05, 0.5, 0.05);
  const body = b.build();
  g.add(body);
  const lid = new THREE.Group();
  lid.position.set(0, 1.07, -0.4);
  const lb = new Batcher();
  lb.add(rbox(0.66, 0.06, 0.82, 0.02), mat(recycle ? 0x174f8c : 0x256628, { r: 0.5 }), 0, 0.02, 0.4);
  lb.add(G.box, M.dark, 0, 0.0, 0.82, 0, 0, 0, 0.3, 0.04, 0.04);
  lid.add(lb.build());
  g.add(lid);
  const bag = new THREE.Group();
  const bb = new Batcher();
  const bagMat = mat(0x1d1f22, { r: 0.35, m: 0.1 });
  bb.add(G.sph, bagMat, 0.05, 1.12, 0.05, 0, 0, 0, 0.55, 0.38, 0.6);
  bb.add(G.sph, mat(0xe8e8e8, { r: 0.4 }), -0.12, 1.2, -0.1, 0, 0, 0, 0.35, 0.3, 0.35);
  bb.add(G.cone, bagMat, 0.05, 1.36, 0.05, 0, 0, 0, 0.12, 0.14, 0.12);
  bag.add(bb.build());
  g.add(bag);
  lid.rotation.x = -0.45;
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { group: g, lid, bag };
}

// ======================= 静态道具（写入合批器） =======================
const foliageVariants = [];
function foliageGeo(i) {
  if (!foliageVariants.length) {
    for (let k = 0; k < 6; k++) {
      const g = new THREE.IcosahedronGeometry(1, 1);
      const p = g.attributes.position;
      const r = makeRng(77 + k);
      const map = new Map();
      for (let j = 0; j < p.count; j++) {
        const key = `${p.getX(j).toFixed(3)},${p.getY(j).toFixed(3)},${p.getZ(j).toFixed(3)}`;
        if (!map.has(key)) map.set(key, 0.82 + r() * 0.32);
        const s = map.get(key);
        p.setXYZ(j, p.getX(j) * s, p.getY(j) * s * 0.92, p.getZ(j) * s);
      }
      g.computeVertexNormals();
      foliageVariants.push(g);
    }
  }
  return foliageVariants[i % foliageVariants.length];
}
const trunkGeo = new THREE.CylinderGeometry(0.11, 0.2, 1, 8);
const pineCone = new THREE.ConeGeometry(1, 1, 8);

export function addTree(b, x, y, z, s, rng, kind = 'round') {
  if (kind === 'pine') {
    b.add(trunkGeo, M.trunk, x, y + 0.9 * s, z, 0, 0, 0, s, 1.8 * s, s);
    for (let i = 0; i < 3; i++) {
      b.add(pineCone, M.pine, x, y + (1.6 + i * 0.95) * s, z, 0, rng() * 3, 0, (1.5 - i * 0.35) * s, 1.7 * s, (1.5 - i * 0.35) * s);
    }
    return;
  }
  const th = (kind === 'street' ? 2.8 : 2.2) * s;
  b.add(trunkGeo, M.trunk, x, y + th / 2, z, 0, 0, 0, s * 1.1, th, s * 1.1);
  b.add(trunkGeo, M.trunk, x + 0.35 * s, y + th * 0.9, z, 0, 0, -0.6, s * 0.5, th * 0.5, s * 0.5);
  b.add(trunkGeo, M.trunk, x - 0.3 * s, y + th * 0.95, z + 0.1 * s, 0.2, 0, 0.6, s * 0.5, th * 0.45, s * 0.5);
  const autumn = rng() < 0.08;
  const n = 4 + ((rng() * 3) | 0);
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + rng();
    const rr = (i === 0 ? 0 : 0.85 + rng() * 0.4) * s;
    const fs = (i === 0 ? 1.45 : 0.95 + rng() * 0.35) * s;
    const fy = y + th + (i === 0 ? 1.1 : 0.6 + rng() * 0.9) * s;
    const m = autumn && rng() < 0.7 ? M.autumn : M.leaves[(rng() * M.leaves.length) | 0];
    b.add(foliageGeo((rng() * 6) | 0), m, x + Math.cos(a) * rr, fy, z + Math.sin(a) * rr, rng(), rng() * 6, 0, fs, fs * (kind === 'street' ? 1.15 : 1), fs);
  }
}

export function addLamp(b, x, y, z, rot) {
  b.push(x, y, z, 0, rot, 0);
  b.add(G.cyl8, M.iron, 0, 0.3, 0, 0, 0, 0, 0.32, 0.6, 0.32);
  b.add(G.cyl8, M.iron, 0, 3.4, 0, 0, 0, 0, 0.14, 6.2, 0.14);
  b.add(G.box, M.iron, 0, 6.35, 0.75, 0, 0, 0, 0.08, 0.08, 1.6);
  b.add(G.box, M.iron, 0, 6.15, 0.2, 0.7, 0, 0, 0.06, 0.06, 0.6);
  b.add(rbox(0.36, 0.14, 0.7, 0.05), M.iron, 0, 6.32, 1.55);
  b.add(G.box, M.lampGlow, 0, 6.245, 1.55, 0, 0, 0, 0.28, 0.01, 0.6);
  b.pop();
}

export function addHydrant(b, x, y, z, rot = 0, color = null) {
  const m = color ? mat(color, { r: 0.45 }) : M.red;
  b.push(x, y, z, 0, rot, 0);
  b.add(G.cyl, M.iron, 0, 0.04, 0, 0, 0, 0, 0.4, 0.08, 0.4);
  b.add(G.cyl, m, 0, 0.4, 0, 0, 0, 0, 0.28, 0.68, 0.28);
  b.add(G.cyl, m, 0, 0.72, 0, 0, 0, 0, 0.34, 0.06, 0.34);
  b.add(G.sph, m, 0, 0.76, 0, 0, 0, 0, 0.28, 0.24, 0.28);
  b.add(G.cyl8, M.iron, 0, 0.9, 0, 0, 0, 0, 0.07, 0.08, 0.07);
  b.add(G.cyl, m, 0.18, 0.5, 0, 0, 0, Math.PI / 2, 0.14, 0.16, 0.14);
  b.add(G.cyl, m, -0.18, 0.5, 0, 0, 0, Math.PI / 2, 0.14, 0.16, 0.14);
  b.add(G.cyl, m, 0, 0.45, 0.18, Math.PI / 2, 0, 0, 0.18, 0.14, 0.18);
  b.add(G.cyl8, M.iron, 0.27, 0.5, 0, 0, 0, Math.PI / 2, 0.08, 0.03, 0.08);
  b.add(G.cyl8, M.iron, -0.27, 0.5, 0, 0, 0, Math.PI / 2, 0.08, 0.03, 0.08);
  b.pop();
}

export function addBench(b, x, y, z, rot) {
  b.push(x, y, z, 0, rot, 0);
  for (let i = 0; i < 3; i++) b.add(G.box, M.wood, 0, 0.45, -0.18 + i * 0.15, 0, 0, 0, 1.7, 0.04, 0.12);
  for (let i = 0; i < 2; i++) b.add(G.box, M.wood, 0, 0.7 + i * 0.16, -0.32, -0.15, 0, 0, 1.7, 0.12, 0.04);
  for (const s of [1, -1]) {
    b.add(G.box, M.iron, s * 0.7, 0.22, 0, 0, 0, 0, 0.06, 0.44, 0.5);
    b.add(G.box, M.iron, s * 0.7, 0.75, -0.33, -0.15, 0, 0, 0.05, 0.6, 0.05);
    b.add(G.box, M.iron, s * 0.7, 0.62, 0.0, 0, 0, 0, 0.05, 0.05, 0.45);
  }
  b.pop();
}

export function addLitterBin(b, x, y, z, rot) {
  b.push(x, y, z, 0, rot, 0);
  b.add(rbox(0.42, 0.85, 0.38, 0.05), mat(0x2463a6, { r: 0.5 }), -0.22, 0.45, 0);
  b.add(rbox(0.42, 0.85, 0.38, 0.05), mat(0x4a4f55, { r: 0.5 }), 0.22, 0.45, 0);
  b.add(rbox(0.9, 0.08, 0.42, 0.03), M.iron, 0, 0.9, 0);
  b.add(G.box, M.black, -0.22, 0.75, 0.192, 0, 0, 0, 0.26, 0.08, 0.01);
  b.add(G.box, M.black, 0.22, 0.75, 0.192, 0, 0, 0, 0.26, 0.08, 0.01);
  b.pop();
}

export function addTrafficLight(b, x, y, z, rot, armLen = 4.5) {
  b.push(x, y, z, 0, rot, 0);
  const pole = mat(0x9aa0a6, { r: 0.4, m: 0.6 });
  b.add(G.cyl8, pole, 0, 2.8, 0, 0, 0, 0, 0.2, 5.6, 0.2);
  b.add(G.cyl8, pole, 0, 5.4, armLen / 2, Math.PI / 2, 0, 0, 0.14, armLen, 0.14);
  b.add(rbox(0.38, 1.05, 0.32, 0.06), M.black, 0, 4.85, armLen - 0.2);
  const lit = [mat(0x3a0a0a, { r: 0.3 }), mat(0xffb020, { e: 0xffa000, ei: 1.0, r: 0.3 }), mat(0x0a3a12, { r: 0.3 })];
  for (let i = 0; i < 3; i++) {
    b.add(G.cyl, lit[i], 0, 5.2 - i * 0.32, armLen - 0.2 - 0.17, Math.PI / 2, 0, 0, 0.22, 0.03, 0.22);
    b.add(G.box, M.black, 0, 5.32 - i * 0.32, armLen - 0.2 - 0.22, 0.4, 0, 0, 0.26, 0.02, 0.12);
  }
  b.add(rbox(0.3, 0.5, 0.25, 0.04), M.black, 0.0, 2.4, 0.18);
  b.add(G.box, mat(0x10a050, { e: 0x00ff66, ei: 0.6 }), 0, 2.45, 0.31, 0, 0, 0, 0.16, 0.2, 0.01);
  b.pop();
}

export function addBusStop(b, x, y, z, rot) {
  b.push(x, y, z, 0, rot, 0);
  const frame = mat(0x2f3a44, { r: 0.4, m: 0.6 });
  b.add(rbox(4.2, 0.14, 1.7, 0.05), mat(0x1f8a4c, { r: 0.4 }), 0, 2.7, 0);
  for (const s of [1, -1]) {
    b.add(G.box, frame, s * 2.0, 1.35, -0.7, 0, 0, 0, 0.08, 2.7, 0.08);
    b.add(G.box, frame, s * 2.0, 1.35, 0.6, 0, 0, 0, 0.08, 2.7, 0.08);
    b.add(G.box, mat(0xcfe6f2, { t: true, op: 0.3, r: 0.05, m: 0.2 }), s * 2.0, 1.4, -0.05, 0, 0, 0, 0.03, 2.2, 1.2);
  }
  b.add(G.box, mat(0xcfe6f2, { t: true, op: 0.3, r: 0.05, m: 0.2 }), 0, 1.4, -0.72, 0, 0, 0, 3.9, 2.2, 0.03);
  b.add(G.box, frame, 1.4, 1.4, -0.7, 0, 0, 0, 1.1, 2.0, 0.12);
  b.add(G.plane, mat(0xffffff, { map: signTexture('城市更清洁', '#1f8a4c', '#fff', 512, 900, 'bold 90px'), e: 0xffffff, ei: 0.25 }), 1.4, 1.4, -0.635, 0, 0, 0, 1.0, 1.8, 1);
  b.add(G.box, M.wood, -0.5, 0.48, -0.4, 0, 0, 0, 2.2, 0.06, 0.45);
  b.add(G.box, frame, -1.4, 0.24, -0.4, 0, 0, 0, 0.06, 0.48, 0.4);
  b.add(G.box, frame, 0.4, 0.24, -0.4, 0, 0, 0, 0.06, 0.48, 0.4);
  b.add(G.plane, mat(0xffffff, { map: signTexture('公交站 · 环卫路', '#1f8a4c', '#fff', 512, 96, 'bold 52px') }), 0, 2.7, 0.856, 0, 0, 0, 2.6, 0.14, 1);
  b.pop();
}

const carColors = [0xc0392b, 0x2c3e50, 0xecf0f1, 0x7f8c8d, 0x2980b9, 0x16a085, 0xf1c40f, 0x1a1a1a, 0x8e5a3c];
export function addParkedCar(b, x, y, z, rot, rng) {
  const col = carColors[(rng() * carColors.length) | 0];
  const cm = mat(col, { r: 0.25, m: 0.45 });
  b.push(x, y, z, 0, rot, 0);
  b.add(rbox(1.78, 0.62, 4.3, 0.22, 3), cm, 0, 0.6, 0);
  b.add(rbox(1.56, 0.6, 2.2, 0.28, 3), M.glass, 0, 1.1, -0.25);
  b.add(rbox(1.5, 0.08, 1.75, 0.04), cm, 0, 1.4, -0.3);
  for (const s of [1, -1]) {
    b.add(G.box, cm, s * 0.74, 1.08, 0.6, 0, 0, 0, 0.06, 0.5, 0.08);
    b.add(G.box, cm, s * 0.74, 1.08, -1.25, 0, 0, 0, 0.06, 0.5, 0.1);
    b.add(rbox(0.36, 0.12, 0.05, 0.03), M.head, s * 0.6, 0.68, 2.14);
    b.add(rbox(0.36, 0.1, 0.05, 0.03), M.tail, s * 0.6, 0.72, -2.14);
    for (const zz of [1.35, -1.35]) {
      b.add(G.cyl, M.tire, s * 0.8, 0.33, zz, 0, 0, Math.PI / 2, 0.66, 0.24, 0.66);
      b.add(G.cyl, M.rim, s * 0.92, 0.33, zz, 0, 0, Math.PI / 2, 0.4, 0.02, 0.4);
    }
    b.add(G.box, M.black, s * 0.92, 1.0, 0.85, 0, 0, 0, 0.12, 0.1, 0.16);
  }
  b.add(G.box, M.dark, 0, 0.42, 2.16, 0, 0, 0, 1.7, 0.16, 0.06);
  b.add(G.box, M.dark, 0, 0.42, -2.16, 0, 0, 0, 1.7, 0.16, 0.06);
  b.pop();
}

const flowerCols = [0xe74c3c, 0xf1c40f, 0xff7eb6, 0x9b59b6, 0xffffff, 0xff9f1a];
export function addFlowerBed(b, x, y, z, r, rng) {
  b.add(new THREE.TorusGeometry(r, 0.13, 6, 28), M.stone, x, y + 0.08, z, Math.PI / 2, 0, 0);
  b.add(G.cyl24, M.dirt, x, y + 0.06, z, 0, 0, 0, r * 2, 0.12, r * 2);
  const n = Math.round(r * r * 9);
  const leaf = M.leaves[1];
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * (r - 0.25);
    const fx = x + Math.cos(a) * d, fz = z + Math.sin(a) * d;
    b.add(G.sph8, leaf, fx, y + 0.2, fz, 0, 0, 0, 0.3, 0.2, 0.3);
    const fm = mat(flowerCols[((d * 3 + a * 0.5) | 0) % flowerCols.length], { r: 0.6 });
    b.add(G.sph8, fm, fx, y + 0.34, fz, 0, 0, 0, 0.16, 0.12, 0.16);
  }
}

export function addCone(b, x, y, z) {
  b.add(G.box, M.black, x, y + 0.02, z, 0, 0, 0, 0.4, 0.04, 0.4);
  b.add(new THREE.ConeGeometry(0.15, 0.7, 12), mat(0xff6a00, { r: 0.5 }), x, y + 0.38, z);
  b.add(G.cyl, M.white, x, y + 0.42, z, 0, 0, 0, 0.19, 0.1, 0.19);
}

export function addBarrel(b, x, y, z, color) {
  const m = mat(color, { r: 0.4, m: 0.4 });
  b.add(G.cyl, m, x, y + 0.45, z, 0, 0, 0, 0.6, 0.9, 0.6);
  for (const h of [0.25, 0.65]) b.add(G.cyl, m, x, y + h, z, 0, 0, 0, 0.63, 0.04, 0.63);
}

export function addPallet(b, x, y, z, rot, rng) {
  b.push(x, y, z, 0, rot, 0);
  for (let i = 0; i < 5; i++) b.add(G.box, M.wood, 0, 0.13, -0.5 + i * 0.25, 0, 0, 0, 1.2, 0.03, 0.12);
  for (const s of [-0.5, 0, 0.5]) b.add(G.box, M.wood, s, 0.06, 0, 0, 0, 0, 0.12, 0.1, 1.1);
  const n = (rng() * 3) | 0;
  for (let i = 0; i < n; i++) b.add(rbox(0.5, 0.45, 0.5, 0.03), mat(0xc9a36b, { r: 0.8 }), -0.28 + (i % 2) * 0.56, 0.38 + Math.floor(i / 2) * 0.45, (i % 2) * 0.1);
  b.pop();
}

export function addStandingWorker(scene, x, y, z, rot) {
  const w = makeWorker({ seated: false, handL: v(0.24, 0.12, 0.08), handR: v(-0.24, 0.12, 0.08) });
  w.position.set(x, y + 0.95, z);
  w.rotation.y = rot;
  w.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(w);
  return w;
}
