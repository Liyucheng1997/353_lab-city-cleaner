// 天空、时段与天气：程序化体积感云层、星空、月亮、雨丝，以及对应的光照预设
import * as THREE from 'three';
import { GU } from './core.js';

const col = (h) => new THREE.Color(h);
/** az 方位角(度, 0=+Z 方向顺时针朝 +X), el 高度角；sunI 主光强度；env 环境光；hemi 半球光 */
export const TIMES = {
  morning: { name: '清晨', icon: '🌤️', az: 128, el: 34, sun: 0xffe9cf, sunI: 4.3, top: 0x2f6fc4, mid: 0x9cc8ee, hor: 0xe4eef2, ground: 0x6f7468, env: 1.3, hemi: 0.6, cloud: 0.42, cloudCol: 0xffffff, cloudDark: 0xa9bdd2, fog: 0xc3d7e6, fogSun: 0xfff0d6, fogDen: 0.0011, exp: 1.02, sat: 1.16, night: 0, wet: 0, rain: 0, csh: 0.28, rays: 0.35, tint: 0xfffcf6 },
  noon: { name: '正午', icon: '☀️', az: 200, el: 58, sun: 0xfff6e6, sunI: 4.8, top: 0x2566c0, mid: 0x86bcec, hor: 0xd6e8f3, ground: 0x7b7d70, env: 1.3, hemi: 0.6, cloud: 0.36, cloudCol: 0xffffff, cloudDark: 0xaebfd2, fog: 0xbdd5e8, fogSun: 0xf8f4e8, fogDen: 0.0009, exp: 0.98, sat: 1.18, night: 0, wet: 0, rain: 0, csh: 0.3, rays: 0.15, tint: 0xffffff },
  dawn: { name: '拂晓', icon: '🌅', az: 96, el: 9, sun: 0xffb27a, sunI: 3.3, top: 0x31538f, mid: 0xb79fb0, hor: 0xffc79a, ground: 0x5a5350, env: 1.25, hemi: 0.55, cloud: 0.46, cloudCol: 0xffd3b4, cloudDark: 0x6f7597, fog: 0xc2aeb4, fogSun: 0xffbd84, fogDen: 0.0022, exp: 1.2, sat: 1.18, night: 0.12, wet: 0.12, rain: 0, csh: 0.15, rays: 0.8, tint: 0xfff6ee },
  golden: { name: '黄昏', icon: '🌇', az: 238, el: 15, sun: 0xffb66e, sunI: 4.4, top: 0x2f5c9e, mid: 0xb9b2b4, hor: 0xffcf96, ground: 0x6b5d50, env: 1.25, hemi: 0.5, cloud: 0.48, cloudCol: 0xffdcb8, cloudDark: 0x7d7c99, fog: 0xd2b9a6, fogSun: 0xffc27a, fogDen: 0.0015, exp: 1.08, sat: 1.2, night: 0.05, wet: 0, rain: 0, csh: 0.18, rays: 0.75, tint: 0xfff5ea },
  dusk: { name: '蓝调时刻', icon: '🌆', az: 262, el: 4, sun: 0xff8f5c, sunI: 0.9, top: 0x14254f, mid: 0x4a5f94, hor: 0xe39a78, ground: 0x2d3140, env: 1.0, hemi: 0.35, cloud: 0.5, cloudCol: 0xd79a96, cloudDark: 0x343d63, fog: 0x55628c, fogSun: 0xe08c6a, fogDen: 0.0018, exp: 2.0, sat: 1.2, night: 0.8, wet: 0, rain: 0, csh: 0, rays: 0.3, tint: 0xf6f4ff },
  night: { name: '深夜', icon: '🌙', az: 215, el: 42, sun: 0x9db7ff, sunI: 0.85, top: 0x070d20, mid: 0x0e1830, hor: 0x2a2f42, ground: 0x10131a, env: 2.2, hemi: 1.1, cloud: 0.4, cloudCol: 0x3a425c, cloudDark: 0x0c1222, fog: 0x141a2b, fogSun: 0x1f2840, fogDen: 0.0021, exp: 2.3, sat: 1.12, night: 1, wet: 0, rain: 0, csh: 0, rays: 0, tint: 0xf4f6ff, stars: 1 },
  overcast: { name: '雨后', icon: '🌦️', az: 150, el: 40, sun: 0xf3f1ea, sunI: 2.0, top: 0x5f7f9f, mid: 0x9db2c2, hor: 0xcfd8dc, ground: 0x62665f, env: 1.15, hemi: 0.5, cloud: 0.74, cloudCol: 0xf2f4f5, cloudDark: 0x73828f, fog: 0xb0bec6, fogSun: 0xe8e6dc, fogDen: 0.0021, exp: 1.08, sat: 1.1, night: 0, wet: 0.92, rain: 0, csh: 0.3, rays: 0.25, tint: 0xfbfdff },
  rain: { name: '大雨', icon: '🌧️', az: 170, el: 52, sun: 0xcfd8e0, sunI: 0.75, top: 0x4c5b68, mid: 0x74838e, hor: 0x9ba7ae, ground: 0x454a4a, env: 1.1, hemi: 0.5, cloud: 0.98, cloudCol: 0xb4bec5, cloudDark: 0x525e69, fog: 0x8f9ca4, fogSun: 0x9aa6ad, fogDen: 0.0042, exp: 1.25, sat: 1.05, night: 0.45, wet: 1, rain: 1, csh: 0, rays: 0, tint: 0xf4faff },
  rainnight: { name: '雨夜', icon: '⛈️', az: 215, el: 50, sun: 0x8fa6dd, sunI: 0.5, top: 0x080c16, mid: 0x131a28, hor: 0x2b303c, ground: 0x0e1014, env: 2.2, hemi: 1.1, cloud: 0.98, cloudCol: 0x2c3345, cloudDark: 0x0c101a, fog: 0x171d2a, fogSun: 0x1d2434, fogDen: 0.0046, exp: 2.3, sat: 1.12, night: 1, wet: 1, rain: 0.8, csh: 0, rays: 0, tint: 0xf4f6ff },
};

const SKY_FS = `
uniform vec3 top, mid, bot, sunDir, sunCol, cCol, cDark, ground; uniform float cover, uT, stars, sunK, isEnv;
varying vec3 vP;
float h1( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
  return mix( mix( h1( i ), h1( i + vec2( 1, 0 ) ), f.x ), mix( h1( i + vec2( 0, 1 ) ), h1( i + vec2( 1, 1 ) ), f.x ), f.y ); }
float fbm( vec2 p, int n ) { float s = 0.0, a = 0.5; mat2 R = mat2( 0.8, 0.6, - 0.6, 0.8 ); for ( int i = 0; i < 7; i ++ ) { if ( i >= n ) break; s += a * vn( p ); p = R * p * 2.07 + 13.7; a *= 0.52; } return s; }
float dens( vec2 p, int n ) {
  vec2 w = vec2( fbm( p * 0.7 + 3.1, 3 ), fbm( p * 0.7 + 9.4, 3 ) );
  float d = fbm( p + w * 1.1, n );
  return smoothstep( 0.72 - cover * 0.5, 0.98 - cover * 0.36, d );
}
void main(){
  vec3 d = normalize( vP );
  float h = d.y;
  float t = clamp( h, 0.0, 1.0 );
  vec3 c = mix( bot, mid, smoothstep( 0.0, 0.16, t ) );
  c = mix( c, top, smoothstep( 0.06, 0.75, pow( t, 0.8 ) ) );
  float sd = max( dot( d, sunDir ), 0.0 );
  float hg = 1.0 - smoothstep( 0.0, 0.45, t );
  c += sunCol * ( pow( sd, 6.0 ) * 0.16 * ( 0.35 + hg ) + pow( sd, 48.0 ) * 0.28 ) * sunK;
  if ( stars > 0.0 && h > 0.0 ) {
    vec2 sp = vec2( atan( d.z, d.x ) * 60.0, h * 90.0 ); vec2 ic = floor( sp ); float r = h1( ic );
    vec2 o = fract( sp ) - 0.5 - ( vec2( h1( ic + 3.1 ), h1( ic + 7.7 ) ) - 0.5 ) * 0.7;
    c += stars * step( 0.93, r ) * smoothstep( 0.09, 0.0, length( o ) ) * ( 0.35 + 0.65 * sin( uT * 2.0 + r * 90.0 ) * 0.3 + 0.3 ) * smoothstep( 0.02, 0.25, h ) * vec3( 0.8, 0.9, 1.0 );
  }
  vec3 disc = sunCol * ( stars > 0.5 ? smoothstep( 0.99955, 0.9997, sd ) * 2.2 : smoothstep( 0.99965, 0.99985, sd ) * 34.0 * ( 1.0 - isEnv ) + pow( sd, 900.0 ) * 3.0 ) * sunK;
  float a = 0.0;
  if ( h > 0.008 ) {
    vec2 p = d.xz / ( h + 0.09 ) * 0.95 + uT * vec2( 0.0032, 0.0017 );
    int n = isEnv > 0.5 ? 4 : 7;
    a = dens( p, n );
    vec2 sdir = normalize( sunDir.xz + 0.0001 );
    float b = dens( p + sdir * 0.13, 4 );
    float li = clamp( 0.62 + ( a - b ) * 1.1 - a * 0.34, 0.0, 1.0 );
    vec3 cc = mix( cDark, cCol, li );
    cc += sunCol * pow( sd, 9.0 ) * ( 1.0 - a * 0.75 ) * 0.75 * sunK;
    float hz = smoothstep( 0.0, 0.17, h );
    cc = mix( mix( bot, cc, 0.4 ), cc, hz );
    c = mix( c, cc, a * smoothstep( 0.005, 0.09, h ) * 0.96 );
  }
  c += disc * ( 1.0 - a * 0.93 );
  if ( h < 0.0 ) c = mix( bot, ground, smoothstep( 0.0, - 0.05, h ) * isEnv + ( 1.0 - isEnv ) * smoothstep( 0.0, - 0.3, h ) * 0.35 );
  if ( isEnv > 0.5 ) { float g = dot( c, vec3( 0.3, 0.55, 0.15 ) ); c = mix( c, vec3( g * 1.02, g, g * 0.97 ), 0.58 ); }
  gl_FragColor = vec4( max( c, 0.0 ), 1.0 );
}`;

export class Sky {
  constructor(renderer, scene, sun, post) {
    this.renderer = renderer; this.scene = scene; this.sun = sun; this.post = post;
    this.u = {
      top: { value: col(0) }, mid: { value: col(0) }, bot: { value: col(0) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: col(0xffffff) },
      cCol: { value: col(0xffffff) }, cDark: { value: col(0x888888) }, ground: { value: col(0x555555) }, cover: { value: 0.4 }, uT: { value: 0 }, stars: { value: 0 }, sunK: { value: 1 }, isEnv: { value: 0 },
    };
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: this.u,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: SKY_FS,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), this.mat);
    this.dome.renderOrder = -100; this.dome.frustumCulled = false;
    scene.add(this.dome);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0.4);
    scene.add(this.hemi);
    scene.fog = new THREE.Fog(0xffffff, 1, 1000);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envDome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), this.mat);
    this.envScene.add(this.envDome);
    // 环境里放一圈抽象的“街区轮廓”，让玻璃和车漆反射到城市而不是空旷天空
    this.envCity = new THREE.Group();
    this.envMats = [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: 0x888888, fog: false }));
    for (let i = 0; i < 26; i++) {
      const a = i / 26 * Math.PI * 2, h = 5 + ((i * 7919) % 13) * 0.9;
      const m = new THREE.Mesh(new THREE.BoxGeometry(6.5, h, 3), this.envMats[i % 3]);
      m.position.set(Math.sin(a) * 34, h / 2 - 3, Math.cos(a) * 34); m.rotation.y = a;
      this.envCity.add(m);
    }
    this.envScene.add(this.envCity);
    this.key = null;
    this.buildRain();
  }

  buildRain() {
    const n = 5200, pos = new Float32Array(n * 6), e = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = Math.random(), y = Math.random(), z = Math.random();
      for (let k = 0; k < 2; k++) { pos[i * 6 + k * 3] = x; pos[i * 6 + k * 3 + 1] = y; pos[i * 6 + k * 3 + 2] = z; e[i * 2 + k] = k; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('e', new THREE.BufferAttribute(e, 1));
    this.rainU = { uT: { value: 0 }, uA: { value: 0 }, uC: { value: col(0xffffff) } };
    this.rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.rainU, fog: false,
      vertexShader: `attribute float e; uniform float uT; varying float vA; void main(){
        vec3 box = vec3( 46.0, 26.0, 46.0 ); float sp = 17.0 + fract( position.x * 91.7 ) * 6.0;
        vec3 p = position * box; p.y -= uT * sp; p.x += uT * 1.5;
        p = mod( p - cameraPosition, box ) - box * 0.5 + cameraPosition;
        p += e * vec3( -0.05, 0.62, 0.0 );
        vec4 mv = viewMatrix * vec4( p, 1.0 ); vA = smoothstep( 0.6, 3.0, - mv.z ) * smoothstep( 24.0, 12.0, - mv.z ) * ( 1.0 - e * 0.7 );
        gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'uniform float uA; uniform vec3 uC; varying float vA; void main(){ gl_FragColor = vec4( uC, uA * vA ); }',
    }));
    this.rain.frustumCulled = false; this.rain.visible = false; this.rain.renderOrder = 6;
    this.scene.add(this.rain);
  }

  set(key) {
    if (this.key === key) return false;
    this.key = key;
    const p = this.preset = TIMES[key] || TIMES.morning, u = this.u, S = this.scene;
    const el = p.el * Math.PI / 180, az = p.az * Math.PI / 180;
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    u.top.value.set(p.top); u.mid.value.set(p.mid); u.bot.value.set(p.hor); u.sunDir.value.copy(dir); u.sunCol.value.set(p.sun);
    u.cCol.value.set(p.cloudCol); u.cDark.value.set(p.cloudDark); u.ground.value.set(p.ground); u.cover.value = p.cloud; u.stars.value = p.stars || 0;
    u.sunK.value = p.stars ? 0.5 : Math.min(1, p.sunI / 3.5);
    this.sun.setSun(dir, u.sunCol.value, p.sunI);
    this.sunCol = u.sunCol.value.clone();
    this.hemi.color.set(p.mid); { const c = this.hemi.color, g = c.r * 0.3 + c.g * 0.55 + c.b * 0.15; c.lerp(new THREE.Color(g, g, g), 0.55); } this.hemi.groundColor.set(p.ground); this.hemi.intensity = p.hemi;
    S.fog.color.set(p.fog);
    GU.uFogSun.value.set(p.fogSun); GU.uFogDen.value = p.fogDen; GU.uNight.value = p.night; GU.uWet.value = p.wet; GU.uRain.value = p.rain;
    GU.uEnvI.value = p.env; GU.uCloudSh.value = p.csh; GU.uLampCol.value.set(0xffd6a6).multiplyScalar(66);
    const g = this.post.grade;
    g.exposure = p.exp * 1.25; g.sat = p.sat * 0.98; g.tint.set(p.tint); g.rays = p.rays; g.contrast = p.night > 0.5 ? 0.1 : 0.12;
    this.rain.visible = p.rain > 0; this.rainU.uA.value = 0.3 * p.rain; this.rainU.uC.value.set(p.night > 0.7 ? 0x8896b0 : 0xd5dee4);
    // 环境贴图
    u.isEnv.value = 1;
    const base = col(p.fog).lerp(col(p.ground), 0.5);
    this.envMats[0].color.copy(base).multiplyScalar(0.75); this.envMats[1].color.copy(base).multiplyScalar(1.0); this.envMats[2].color.copy(base).lerp(col(p.sun), 0.25 * (1 - p.night)).multiplyScalar(0.9);
    const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 100);
    u.isEnv.value = 0;
    S.environment = rt.texture;
    if (this.envRT) this.envRT.dispose();
    this.envRT = rt;
    return true;
  }
  update(dt, t, camera) {
    this.dome.position.copy(camera.position);
    this.u.uT.value = t; this.rainU.uT.value = t % 1000;
  }
}
