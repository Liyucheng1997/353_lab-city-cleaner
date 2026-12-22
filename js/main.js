import * as THREE from 'three';
import { SunRig, GU } from './gfx/core.js';
import { Post } from './gfx/post.js';
import { Sky, TIMES } from './gfx/sky.js';
import { buildPBR } from './gfx/texgen.js';
import { buildTextures } from './textures.js';
import { initVehicleMaterials, makeMower, makeSweeper, makeWaterTruck, makeGarbageTruck, makeJetter } from './model/vehicles.js';
import { initVeg } from './model/veg.js';
import { initProps, initSignals } from './model/props.js';
import { initCars } from './model/cars.js';
import { World } from './world.js';
import { Traffic } from './traffic.js';
import { Vehicle } from './vehicle.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Particles, makeGuideArrow } from './effects.js';
import { createMission } from './missions.js';
import { Minimap } from './minimap.js';
import { UI } from './ui.js';
import * as D from './data.js';
import { damp, angleDamp, clamp, V3 } from './utils.js';

const MODEL_FACTORY = { mower: makeMower, sweeper: makeSweeper, water: makeWaterTruck, garbage: makeGarbageTruck, jetter: makeJetter };
/** 画质档位：pr 像素比上限，ms 多重采样，sh 阴影贴图，det 细节可视距离，tree 树木高模距离 */
export const QUALITY = {
  ultra: { name: '极致', pr: 2, ms: 4, sh: 4096, ao: true, det: 190, tree: 120 },
  high: { name: '高', pr: 1.5, ms: 4, sh: 4096, ao: true, det: 135, tree: 78 },
  medium: { name: '中', pr: 1.15, ms: 4, sh: 2048, ao: true, det: 95, tree: 50 },
  low: { name: '低', pr: 0.85, ms: 0, sh: 2048, ao: false, det: 60, tree: 26 },
};
const Q_ORDER = ['low', 'medium', 'high', 'ultra'];
const WEATHERS = ['morning', 'noon', 'golden', 'dusk', 'night', 'overcast', 'rain', 'rainnight', 'dawn'];
// 标题画面镜头：[起点, 终点, 起始注视点, 结束注视点]
const SHOTS = [
  [[-29.4, 1.7, -50], [-29.0, 2.6, -36], [-27, 5.5, 0], [-26, 5, 10]],
  [[-15.5, 2.0, -0.9], [-10.5, 2.7, -0.6], [0, 3.0, 0.8], [0, 2.6, 0.4]],
  [[-150, 62, 150], [-96, 54, 168], [-30, 6, 20], [-24, 4, 10]],
  [[-54, 1.8, 26.4], [-40, 2.6, 26.8], [-10, 5.5, 29], [0, 5, 29.5]],
  [[-104, 6.5, 74], [-120, 5.2, 78], [-112, 2, 116], [-112, 2.5, 118]],
];
// 后台标签页中 rAF 会暂停，用 setTimeout 兜底保证加载继续
const nextFrame = () => new Promise(r => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 60); });

class Game {
  constructor() {
    this.state = 'loading';
    this.vehicles = {};
    this.player = null;
    this.mission = null;
    this.camMode = 0; this.camZoom = 1; this.camYawOff = 0; this.camPitch = 0; this.camHeading = 0;
    this.time = 0;
    this.hubSel = null; this.quality = 'high'; this.resScale = 1; this.fade = 1;
    this.camTarget = new V3();
  }

  async init() {
    this.ui = new UI(this);
    this.ui.screen('loading');
    this.ui.loading(0.05, '初始化渲染器…'); await nextFrame();
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    document.getElementById('app').prepend(r.domElement);
    r.domElement.id = 'gl';

    const scene = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.25, 2600);
    this.camera.position.set(0, 60, 120);
    this.post = new Post(r);
    this.sun = new SunRig(scene);
    this.sky = new Sky(r, scene, this.sun, this.post);
    const hl = this.headlight = new THREE.SpotLight(0xfff0d8, 0, 60, 0.62, 0.75, 1.6);
    scene.add(hl, hl.target);

    this.ui.loading(0.08, '绘制标识与贴图…'); await nextFrame();
    buildTextures();
    this.ui.loading(0.14, 'GPU 生成 PBR 材质…'); await nextFrame();
    await buildPBR(r, Math.min(8, r.capabilities.getMaxAnisotropy()));
    initVehicleMaterials(); initVeg(); initSignals(); initProps(); initCars();
    this.ui.loading(0.3, '建造城市街区…'); await nextFrame();
    this.world = new World(scene);
    await this.world.build(async (k) => { this.ui.loading(0.3 + k * 0.42, '建造城市街区…'); await nextFrame(); });
    this.ui.loading(0.74, '市民与车辆上街…'); await nextFrame();
    this.traffic = new Traffic(this.world, scene);
    this.setQuality(localStorage.getItem('cityCleaner_gfx') || 'high', false);
    this.setEnv('golden');

    this.ui.loading(0.85, '准备车辆与设备…'); await nextFrame();
    this.input = new Input(r.domElement);
    this.sound = new Sound();
    this.particles = new Particles(scene, 5000);
    this.minimap = new Minimap(document.getElementById('minimap'), this.world);
    this.guide = makeGuideArrow(); this.guide.scale.setScalar(0.72);
    this.guide.visible = false;
    scene.add(this.guide);

    const s = D.loadSave();
    this.hasSave = !!s;
    this.save = s || D.defaultSave();
    for (const t of D.VEHICLE_ORDER) this.getVehicle(t);
    this.parkAll();

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('pointerdown', () => this.sound.init(), { once: false });
    window.addEventListener('keydown', () => this.sound.init());
    this.resize();
    this.ui.loading(0.92, '编译着色器…'); await nextFrame();
    await this.warmup();
    this.ui.loading(1, '准备就绪'); await nextFrame();
    this.toTitle();
    this.clock = new THREE.Clock();
    this.loop();
    window.game = this;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight, q = QUALITY[this.quality], r = this.renderer;
    const pr = Math.max(0.6, Math.min(window.devicePixelRatio * (this.quality === 'low' ? 0.85 : 1), q.pr) * (this.resScale || 1));
    r.setPixelRatio(pr); r.setSize(w, h);
    const W = Math.max(2, Math.floor(w * pr)), H = Math.max(2, Math.floor(h * pr));
    this.post.samples = q.ms; this.post.aoOn = q.ao; this.post.ssrOn = this.quality !== 'low'; this.post.setSize(W, H);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.particles) this.particles.setScale(H);
    this.world.haloU.uK.value = H * 0.9;
    if (this.minimap) this.minimap.resize();
  }
  setQuality(k, apply = true) {
    if (!QUALITY[k]) k = 'high';
    this.quality = k; const q = QUALITY[k];
    this.world.detailDist = q.det; this.world.treeDist = q.tree; this.sun.setSize(q.sh); this.resScale = 1;
    if (apply) { localStorage.setItem('cityCleaner_gfx', k); this.resize(); }
    this.ui.setQuality(q.name);
  }
  cycleQuality() { this.setQuality(Q_ORDER[(Q_ORDER.indexOf(this.quality) + 1) % Q_ORDER.length]); this.ui.toast(`🎨 画质：${QUALITY[this.quality].name}`, 'info'); }
  /** 帧率过低时自动降低渲染分辨率 */
  autoScale(dt) {
    this._fa = (this._fa ?? 0.016) * 0.97 + dt * 0.03; this._ft = (this._ft || 0) + dt;
    if (this._ft < 3 || document.hidden) return;
    if (this._fa > 1 / 38 && this.resScale > 0.6) { this.resScale = Math.max(0.6, this.resScale - 0.12); this._ft = 0; this._fa = 0.016; this.resize(); }
  }
  setEnv(k) { if (this.sky.set(k)) this.fade = 1; }
  async warmup() {
    const all = []; for (const t of D.VEHICLE_ORDER) { const v = this.getVehicle(t); all.push(v); v.root.visible = true; }
    const cam = new THREE.PerspectiveCamera(120, 1.6, 0.5, 2000); cam.position.set(-110, 60, 130); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    this.renderer.setRenderTarget(this.post.rtS); // 与实际渲染目标一致，避免同一材质编译两套程序
    if (this.renderer.compileAsync) await Promise.race([this.renderer.compileAsync(this.scene, cam), new Promise(r => setTimeout(r, 25000))]);
    this.renderer.setRenderTarget(null); this.renderFrame(); this.parkAll();
  }
  dynamics() { return [...Object.values(this.vehicles).map(v => v.root), this.traffic.group, ...(this.mission ? [this.mission.group] : []), this.particles.points, this.guide]; }
  renderFrame() {
    const r = this.renderer;
    if (this.sun.farDirty) { this.world.showAll(true); this.sun.bakeFar(r, this.scene, this.camera, this.dynamics()); this.world.showAll(false); }
    r.info.reset();
    this.stats = this.post.render(this.scene, this.camera, this.sun.dir, this.sky.sunCol);
  }

  // ---------------- 车辆 ----------------
  getVehicle(t) {
    if (this.vehicles[t]) return this.vehicles[t];
    const model = MODEL_FACTORY[t]();
    const v = new Vehicle(t, model);
    v.setStats(D.vehicleStats(t, this.save.upgrades[t]));
    v.onImpact = () => this.sound.play('thud');
    this.scene.add(model.root);
    this.vehicles[t] = v;
    return v;
  }
  parkAll(except = null) {
    this.world.parkedCircles = [];
    for (const t of D.VEHICLE_ORDER) {
      const v = this.vehicles[t];
      if (!v || v === except) continue;
      const owned = !!this.save.owned[t];
      const showcase = this.state === 'hub' && this.hubSel === t;
      v.root.visible = owned || showcase;
      v.beaconOn = false; v.locked = false; v.toolActive = false;
      this.resetParts(v);
      if (showcase) {
        const sp = this.world.zones.showcase;
        v.place(sp.x, sp.z, v.heading);
      } else if (owned) {
        const p = this.world.parking[t];
        v.place(p.x, p.z, p.heading);
        v.y = 0.15; v.sync(0);
        const L = v.model.dims.L, W = v.model.dims.W;
        const n = Math.max(2, Math.round(L / 2));
        for (let i = 0; i < n; i++) this.world.parkedCircles.push({ x: p.x, z: p.z - L / 2 + W / 2 + (L - W) * i / (n - 1), r: W / 2 });
      }
    }
  }
  resetParts(v) {
    const p = v.model.parts;
    if (p.tailgate) p.tailgate.rotation.x = 0;
    if (p.rearDoor) p.rearDoor.rotation.x = 0;
    if (v.model.setArm) v.model.setArm(v.model.restArm);
  }

  // ---------------- 状态流转 ----------------
  toTitle() {
    this.cleanupMission();
    this.state = 'title'; this.setEnv('golden'); this.shot = -1; this.post.dof = 0; this.clearShift();
    this.hubSel = null;
    this.parkAll();
    this.ui.hideResult(); this.ui.showPause(false);
    this.ui.screen('title');
    this.ui.setTitleState(this.hasSave);
    this.sound.silence();
  }
  newGame() {
    if (this.hasSave && !confirm('确定要清除当前存档并重新开始吗？')) return;
    this.save = D.defaultSave();
    D.writeSave(this.save);
    this.hasSave = true;
    for (const t of D.VEHICLE_ORDER) {
      const v = this.vehicles[t];
      if (v) v.setStats(D.vehicleStats(t, this.save.upgrades[t]));
    }
    this.getVehicle('mower');
    this.ui.selMission = 'M1'; this.ui.selVehicle = 'mower'; this.ui.tab = 'missions';
    this.toHub();
    setTimeout(() => this.ui.toast('👷 欢迎加入城市环卫队！先从「社区小草坪」开始吧', 'info'), 400);
  }
  continueGame() { this.toHub(); }
  toHub() {
    this.cleanupMission();
    this.state = 'hub'; this.setEnv('morning'); this.fade = 1; this.hubSnap = true;
    this.ui.hideResult(); this.ui.showPause(false);
    this.ui.screen('hub');
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === this.ui.tab));
    this.hubSel = this.ui.tab === 'garage' ? this.ui.selVehicle : null;
    if (this.hubSel) this.getVehicle(this.hubSel);
    this.parkAll();
    this.ui.renderHub();
    this.sound.silence();
  }
  onHubTab(tab, vt) {
    this.hubSel = tab === 'garage' ? vt : null;
    if (this.hubSel) this.getVehicle(vt);
    if (tab !== 'garage') this.post.dof = 0;
    this.parkAll();
  }

  startMission(id) {
    const def = D.MISSIONS.find(m => m.id === id);
    this.beginMission(def, D.MISSION_TYPES[def.type].vehicle);
  }
  startFree(vt) {
    this.beginMission({ id: 'FR', type: 'free', env: this.freeEnv || 'golden', name: '自由驾驶 · ' + D.VEHICLES[vt].short, spawn: { depot: true }, par: 0 }, vt);
  }
  beginMission(def, vt) {
    this.sound.init();
    this.cleanupMission();
    this.ui.hideResult(); this.ui.showPause(false); this.ui.showHelp(false);
    this.state = 'mission';
    this.hubSel = null; this.post.dof = 0; this.clearShift(); this.setEnv(def.env || 'morning'); this.fade = 1;
    const p = this.player = this.getVehicle(vt);
    p.setStats(D.vehicleStats(vt, this.save.upgrades[vt]));
    this.parkAll(p);
    p.root.visible = true;
    this.resetParts(p);
    const sp = def.spawn.depot ? this.world.parking[vt] : def.spawn;
    p.place(sp.x, sp.z, sp.heading);
    p.y = this.world.groundHeight(sp.x, sp.z); p.sync(0);
    p.beaconOn = true; p.locked = false;
    this.particles.clear();
    this.mission = createMission(this, def);
    this.mission.start();
    this.lastDef = def; this.lastVt = vt;
    this.ui.screen('hud');
    this.ui.clearCache();
    this.ui.missionBanner(def.name, this.mission.objective());
    this.sound.play('start');
    this.camHeading = p.heading; this.camYawOff = 0; this.camPitch = 0; this.camSnap = true;
    this.camera.up.set(0, 1, 0);
  }
  cleanupMission() {
    if (this.mission) { this.mission.dispose(); this.mission = null; }
    if (this.player) { this.player.beaconOn = false; this.player.locked = false; this.player.toolActive = false; if (this.player.model.parts.worker) this.player.model.parts.worker.visible = true; }
    this.player = null;
    this.guide.visible = false;
    this.ui.showMinigame(false);
    this.particles && this.particles.clear();
    this.sound.silence();
  }
  restartMission() { if (this.lastDef) this.beginMission(this.lastDef, this.lastVt); }
  abandonMission() { this.toHub(); }
  backToHub() { this.toHub(); }
  pause() {
    if (this.state !== 'mission') return;
    this.state = 'paused';
    this.ui.showPause(true);
    this.sound.silence();
  }
  resume() {
    if (this.state !== 'paused') return;
    this.state = 'mission';
    this.ui.showPause(false); this.ui.showHelp(false);
  }

  completeMission(success, reason = '') {
    const m = this.mission, def = m.def;
    this.state = 'result';
    this.player.locked = true;
    this.sound.setTool(null);
    this.ui.showMinigame(false);
    if (def.type === 'free') { this.toHub(); return; }
    const s = this.save;
    const oldLv = D.levelFromXp(s.xp);
    const r = { success, name: def.name, time: m.time, reason, notes: m.notes, unlocks: [] };
    if (success) {
      const st = D.starsFor(def, m.time);
      const mult = D.STAR_MULT[st];
      const rec = s.missions[def.id];
      const base = Math.round(def.reward * mult);
      const firstBonus = rec ? 0 : Math.round(def.reward * 0.5);
      const total = Math.max(0, base + firstBonus - m.penalty);
      const xp = Math.round(def.xp * (rec ? 1 : 1.5) * (st === 3 ? 1.1 : 1));
      Object.assign(r, { stars: st, mult, base, firstBonus, penalty: m.penalty, money: total, xp });
      s.money += total; s.xp += xp;
      s.missions[def.id] = { stars: Math.max(st, rec ? rec.stars : 0), best: Math.min(m.time, rec ? rec.best : Infinity), clears: (rec ? rec.clears : 0) + 1 };
      s.stats.completed++; s.stats.earned += total;
      const newLv = D.levelFromXp(s.xp);
      if (newLv > oldLv) {
        r.levelUp = newLv;
        for (let L = oldLv + 1; L <= newLv; L++) {
          D.MISSIONS.filter(x => x.level === L).forEach(x => r.unlocks.push(`任务「${x.name}」`));
          D.VEHICLE_ORDER.filter(t => D.VEHICLES[t].level === L && t !== 'mower').forEach(t => r.unlocks.push(`车辆「${D.VEHICLES[t].short}」`));
        }
      }
      D.writeSave(s);
      this.hasSave = true;
      this.sound.play('success');
      setTimeout(() => this.sound.play('cash'), 700);
      if (r.levelUp) setTimeout(() => this.sound.play('levelup'), 1500);
    } else {
      this.sound.play('fail');
    }
    this.ui.showResult(r);
  }

  buyVehicle(t) {
    const V = D.VEHICLES[t], s = this.save;
    if (s.owned[t] || s.money < V.price || D.levelFromXp(s.xp) < V.level) { this.sound.play('error'); return; }
    s.money -= V.price;
    s.owned[t] = true;
    D.writeSave(s);
    this.getVehicle(t);
    this.parkAll();
    this.ui.renderHub();
    this.ui.toast(`🎉 购入新车辆：${V.name}`, 'good');
    this.sound.play('cash');
  }
  buyUpgrade(t, k) {
    const s = this.save, up = s.upgrades[t] || (s.upgrades[t] = {});
    const l = up[k] || 0;
    if (l >= D.MAX_UP) return;
    const cost = D.upgradeCost(t, k, l);
    if (s.money < cost) { this.sound.play('error'); return; }
    s.money -= cost;
    up[k] = l + 1;
    D.writeSave(s);
    this.getVehicle(t).setStats(D.vehicleStats(t, up));
    this.ui.renderHub();
    this.ui.toast(`🔧 ${D.UPGRADES[k].name} 提升至 ${l + 1} 级`, 'good');
    this.sound.play('coin');
  }

  resetVehicle() {
    const p = this.player, W = this.world;
    let bx = null, bd = Infinity, bz = null, axis = 'x';
    for (let i = 0; i <= W.N; i++) {
      const c = W.rc(i);
      if (Math.abs(p.pos.z - c) < bd) { bd = Math.abs(p.pos.z - c); bz = c; axis = 'z'; }
      if (Math.abs(p.pos.x - c) < bd) { bd = Math.abs(p.pos.x - c); bx = c; axis = 'x'; }
    }
    if (axis === 'z') { p.place(clamp(p.pos.x, -W.half + 3, W.half - 3), bz + 3, Math.PI / 2); }
    else { p.place(bx - 3, clamp(p.pos.z, -W.half + 3, W.half - 3), 0); }
    this.ui.toast('车辆已复位到最近的道路', 'info');
  }

  // ---------------- 主循环 ----------------
  loop() {
    requestAnimationFrame(() => this.loop());
    this.frame(Math.min(this.clock.getDelta(), 0.05));
  }

  frame(dt) {
    this.time += dt;
    const t = this.time, inp = this.input;
    if (inp.pressed('Escape')) {
      if (!document.getElementById('help').classList.contains('hidden')) this.ui.showHelp(false);
      else if (this.state === 'mission') this.pause();
      else if (this.state === 'paused') this.resume();
    }
    if (this.state === 'mission') this.updateMission(dt, t);
    else if (this.state === 'paused') { /* 冻结 */ }
    else if (this.state === 'result') {
      this.player.update(dt, null, this.world);
      this.mission.tickBeacons(t);
      this.updateChaseCam(dt);
      this.sound.setEngine(true, 0, 0, this.player.type === 'mower');
    } else if (this.state === 'hub') this.updateHub(dt, t);
    else if (this.state === 'title') this.updateTitle(dt, t);

    if (this.state !== 'paused') {
      // 喷泉水柱
      for (const f of this.world.fountains) {
        if (Math.hypot(f.x - this.camera.position.x, f.z - this.camera.position.z) > 140) continue;
        for (let i = 0; i < 9; i++) {
          const a = Math.random() * Math.PI * 2, s = 0.35 + Math.random() * 0.75;
          this.particles.emit(f.x, f.y, f.z, Math.cos(a) * s, 2.8 + Math.random() * 1.2, Math.sin(a) * s, 0xd8f0ff, 0.035 + Math.random() * 0.05, 1.1, { alpha: 0.75, splat: true });
        }
      }
      this.particles.update(dt);
    }
    GU.uTime.value = t;
    const paused = this.state === 'paused';
    if (!paused) this.traffic.update(dt, t, this.player, this.camera);
    this.world.update(dt, t, this.camera); this.sky.update(dt, t, this.camera);
    // 近景阴影跟随：以镜头前方的关注点为中心
    const f = this.player ? this.player.pos : this.camTarget;
    this.sun.setNearHalf(this.state === 'hub' && this.hubSel ? 16 : this.camMode === 2 && this.player ? 60 : 38); this.sun.follow(f.x, f.z);
    if (this.player && this.camMode !== 3) GU.uFocus.value.set(this.player.pos.x, 1.6, this.player.pos.z, 1); else GU.uFocus.value.w = 0;
    this.updateHeadlight(); this.particles.uniforms.uLit.value = 1 - GU.uNight.value * 0.72;
    this.fade = Math.max(0, (this.fade || 0) - dt * 1.7); this.post.fade = this.fade * this.fade;
    this.renderFrame(); this.autoScale(dt);
    inp.endFrame();
  }

  updateHeadlight() {
    const n = GU.uNight.value, p = this.player, hl = this.headlight;
    hl.intensity = p && n > 0.15 ? 520 * n : 0;
    if (!p) return;
    const s = Math.sin(p.heading), c = Math.cos(p.heading), L = p.model.dims.L / 2;
    hl.position.set(p.pos.x + s * L, p.y + 1.15, p.pos.z + c * L); hl.target.position.set(p.pos.x + s * (L + 14), p.y - 0.4, p.pos.z + c * (L + 14)); hl.target.updateMatrixWorld();
  }

  updateTitle(dt) {
    const D0 = 11; this.shotT = (this.shotT || 0) + dt;
    if (this.shot < 0 || this.shotT > D0) { this.shot = (this.shot + 1) % SHOTS.length; this.shotT = 0; this.fade = 1; }
    const k = this.shotT / D0, e = k * k * (3 - 2 * k), [a, b, la, lb] = SHOTS[this.shot], m = (p, q) => new V3(...p).lerp(new V3(...q), e);
    if (this.shotT > D0 - 0.6) this.fade = Math.min(1, (this.shotT - D0 + 0.6) / 0.6);
    this.camera.position.copy(m(a, b)); this.camera.up.set(0, 1, 0);
    const l = m(la, lb); this.camera.lookAt(l); this.camTarget.copy(this.camera.position).lerp(l, 0.55); this.setLens(50, 0.25);
  }
  setLens(fov, near) { this.lensShift = 0; const c = this.camera; if (c.fov === fov && c.near === near) return; c.fov = fov; c.near = near; c.updateProjectionMatrix(); }

  updateHub(dt, t) {
    let desired, look;
    if (this.hubSel && this.vehicles[this.hubSel]) {
      const v = this.vehicles[this.hubSel], sp = this.world.zones.showcase;
      v.heading += dt * 0.35;
      v.place(sp.x, sp.z, v.heading);
      v.y = 0.15; v.sync(0);
      let d = v.model.camDist * 0.68 + 1.6; const a = Math.sin(t * 0.13) * 0.35;
      // 让车辆落在左右面板之间的空白区域
      if (!this._hubT || t - this._hubT > 0.5) { this._hubT = t; const l = document.querySelector('.panel.side').getBoundingClientRect(), r = document.getElementById('detail').getBoundingClientRect(), w = window.innerWidth; this._hubFree = clamp((r.left - l.right) / w, 0.2, 1); this._hubShift = ((r.left + l.right) / 2 - w / 2) / w; }
      d *= clamp(0.7 / this._hubFree, 1, 2) * Math.max(1, 1.25 / this.camera.aspect);
      this.camTarget.set(sp.x, 1.2, sp.z);
      desired = new V3(sp.x + Math.sin(a) * d, 1.15 + v.model.dims.H * 0.42, sp.z - Math.cos(a) * d);
      look = new V3(sp.x, v.model.dims.H * 0.44, sp.z);
      this.post.dof = 0.8; this.post.focus = d; this.setLens(38, 0.25); this.lensShift = this._hubShift;
    } else {
      const c = new V3(-114, 0, 112);
      this.camTarget.copy(c);
      desired = new V3(c.x + 3 + Math.sin(t * 0.07) * 5, 7.2 + Math.sin(t * 0.05) * 1.0, 82);
      look = new V3(c.x + Math.sin(t * 0.07) * 2, 2.6, c.z); this.setLens(48, 0.25);
    }
    this.camera.up.set(0, 1, 0);
    if (this.hubSnap || !this._look) { this.hubSnap = false; this._look = look.clone(); this.camera.position.copy(desired); }
    this.camera.position.lerp(desired, 1 - Math.exp(-2.5 * dt));
    this._look.lerp(look, 1 - Math.exp(-3 * dt));
    this.camera.lookAt(this._look);
    const sh = this.lensShift || 0; if (sh !== this._sh) { this._sh = sh; const w = window.innerWidth, h = window.innerHeight; if (sh) this.camera.setViewOffset(w, h, -sh * w, 0, w, h); else this.camera.clearViewOffset(); }
  }

  clearShift() { if (this._sh) { this._sh = 0; this.camera.clearViewOffset(); } }
  updateMission(dt, t) {
    const m = this.mission, p = this.player, inp = this.input;
    if (inp.pressed('KeyV')) { this.camMode = (this.camMode + 1) % 4; this.camSnap = this.camMode === 3 || this.camMode === 0; this.ui.toast(['追尾视角', '远景视角', '俯视视角', '驾驶室视角'][this.camMode], 'info'); }
    if (inp.pressed('KeyT') && m.def.type === 'free') { this.freeEnv = WEATHERS[(WEATHERS.indexOf(this.sky.key) + 1) % WEATHERS.length]; this.setEnv(this.freeEnv); this.fade = 0.7; const T = TIMES[this.freeEnv]; this.ui.toast(`${T.icon} ${T.name}`, 'info'); }
    if (inp.pressed('KeyM')) this.minimap.toggleBig();
    if (inp.pressed('KeyR') && !p.locked) this.resetVehicle();
    if (inp.pressed('KeyH')) this.ui.showHelp(document.getElementById('help').classList.contains('hidden'));
    p.update(dt, inp, this.world);
    m.time += dt;
    m.update(dt, t);
    m.tickBeacons(t);
    this.sound.setEngine(true, Math.abs(p.speed) / p.stats.maxSpeed, Math.abs(p.throttle), p.type === 'mower');
    this.updateChaseCam(dt);

    // 导航
    const targets = m.targets();
    let best = null;
    if (targets.length) {
      const prio = Math.max(...targets.map(x => x.prio || 0));
      let bd = Infinity;
      for (const tg of targets) {
        if ((tg.prio || 0) !== prio) continue;
        const d = Math.hypot(tg.x - p.pos.x, tg.z - p.pos.z);
        if (d < bd) { bd = d; best = tg; }
      }
      best.dist = bd;
    }
    let guideHtml = '';
    if (best && best.dist > 7) {
      this.guide.visible = this.camMode !== 3;
      this.guide.position.set(p.pos.x, p.y + p.model.dims.H + 1.1 + Math.sin(t * 3) * 0.12, p.pos.z);
      this.guide.rotation.y = Math.atan2(-(best.x - p.pos.x), -(best.z - p.pos.z));
      this.guide.children[0].material.color.set(best.color);
      this.guide.children[0].material.emissive.set(best.color);
      const name = { grass: '高草区', area: '作业区', litter: '垃圾', dump: '卸料点', dust: '扬尘路段', water: '取水点', bin: '垃圾桶', recycle: '回收中心', hole: '堵塞井口' }[best.kind] || '目标';
      guideHtml = `<span style="color:${best.color}">◆</span> ${name} · ${Math.round(best.dist)}m`;
    } else this.guide.visible = false;

    const def = m.def;
    this.ui.updateHUD({
      title: (D.MISSION_TYPES[def.type] ? D.MISSION_TYPES[def.type].icon + ' ' : '🚗 ') + def.name,
      objective: m.objective(), progress: m.progress(), progressText: m.progressText(),
      time: m.time, limit: def.limit, par: def.par,
      money: this.save.money, level: D.levelFromXp(this.save.xp), speed: p.kmh,
      gauges: m.gauges(), keys: m.keys(), prompt: m.prompt, guide: guideHtml,
    });
    if (m.minigameState) this.ui.updateMinigame(m.minigameState());
    this.minimap.draw(p, this.camHeading + this.camYawOff, m, targets, t);

    if (m.done) this.completeMission(true);
    else if (def.limit && m.time > def.limit) this.completeMission(false, '⏱ 超出时间限制，任务失败');
  }

  updateChaseCam(dt) {
    const p = this.player, m = p.model, inp = this.input;
    if (inp.dragging || performance.now() - inp.lastDragTime < 50) {
      this.camYawOff -= inp.dragX * 0.006;
      this.camPitch = clamp(this.camPitch + inp.dragY * 0.004, -0.6, 0.9);
    } else if (Math.abs(p.speed) > 1.5 && performance.now() - inp.lastDragTime > 1500) {
      this.camYawOff = damp(this.camYawOff, 0, 1.5, dt);
      this.camPitch = damp(this.camPitch, 0, 1.5, dt);
    }
    if (inp.wheel) this.camZoom = clamp(this.camZoom * (inp.wheel > 0 ? 1.1 : 0.9), 0.5, 2.2);
    this.camHeading = angleDamp(this.camHeading, p.heading, p.speed < -0.5 ? 1 : 3, dt);
    const yaw = this.camHeading + this.camYawOff;
    const focus = new V3(p.pos.x, p.y + 1.2 + m.dims.H * 0.12, p.pos.z), wk = m.parts.worker;
    if (wk) wk.visible = this.camMode !== 3;
    if (this.camMode === 3) { // 驾驶室
      m.root.updateMatrixWorld(true);
      const q = m.body.localToWorld(m.eye.clone()), hd = p.heading + this.camYawOff + p.steer * 0.25;
      this.camera.position.copy(q); this.camera.up.set(0, 1, 0);
      this.camera.lookAt(q.x + Math.sin(hd) * 10, q.y - 0.9 - this.camPitch * 6, q.z + Math.cos(hd) * 10); this.setLens(66, 0.06); return;
    }
    this.setLens(50, 0.25);
    let desired;
    if (this.camMode === 2) {
      const h = 34 * this.camZoom;
      desired = new V3(p.pos.x - Math.sin(yaw) * 9, h, p.pos.z - Math.cos(yaw) * 9);
    } else {
      const mul = this.camMode === 1 ? 1.9 : 1, dist = m.camDist * this.camZoom * mul;
      const hgt = (m.camHeight * mul + (this.camMode === 1 ? 6 : 0)) * this.camZoom + this.camPitch * dist * 0.6;
      // 避障：逐级抬高仰角，直到视线不穿过建筑
      const base = Math.atan2(Math.max(0.6, hgt), dist), R = Math.hypot(dist, hgt); let best = null, bl = -1;
      for (let k = 0; k < 9; k++) {
        const el = Math.min(1.45, base + k * 0.14), q = new V3(p.pos.x - Math.sin(yaw) * Math.cos(el) * R, p.y + 0.6 + Math.sin(el) * R, p.pos.z - Math.cos(yaw) * Math.cos(el) * R); let last = 1, n = 22;
        for (let i = 1; i <= n; i++) { const c = focus.clone().lerp(q, i / n); if (this.world.cameraBlocked(c.x, c.y, c.z)) { last = (i - 1) / n; break; } }
        const need = m.dims.L * 0.5 / Math.cos(Math.min(1.2, el)) / R + 0.22, sc = last >= Math.min(1, Math.max(0.72, need)) ? 2 : last; if (sc > bl) { bl = sc; best = focus.clone().lerp(q, last); } if (sc >= 2) break;
      }
      desired = best;
    }
    if (this.camSnap) { this.camera.position.copy(desired); this.camSnap = false; }
    this.camera.position.lerp(desired, 1 - Math.exp(-7 * dt)); this.camera.up.set(0, 1, 0);
    const look = focus.clone().add(new V3(Math.sin(this.camHeading) * 2, 0, Math.cos(this.camHeading) * 2));
    this.camera.lookAt(look);
  }
}

const game = new Game();
game.init().catch(err => {
  console.error(err);
  const el = document.getElementById('load-text');
  if (el) el.textContent = '加载失败：' + err.message;
});
