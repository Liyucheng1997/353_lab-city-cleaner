// 建筑套件：真实开洞墙体 + 窗框/窗台/阳台/空调/防盗网/落水管 + 店面 + 幕墙塔楼 + 屋顶设备
// 玻璃使用“室内映射”着色器：每扇窗后都是一间有家具、窗帘、灯光的虚拟房间
import * as THREE from 'three';
import { mat, G, groundPlane } from '../utils.js';
import { patchMaterial } from '../gfx/core.js';
import { pmat } from '../gfx/texgen.js';
import { signTexture, Tex } from '../textures.js';
import { rbox, surface, lathe, tube, rectSweep, mod, make, v, lerp } from './geo.js';

const PI = Math.PI;
// ---------------- 室内映射玻璃 ----------------
const roomMats = new Map();
/** kind: 0 住宅 1 办公 2 商铺；W/H/D 房间尺寸；yc 玻璃中心离房间地面高度 */
export function roomGlass(kind, W, H, D, yc, tint = 0x18242b, metal = 0.12) {
  const key = [kind, W, H, D, yc.toFixed(2), tint, metal].join('|');
  if (roomMats.has(key)) return roomMats.get(key);
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.045, metalness: metal, envMapIntensity: 1.35 });
  m.defines.NO_WET = 1; m.userData.forceInstance = true; m.userData.noCast = true;
  const uRoom = { value: new THREE.Vector4(W, H, D, yc) };
  patchMaterial(m, 'room' + kind, (sh) => {
    sh.uniforms.uRoom = uRoom;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vIP; varying vec3 vIC; flat varying vec2 vISd;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { mat4 im = modelMatrix;
          #ifdef USE_INSTANCING
            im = modelMatrix * instanceMatrix;
          #endif
          vIP = position; vIC = ( inverse( im ) * vec4( cameraPosition, 1.0 ) ).xyz; vec3 o = im[ 3 ].xyz;
          vISd = vec2( fract( sin( dot( floor( o * 4.0 + 0.5 ), vec3( 12.989, 78.233, 37.719 ) ) ) * 4375.85 ), fract( sin( dot( floor( o * 4.0 + 0.5 ), vec3( 39.34, 11.13, 83.15 ) ) ) * 2371.71 ) ); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vIP; varying vec3 vIC; flat varying vec2 vISd; uniform vec4 uRoom;
      #define RW uRoom.x
      #define RH uRoom.y
      #define RD uRoom.z
      #define RY uRoom.w
      float iH( float n ) { return fract( sin( n * 127.1 ) * 43758.5453 ); }
      vec3 iPal( float t, vec3 a, vec3 b ) { return a + b * cos( 6.28318 * ( t + vec3( 0.0, 0.33, 0.67 ) ) ); }
      vec3 goods( float k, vec2 f ) { vec3 c = k < 0.2 ? vec3( 0.62, 0.14, 0.1 ) : k < 0.36 ? vec3( 0.72, 0.62, 0.45 ) : k < 0.5 ? vec3( 0.16, 0.3, 0.2 ) : k < 0.64 ? vec3( 0.7, 0.68, 0.64 ) : k < 0.78 ? vec3( 0.12, 0.22, 0.38 ) : k < 0.9 ? vec3( 0.74, 0.5, 0.12 ) : vec3( 0.2, 0.17, 0.16 );
        float lb = step( 0.25, f.x ) * step( f.x, 0.62 ) * step( 0.3, f.y ) * step( f.y, 0.42 ); c = mix( c, vec3( 0.8 ), lb * 0.6 ); return c * ( 0.6 + 0.5 * smoothstep( 0.0, 0.3, f.x ) * smoothstep( 0.9, 0.55, f.x ) ); }
      vec3 roomColor() {
        vec3 ro = vIP, rd = normalize( vIP - vIC ); rd.z = min( rd.z, - 0.02 );
        float s1 = vISd.x, s2 = vISd.y, s3 = iH( s1 + s2 * 3.1 ), s4 = iH( s1 * 7.3 + s2 );
        vec3 bmin = vec3( - RW * 0.5, - RY, - RD ), bmax = vec3( RW * 0.5, RH - RY, 0.0 );
        vec3 t = ( mix( bmin, bmax, step( vec3( 0.0 ), rd ) ) - ro ) / rd; float th = min( t.x, min( t.y, t.z ) ); int face = t.y < t.x && t.y < t.z ? 1 : ( t.z < t.x ? 2 : 0 ); vec3 h = clamp( ro + rd * th, bmin, bmax );
        float fy = h.y + RY; vec3 alb; float lit = 1.0;
        vec3 wall = mix( vec3( 0.78, 0.74, 0.67 ), iPal( s3, vec3( 0.68, 0.66, 0.62 ), vec3( 0.12, 0.09, 0.12 ) ), 0.8 );
        float wn = fwidth( h.x ) + fwidth( h.z ) + fwidth( h.y );
        if ( face == 1 ) {
          if ( rd.y < 0.0 ) { float pl = floor( h.x * 6.0 ); alb = KIND == 0 ? mix( vec3( 0.34, 0.21, 0.12 ), vec3( 0.5, 0.33, 0.2 ), iH( pl + s1 ) ) : ( KIND == 1 ? vec3( 0.26, 0.29, 0.33 ) : vec3( 0.6, 0.57, 0.52 ) ); }
          else { alb = vec3( 0.82 ); if ( KIND > 0 ) { vec2 g = abs( fract( h.xz / vec2( 1.2, 1.5 ) + 0.5 ) - 0.5 ); lit += step( g.x, 0.12 ) * step( g.y, 0.36 ) * 9.0; } else { lit += smoothstep( 0.32, 0.26, length( h.xz + vec2( 0.0, RD * 0.5 ) ) ) * 7.0; } }
        } else if ( face == 2 ) {
          alb = wall;
          if ( KIND == 2 ) { vec2 g = vec2( h.x * 5.2, fy * 2.6 ); vec2 id = floor( g ), f = fract( g ); float on = step( fy, 2.5 ) * step( 0.12, f.y ) * step( f.x, 0.86 ) * step( f.y, 0.45 + 0.45 * iH( id.x * 1.7 + id.y * 9.0 + s1 ) ); alb = mix( vec3( 0.3, 0.22, 0.16 ) * ( 0.55 + 0.45 * f.y ), goods( iH( id.x + id.y * 7.0 + s2 * 9.0 ), f ), on ); }
          else { vec2 q = vec2( h.x - ( s2 - 0.5 ) * RW * 0.5, fy - 1.65 ); float fr = step( abs( q.x ), 0.5 ) * step( abs( q.y ), 0.34 ); float fi = step( abs( q.x ), 0.44 ) * step( abs( q.y ), 0.28 ); alb = mix( alb, vec3( 0.12 ), fr ); alb = mix( alb, iPal( s4 + q.x * 0.5 + q.y, vec3( 0.5 ), vec3( 0.32 ) ), fi );
            float dr = step( abs( h.x + RW * 0.32 * sign( s1 - 0.5 ) ), 0.45 ) * step( fy, 2.1 ); alb = mix( alb, vec3( 0.36, 0.24, 0.15 ), dr ); }
        } else { alb = wall * 0.92; if ( KIND == 2 ) { vec2 g = vec2( h.z * 4.4, fy * 2.6 ); vec2 id = floor( g ), f = fract( g ); float on = step( fy, 2.2 ) * step( f.x, 0.82 ) * step( 0.1, f.y ) * step( f.y, 0.8 ); alb = mix( alb * 0.5, goods( iH( id.x * 3.0 + id.y + s1 ), f ), on ); } }
        float ao = smoothstep( 0.0, 0.7, min( min( h.x - bmin.x, bmax.x - h.x ), min( fy, RH - fy ) ) ) * 0.4 + 0.6; ao *= smoothstep( - 0.1, 0.6, h.z - bmin.z ) * 0.3 + 0.7;
        float dz = h.z;
        // 家具层
        for ( int k = 0; k < 2; k ++ ) {
          float pz = - RD * ( k == 0 ? 0.62 : 0.36 ); float tp = ( pz - ro.z ) / rd.z; if ( tp > th ) continue; vec3 p = ro + rd * tp; float py = p.y + RY, px = p.x + ( iH( s1 * 3.0 + float( k ) ) - 0.5 ) * RW * 0.5; if ( abs( p.x ) > RW * 0.5 ) continue; float hit = 0.0; vec3 fc = vec3( 0.3 );
          if ( KIND == 0 ) {
            if ( k == 0 ) { hit = step( abs( px ), 0.95 ) * step( py, 0.82 ) * step( 0.12, py ); fc = iPal( s2 + 0.2, vec3( 0.42, 0.4, 0.4 ), vec3( 0.2 ) ) * ( py > 0.44 ? 1.0 : 0.72 ); float lm = step( abs( px - 1.25 ), 0.17 - max( 0.0, py - 1.35 ) * 0.25 ) * step( 1.3, py ) * step( py, 1.65 ); fc = mix( fc, vec3( 0.95, 0.85, 0.65 ), lm ); hit = max( hit, max( lm, step( abs( px - 1.25 ), 0.015 ) * step( py, 1.35 ) ) ); }
            else { float pr = length( vec2( px + 0.9, ( py - 1.05 ) * 0.8 ) ); float lf = 0.3 + 0.16 * sin( atan( px + 0.9, py - 0.8 ) * 9.0 + s1 * 6.0 ); hit = step( pr, lf ) * step( 0.55, s3 ); fc = vec3( 0.12, 0.26, 0.1 ); float pt = step( abs( px + 0.9 ), 0.15 + py * 0.08 ) * step( py, 0.42 ) * step( 0.55, s3 ); fc = mix( fc, vec3( 0.6, 0.36, 0.24 ), pt ); hit = max( hit, pt ); }
          } else if ( KIND == 1 ) {
            float dx = mod( p.x + s1 * 2.0, 1.7 ) - 0.85; hit = step( abs( dx ), 0.7 ) * step( abs( py - 0.72 ), 0.025 ); float mo = step( abs( dx ), 0.27 ) * step( abs( py - 1.02 ), 0.17 ); hit = max( hit, max( mo, step( abs( abs( dx ) - 0.66 ), 0.025 ) * step( py, 0.72 ) ) ); fc = mix( vec3( 0.55, 0.5, 0.44 ), vec3( 0.07, 0.09, 0.12 ), mo ); float ch = step( abs( dx - 0.1 ), 0.24 ) * step( abs( py - 0.82 ), 0.3 ) * step( 0.4, iH( floor( p.x * 0.6 ) + s2 * 9.0 ) ) * float( k ); hit = max( hit, ch ); fc = mix( fc, vec3( 0.12, 0.13, 0.15 ), ch );
          } else {
            vec2 g = vec2( p.x * 5.6 + s1 * 5.0, py * 3.1 ); vec2 id = floor( g ), f = fract( g ); float tp2 = k == 0 ? 1.55 : 1.0; float on = step( py, tp2 ) * step( f.x, 0.8 ) * step( 0.14, f.y ) * step( f.y, 0.5 + 0.42 * iH( id.x * 2.3 + id.y + s4 ) ); float sh2 = step( py, tp2 ) * step( f.y, 0.14 ); hit = step( 0.45, iH( floor( p.x * 0.8 + s2 * 7.0 ) + float( k ) ) ) * max( on, sh2 ); fc = mix( vec3( 0.44, 0.34, 0.24 ), goods( iH( id.x * 1.3 + id.y * 5.0 + s3 * 4.0 ), f ), on );
          }
          if ( hit > 0.5 ) { alb = fc; dz = pz; lit = 1.0; ao = 0.92; th = tp; }
        }
        float day = ( 1.0 - uNight ) * ( 0.1 + 0.5 * exp( dz * 0.55 ) );
        float frac = KIND == 0 ? 0.58 : ( KIND == 1 ? 0.42 : 0.93 );
        float on = step( s4, frac ); vec3 lc = KIND == 0 ? mix( vec3( 1.0, 0.66, 0.34 ), vec3( 1.0, 0.86, 0.68 ), s3 ) : ( KIND == 1 ? vec3( 0.86, 0.94, 1.0 ) : mix( vec3( 1.0, 0.86, 0.66 ), vec3( 0.95, 0.98, 1.0 ), s3 ) );
        float base = KIND == 0 ? 0.0 : ( KIND == 1 ? 0.22 * step( s4, 0.6 ) : 0.55 );
        vec3 L = vec3( 0.95, 0.98, 1.05 ) * day + lc * ( on * uNight * ( KIND == 0 ? 0.62 : 0.8 ) + base * ( 1.0 - uNight ) ) * ( lit > 1.5 ? 1.0 : 1.0 );
        vec3 c = alb * ao * L; if ( lit > 1.5 ) c += lc * lit * 0.11 * max( on * uNight, base );
        // 窗帘 / 百叶
        #if KIND < 2
        {
          float tp = ( - 0.1 - ro.z ) / rd.z; vec3 p = ro + rd * tp; float hw = RW * 0.42;
          #if KIND == 0
            float cv = s2 < 0.3 ? 0.12 : ( s2 < 0.75 ? 0.34 : 0.62 ); float e = hw * ( 1.0 - cv ); float cx = abs( p.x );
            if ( cx > e && s1 > 0.12 ) { float f = 0.62 + 0.38 * sin( p.x * 34.0 + sin( p.y * 2.0 ) * 0.8 ); vec3 cc = iPal( s3 * 1.7 + 0.1, vec3( 0.68, 0.62, 0.55 ), vec3( 0.2, 0.17, 0.17 ) ); c = cc * f * ( ( 1.0 - uNight ) * 0.42 + on * uNight * 0.45 * lc + 0.012 ); }
          #else
            float bl = RH - RY - s2 * s2 * 2.6; if ( p.y > bl && s1 > 0.35 ) { float sl = 0.6 + 0.4 * step( 0.35, fract( p.y * 13.0 ) ); c = mix( c, vec3( 0.72, 0.73, 0.72 ) * sl * ( ( 1.0 - uNight ) * 0.45 + on * uNight * 0.6 ), 0.85 ); }
          #endif
        }
        #endif
        return c;
      }`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float fr = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 4.0 ); totalEmissiveRadiance += roomColor() * ( 1.0 - fr * 0.85 ) * ( 1.0 - metalnessFactor * 0.55 ) ; diffuseColor.rgb *= 0.6; }`);
  });
  m.defines.KIND = kind;
  roomMats.set(key, m); return m;
}

/** 夜间增强的自发光材质（招牌、灯箱） */
export function nightMat(color, { map = null, day = 0.12, night = 1.3, r = 0.45, emissive = 0xffffff, t = false } = {}) {
  const key = ['nm', color, map && map.uuid, day, night, r, emissive, t].join('|');
  if (roomMats.has(key)) return roomMats.get(key);
  const m = new THREE.MeshStandardMaterial({ color, map, emissive, emissiveMap: map, roughness: r, transparent: t });
  patchMaterial(m, 'night' + day + '|' + night, (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance *= mix( ${day.toFixed(3)}, ${night.toFixed(3)}, uNight );`); });
  roomMats.set(key, m); return m;
}

// ---------------- 风格 ----------------
export const STYLES = [
  { kind: 'res', wall: ['ctile', 0xf0dfc2], trim: ['stucco', 0xf6f1e6], frame: 0xf3f3ef, bw: 3.7, ww: 1.8, wh: 1.65, sill: 0.95, dep: 0.16, ac: 0.5, rail: 'enclosed', grille: 0.6, cornice: 'plain', accent: ['ctile', 0xb98a5e] },
  { kind: 'res', wall: ['stucco', 0xc9d6e0], trim: ['stucco', 0xffffff], frame: 0xffffff, bw: 3.6, ww: 1.75, wh: 1.7, sill: 0.9, dep: 0.18, ac: 0.55, rail: 'glass', grille: 0.35, cornice: 'step', accent: ['stucco', 0x7f97ab] },
  { kind: 'res', wall: ['brick', 0xd8694a], trim: ['stone', 0xf3ecdf], frame: 0xf2eee4, bw: 3.5, ww: 1.4, wh: 1.85, sill: 0.8, dep: 0.24, ac: 0.3, rail: 'iron', grille: 0.2, cornice: 'classic', lintel: 1, accent: ['brick', 0xa94c36] },
  { kind: 'res', wall: ['stucco', 0xf0c29a], trim: ['stucco', 0xfff7ea], frame: 0xfff9ee, bw: 3.6, ww: 1.7, wh: 1.7, sill: 0.9, dep: 0.18, ac: 0.5, rail: 'iron', grille: 0.45, cornice: 'step', shutters: 1, accent: ['stucco', 0xc9804f] },
  { kind: 'res', wall: ['ctile', 0xf4f3ee], trim: ['concrete', 0xb9b4ab], frame: 0x3c4146, bw: 3.8, ww: 2.2, wh: 1.8, sill: 0.8, dep: 0.2, ac: 0.4, rail: 'glass', grille: 0.1, cornice: 'plain', accent: ['wood', 0xe0b48a] },
  { kind: 'com', wall: ['stone', 0xf0e8d8], trim: ['stone', 0xfffaf0], frame: 0x3b4148, bw: 3.4, ww: 2.0, wh: 2.1, sill: 0.6, dep: 0.28, ac: 0.12, rail: null, grille: 0, cornice: 'classic', lintel: 1, pilaster: 1, accent: ['stone', 0xc9bba2] },
  { kind: 'com', wall: ['brick', 0xb8583f], trim: ['concrete', 0xe2ddd2], frame: 0x22272b, bw: 4.2, ww: 3.0, wh: 2.3, sill: 0.5, dep: 0.26, ac: 0.08, rail: null, grille: 0, cornice: 'step', multi: 1, pilaster: 1, accent: ['brick', 0x7e3a2b] },
  { kind: 'com', wall: ['stucco', 0xeef0ee], trim: ['paint', 0x4b545c], frame: 0x2f363c, bw: 4.0, ww: 3.2, wh: 1.9, sill: 0.75, dep: 0.2, ac: 0.1, rail: null, grille: 0, cornice: 'plain', accent: ['paint', 0xd98a3d] },
  { kind: 'off', glass: 0x7fa6c2, metal: 0.55, fin: 0xe2e7ea, spandrel: 0x53626e, pane: 1.64, mode: 'fins' },
  { kind: 'off', glass: 0x6e9a94, metal: 0.55, fin: 0x3a4245, spandrel: 0x2c3437, pane: 1.92, mode: 'bands' },
  { kind: 'off', glass: 0x5d7ea6, metal: 0.6, fin: 0xb9c3cc, spandrel: 0x3a4a63, pane: 1.64, mode: 'grid' },
];
const SM = (k, o) => pmat(k[0], { color: k[1], ...(k[0] === 'wood' ? { r: 0.9 } : {}), ...o });

export const SHOPS = [['便利店', 'CONVENIENCE'], ['咖啡馆', 'COFFEE'], ['面包房', 'BAKERY'], ['鲜花店', 'FLOWERS'], ['大药房', 'PHARMACY'], ['新华书店', 'BOOKSTORE'], ['水果店', 'FRUITS'], ['小吃店', 'SNACKS'], ['五金店', 'HARDWARE'], ['理发店', 'BARBER'], ['洗衣店', 'LAUNDRY'], ['奶茶店', 'MILK TEA'], ['眼镜店', 'OPTICIAN'], ['超市', 'SUPERMARKET'], ['火锅店', 'HOTPOT'], ['文具店', 'STATIONERY'], ['烧烤', 'BBQ'], ['面馆', 'NOODLES'], ['包子铺', 'STEAMED BUN'], ['数码城', 'DIGITAL']];
const SIGNC = [['#b3261c', '#fff6e0'], ['#17683f', '#ffffff'], ['#1d4f91', '#ffffff'], ['#f0b821', '#3a2600'], ['#5e2a7d', '#ffffff'], ['#1f2a33', '#ffd27a'], ['#d9691b', '#ffffff'], ['#f3efe6', '#7a3b1a']];

// ---------------- 模块几何 ----------------
/** 带洞墙板：洞口 ww×wh，窗台高 sill，进深 dep */
function wallCell(bw, fh, ww, wh, sill, dep) {
  return mod(`wc${bw.toFixed(3)}|${fh}|${ww}|${wh}|${sill}|${dep}`, () => {
    const P = [], N = [], I = [], x = bw / 2, a = ww / 2, s = sill, t = sill + wh;
    const quad = (pts, n) => { const k = P.length / 3; for (const p of pts) { P.push(...p); N.push(...n); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    const Z = [0, 0, 1];
    if (s > 0) quad([[-x, 0, 0], [x, 0, 0], [x, s, 0], [-x, s, 0]], Z); quad([[-x, t, 0], [x, t, 0], [x, fh, 0], [-x, fh, 0]], Z);
    quad([[-x, s, 0], [-a, s, 0], [-a, t, 0], [-x, t, 0]], Z); quad([[a, s, 0], [x, s, 0], [x, t, 0], [a, t, 0]], Z);
    quad([[-a, s, 0], [a, s, 0], [a, s, -dep], [-a, s, -dep]], [0, 1, 0]); quad([[-a, t, -dep], [a, t, -dep], [a, t, 0], [-a, t, 0]], [0, -1, 0]);
    quad([[-a, s, 0], [-a, s, -dep], [-a, t, -dep], [-a, t, 0]], [1, 0, 0]); quad([[a, s, -dep], [a, s, 0], [a, t, 0], [a, t, -dep]], [-1, 0, 0]);
    return make(P, N, null, I);
  });
}
const flat = (w, h) => mod(`fl${w.toFixed(3)}|${h}`, () => { const g = new THREE.PlaneGeometry(w, h); g.translate(0, h / 2, 0); return g; });
const pane = (w, h) => mod(`pn${w}|${h}`, () => new THREE.PlaneGeometry(w, h));
function winFrame(ww, wh, multi) {
  return mod(`wf${ww}|${wh}|${multi || 0}`, (b) => {
    const t = 0.055, d = 0.07, B = (x, y, w, h, z = 0, dd = d) => b.add(G.box, null, x, y, z, 0, 0, 0, w, h, dd);
    B(0, wh / 2 - t / 2, ww, t); B(0, -wh / 2 + t / 2, ww, t); B(-ww / 2 + t / 2, 0, t, wh); B(ww / 2 - t / 2, 0, t, wh);
    if (multi) { for (let i = 1; i < 6; i++) B(-ww / 2 + i * ww / 6, 0, 0.03, wh, 0, 0.04); for (let i = 1; i < 4; i++) B(0, -wh / 2 + i * wh / 4, ww, 0.03, 0, 0.04); }
    else {
      const n = ww > 2 ? 3 : 2; B(0, wh * 0.22, ww, 0.045); for (let i = 1; i < n; i++) B(-ww / 2 + i * ww / n, -wh * 0.14, 0.06, wh * 0.72);
      for (let i = 0; i < n; i++) { const x = -ww / 2 + (i + 0.5) * ww / n, w = ww / n - 0.07, z = i % 2 ? 0.018 : -0.012; B(x, -wh / 2 + 0.09, w, 0.035, z, 0.04); B(x, wh * 0.18, w, 0.035, z, 0.04); }
    }
  });
}
const sillGeo = (ww) => mod('sill' + ww, () => rbox(ww + 0.22, 0.07, 0.2, 0.012, 1));
const lintelGeo = (ww) => mod('lint' + ww, (b) => { b.add(rbox(ww + 0.36, 0.2, 0.1, 0.012, 1), null); b.add(rbox(0.2, 0.28, 0.14, 0.012, 1), null, 0, 0.02, 0.01); b.add(rbox(ww + 0.44, 0.05, 0.14, 0.01, 1), null, 0, 0.12, 0.01); });
const acGeo = () => mod('ac', (b) => {
  b.add(rbox(0.84, 0.56, 0.3, 0.02, 1), null, 0, 0.28, 0.22); for (const s of [-1, 1]) { b.add(G.box, null, s * 0.3, -0.02, 0.18, 0, 0, 0, 0.035, 0.035, 0.4); b.between(G.box, null, v(s * 0.3, -0.02, 0.36), v(s * 0.3, -0.28, 0.0), 0.025); }
  b.add(new THREE.TorusGeometry(0.2, 0.012, 3, 14), null, -0.14, 0.28, 0.375); b.add(new THREE.TorusGeometry(0.12, 0.008, 3, 10), null, -0.14, 0.28, 0.375); for (let i = 0; i < 4; i++) b.add(G.box, null, -0.14, 0.28, 0.375, 0, 0, i * PI / 4, 0.4, 0.008, 0.008);
});
const acDark = () => mod('acd', (b) => { b.add(new THREE.CircleGeometry(0.195, 14), null, -0.14, 0.28, 0.372); b.add(G.box, null, 0.27, 0.28, 0.371, 0, 0, 0, 0.16, 0.36, 0.004); b.add(tube([v(0.42, 0.2, 0.2), v(0.52, 0.16, 0.12), v(0.52, -0.1, 0.03), v(0.5, -0.6, 0.03)], 0.02, { radial: 4, seg: 8, caps: false }), null); });
const grilleGeo = (ww, wh) => mod(`gr${ww}|${wh}`, (b) => {
  const W = ww + 0.16, H = wh + 0.2, D = 0.42, bar = (a, c, r = 0.016) => b.between(G.box, null, a, c, r);
  for (let i = 0; i <= 9; i++) { const x = -W / 2 + i * W / 9; bar(v(x, -H / 2, D), v(x, H / 2, D)); if (i === 0 || i === 9) { for (let k = 1; k < 4; k++) bar(v(x, -H / 2, D * k / 4), v(x, H / 2, D * k / 4)); } else bar(v(x, -H / 2, 0), v(x, -H / 2, D)); }
  for (let i = 0; i <= 3; i++) { const y = -H / 2 + i * H / 3; bar(v(-W / 2, y, D), v(W / 2, y, D), 0.022); for (const s of [-1, 1]) bar(v(s * W / 2, y, 0), v(s * W / 2, y, D), 0.022); }
});
const shutterGeo = (wh) => mod('sht' + wh, (b) => { const w = 0.46; b.add(G.box, null, 0, 0, 0, 0, 0, 0, w, wh, 0.02); for (const s of [-1, 1]) b.add(G.box, null, s * (w / 2 - 0.03), 0, 0.016, 0, 0, 0, 0.06, wh, 0.03); for (let y = -wh / 2 + 0.06; y < wh / 2; y += 0.15) b.add(G.box, null, 0, y, 0.016, 0.6, 0, 0, w - 0.1, 0.12, 0.012); });
const ironRail = (w, d) => mod(`ir${w}|${d}`, (b) => {
  for (const [ax, az, bx, bz] of [[-w / 2, 0, -w / 2, d], [-w / 2, d, w / 2, d], [w / 2, d, w / 2, 0]]) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.round(L / 0.15); for (let i = 0; i <= n; i++) { const t = i / n; b.add(G.box, null, lerp(ax, bx, t), 0.52, lerp(az, bz, t), 0, 0, 0, 0.018, 0.94, 0.018); if (i < n && i % 2 === 0) b.add(new THREE.TorusGeometry(0.052, 0.008, 3, 6), null, lerp(ax, bx, (i + 0.5) / n), 0.86, lerp(az, bz, (i + 0.5) / n), 0, bx === ax ? PI / 2 : 0, 0); }
    for (const y of [0.1, 0.78, 1.0]) b.between(G.box, null, v(ax, y, az), v(bx, y, bz), y > 0.9 ? 0.05 : 0.022);
  }
});
const railPosts = (w, d) => mod(`rp${w}|${d}`, (b) => { for (const [x, z] of [[-w / 2, 0.06], [-w / 2, d], [0, d], [w / 2, d], [w / 2, 0.06]]) b.add(G.box, null, x, 0.52, z, 0, 0, 0, 0.04, 1.0, 0.04); b.add(rbox(w + 0.06, 0.05, 0.07, 0.015, 1), null, 0, 1.04, d); for (const s of [-1, 1]) b.add(rbox(0.07, 0.05, d, 0.015, 1), null, s * w / 2, 1.04, d / 2); });
const railGlass = (w, d) => mod(`rg${w}|${d}`, (b) => { b.add(G.box, null, 0, 0.53, d, 0, 0, 0, w - 0.06, 0.86, 0.016); for (const s of [-1, 1]) b.add(G.box, null, s * w / 2, 0.53, d / 2, 0, 0, 0, 0.016, 0.86, d - 0.1); });
const clothes = (i) => mod('cl' + i, () => i % 3 === 0 ? surface((s, t) => { const w = t > 0.72 ? 0.36 : 0.24; return [(s - 0.5) * 2 * w, -t2(t), 0.02 * Math.sin(s * 9 + i)]; }, 8, 6) : surface((s, t) => [(s - 0.5) * (i % 3 === 1 ? 0.5 : 0.78), (t - 1) * (i % 3 === 1 ? 0.8 : 0.95), 0.028 * Math.sin(s * 10 + i) * (1.1 - t)], 10, 4));
const t2 = (t) => (1 - t) * 0.62;
const CLOTH = [0xd8483e, 0x3d6fb5, 0xf2f0ea, 0xe8c14a, 0x59a06a, 0x8d5aa8, 0x2f3740, 0xe88fae].map(c => new THREE.Color(c));

const ALU = () => mat(0xc5cacf, { r: 0.35, m: 0.85 }), ACM = () => mat(0xe6e5df, { r: 0.5 }), DK = () => mat(0x202327, { r: 0.7 }), IRON = () => mat(0x24282b, { r: 0.45, m: 0.5 }), GL = () => mat(0x9fc0cc, { r: 0.03, t: true, op: 0.22, env: 1.6, glass: true });

// ---------------- 建筑 ----------------
/** b=主体批次, d=细节批次（远处剔除）, world 用于登记碰撞盒 */
export function addBuilding(world, b, d, o) {
  const { x0, z0, x1, z1, floors, style: S, rng } = o, base = o.base ?? 0.15, FH = 3.5;
  const w = x1 - x0, dp = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, shopH = o.shops ? 4.3 : 0;
  const frames = [['s', cx, z1, 0, w], ['n', cx, z0, PI, w], ['e', x1, cz, PI / 2, dp], ['w', x0, cz, -PI / 2, dp]];
  if (S.kind === 'off') return officeTower(world, b, d, o, frames, FH);
  const wallM = SM(S.wall), trimM = SM(S.trim), accM = SM(S.accent), frameM = mat(S.frame, { r: 0.4 });
  const wallH = floors * FH, top = base + shopH + wallH, gl = roomGlass(0, 3.6, FH, 4.6, S.sill + S.wh / 2), glCom = roomGlass(1, 3.8, FH, 5.5, S.sill + S.wh / 2), G0 = S.kind === 'com' ? glCom : gl;
  const cor = 0.55, win = winFrame(S.ww, S.wh, S.multi);
  // 勒脚
  if (!o.shops) b.add(rectSweep([[0.06, 0], [0.06, 0.55], [0.0, 0.62]], w, dp), accM, cx, base, cz);
  for (const [fn, fx, fz, ry, len] of frames) {
    const n = Math.max(1, Math.round((len - cor * 2) / S.bw)), cw = (len - cor * 2) / n, isFront = !o.shopFaces || o.shopFaces.includes(fn);
    b.push(fx, 0, fz, 0, ry, 0); d.push(fx, 0, fz, 0, ry, 0);
    for (const s of [-1, 1]) { b.add(flat(cor, wallH), wallM, s * (len / 2 - cor / 2), base + shopH, 0); if (S.pilaster || S.kind === 'res') b.add(rbox(cor, wallH, 0.08, 0.01, 1), S.pilaster ? trimM : accM, s * (len / 2 - cor / 2), base + shopH + wallH / 2, 0.03); }
    if (S.pilaster) for (let i = 1; i < n; i++) b.add(rbox(0.42, wallH, 0.12, 0.015, 1), wallM, -len / 2 + cor + i * cw, base + shopH + wallH / 2, 0.04);
    const balc = o.balconies && S.rail && (fn === 's' || fn === 'n'), entry = !o.shops && (fn === 's' || fn === 'n' || (fn === 'e' && w < 14)) ? (n >> 1) : -1;
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + cor + (i + 0.5) * cw, col = rng(), isBal = balc && (i % 3 !== 1 ? col < 0.72 : false), stair = !isBal && S.kind === 'res' && i === entry, acCol = rng() < S.ac;
      for (let f = 0; f < floors; f++) {
        const y = base + shopH + f * FH;
        if (stair && f === 0) { entrance(b, d, x, y, cw, FH, wallM, trimM, accM, frameM, rng); continue; }
        if (isBal && f > 0) { balcony(b, d, x, y, cw, FH, S, wallM, trimM, frameM, gl, rng); continue; }
        b.add(wallCell(cw, FH, S.ww, S.wh, S.sill, S.dep), wallM, x, y, 0);
        const yc = y + S.sill + S.wh / 2;
        b.add(pane(S.ww, S.wh), G0, x, yc, -S.dep + 0.02);
        d.add(win, frameM, x, yc, -S.dep + 0.05); d.add(sillGeo(S.ww), trimM, x, y + S.sill - 0.03, 0.03);
        if (S.lintel) d.add(lintelGeo(S.ww), trimM, x, y + S.sill + S.wh + 0.1, 0.03);
        if (S.shutters) for (const s of [-1, 1]) d.add(shutterGeo(S.wh), accM, x + s * (S.ww / 2 + 0.26), yc, 0.02);
        if (f < 3 && rng() < S.grille * (f ? 0.5 : 1)) d.add(grilleGeo(S.ww, S.wh), ALU(), x, yc, 0);
        else if (acCol && rng() < 0.75) { const ax = x + (cw - S.ww > 1.7 ? S.ww / 2 + 0.5 : 0), ay = cw - S.ww > 1.7 ? y + S.sill + 0.1 : y + S.sill - 0.72; d.add(acGeo(), ACM(), ax, ay, 0); d.add(acDark(), DK(), ax, ay, 0); }
      }
    }
    // 落水管
    if (S.kind === 'res') for (const s of [-1, 1]) { const px = s * (len / 2 - 0.16); d.add(G.cyl8, ALU(), px, base + shopH + wallH / 2, 0.13, 0, 0, 0, 0.1, wallH, 0.1); for (let f = 0; f < floors; f++) d.add(rbox(0.16, 0.04, 0.12, 0.01, 1), ALU(), px, base + shopH + f * FH + 1.2, 0.1); }
    if (o.shops) storefront(b, d, len, base, shopH, isFront, S, trimM, wallM, frameM, rng, world, { fx, fz, ry });
    b.pop(); d.pop();
  }
  // 腰线、檐口
  const band = [[0, 0], [0.07, 0.02], [0.09, 0.09], [0.07, 0.16], [0, 0.18]];
  if (S.kind === 'res') { for (let f = 1; f < floors; f += (S.cornice === 'classic' ? floors - 2 || 1 : 1)) b.add(rectSweep(band, w, dp), trimM, cx, base + shopH + f * FH - 0.12, cz); }
  else b.add(rectSweep(band, w, dp), trimM, cx, base + shopH + FH - 0.1, cz);
  const cor2 = { plain: [[0, 0], [0.14, 0.03], [0.16, 0.2], [0.05, 0.22]], step: [[0, 0], [0.12, 0.05], [0.12, 0.18], [0.26, 0.24], [0.28, 0.42], [0.05, 0.45]], classic: [[0, 0], [0.06, 0.05], [0.08, 0.22], [0.2, 0.3], [0.34, 0.36], [0.42, 0.5], [0.44, 0.62], [0.06, 0.66]] }[S.cornice];
  b.add(rectSweep(cor2, w, dp), trimM, cx, top - 0.2, cz);
  if (S.cornice === 'classic') { const br = mod('dentil', () => rbox(0.14, 0.2, 0.26, 0.015, 1)); for (const [, fx, fz, ry, len] of frames) { d.push(fx, 0, fz, 0, ry, 0); for (let x = -len / 2 + 0.3; x < len / 2; x += 0.6) d.add(br, trimM, x, top - 0.02, 0.13); d.pop(); } }
  roof(b, d, x0, z0, x1, z1, top, wallM, trimM, rng, S.kind);
  if (!o.noCollide) world.boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, h: top + 1 });
  return top;
}

const potGeo = () => mod('pot', () => lathe([[0.001, 0], [0.15, 0], [0.21, 0.36], [0.24, 0.36], [0.24, 0.42], [0.2, 0.42], [0.19, 0.38], [0.001, 0.36]], 20));
function entrance(b, d, x, y, cw, FH, wallM, trimM, accM, frameM, rng) {
  const W = 1.9, H = 2.5; b.add(wallCell(cw, FH, W, H, 0, 0.45), wallM, x, y, 0);
  b.add(pane(W, H), roomGlass(1, 3.6, FH, 6, H / 2), x, y + H / 2, -0.43);
  const door = mod('door', (q) => { for (const s of [-1, 1]) { q.add(G.box, null, s * 0.92, 1.25, 0, 0, 0, 0, 0.07, 2.5, 0.08); q.add(G.box, null, s * 0.045, 1.05, 0, 0, 0, 0, 0.07, 2.1, 0.06); q.add(G.box, null, s * 0.48, 0.12, 0, 0, 0, 0, 0.8, 0.24, 0.05); q.add(G.box, null, s * 0.48, 1.1, 0, 0, 0, 0, 0.8, 0.05, 0.05); q.between(G.cyl8, null, v(s * 0.13, 0.9, 0.07), v(s * 0.13, 1.35, 0.07), 0.03); } for (const yy of [2.12, 2.46]) q.add(G.box, null, 0, yy, 0, 0, 0, 0, 1.9, 0.08, 0.08); });
  d.add(door, mat(0x33413b, { r: 0.4, m: 0.4 }), x, y, -0.38);
  b.add(rbox(2.9, 0.16, 1.5, 0.03), trimM, x, y + 2.86, 0.72); d.add(rbox(2.94, 0.06, 1.54, 0.02), accM, x, y + 2.97, 0.72); for (const s of [-1, 1]) d.between(G.cyl8, IRON(), v(x + s * 1.2, y + 2.95, 1.35), v(x + s * 1.2, y + 3.4, 0.02), 0.03);
  b.add(rbox(2.6, 0.13, 1.2, 0.02), pmat('granite'), x, y + 0.065, 0.5); d.add(rbox(0.9, 0.025, 0.55, 0.01), mat(0x3a2f2a, { r: 1 }), x, y + 0.14, 0.45);
  d.add(rbox(0.16, 0.26, 0.05, 0.012), DK(), x + 1.18, y + 1.45, 0.03); d.add(rbox(0.12, 0.07, 0.01, 0.003), nightMat(0x9fd8ff, { day: 0.6, night: 1.2, emissive: 0x4aa8e0 }), x + 1.18, y + 1.52, 0.06); d.add(rbox(0.5, 0.05, 0.2, 0.02), nightMat(0xfff4dc, { day: 0.05, night: 5, emissive: 0xffd9a0 }), x, y + 2.76, 0.6);
  for (const s of [-1, 1]) { d.add(potGeo(), mat(0xa65b3c, { r: 0.8 }), x + s * 1.55, y, 0.42); d.add(G.sph8, pmat('hedge', { tile: 0.6 }), x + s * 1.55, y + 0.66, 0.42, 0, 0, 0, 0.55, 0.6, 0.55); }
}

function balcony(b, d, x, y, cw, FH, S, wallM, trimM, frameM, gl, rng) {
  const W = Math.min(3.1, cw - 0.3), D = 1.25, dw = 2.2, dh = 2.35;
  if (S.rail === 'enclosed') {
    // 封闭阳台：外挑玻璃盒
    b.add(wallCell(cw, FH, W - 0.1, FH - 0.4, 0.1, 0.02), wallM, x, y, 0);
    b.add(rbox(W, 0.16, D, 0.015, 1), trimM, x, y + 0.02, D / 2); b.add(rbox(W, 0.95, 0.09, 0.015, 1), wallM, x, y + 0.55, D - 0.05); for (const s of [-1, 1]) b.add(rbox(0.09, 0.95, D - 0.05, 0.015, 1), wallM, x + s * (W / 2 - 0.045), y + 0.55, D / 2); b.add(rbox(W + 0.02, 0.16, D + 0.01, 0.015, 1), trimM, x, y + 2.86, D / 2);
    b.add(pane(W - 0.1, 1.76), roomGlass(0, 3.2, FH, 4.4, 1.9), x, y + 1.9, D - 0.06); for (const s of [-1, 1]) b.add(pane(D - 0.12, 1.76), roomGlass(0, 3.2, FH, 3.2, 1.9), x + s * (W / 2 - 0.06), y + 1.9, D / 2, 0, s * PI / 2, 0);
    d.add(mod('enc' + W.toFixed(2), (q) => { for (let i = 0; i <= 4; i++) q.add(G.box, null, -W / 2 + 0.03 + i * (W - 0.06) / 4, 1.9, D - 0.04, 0, 0, 0, 0.055, 1.78, 0.07); for (const yy of [1.04, 2.3, 2.77]) { q.add(G.box, null, 0, yy, D - 0.04, 0, 0, 0, W, 0.05, 0.07); for (const s of [-1, 1]) q.add(G.box, null, s * (W / 2 - 0.04), yy, D / 2, 0, 0, 0, 0.07, 0.05, D); } for (const s of [-1, 1]) q.add(G.box, null, s * (W / 2 - 0.04), 1.9, D * 0.45, 0, 0, 0, 0.07, 1.78, 0.05); }), frameM, x, y, 0);
    if (rng() < 0.5) { d.add(acGeo(), ACM(), x + W * 0.18, y + 0.2, D - 0.02); d.add(acDark(), DK(), x + W * 0.18, y + 0.2, D - 0.02); }
    return;
  }
  b.add(wallCell(cw, FH, dw, dh, 0.1, S.dep), wallM, x, y, 0); b.add(pane(dw, dh), roomGlass(0, 3.6, FH, 4.6, 0.1 + dh / 2), x, y + 0.1 + dh / 2, -S.dep + 0.02); d.add(winFrame(dw, dh), frameM, x, y + 0.1 + dh / 2, -S.dep + 0.05);
  b.add(rbox(W + 0.1, 0.18, D + 0.05, 0.02, 1), trimM, x, y + 0.0, D / 2); d.add(rbox(W + 0.16, 0.05, D + 0.1, 0.015, 1), trimM, x, y + 0.07, D / 2);
  if (S.rail === 'iron') d.add(ironRail(W, D), IRON(), x, y + 0.08, 0); else { d.add(railPosts(W, D), ALU(), x, y + 0.08, 0); d.add(railGlass(W, D), GL(), x, y + 0.08, 0); }
  const k = rng();
  if (k < 0.42) { // 晾衣杆
    d.between(G.cyl8, ALU(), v(x - W / 2 + 0.1, y + 2.5, D - 0.25), v(x + W / 2 - 0.1, y + 2.5, D - 0.25), 0.03); const n = 2 + (rng() * 3 | 0);
    const m = clothes.m || (clothes.m = pmat('fabric', { world: false, side: THREE.DoubleSide, n: 0.3 })); for (let i = 0; i < n; i++) d.add(clothes((rng() * 6) | 0), m, x - W / 2 + 0.5 + i * (W - 0.8) / n, y + 2.48, D - 0.25, 0, (rng() - 0.5) * 0.2, 0, 1, 1, 1, CLOTH[(rng() * 8) | 0]);
  } else if (k < 0.75) { const n = 2 + (rng() * 3 | 0); for (let i = 0; i < n; i++) { const px = x - W / 2 + 0.35 + rng() * (W - 0.7), s = 0.7 + rng() * 0.5; d.add(potGeo(), mat([0xa65b3c, 0xd9d4c8, 0x4b5a63][i % 3], { r: 0.8 }), px, y + 0.1, D - 0.3, 0, 0, 0, 0.65 * s); d.add(G.sph8, pmat('hedge', { tile: 0.5 }), px, y + 0.1 + 0.42 * s, D - 0.3, 0, 0, 0, 0.4 * s, 0.5 * s, 0.4 * s); } }
  if (rng() < 0.4) { d.add(acGeo(), ACM(), x + W / 2 - 0.5, y + 0.12, 0.05); d.add(acDark(), DK(), x + W / 2 - 0.5, y + 0.12, 0.05); }
}

const awnMats = () => awnMats.m || (awnMats.m = Tex.awnings.map(t => new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.85 })));
function storefront(b, d, len, base, H, front, S, trimM, wallM, frameM, rng, world, F) {
  const n = Math.max(1, Math.floor(len / 5.6)), cw = len / n, dk = frameM === undefined ? DK() : mat(0x25292d, { r: 0.4, m: 0.4 });
  b.add(rbox(len + 0.1, 0.3, 0.3, 0.03, 1), trimM, 0, base + H - 0.12, 0.08);
  if (!front) { // 背街面：实墙 + 铁门 + 排风
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + (i + 0.5) * cw; b.add(wallCell(cw, H, 2.4, 1.0, 2.3, 0.16), wallM, x, base, 0); b.add(pane(2.4, 1.0), roomGlass(1, 4, H, 5, 2.8), x, base + 2.8, -0.14); d.add(winFrame(2.4, 1.0), dk, x, base + 2.8, -0.1);
      if (i % 2 === 0) { d.add(rbox(1.0, 2.1, 0.07, 0.015), mat(0x5d6a70, { r: 0.5, m: 0.3 }), x - 0.4, base + 1.05, 0.02); d.add(G.box, ALU(), x - 0.05, base + 1.05, 0.07, 0, 0, 0, 0.03, 0.14, 0.05); d.add(rbox(1.3, 0.06, 0.6, 0.01), dk, x - 0.4, base + 2.2, 0.28); } else { d.add(acGeo(), ACM(), x, base + 0.4, 0, 0, 0, 0, 1.15); d.add(acDark(), DK(), x, base + 0.4, 0, 0, 0, 0, 1.15); }
    } return;
  }
  const gm = roomGlass(2, cw.toFixed(1) * 1, H, 5.5, 1.75, 0x1a2226, 0.05), W = cw - 0.55, ph = 2.75;
  for (let i = 0; i <= n; i++) { const pw = i === 0 || i === n ? 0.35 : 0.55, px = -len / 2 + i * cw + (i === 0 ? pw / 2 : i === n ? -pw / 2 : 0); b.add(rbox(pw, H - 0.1, 0.34, 0.02, 1), trimM, px, base + (H - 0.1) / 2, -0.03); b.add(rbox(pw + 0.08, 0.3, 0.42, 0.02, 1), pmat('granite'), px, base + 0.15, -0.03); }
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + (i + 0.5) * cw, style = (rng() * 4) | 0, [bg, fg] = SIGNC[(rng() * SIGNC.length) | 0], [name, en] = SHOPS[(rng() * SHOPS.length) | 0], doorL = rng() < 0.5 ? -1 : 1, dx = x + doorL * W * 0.28;
    b.add(G.box, pmat('granite'), x, base + 0.03, -0.12, 0, 0, 0, W, 0.06, 0.6); b.add(G.box, wallM, x, base + 3.55, -0.1, 0, 0, 0, W + 0.1, 1.4, 0.2);
    // 橱窗：整幅玻璃 + 窗下墙 + 双开玻璃门
    b.add(pane(+W.toFixed(2), 2.75), gm, x, base + 0.38 + ph / 2, -0.28); const sx = x - doorL * W * 0.17, sw = W * 0.64; b.add(G.box, pmat(style % 2 ? 'wood' : 'granite', style % 2 ? { color: 0x9c6b46 } : {}), sx, base + 0.22, -0.2, 0, 0, 0, sw, 0.42, 0.16);
    d.add(mod('sf' + W.toFixed(2) + doorL, (q) => {
      const X = (a) => a - 0, B = (xx, yy, ww, hh, z = 0, dd = 0.08) => q.add(G.box, null, X(xx), yy, z, 0, 0, 0, ww, hh, dd), s0 = -doorL * W * 0.17, dd0 = doorL * W * 0.28 + doorL * W * 0.04;
      B(0, 3.1, W, 0.1); B(0, 2.42, W, 0.06); for (const s of [-1, 1]) B(s * (W / 2 - 0.04), 1.6, 0.08, 3.1); for (let k = 1; k < 3; k++) B(s0 - W * 0.32 + k * W * 0.64 / 3, 1.75, 0.05, 2.7); B(s0 + doorL * W * 0.32, 1.6, 0.08, 3.1); B(s0, 0.45, W * 0.64, 0.05);
      for (const s of [-1, 1]) { const c = doorL * (W * 0.15 + W * 0.34 / 2) + s * W * 0.083; B(c, 0.14, W * 0.15, 0.2, 0, 0.05); B(c, 2.36, W * 0.15, 0.08, 0, 0.05); B(c - s * W * 0.075, 1.2, 0.045, 2.35, 0, 0.05); B(c + s * W * 0.075, 1.2, 0.045, 2.35, 0, 0.05); q.between(G.cyl8, null, v(c - s * W * 0.052, 0.95, 0.07), v(c - s * W * 0.052, 1.5, 0.07), 0.028); }
    }), dk, x, base, -0.24);
    // 招牌灯箱
    const sw2 = W + 0.2, sy = base + 3.62; b.add(rbox(sw2, 0.86, 0.26, 0.03), mat(new THREE.Color(bg).getHex(), { r: 0.4 }), x, sy, 0.13); b.add(G.plane, nightMat(0xffffff, { map: shopSign(name, en, bg, fg), day: 0.08, night: 0.95 }), x, sy, 0.265, 0, 0, 0, sw2 - 0.06, 0.8, 1);
    if (style === 1 || style === 3) for (let k = 0; k < 3; k++) { const lx = x + (k - 1) * sw2 * 0.32; d.add(tube([v(lx, sy + 0.42, 0.1), v(lx, sy + 0.62, 0.3), v(lx, sy + 0.56, 0.58)], 0.012, { radial: 6 }), dk); d.add(mod('goose', () => lathe([[0.02, 0.08], [0.05, 0.06], [0.1, -0.03]], 14)), mat(0x25292d, { r: 0.4, side: THREE.DoubleSide }), lx, sy + 0.52, 0.6, -0.5, 0, 0); d.add(G.sph8, nightMat(0xfff2d8, { day: 0.2, night: 6, emissive: 0xffd9a0 }), lx, sy + 0.5, 0.61, 0, 0, 0, 0.07); }
    if (style !== 3 && style !== 0) { // 曲面遮阳篷 + 荷叶边
      const aw = W + 0.1; d.add(mod('awn' + aw.toFixed(2), () => surface((s, t) => t < 0.86 ? [(s - 0.5) * aw, 0.62 - Math.pow(t / 0.86, 1.6) * 0.62, 0.05 + (t / 0.86) * 1.25] : [(s - 0.5) * aw, -(t - 0.86) / 0.14 * (0.17 + 0.05 * Math.abs(Math.sin(s * PI * 14))), 1.3], 56, 12, { eps: 0.004, flip: true, uv: (s, t) => [s * Math.round(aw / 2.6), 1 - t] })), awnMats()[(rng() * 5) | 0], x, base + 2.52, 0.1);
      for (const s of [-1, 1]) d.between(G.cyl8, dk, v(x + s * aw / 2 * 0.97, base + 2.52, 1.38), v(x + s * aw / 2 * 0.97, base + 2.5, 0.12), 0.025);
    } else if (style === 0) b.add(rbox(W + 0.3, 0.07, 1.0, 0.015), dk, x, base + 3.15, 0.55);
    // 门前陈设（进深 1m 内，不占用车辆空间）
    const pk = rng(); d.add(rbox(1.1, 0.02, 0.5, 0.006), mat(0x37302c, { r: 1 }), dx + doorL * 0.2, base + 0.012, 0.35);
    if (pk < 0.35) { for (const s of [-1, 1]) { d.add(rbox(0.34, 0.5, 0.34, 0.03), mat(0x3d434a, { r: 0.6 }), sx + s * sw * 0.36, base + 0.25, 0.38); d.add(G.sph, pmat('hedge', { tile: 0.7 }), sx + s * sw * 0.36, base + 0.76, 0.38, 0, 0, 0, 0.56); } }
    else if (pk < 0.6) { d.add(mod('aboard', (q) => { for (const s of [-1, 1]) q.add(rbox(0.56, 0.95, 0.03, 0.01), null, 0, 0.47, s * 0.16, s * 0.3, 0, 0); }), mat(0x7a4b2a, { r: 0.7 }), sx, base, 0.62); d.add(G.plane, mat(0xffffff, { map: chalk(name), r: 0.9 }), sx, base + 0.48, 0.8, -0.3, 0, 0, 0.48, 0.8, 1); }
    else if (pk < 0.8 && (name === '水果店' || name === '鲜花店' || name === '超市' || true)) { d.add(rbox(sw * 0.8, 0.5, 0.5, 0.02), pmat('wood', { world: false }), sx, base + 0.25, 0.36); for (let k = 0; k < 4; k++) { const c = [0xd8412f, 0xf0a52a, 0x7db63c, 0xe8d24a][(k + i) % 4], bx = sx + (k - 1.5) * sw * 0.19; d.add(rbox(sw * 0.17, 0.12, 0.42, 0.015), mat(0xb98a55, { r: 0.8 }), bx, base + 0.57, 0.38, 0.25, 0, 0); d.add(mod('fruit', (q) => { const fg = new THREE.IcosahedronGeometry(0.5, 1); for (let j = 0; j < 20; j++) q.add(fg, null, ((j % 5) - 2) * 0.095 + (j % 2) * 0.02, 0.05 + (j % 3) * 0.02, ((j / 5 | 0) - 1.5) * 0.095, 0, 0, 0, 0.1); }), mat(c, { r: 0.45 }), bx, base + 0.6, 0.38, 0.25, 0, 0, sw * 0.32); } }
  }
}
const signC = new Map();
function shopSign(name, en, bg, fg) {
  const k = name + bg + fg; if (signC.has(k)) return signC.get(k);
  const c = document.createElement('canvas'); c.width = 1024; c.height = 160; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 160); gr.addColorStop(0, bg); gr.addColorStop(1, bg); g.fillStyle = gr; g.fillRect(0, 0, 1024, 160); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, 0, 1024, 70); g.strokeStyle = fg; g.globalAlpha = 0.35; g.lineWidth = 4; g.strokeRect(10, 10, 1004, 140); g.globalAlpha = 1;
  g.fillStyle = fg; g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = '900 96px "Microsoft YaHei","PingFang SC",sans-serif'; const tw = g.measureText(name).width; g.font = '600 34px Arial'; const ew = g.measureText(en).width, tot = tw + ew + 50, x0 = 512 - tot / 2; g.font = '900 96px "Microsoft YaHei","PingFang SC",sans-serif'; g.fillText(name, x0 + tw / 2, 84); g.font = '600 34px Arial'; g.globalAlpha = 0.85; g.fillText(en, x0 + tw + 50 + ew / 2, 100); g.fillRect(x0 + tw + 24, 46, 3, 74);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; signC.set(k, t); return t;
}
function chalk(name) {
  const k = 'chalk' + name; if (signC.has(k)) return signC.get(k);
  const c = document.createElement('canvas'); c.width = 192; c.height = 320; const g = c.getContext('2d'); g.fillStyle = '#23302b'; g.fillRect(0, 0, 192, 320); g.strokeStyle = '#8a6a44'; g.lineWidth = 10; g.strokeRect(0, 0, 192, 320); g.textAlign = 'center'; g.fillStyle = '#ffe9b0'; g.font = 'bold 36px "KaiTi","Microsoft YaHei"'; g.fillText('今日特惠', 96, 62); g.fillStyle = '#fff'; g.font = '30px "KaiTi","Microsoft YaHei"'; g.fillText(name, 96, 112); g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(34, 156 + i * 30); g.lineTo(110 + (i * 37) % 40, 156 + i * 30); g.stroke(); g.fillStyle = ['#ff9d8a', '#9fe0b0', '#ffe07a', '#a8d4ff'][i]; g.font = '20px Arial'; g.fillText('¥' + (6 + i * 3), 154, 162 + i * 30); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; signC.set(k, t); return t;
}

// ---------------- 屋顶 ----------------
function roof(b, d, x0, z0, x1, z1, y, wallM, trimM, rng, kind) {
  const w = x1 - x0, dp = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ph = 0.95;
  b.add(groundPlane(x0, z0, x1, z1, 3), pmat('roof'), 0, y + 0.04, 0);
  b.add(rectSweep([[0, 0], [0, ph]], w, dp), wallM, cx, y, cz); b.add(rectSweep([[0.06, ph], [0.08, ph + 0.02], [0.08, ph + 0.1], [0.05, ph + 0.12], [-0.3, ph + 0.12], [-0.32, ph + 0.08], [-0.26, ph]], w, dp), trimM, cx, y, cz);
  const inn = mod(`ri${w.toFixed(1)}|${dp.toFixed(1)}`, () => { const g = rectSweep([[-0.26, 0], [-0.26, ph]], w, dp); const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), n.getY(i), -n.getZ(i)); return g; }); b.add(inn, pmat('concrete'), cx, y, cz);
  rooftop(b, d, x0 + 1.4, z0 + 1.4, x1 - 1.4, z1 - 1.4, y + 0.04, rng, kind, wallM, trimM);
}
export function rooftop(b, d, x0, z0, x1, z1, y, rng, kind, wallM, trimM) {
  const W = x1 - x0, D = z1 - z0, steel = pmat('steel', { world: false }), dk = DK(), used = [];
  const place = (r) => { for (let k = 0; k < 24; k++) { const x = x0 + r + rng() * Math.max(0.01, W - 2 * r), z = z0 + r + rng() * Math.max(0.01, D - 2 * r); if (used.every(u => Math.hypot(u.x - x, u.z - z) > u.r + r)) { used.push({ x, z, r }); return { x, z }; } } return null; };
  let p = place(2.2);
  if (p) { // 楼梯间
    b.add(rbox(3.2, 2.7, 3.2, 0.02, 1), wallM, p.x, y + 1.35, p.z); b.add(rbox(3.6, 0.16, 3.6, 0.03, 1), trimM, p.x, y + 2.76, p.z); d.add(rbox(0.95, 2.05, 0.08, 0.015), mat(0x6b7a80, { r: 0.5, m: 0.4 }), p.x, y + 1.05, p.z + 1.61); d.add(rbox(0.3, 0.12, 0.14, 0.03), nightMat(0xfff4dc, { day: 0.05, night: 4, emissive: 0xffd9a0 }), p.x, y + 2.3, p.z + 1.66); d.add(rbox(1.4, 0.06, 0.8, 0.02), trimM, p.x, y + 2.2, p.z + 1.95);
    for (const s of [-1, 1]) d.add(G.cyl8, dk, p.x + s * 0.2 + 1.2, y + 1.6, p.z - 1.68, 0, 0, 0, 0.03, 3.0, 0.03); for (let i = 0; i < 8; i++) d.add(G.cyl8, dk, p.x + 1.2, y + 0.3 + i * 0.35, p.z - 1.68, 0, 0, PI / 2, 0.025, 0.4, 0.025);
  }
  const cond = mod('chiller', (q) => { q.add(rbox(1.5, 1.05, 1.1, 0.03), null, 0, 0.68, 0); for (const s of [-1, 1]) for (const k of [-1, 1]) q.add(G.box, null, s * 0.6, 0.08, k * 0.4, 0, 0, 0, 0.1, 0.16, 0.1); for (const s of [-0.36, 0.36]) { q.add(lathe([[0.33, 0], [0.33, 0.09], [0.3, 0.1], [0.29, 0.02]], 24), null, s, 1.2, 0); for (let i = 0; i < 4; i++) q.add(G.box, null, s, 1.29, 0, 0, i * PI / 4, 0, 0.62, 0.01, 0.012); } });
  const condD = mod('chillerd', (q) => { for (const s of [-0.36, 0.36]) { q.add(G.cyl, null, s, 1.215, 0, 0, 0, 0, 0.6, 0.01, 0.6); for (let i = 0; i < 5; i++) q.add(rbox(0.09, 0.012, 0.28, 0.004, 1), null, s + Math.sin(i * 1.257) * 0.15, 1.245, Math.cos(i * 1.257) * 0.15, 0.3, i * 1.257, 0); } for (let i = 0; i < 9; i++) for (const s of [-1, 1]) q.add(G.box, null, 0, 0.32 + i * 0.09, s * 0.553, 0, 0, 0, 1.3, 0.03, 0.006); });
  const nc = 2 + (rng() * 3 | 0); for (let i = 0; i < nc; i++) { p = place(1.1); if (!p) break; const r = (rng() * 2 | 0) * PI / 2; b.add(cond, ACM(), p.x, y, p.z, 0, r, 0); d.add(condD, dk, p.x, y, p.z, 0, r, 0); }
  if (rng() < 0.75) { p = place(1.6); if (p) { // 不锈钢水箱
    b.add(mod('wtank', () => { const q = [[0.001, 0]]; q.push([1.05, 0]); for (let i = 0; i < 7; i++) q.push([1.05, 0.15 + i * 0.26], [1.09, 0.2 + i * 0.26], [1.05, 0.25 + i * 0.26]); q.push([1.05, 1.95], [0.6, 2.2], [0.3, 2.26], [0.3, 2.36], [0.001, 2.38]); return lathe(q, 36); }), steel, p.x, y + 0.75, p.z); for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.78; b.add(G.box, dk, p.x + Math.cos(a) * 0.9, y + 0.37, p.z + Math.sin(a) * 0.9, 0, -a, 0, 0.12, 0.75, 0.12); } b.add(G.box, dk, p.x, y + 0.72, p.z, 0, 0.78, 0, 1.9, 0.08, 0.12); b.add(G.box, dk, p.x, y + 0.72, p.z, 0, -0.78, 0, 1.9, 0.08, 0.12); d.add(tube([v(p.x + 1.05, y + 1.0, p.z), v(p.x + 1.4, y + 0.9, p.z), v(p.x + 1.4, y + 0.1, p.z), v(p.x + 2.4, y + 0.1, p.z)], 0.05, { radial: 8 }), steel); } }
  if (kind === 'res') { // 太阳能热水器阵列
    const sh = mod('solar', (q) => { for (let i = 0; i < 14; i++) q.between(G.cyl8, null, v(-0.8 + i * 0.123, 0.18, 0.75), v(-0.8 + i * 0.123, 1.35, -0.42), 0.055); }), st = mod('solart', (q) => { q.add(G.cyl, null, 0, 1.5, -0.5, 0, 0, PI / 2, 0.42, 1.95, 0.42); for (const s of [-1, 1]) { q.between(G.box, null, v(s * 0.86, 0.1, 0.8), v(s * 0.86, 1.4, -0.45), 0.04); q.between(G.box, null, v(s * 0.86, 0.0, -0.6), v(s * 0.86, 1.4, -0.5), 0.04); q.add(G.box, null, s * 0.86, 0.03, 0.1, 0, 0, 0, 0.05, 0.05, 1.5); } q.add(G.box, null, 0, 0.12, 0.78, 0, 0, 0, 1.8, 0.07, 0.07); });
    const n = 3 + (rng() * 5 | 0); for (let i = 0; i < n; i++) { p = place(1.15); if (!p) break; d.add(sh, mat(0x141a2e, { r: 0.08, m: 0.4 }), p.x, y, p.z); b.add(st, steel, p.x, y, p.z); }
  } else { p = place(1.8); if (p) { // 风管
    b.add(rbox(0.7, 0.6, 3.4, 0.03), steel, p.x, y + 0.7, p.z); b.add(rbox(1.6, 0.6, 0.7, 0.03), steel, p.x + 0.6, y + 0.7, p.z - 1.5); b.add(rbox(0.7, 1.5, 0.7, 0.04), steel, p.x + 1.3, y + 1.0, p.z - 1.5); for (const k of [-1.3, 0, 1.3]) b.add(G.box, dk, p.x, y + 0.2, p.z + k, 0, 0, 0, 0.8, 0.4, 0.08); } }
  const vents = 2 + (rng() * 3 | 0), tb = mod('turb', (q) => { q.add(G.cyl, null, 0, 0.25, 0, 0, 0, 0, 0.26, 0.5, 0.26); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; q.add(surface((s, t) => { const f = t * PI, r = 0.06 + 0.17 * Math.sin(f), aa = a + f * 0.35 + (s - 0.5) * 0.25; return [Math.cos(aa) * r, 0.72 - Math.cos(f) * 0.2, Math.sin(aa) * r]; }, 1, 6, { flip: true }), null); } }), tbM = mat(0xc9ced2, { r: 0.3, m: 0.9, side: THREE.DoubleSide });
  for (let i = 0; i < vents; i++) { p = place(0.5); if (p) d.add(tb, tbM, p.x, y, p.z); }
  if (rng() < 0.6) { p = place(0.7); if (p) { d.add(G.cyl8, dk, p.x, y + 0.6, p.z, 0, 0, 0, 0.07, 1.2, 0.07); d.add(surface((s, t) => { const a = s * 6.283, r = t * 0.55; return [Math.cos(a) * r, Math.sin(a) * r, r * r * 0.55]; }, 24, 6), mat(0xe8e8e4, { r: 0.5, side: THREE.DoubleSide }), p.x, y + 1.3, p.z, -0.7, rng() * 6, 0); } }
  if (rng() < 0.6) { p = place(0.4); if (p) { d.add(G.cyl8, steel, p.x, y + 2.4, p.z, 0, 0, 0, 0.06, 4.8, 0.06); for (let i = 0; i < 4; i++) d.add(G.box, steel, p.x, y + 3.4 + i * 0.4, p.z, 0, 0.6, 0, 1.2 - i * 0.2, 0.025, 0.025); } }
}

// ---------------- 幕墙写字楼 ----------------
function officeTower(world, b, d, o, frames, FH) {
  const { x0, z0, x1, z1, floors, style: S, rng } = o, base = o.base ?? 0.15, w = x1 - x0, dp = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, H = floors * FH, top = base + H;
  const finM = mat(S.fin, { r: 0.32, m: 0.75 }), spM = mat(S.spandrel, { r: 0.18, m: 0.45, env: 1.2 }), gh = FH - 0.85, glass = roomGlass(1, 4.9, FH, 7, 0.85 + gh / 2, S.glass, S.metal);
  b.add(G.box, mat(0x15191c, { r: 1 }), cx, base + H / 2, cz, 0, 0, 0, w - 0.5, H, dp - 0.5);
  for (const [, fx, fz, ry, len] of frames) {
    const n = Math.round((len - 0.6) / S.pane), pw = (len - 0.6) / n; b.push(fx, 0, fz, 0, ry, 0); d.push(fx, 0, fz, 0, ry, 0);
    b.add(G.box, spM, 0, base + H / 2, -0.17, 0, 0, 0, len - 0.3, H, 0.1);
    const pg = pane(+(pw - 0.07).toFixed(2), +gh.toFixed(2));
    for (let f = 0; f < floors; f++) { const y = base + f * FH; for (let i = 0; i < n; i++) b.add(pg, glass, -len / 2 + 0.3 + (i + 0.5) * pw, y + 0.85 + gh / 2, -0.06); b.add(G.box, finM, 0, y + 0.82, -0.05, 0, 0, 0, len - 0.4, 0.07, 0.14); b.add(G.box, finM, 0, y + FH - 0.02, -0.05, 0, 0, 0, len - 0.4, 0.07, 0.14); if (S.mode === 'bands') { b.add(rbox(len + 0.3, 0.1, 0.62, 0.02, 1), finM, 0, y + FH - 0.28, 0.2); d.add(G.box, finM, 0, y + FH - 0.55, 0.42, 0, 0, 0, len + 0.25, 0.05, 0.1); } }
    for (let i = 0; i <= n; i++) { const x = -len / 2 + 0.3 + i * pw, big = S.mode === 'fins' ? true : S.mode === 'grid' ? i % 3 === 0 : false; b.add(G.box, finM, x, base + H / 2, big ? 0.1 : -0.04, 0, 0, 0, big ? 0.09 : 0.06, H, big ? 0.42 : 0.13); }
    for (const s of [-1, 1]) b.add(rbox(0.42, H + 0.4, 0.42, 0.04, 2), finM, s * (len / 2 - 0.12), base + H / 2 + 0.2, -0.12);
    // 顶部格栅冠
    for (let x = -len / 2 + 0.3; x <= len / 2 - 0.25; x += 0.55) b.add(G.box, finM, x, top + 1.3, -0.1, 0, 0, 0, 0.08, 2.6, 0.26); for (const y of [0.1, 1.3, 2.55]) b.add(G.box, finM, 0, top + y, -0.15, 0, 0, 0, len - 0.2, 0.12, 0.14);
    b.pop(); d.pop();
  }
  b.add(groundPlane(x0 + 0.3, z0 + 0.3, x1 - 0.3, z1 - 0.3, 3), pmat('roof'), 0, top + 0.05, 0);
  b.add(rbox(w * 0.42, 3.6, dp * 0.42, 0.05, 1), pmat('corrug', { color: 0x9aa4ab }), cx, top + 1.85, cz); b.add(rbox(w * 0.44, 0.2, dp * 0.44, 0.03, 1), finM, cx, top + 3.7, cz);
  rooftop(b, d, x0 + 1.6, z0 + 1.6, x1 - 1.6, cz - dp * 0.24, top + 0.05, rng, 'off', spM, finM);
  b.add(lathe([[0.22, 0], [0.18, 3], [0.1, 3.1], [0.07, 6], [0.03, 6.1], [0.02, 9], [0.001, 9]], 12), finM, cx + w * 0.12, top + 3.7, cz); world.aviation.push(v(cx + w * 0.12, top + 12.8, cz), v(cx + w * 0.12, top + 7.2, cz));
  if (o.sign) { const t = signTexture(o.sign, 'rgba(0,0,0,0)', '#ffffff', 1024, 200, '900 150px'); for (const [, fx, fz, ry, len] of frames.slice(0, 2)) { b.push(fx, 0, fz, 0, ry, 0); b.add(G.plane, nightMat(0xffffff, { map: t, day: 0.35, night: 2.2, t: true }), 0, top + 1.35, 0.12, 0, 0, 0, len * 0.62, len * 0.62 * 0.195, 1); b.pop(); } }
  if (!o.noCollide) world.boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, h: top + 1 });
  return top;
}
