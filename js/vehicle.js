import { clamp, damp, V3 } from './utils.js';

export class Vehicle {
  constructor(type, model) {
    this.type = type;
    this.model = model;
    this.root = model.root;
    this.pos = new V3();
    this.heading = 0; this.speed = 0; this.steer = 0; this.y = 0;
    this.yawRate = 0; this.prevSpeed = 0; this.pitch = 0; this.roll = 0;
    this.locked = false; this.beaconOn = false; this.blinkT = 0;
    this.toolSpin = 0; this.toolActive = false;
    this.throttle = 0; this.impactCD = 0;
    this.stats = { maxSpeed: 8, accel: 4, maxSteer: 0.6, tool: 1, capacity: 0 };
    this.onImpact = null;
  }
  setStats(s) {
    this.stats = s;
    const p = this.model.parts;
    if (p.deck) p.deck.scale.x = s.tool / 1.3;
    if (p.brushes) {
      const x = Math.max(this.model.dims.W / 2 - 0.15, s.tool / 2 - 0.55);
      p.brushes[0].g.position.x = x; p.brushes[1].g.position.x = -x;
    }
  }
  place(x, z, heading) {
    this.pos.set(x, 0, z); this.heading = heading; this.speed = 0; this.steer = 0; this.prevSpeed = 0;
    this.pitch = 0; this.roll = 0; this.yawRate = 0;
    this.sync(0);
  }
  localToWorld(lx, lz, out = { x: 0, z: 0 }) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    out.x = this.pos.x + lx * c + lz * s;
    out.z = this.pos.z - lx * s + lz * c;
    return out;
  }
  toLocal(x, z) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    const dx = x - this.pos.x, dz = z - this.pos.z;
    return { lx: dx * c - dz * s, lz: dx * s + dz * c };
  }
  get kmh() { return Math.abs(this.speed) * 3.6; }

  update(dt, input, world) {
    const st = this.stats, m = this.model;
    let thr = 0, steerIn = 0, hand = false;
    if (!this.locked && input) {
      if (input.isDown('KeyW', 'ArrowUp')) thr = 1;
      if (input.isDown('KeyS', 'ArrowDown')) thr = -1;
      steerIn = (input.isDown('KeyA', 'ArrowLeft') ? 1 : 0) - (input.isDown('KeyD', 'ArrowRight') ? 1 : 0);
      hand = input.isDown('Space');
    }
    this.throttle = thr;
    const v = this.speed;
    if (thr > 0) {
      if (v < -0.2) this.speed += 12 * dt;
      else this.speed += st.accel * dt * Math.max(0.12, 1 - (Math.max(0, v) / st.maxSpeed) ** 2);
    } else if (thr < 0) {
      if (v > 0.2) this.speed -= 12 * dt;
      else this.speed -= st.accel * 0.7 * dt * Math.max(0.12, 1 - (Math.max(0, -v) / (st.maxSpeed * 0.45)) ** 2);
    } else {
      const drag = (1.0 + Math.abs(v) * 0.1) * dt;
      this.speed = Math.abs(v) <= drag ? 0 : v - Math.sign(v) * drag;
    }
    if (hand || this.locked) {
      const b = 16 * dt;
      this.speed = Math.abs(this.speed) <= b ? 0 : this.speed - Math.sign(this.speed) * b;
    }
    this.speed = clamp(this.speed, -st.maxSpeed * 0.45, st.maxSpeed);

    const sf = 1 - Math.min(0.55, Math.abs(this.speed) / st.maxSpeed * 0.55);
    this.steer = damp(this.steer, steerIn * st.maxSteer * sf, 7, dt);
    const wb = m.dims.wheelBase, ra = m.dims.rearAxle;
    this.yawRate = this.speed / wb * Math.tan(this.steer);
    // 以后轴为转向中心的自行车模型
    const s0 = Math.sin(this.heading), c0 = Math.cos(this.heading);
    let rx = this.pos.x + s0 * ra, rz = this.pos.z + c0 * ra;
    this.heading += this.yawRate * dt;
    const s1 = Math.sin(this.heading), c1 = Math.cos(this.heading);
    rx += s1 * this.speed * dt; rz += c1 * this.speed * dt;
    this.pos.x = rx - s1 * ra; this.pos.z = rz - c1 * ra;

    // 碰撞
    let hit = false;
    const p = { x: 0, z: 0 };
    for (let it = 0; it < 2; it++) {
      for (const c of m.colliders) {
        p.x = this.pos.x + s1 * c.z; p.z = this.pos.z + c1 * c.z;
        const ox = p.x, oz = p.z;
        if (world.resolveCircle(p, c.r)) {
          this.pos.x += p.x - ox; this.pos.z += p.z - oz;
          hit = true;
        }
      }
    }
    this.impactCD -= dt;
    if (hit) {
      if (Math.abs(this.speed) > 3 && this.impactCD <= 0) {
        if (this.onImpact) this.onImpact(Math.abs(this.speed));
        this.speed *= 0.25;
        this.impactCD = 0.6;
      }
      this.speed = damp(this.speed, 0, 3, dt);
    }
    const gy = Math.max(world.groundHeight(this.pos.x + s1 * m.dims.frontAxle, this.pos.z + c1 * m.dims.frontAxle),
      world.groundHeight(this.pos.x + s1 * ra, this.pos.z + c1 * ra));
    this.y = damp(this.y, gy, 14, dt);
    this.sync(dt);
  }

  sync(dt) {
    const m = this.model;
    m.root.position.set(this.pos.x, this.y, this.pos.z);
    m.root.rotation.y = this.heading;
    if (dt > 0) {
      const acc = (this.speed - this.prevSpeed) / dt;
      this.prevSpeed = this.speed;
      this.pitch = damp(this.pitch, clamp(-acc * 0.005, -0.035, 0.035), 6, dt);
      this.roll = damp(this.roll, clamp(-this.yawRate * this.speed * 0.006, -0.05, 0.05), 5, dt);
      m.body.rotation.set(this.pitch, 0, this.roll);
      for (const w of m.wheels) {
        w.spin.rotation.x += w.sign * this.speed * dt / w.r;
        if (w.front) w.steer.rotation.y = this.steer;
      }
      if (m.parts.steeringWheel) m.parts.steeringWheel.rotation.y = -this.steer * 3;
      if (m.parts.needles) { // 车速表 / 转速表指针
        const kmh = Math.abs(this.speed) * 3.6, rpm = 7 + Math.abs(this.throttle) * 6 + (kmh % 14) * 0.7;
        m.parts.needles[0].rotation.z = (135 - Math.min(60, kmh) / 60 * 270) * Math.PI / 180;
        this.rpm = damp(this.rpm || 7, rpm, 5, dt); m.parts.needles[1].rotation.z = (135 - this.rpm / 30 * 270) * Math.PI / 180;
      }
      // 警示灯闪烁
      this.blinkT += dt;
      if (m.beaconMats) {
        const on = this.beaconOn && Math.sin(this.blinkT * 9) > 0;
        m.beaconMats[0].emissiveIntensity = this.beaconOn ? (on ? 3 : 0.15) : 0.15;
        m.beaconMats[1].emissiveIntensity = this.beaconOn ? (on ? 0.15 : 3) : 0.15;
      }
      if (m.parts.brushes && this.toolActive) {
        this.toolSpin += dt * 14;
        m.parts.brushes[0].spinner.rotation.y = this.toolSpin;
        m.parts.brushes[1].spinner.rotation.y = -this.toolSpin;
      }
    }
  }
}
