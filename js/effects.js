import * as THREE from 'three';
import { Tex } from './textures.js';

const colorCache = new Map();
export function lc(hex) {
  let c = colorCache.get(hex);
  if (!c) { c = new THREE.Color(hex); colorCache.set(hex, c); }
  return c;
}

// 基于 Points 的通用粒子系统（草屑、水雾、灰尘、垃圾碎片）
export class Particles {
  constructor(scene, max = 4000) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.a0 = new Float32Array(max);
    this.splat = new Uint8Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.uniforms = { scale: { value: 600 }, uLit: { value: 1 } };
    const sd = new Float32Array(max); for (let i = 0; i < max; i++) sd[i] = Math.random(); g.setAttribute('seed', new THREE.BufferAttribute(sd, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, vertexColors: true,
      vertexShader: `attribute float size; attribute float alpha; attribute float seed; varying vec3 vC; varying float vA, vS, vZ; uniform float scale;
        void main(){ vC = color; vA = alpha; vS = seed; vZ = size; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * scale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vC; varying float vA, vS, vZ; uniform float uLit;
        float h( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
        float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1, 1 ) ), f.x ), f.y ); }
        void main(){ vec2 d = gl_PointCoord - 0.5; float r = length( d ) * 2.0; if ( r > 1.0 ) discard;
        float puff = smoothstep( 0.28, 0.6, vZ ); // 大粒子呈絮状烟尘，小粒子为水珠/碎屑
        float t = n( d * 5.0 + vS * 17.0 ) * 0.6 + n( d * 11.0 + vS * 31.0 ) * 0.4;
        float a = mix( smoothstep( 1.0, 0.35, r ), smoothstep( 1.0, 0.0, r + ( t - 0.5 ) * 0.9 ) * ( 0.45 + t * 0.55 ), puff );
        vec3 c = vC * mix( 1.0, 0.82 + 0.3 * ( 0.5 - d.y ), puff ) * uLit;
        gl_FragColor = vec4( c, vA * a );
        }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }
  setScale(h) { this.uniforms.scale.value = h * 0.5; }
  emit(x, y, z, vx, vy, vz, color, size, life, o = {}) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    const c = typeof color === 'number' ? lc(color) : color;
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    this.size[i] = size; this.life[i] = life; this.maxLife[i] = life;
    this.grav[i] = o.g ?? -9.8; this.drag[i] = o.drag ?? 0; this.grow[i] = o.grow ?? 0;
    this.a0[i] = o.alpha ?? 1; this.alpha[i] = this.a0[i];
    this.splat[i] = o.splat ? 1 : 0;
  }
  update(dt, groundY = 0.02) {
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.kill(i); continue; }
      const k = i * 3;
      const dr = Math.exp(-this.drag[i] * dt);
      this.vel[k] *= dr; this.vel[k + 2] *= dr; this.vel[k + 1] = this.vel[k + 1] * dr + this.grav[i] * dt;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      if (this.pos[k + 1] < groundY && this.grav[i] < 0) {
        this.pos[k + 1] = groundY; this.vel[k + 1] *= -0.2; this.vel[k] *= 0.5; this.vel[k + 2] *= 0.5;
        if (this.splat[i]) { this.life[i] = Math.min(this.life[i], 0.12); this.grow[i] = 1.5; }
      }
      this.size[i] += this.grow[i] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.alpha[i] = this.a0[i] * Math.min(1, t * 3);
      i++;
    }
    const g = this.geo;
    g.setDrawRange(0, this.n);
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
    g.attributes.size.needsUpdate = true; g.attributes.alpha.needsUpdate = true;
  }
  kill(i) {
    const j = --this.n;
    if (i === j) return;
    for (let a = 0; a < 3; a++) {
      this.pos[i * 3 + a] = this.pos[j * 3 + a]; this.vel[i * 3 + a] = this.vel[j * 3 + a]; this.col[i * 3 + a] = this.col[j * 3 + a];
    }
    this.size[i] = this.size[j]; this.alpha[i] = this.alpha[j]; this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j];
    this.grav[i] = this.grav[j]; this.drag[i] = this.drag[j]; this.grow[i] = this.grow[j]; this.a0[i] = this.a0[j]; this.splat[i] = this.splat[j];
  }
  clear() { this.n = 0; }
}

// 目标信标：光柱 + 地面光圈 + 漂浮图标
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
const ringGeo = new THREE.RingGeometry(0.82, 1, 48); ringGeo.rotateX(-Math.PI / 2);
const iconGeo = new THREE.OctahedronGeometry(0.34); iconGeo.scale(1, 1.35, 1);
beamGeo.userData.shared = ringGeo.userData.shared = iconGeo.userData.shared = true;
export class Beacon {
  constructor(color, { radius = 1.2, height = 16, ring = true, icon = true } = {}) {
    this.group = new THREE.Group();
    const c = new THREE.Color(color);
    this.beamMat = new THREE.MeshBasicMaterial({ map: Tex.beam, color: c, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.beam = new THREE.Mesh(beamGeo, this.beamMat);
    this.beam.scale.set(radius * 0.55, height, radius * 0.55);
    this.beam.position.y = height / 2;
    this.group.add(this.beam);
    if (ring) {
      this.ringMat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, fog: false });
      this.ring = new THREE.Mesh(ringGeo, this.ringMat);
      this.ring.scale.setScalar(radius);
      this.ring.position.y = 0.06;
      this.group.add(this.ring);
      this.radius = radius;
    }
    if (icon) {
      this.icon = new THREE.Mesh(iconGeo, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.8, roughness: 0.3 }));
      this.icon.position.y = 4;
      this.group.add(this.icon);
    }
    this.phase = Math.random() * 6;
  }
  setPos(x, z, y = 0.15) { this.group.position.set(x, y, z); return this; }
  update(t) {
    const p = t * 2 + this.phase;
    if (this.ring) { const s = 1 + Math.sin(p) * 0.06; this.ring.scale.set(this.radius * s, 1, this.radius * s); }
    if (this.icon) { this.icon.rotation.y = t * 2; this.icon.position.y = 4 + Math.sin(p) * 0.3; }
    this.beamMat.opacity = 0.13 + Math.sin(p * 1.3) * 0.035;
  }
  set visible(v) { this.group.visible = v; }
  get visible() { return this.group.visible; }
  dispose() {
    this.beamMat.dispose(); if (this.ringMat) this.ringMat.dispose(); if (this.icon) this.icon.material.dispose();
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}

// 车顶导航箭头
export function makeGuideArrow() {
  const s = new THREE.Shape();
  s.moveTo(0, 0.9); s.lineTo(0.7, 0.1); s.lineTo(0.28, 0.1); s.lineTo(0.28, -0.7);
  s.lineTo(-0.28, -0.7); s.lineTo(-0.28, 0.1); s.lineTo(-0.7, 0.1); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
  g.translate(0, 0, -0.08);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.MeshStandardMaterial({ color: 0xffc23a, emissive: 0xff9a00, emissiveIntensity: 0.7, roughness: 0.35 });
  const mesh = new THREE.Mesh(g, m);
  const grp = new THREE.Group();
  grp.add(mesh);
  return grp;
}
