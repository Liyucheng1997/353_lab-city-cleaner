// 城市生命：红绿灯周期、会让行的社会车辆与公交车、步行的市民（全部实例化渲染）
import * as THREE from 'three';
import { makeRng, V3, clamp, wrapAngle } from './utils.js';
import { GU } from './gfx/core.js';
import { carParts, carMat, carWheel, carRim, carHub, busParts, CAR_TYPES, CAR_COLORS } from './model/cars.js';
import { pedestrianParts } from './model/human.js';
import { setSignal } from './model/props.js';
import { LAYOUT } from './layout.js';

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1], N = 5, SEG = 44, STOP = SEG - 4.7;
const node = (i) => -140 + 56 * i;
const M4 = THREE.Matrix4, _m = new M4(), _w = new M4(), _q = new THREE.Quaternion(), _p = new V3(), _s = new V3(1, 1, 1), _e = new THREE.Euler(), ZERO = new M4().makeScale(0, 0, 0);

export class Traffic {
  constructor(world, scene, { cars = 26, buses = 3, peds = 54 } = {}) {
    this.world = world; this.rng = makeRng(4242); this.group = new THREE.Group(); scene.add(this.group);
    this.enabled = true; this.sigT = 0; this.sig = [2, 0]; this.list = []; this.meshes = [];
    setSignal(0, 2); setSignal(1, 0);
    world.trafficCircles = [];
    const byType = {};
    for (let i = 0; i < cars; i++) { const t = CAR_TYPES[i % 7 < 5 ? i % 5 : 0]; (byType[t] = byType[t] || []).push(this.spawn(t)); }
    for (let i = 0; i < buses; i++) (byType.bus = byType.bus || []).push(this.spawn('bus'));
    for (const [t, arr] of Object.entries(byType)) {
      const cp = t === 'bus' ? busParts() : carParts(t), n = arr.length, S = cp.dims, set = { arr, body: [], wheels: [], S, bus: t === 'bus' };
      const add = (geo, m, k, dst) => { const im = new THREE.InstancedMesh(geo, m, k); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = !m.transparent; im.receiveShadow = true; this.group.add(im); dst.push(im); return im; };
      for (const k in cp.slots) { const im = add(cp.slots[k], carMat(k), n, set.body); if (k === 'paint') arr.forEach((c, i) => im.setColorAt(i, t === 'taxi' ? new THREE.Color(0xf2b61a) : t === 'bus' ? new THREE.Color([0x1f8f58, 0x2468b0, 0xc4511c][i % 3]) : c.color)); }
      add(carWheel(S.r), carMat('tire'), n * 4, set.wheels); add(carRim(S.r), carMat('rim'), n * 4, set.wheels); add(carHub(S.r), carMat('dark'), n * 4, set.wheels);
      this.meshes.push(set);
    }
    // 夜间车灯光斑
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 104, 3, 64, 66, 60); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.35, 'rgba(255,255,255,.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const tx = new THREE.CanvasTexture(c), pg = new THREE.PlaneGeometry(7, 13).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.03, 6.4);
    this.pool = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ map: tx, color: 0xffe9c4, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), this.list.length); this.pool.frustumCulled = false; this.group.add(this.pool);
    this.initPeds(peds);
  }

  // ---------------- 车辆 ----------------
  spawn(type) {
    const r = this.rng, bus = type === 'bus', c = { type, bus, color: CAR_COLORS[(r() * CAR_COLORS.length) | 0], L: bus ? 10.2 : 4.6, W: bus ? 2.5 : 1.85, LO: bus ? 4.25 : 1.5, v: 0, vmax: bus ? 6.5 : 7 + r() * 2.5, spin: 0, stuck: 0, ghost: 0, id: this.list.length, x: 0, z: 0, h: 0, st: 0, wait: 0 };
    this.list.push(c); this.reset(c, null); return c;
  }
  reset(c, avoid) {
    const r = this.rng;
    for (let k = 0; k < 40; k++) {
      c.d = (r() * 4) | 0; const a = (r() * (N + 1)) | 0, b = (r() * N) | 0;
      if (c.d === 0) { c.i = b; c.j = a; } else if (c.d === 2) { c.i = b + 1; c.j = a; } else if (c.d === 1) { c.i = a; c.j = b; } else { c.i = a; c.j = b + 1; }
      c.s = 5 + r() * (SEG - 18); c.turn = false; this.pick(c); this.pose(c);
      const ok = this.list.every(o => o === c || Math.hypot(o.x - c.x, o.z - c.z) > (o.bus || c.bus ? 14 : 9)) && (!avoid || Math.hypot(avoid.x - c.x, avoid.z - c.z) > 55);
      if (ok) break;
    }
    c.v = 0; c.stuck = 0;
  }
  pick(c) {
    const ni = c.i + DX[c.d], nj = c.j + DZ[c.d], opt = [];
    for (let k = 0; k < 4; k++) { if (k === (c.d + 2) % 4) continue; const a = ni + DX[k], b = nj + DZ[k]; if (a < 0 || a > N || b < 0 || b > N) continue; opt.push(k); if (k === c.d) { opt.push(k, k); if (c.bus) opt.push(k, k, k, k); } }
    c.nd = opt[(this.rng() * opt.length) | 0];
  }
  pose(c) {
    const d = c.d, rx = -DZ[d], rz = DX[d];
    if (!c.turn) { c.x = node(c.i) + DX[d] * (6 + c.s) + rx * c.LO; c.z = node(c.j) + DZ[d] * (6 + c.s) + rz * c.LO; c.h = Math.atan2(DX[d], DZ[d]); c.st = 0; return; }
    const ni = c.i + DX[d], nj = c.j + DZ[d], e = c.nd, ex = -DZ[e], ez = DX[e], ax = node(ni) - DX[d] * 6 + rx * c.LO, az = node(nj) - DZ[d] * 6 + rz * c.LO, bx = node(ni) + DX[e] * 6 + ex * c.LO, bz = node(nj) + DZ[e] * 6 + ez * c.LO;
    const t = clamp(c.s / c.tl, 0, 1);
    if (e === d) { c.x = ax + (bx - ax) * t; c.z = az + (bz - az) * t; c.h = Math.atan2(DX[d], DZ[d]); return; }
    const cx = DX[d] ? bx : ax, cz = DX[d] ? az : bz, u = 1 - t; c.x = u * u * ax + 2 * u * t * cx + t * t * bx; c.z = u * u * az + 2 * u * t * cz + t * t * bz;
    c.h = Math.atan2(2 * u * (cx - ax) + 2 * t * (bx - cx), 2 * u * (cz - az) + 2 * t * (bz - cz)); c.st = wrapAngle(Math.atan2(DX[e], DZ[e]) - Math.atan2(DX[d], DZ[d])) * 0.32 * Math.sin(t * Math.PI);
  }
  turnLen(c) { if (c.nd === c.d) return 12; const right = c.nd === (c.d + 1) % 4; return right ? Math.max(5, (6 - c.LO) * 1.62) : (6 + c.LO) * 1.62; }

  update(dt, t, player, camera) {
    this.updateSignals(dt);
    this.pool.visible = GU.uNight.value > 0.25; this.pool.material.opacity = 0.2 * GU.uNight.value;
    const L = this.list, circ = this.world.trafficCircles; circ.length = 0;
    this.group.visible = this.enabled; if (!this.enabled) return;
    for (const c of L) {
      const fx = Math.sin(c.h), fz = Math.cos(c.h); let gap = 60, playerBlock = false;
      // 信号灯
      if (!c.turn) { const ph = c.d % 2, sg = this.sig[ph], ds = STOP - c.L / 2 - c.s; if (sg !== 2 && ds > -1.2 && !(sg === 1 && ds < c.v * c.v / 8)) gap = Math.min(gap, Math.max(0, ds)); }
      const red = gap < 1;
      if (c.ghost > 0) c.ghost -= dt;
      else for (const o of L) {
        if (o === c) continue; const dx = o.x - c.x, dz = o.z - c.z; if (dx * dx + dz * dz > 700) continue;
        const f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx); if (f <= 0) continue; const al = Math.abs(Math.cos(o.h - c.h)), oh = o.L / 2 * al + o.W / 2 * (1 - al), ow = o.W / 2 * al + o.L / 2 * (1 - al);
        if (l > c.W / 2 + ow + 0.15) continue; if (c.turn && o.turn && o.id > c.id && al < 0.8) continue; if (Math.cos(o.h - c.h) < -0.7 && !c.turn) continue;
        gap = Math.min(gap, f - c.L / 2 - oh - 1.5);
      }
      if (player) { const m = player.model, s = Math.sin(player.heading), k = Math.cos(player.heading); for (const q of m.colliders) { const dx = player.pos.x + s * q.z - c.x, dz = player.pos.z + k * q.z - c.z, f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx); if (f > 0 && f < 34 && l < c.W / 2 + q.r + 0.25) { const gg = f - c.L / 2 - q.r - 1.4; if (gg < gap) { gap = gg; playerBlock = gg < 6; } } } }
      let vt = c.turn && c.nd !== c.d ? 4.2 : c.vmax; if (!c.turn && c.nd !== c.d) vt = Math.min(vt, Math.sqrt(17 + 2 * 3 * Math.max(0, SEG - c.s)));
      vt = Math.min(vt, gap <= 0.05 ? 0 : Math.sqrt(2 * 3.4 * gap));
      c.v += clamp(vt - c.v, -9 * dt, 2.6 * dt); if (c.v < 0) c.v = 0;
      if (c.v < 0.15 && !red) { c.stuck += dt; if (!playerBlock && c.stuck > 5) { c.ghost = 2.5; c.stuck = 0; } if (playerBlock && c.stuck > 14 && camera) { const dx = c.x - camera.position.x, dz = c.z - camera.position.z, d = Math.hypot(dx, dz); if (d > 45) this.reset(c, player.pos); } } else if (c.v > 0.5) c.stuck = 0;
      c.s += c.v * dt; c.spin += c.v * dt;
      if (!c.turn && c.s >= SEG) { c.s -= SEG; c.turn = true; c.tl = this.turnLen(c); } else if (c.turn && c.s >= c.tl) { c.s -= c.tl; c.i += DX[c.d]; c.j += DZ[c.d]; c.d = c.nd; c.turn = false; this.pick(c); }
      this.pose(c);
      if (player && Math.hypot(c.x - player.pos.x, c.z - player.pos.z) < 24) { const n = c.bus ? 5 : 2, a = c.L / 2 - c.W / 2; for (let k = 0; k < n; k++) { const o = -a + 2 * a * k / (n - 1); circ.push({ x: c.x + Math.sin(c.h) * o, z: c.z + Math.cos(c.h) * o, r: c.W / 2 }); } }
    }
    // 写入实例矩阵
    let pi = 0;
    for (const set of this.meshes) {
      const { S } = set;
      set.arr.forEach((c, i) => {
        _w.compose(_p.set(c.x, 0.0, c.z), _q.setFromAxisAngle(Y, c.h), _s.set(1, 1, 1)); for (const im of set.body) im.setMatrixAt(i, _w); this.pool.setMatrixAt(pi++, _w);
        let k = i * 4; for (const s of [1, -1]) for (let a = 0; a < 2; a++) { _e.set(s * c.spin / S.r, (s > 0 ? 0 : Math.PI) + (a === 0 ? c.st : 0), 0, 'YXZ'); _m.compose(_p.set(s * (S.W / 2 - (set.bus ? 0.2 : 0.125)), S.r, S.ax[a]), _q.setFromEuler(_e), _s.set(set.bus ? 1.4 : 1, 1, 1)).premultiply(_w); for (const im of set.wheels) im.setMatrixAt(k, _m); k++; }
      });
      for (const im of set.body) im.instanceMatrix.needsUpdate = true; for (const im of set.wheels) im.instanceMatrix.needsUpdate = true;
    }
    this.pool.instanceMatrix.needsUpdate = true;
    this.updatePeds(dt, t, player, camera);
  }
  updateSignals(dt) {
    this.sigT = (this.sigT + dt) % 30; const T = this.sigT; const a = T < 11.5 ? 2 : T < 14 ? 1 : 0, b = T < 15 ? 0 : T < 26.5 ? 2 : T < 29 ? 1 : 0;
    if (a !== this.sig[0]) { this.sig[0] = a; setSignal(0, a); } if (b !== this.sig[1]) { this.sig[1] = b; setSignal(1, b); }
  }

  // ---------------- 行人 ----------------
  initPeds(n) {
    const defs = pedestrianParts(), r = this.rng; this.peds = []; this.pm = {};
    for (const [k, d] of Object.entries(defs)) { const c = n * (d.n || 1), im = new THREE.InstancedMesh(d.geo, d.mat, c); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; this.group.add(im); this.pm[k] = im; }
    const blocks = []; for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) if (!['depot', 'recycle'].includes(LAYOUT[a][b])) blocks.push([a, b]);
    const SK = [0xe0ac86, 0xcf9670, 0xf0c3a0, 0xb87f58], TP = [0xd9482f, 0x2f5fa3, 0xf1ede2, 0x33383d, 0xe5b93a, 0x5d9c6b, 0x8fb4d6, 0xc98fa6, 0x7b5a8c, 0xa8c4a0, 0xbf6a3a], BT = [0x232b3c, 0x3c4b63, 0x2b2b2d, 0x7a6a55, 0x5a5f66, 0xc9bda4], HR = [0x14100d, 0x2a1b12, 0x4a2f1c, 0x8a8a8a], SH = [0xf2f2f0, 0x1a1a1a, 0x6b4a30, 0xc23b2e], col = (a) => new THREE.Color(a[(r() * a.length) | 0]);
    for (let i = 0; i < n; i++) {
      const [a, b] = blocks[(r() * blocks.length) | 0], fem = r() < 0.5, p = { x0: node(b) + 6, z0: node(a) + 6, m: 1.95 + r() * 0.5, s: r() * 160, dir: r() < 0.5 ? 1 : -1, v: 0.95 + r() * 0.5, sc: (fem ? 0.9 : 0.97) + r() * 0.07, ph: r() * 6, fem, skirt: fem && r() < 0.4, pack: r() < 0.3, long: fem && r() < 0.8, idle: 0, amp: 1, h: 0, ox: 0, oz: 0, x: 0, z: 0 };
      this.peds.push(p); const top = col(TP), bot = col(BT), sk = col(SK), hr = col(HR), sh = col(SH), short = r() < 0.4, S = (k, c, j = i) => this.pm[k].setColorAt(j, c);
      S('torso', top); S('hips', bot); S('head', sk); S('face', new THREE.Color(0x15100d)); S('hairS', hr); S('hairL', hr); S('pack', col(TP)); S('skirt', p.skirt ? col(TP) : bot);
      for (const k of [0, 1]) { S('uarm', top, i * 2 + k); S('farm', short ? sk : top, i * 2 + k); S('hand', sk, i * 2 + k); S('thigh', p.skirt ? sk : bot, i * 2 + k); S('shin', p.skirt ? sk : bot, i * 2 + k); S('shoe', sh, i * 2 + k); }
    }
  }
  updatePeds(dt, t, player, camera) {
    const P = this.pm, cam = camera.position, root = new M4(), j = new M4(), k2 = new M4();
    const rot = (m, x, y, z, rx, rz = 0) => m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, 0, rz, 'XYZ')), _s.set(1, 1, 1));
    this.peds.forEach((p, i) => {
      const far = Math.hypot(p.x - cam.x, p.z - cam.z) > 130;
      if (p.idle > 0) p.idle -= dt; else { p.s += p.dir * p.v * dt; if (Math.random() < dt * 0.02) p.idle = 1.5 + Math.random() * 4; }
      const W = 44 - 2 * p.m, T = 4 * W, s = ((p.s % T) + T) % T, e = Math.floor(s / W), q = s - e * W; let x, z, h;
      if (e === 0) { x = q; z = 0; h = Math.PI / 2; } else if (e === 1) { x = W; z = q; h = 0; } else if (e === 2) { x = W - q; z = W; h = -Math.PI / 2; } else { x = 0; z = W - q; h = Math.PI; } if (p.dir < 0) h += Math.PI;
      p.x = p.x0 + p.m + x + p.ox; p.z = p.z0 + p.m + z + p.oz; p.h += wrapAngle(h - p.h) * (1 - Math.exp(-7 * dt));
      // 避让玩家车辆
      let scare = 0;
      if (player) { const L = player.toLocal(p.x, p.z), hl = player.model.dims.L / 2 + 0.7, hw = player.model.dims.W / 2 + 0.7; if (Math.abs(L.lx) < hw && Math.abs(L.lz) < hl) { const sg = L.lx < 0 ? -1 : 1, w = player.localToWorld(sg * hw, L.lz), k = 1 - Math.exp(-14 * dt); p.ox += (w.x - p.x) * k; p.oz += (w.z - p.z) * k; p.idle = Math.max(p.idle, 0.6); scare = 1; } else if (Math.abs(L.lx) < hw + 0.6 && Math.abs(L.lz) < hl + 2.2 && Math.abs(player.speed) > 0.5) { p.idle = Math.max(p.idle, 0.4); } else if (Math.hypot(L.lx, L.lz) > hl + 2.5) { p.ox *= Math.exp(-0.7 * dt); p.oz *= Math.exp(-0.7 * dt); } }
      const amp = p.amp += ((p.idle > 0 ? 0 : 1) - p.amp) * (1 - Math.exp(-6 * dt));
      if (far) { for (const [k, im] of Object.entries(P)) { if (im.count > this.peds.length) { im.setMatrixAt(i * 2, ZERO); im.setMatrixAt(i * 2 + 1, ZERO); } else im.setMatrixAt(i, ZERO); } return; }
      p.ph += p.v * dt * 4.7 * (p.idle > 0 ? 0 : 1); const ph = p.ph, sn = Math.sin(ph), bob = Math.abs(Math.cos(ph)) * 0.028 * amp;
      root.compose(_p.set(p.x, 0.15 + (0.948 - 0.02 * amp + bob) * p.sc, p.z), _q.setFromEuler(_e.set(0.03 * amp, p.h, Math.sin(ph) * 0.018 * amp, 'YXZ')), _s.setScalar(p.sc));
      P.torso.setMatrixAt(i, _m.makeRotationY(-sn * 0.09 * amp).premultiply(root)); P.pack.setMatrixAt(i, p.pack ? _m : ZERO); P.hips.setMatrixAt(i, _m.makeRotationY(sn * 0.08 * amp).premultiply(root)); P.skirt.setMatrixAt(i, p.skirt ? _m : ZERO);
      j.makeRotationY(Math.sin(t * 0.4 + i) * 0.25 * (1.4 - amp)).setPosition(0, 0.806, 0.018).premultiply(root); P.head.setMatrixAt(i, j); P.face.setMatrixAt(i, j); P.hairS.setMatrixAt(i, p.long ? ZERO : j); P.hairL.setMatrixAt(i, p.long ? j : ZERO);
      for (const k of [0, 1]) {
        const sd = k ? -1 : 1, sw = sn * sd, ix = i * 2 + k;
        rot(j, 0.195 * sd, 0.522, 0, -(-sw) * 0.55 * amp - 0.04 - scare * 1.2, sd * (0.09 + scare * 0.5)).premultiply(root); P.uarm.setMatrixAt(ix, j); rot(k2, 0, -0.285, 0, -0.22 - Math.max(0, -sw) * 0.5 * amp - scare).premultiply(j); P.farm.setMatrixAt(ix, k2); rot(_m, 0, -0.238, 0, 0).premultiply(k2); if (k) _m.multiply(FLIPY); P.hand.setMatrixAt(ix, _m);
        rot(j, 0.088 * sd, -0.03, 0.005, -sw * 0.5 * amp).premultiply(root); P.thigh.setMatrixAt(ix, j); const kn = Math.max(0, Math.sin(ph * 1 + (k ? Math.PI : 0) + 2.0)) * 0.95 * amp + 0.03; rot(k2, 0, -0.432, 0.008, kn).premultiply(j); P.shin.setMatrixAt(ix, k2); rot(_m, 0, -0.485, 0, sw * 0.28 * amp - kn * 0.12).premultiply(k2); P.shoe.setMatrixAt(ix, _m);
      }
    });
    for (const k in P) P[k].instanceMatrix.needsUpdate = true;
  }
}
const Y = new V3(0, 1, 0), FLIPY = new M4().makeRotationY(Math.PI);
