import * as THREE from 'three';
import { buildTextures } from './textures.js';
import { initMaterials, makeMower, makeSweeper, makeWaterTruck, makeGarbageTruck, makeJetter } from './models.js';
import { World, SUN_DIR } from './world.js';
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
    this.hubSel = null;
    this.camTarget = new V3();
  }

  async init() {
    this.ui = new UI(this);
    this.ui.screen('loading');
    this.ui.loading(0.05, '初始化渲染器…'); await nextFrame();
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    r.setSize(window.innerWidth, window.innerHeight);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    document.getElementById('app').prepend(r.domElement);
    r.domElement.id = 'gl';

    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xc6dbea, 160, 640);
    this.camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.3, 2400);
    this.camera.position.set(0, 120, 200);

    const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x6b5f4a, 0.55);
    scene.add(hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff0dc, 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -75; sc.right = 75; sc.top = 75; sc.bottom = -75; sc.near = 1; sc.far = 420;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    scene.add(sun); scene.add(sun.target);

    this.ui.loading(0.12, '绘制材质贴图…'); await nextFrame();
    buildTextures();
    initMaterials();
    this.ui.loading(0.25, '建造城市街区…'); await nextFrame();
    this.world = new World(scene);
    this.world.build();

    this.ui.loading(0.75, '生成环境光照…'); await nextFrame();
    const pmrem = new THREE.PMREMGenerator(r);
    const envScene = new THREE.Scene();
    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), this.world.sky.material);
    skyMesh.renderOrder = -1;
    envScene.add(skyMesh);
    const g = new THREE.Mesh(new THREE.CircleGeometry(100, 32), new THREE.MeshBasicMaterial({ color: 0x77786c }));
    g.rotation.x = -Math.PI / 2; g.position.y = -4;
    envScene.add(g);
    scene.environment = pmrem.fromScene(envScene, 0.02).texture;

    this.ui.loading(0.85, '准备车辆与设备…'); await nextFrame();
    this.input = new Input(r.domElement);
    this.sound = new Sound();
    this.particles = new Particles(scene, 5000);
    this.particles.setScale(window.innerHeight * r.getPixelRatio());
    this.minimap = new Minimap(document.getElementById('minimap'), this.world);
    this.guide = makeGuideArrow();
    this.guide.visible = false;
    scene.add(this.guide);

    const s = D.loadSave();
    this.hasSave = !!s;
    this.save = s || D.defaultSave();
    for (const t of D.VEHICLE_ORDER) if (this.save.owned[t]) this.getVehicle(t);
    this.parkAll();

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('pointerdown', () => this.sound.init(), { once: false });
    window.addEventListener('keydown', () => this.sound.init());
    this.ui.loading(1, '准备就绪'); await nextFrame();
    this.toTitle();
    this.clock = new THREE.Clock();
    this.loop();
    window.game = this;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.particles.setScale(h * this.renderer.getPixelRatio());
    this.minimap.resize();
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
    this.state = 'title';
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
    this.state = 'hub';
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
    this.parkAll();
  }

  startMission(id) {
    const def = D.MISSIONS.find(m => m.id === id);
    this.beginMission(def, D.MISSION_TYPES[def.type].vehicle);
  }
  startFree(vt) {
    this.beginMission({ id: 'FR', type: 'free', name: '自由驾驶 · ' + D.VEHICLES[vt].short, spawn: { depot: true }, par: 0 }, vt);
  }
  beginMission(def, vt) {
    this.sound.init();
    this.cleanupMission();
    this.ui.hideResult(); this.ui.showPause(false); this.ui.showHelp(false);
    this.state = 'mission';
    this.hubSel = null;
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
    this.camHeading = p.heading; this.camYawOff = 0; this.camPitch = 0;
    const back = new V3(-Math.sin(p.heading), 0, -Math.cos(p.heading));
    this.camera.position.copy(p.pos).addScaledVector(back, p.model.camDist).add(new V3(0, p.model.camHeight + 2, 0));
    this.camera.up.set(0, 1, 0);
  }
  cleanupMission() {
    if (this.mission) { this.mission.dispose(); this.mission = null; }
    if (this.player) { this.player.beaconOn = false; this.player.locked = false; this.player.toolActive = false; }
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
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * Math.PI * 2, s = 0.5 + Math.random() * 0.6;
          this.particles.emit(f.x, f.y, f.z, Math.cos(a) * s, 2.8 + Math.random() * 1.2, Math.sin(a) * s, 0xd8f0ff, 0.13, 1.1, { alpha: 0.6, splat: true });
        }
      }
      this.particles.update(dt);
    }
    this.world.update(dt, t, this.camera);
    const f = this.player ? this.player.pos : this.camTarget;
    const snap = 0.5;
    const tx = Math.round(f.x / snap) * snap, tz = Math.round(f.z / snap) * snap;
    this.sun.position.set(tx + SUN_DIR.x * 200, SUN_DIR.y * 200, tz + SUN_DIR.z * 200);
    this.sun.target.position.set(tx, 0, tz);
    this.sun.target.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
    inp.endFrame();
  }

  updateTitle(dt, t) {
    const a = t * 0.035;
    this.camTarget.set(-40, 0, 40);
    const cp = new V3(Math.cos(a) * 150 - 40, 85, Math.sin(a) * 150 + 40);
    this.camera.position.lerp(cp, 1 - Math.exp(-2 * dt));
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.camTarget);
  }

  updateHub(dt, t) {
    let desired, look;
    if (this.hubSel && this.vehicles[this.hubSel]) {
      const v = this.vehicles[this.hubSel], sp = this.world.zones.showcase;
      v.heading += dt * 0.35;
      v.place(sp.x, sp.z, v.heading);
      v.y = 0.15; v.sync(0);
      const d = v.model.camDist * 0.62 + 2.5;
      this.camTarget.set(sp.x, 1.2, sp.z);
      desired = new V3(sp.x + d * 0.35, 1.6 + v.model.dims.H * 0.6, sp.z - d);
      look = new V3(sp.x, v.model.dims.H * 0.4, sp.z);
    } else {
      const c = new V3(-114, 0, 112);
      this.camTarget.copy(c);
      desired = new V3(c.x + Math.sin(t * 0.08) * 3, 14 + Math.sin(t * 0.05) * 1.5, 80);
      look = new V3(c.x + Math.sin(t * 0.08) * 1.5, 1.5, c.z);
    }
    this.camera.position.lerp(desired, 1 - Math.exp(-2.5 * dt));
    this.camera.up.set(0, 1, 0);
    if (!this._look) this._look = look.clone();
    this._look.lerp(look, 1 - Math.exp(-3 * dt));
    this.camera.lookAt(this._look);
  }

  updateMission(dt, t) {
    const m = this.mission, p = this.player, inp = this.input;
    if (inp.pressed('KeyV')) { this.camMode = (this.camMode + 1) % 3; this.ui.toast(['追尾视角', '远景视角', '俯视视角'][this.camMode], 'info'); }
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
      this.guide.visible = true;
      this.guide.position.set(p.pos.x, p.y + p.model.dims.H + 1.4 + Math.sin(t * 3) * 0.15, p.pos.z);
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
    const focus = new V3(p.pos.x, p.y + 1.2, p.pos.z);
    let desired;
    if (this.camMode === 2) {
      const h = 34 * this.camZoom;
      desired = new V3(p.pos.x - Math.sin(yaw) * 6, h, p.pos.z - Math.cos(yaw) * 6);
    } else {
      const mul = this.camMode === 1 ? 1.9 : 1;
      const dist = m.camDist * this.camZoom * mul;
      const hgt = (m.camHeight * mul + (this.camMode === 1 ? 6 : 0)) * this.camZoom + this.camPitch * dist * 0.6;
      desired = new V3(p.pos.x - Math.sin(yaw) * dist, p.y + Math.max(1.2, hgt), p.pos.z - Math.cos(yaw) * dist);
      // 相机避障：沿视线检测建筑，被挡住时把相机拉近
      const steps = 24;
      let last = focus.clone();
      for (let i = 1; i <= steps; i++) {
        const q = focus.clone().lerp(desired, i / steps);
        if (this.world.cameraBlocked(q.x, q.y, q.z)) { desired.copy(last); break; }
        last = q;
      }
    }
    this.camera.position.lerp(desired, 1 - Math.exp(-7 * dt));
    this.camera.up.set(0, 1, 0);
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
