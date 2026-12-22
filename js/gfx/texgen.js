// GPU 程序化 PBR 材质：每种表面一段 GLSL，一次绘制同时输出 反照率 / 法线 / ORM（AO·粗糙度·金属度）
import * as THREE from 'three';

const LIB = `
precision highp float; precision highp int;
in vec2 vUv;
layout(location = 0) out vec4 oA; layout(location = 1) out vec4 oN; layout(location = 2) out vec4 oR;
uniform float uTex, uAmp;
struct S { vec3 a; float h; float r; float m; float o; };
float h1( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
vec2 h2( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.xx + q.yz ) * q.zy ); }
float vn( vec2 p, vec2 P ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( h1( mod( i, P ) ), h1( mod( i + vec2( 1, 0 ), P ) ), f.x ), mix( h1( mod( i + vec2( 0, 1 ), P ) ), h1( mod( i + vec2( 1, 1 ), P ) ), f.x ), f.y ); }
float fbm( vec2 uv, vec2 P, int n ) { float s = 0.0, a = 0.5; for ( int i = 0; i < 8; i ++ ) { if ( i >= n ) break; s += a * vn( uv * P + float( i ) * 0.37, P ); P *= 2.0; a *= 0.5; } return s; }
vec3 vor( vec2 uv, vec2 P ) { vec2 p = uv * P, i = floor( p ), f = fract( p ); float d1 = 9.0, d2 = 9.0, id = 0.0;
  for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) { vec2 g = vec2( x, y ); vec2 c = mod( i + g, P ); vec2 o = h2( c + 3.7 ); float d = length( g + o - f );
    if ( d < d1 ) { d2 = d1; d1 = d; id = h1( c + 11.3 ); } else if ( d < d2 ) d2 = d; } return vec3( d1, d2 - d1, id ); }
float box( vec2 p, vec2 b, float r ) { vec2 q = abs( p ) - b + r; return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - r; }
float ss( float a, float b, float x ) { return smoothstep( a, b, x ); }
vec3 C( float r, float g, float b ) { return pow( vec3( r, g, b ) / 255.0, vec3( 2.2 ) ); }
`;
const MAIN = `
void main(){
  S s = surf( vUv ); float e = 1.0 / uTex;
  float hx = surf( fract( vUv + vec2( e, 0.0 ) ) ).h - surf( fract( vUv - vec2( e, 0.0 ) + 1.0 ) ).h;
  float hy = surf( fract( vUv + vec2( 0.0, e ) ) ).h - surf( fract( vUv - vec2( 0.0, e ) + 1.0 ) ).h;
  vec3 n = normalize( vec3( - hx * uAmp * uTex * 0.5, - hy * uAmp * uTex * 0.5, 1.0 ) );
  oA = vec4( clamp( s.a, 0.0, 1.0 ), 1.0 ); oN = vec4( n * 0.5 + 0.5, 1.0 ); oR = vec4( clamp( s.o, 0.0, 1.0 ), clamp( s.r, 0.02, 1.0 ), clamp( s.m, 0.0, 1.0 ), 1.0 );
}`;

// amp：高度差相对贴图边长的比例；tile：默认世界尺寸（米）
const SURF = {
  asphalt: { size: 1024, amp: 0.0036, tile: 4, src: `
    S surf( vec2 u ) { vec3 v = vor( u, vec2( 150 ) ); vec3 v2 = vor( u + 0.31, vec2( 90 ) );
      float st = 1.0 - ss( 0.0, 0.62, v.x ), st2 = 1.0 - ss( 0.0, 0.5, v2.x );
      float big = fbm( u, vec2( 4 ), 5 ), md = fbm( u + 0.5, vec2( 16 ), 4 );
      vec2 w = u + ( vec2( fbm( u, vec2( 6 ), 4 ), fbm( u + 0.4, vec2( 6 ), 4 ) ) - 0.5 ) * 0.11;
      vec3 cr = vor( w, vec2( 2 ) ); float ck = ( 1.0 - ss( 0.002, 0.009, cr.y ) ) * ss( 0.52, 0.66, fbm( u + 0.2, vec2( 3 ), 4 ) ) * 0.8;
      vec3 c = mix( C( 82.0, 81.0, 80.0 ), C( 126.0, 124.0, 121.0 ), st * v.z ); c = mix( c, C( 128.0, 126.0, 121.0 ), st2 * step( 0.86, v2.z ) * 0.8 );
      c *= 0.75 + big * 0.5; c = mix( c, C( 30.0, 30.0, 32.0 ), ck * 0.85 ); c *= 0.9 + 0.2 * md;
      return S( c, st * 0.55 * ( 0.4 + v.z ) + st2 * 0.2 + big * 0.3 - ck * 1.6, 0.93 - st * 0.1 - 0.12 * ss( 0.55, 0.7, big ), 0.0, 1.0 - ck * 0.7 - ( 1.0 - st ) * 0.18 ); }` },
  paver: { size: 1024, amp: 0.006, tile: 2.4, src: `
    S surf( vec2 u ) { vec2 g = u * vec2( 6.0, 12.0 ); float row = floor( g.y ); g.x += mod( row, 2.0 ) * 0.5; vec2 id = vec2( mod( floor( g.x ), 6.0 ), row ); vec2 f = fract( g ) - 0.5;
      float d = box( f * vec2( 0.4, 0.2 ), vec2( 0.194, 0.094 ), 0.008 ); float in1 = 1.0 - ss( - 0.007, 0.0, d );
      float r = h1( id + 2.0 ), n = fbm( u, vec2( 60 ), 4 ), sp = vn( u * 400.0, vec2( 400 ) ), big = fbm( u, vec2( 3 ), 4 );
      vec3 c = mix( C( 176.0, 170.0, 160.0 ), C( 206.0, 200.0, 188.0 ), r ); c = mix( c, C( 186.0, 160.0, 146.0 ), step( 0.87, r ) * 0.75 ); c = mix( c, C( 142.0, 141.0, 140.0 ), step( r, 0.12 ) * 0.7 );
      c *= 0.84 + n * 0.22 + sp * 0.12; c *= 0.86 + big * 0.28; c = mix( C( 96.0, 90.0, 80.0 ), c, in1 );
      return S( c, in1 * ( 0.8 + ( r - 0.5 ) * 0.22 ) + n * 0.16 + sp * 0.05, mix( 0.98, 0.76 + n * 0.15, in1 ), 0.0, 0.55 + 0.45 * ss( - 0.02, - 0.004, - d - 0.004 ) * in1 + 0.2 * in1 ); }` },
  granite: { size: 1024, amp: 0.0025, tile: 3.6, src: `
    S surf( vec2 u ) { vec2 g = u * vec2( 6.0, 6.0 ); vec2 id = floor( g ); vec2 f = fract( g ) - 0.5; float d = box( f, vec2( 0.492 ), 0.01 ); float in1 = 1.0 - ss( - 0.012, 0.0, d );
      float r = h1( id + 5.0 ); vec3 v = vor( u, vec2( 170 ) ); float n = fbm( u, vec2( 40 ), 4 );
      vec3 c = mix( C( 158.0, 152.0, 146.0 ), C( 184.0, 178.0, 170.0 ), r ); c = mix( c, C( 92.0, 88.0, 88.0 ), step( 0.72, v.z ) * 0.5 ); c = mix( c, C( 222.0, 214.0, 206.0 ), step( v.z, 0.2 ) * 0.5 ); c *= 0.9 + n * 0.2;
      c = mix( C( 84.0, 80.0, 74.0 ), c, in1 ); return S( c, in1 + v.x * 0.1, mix( 0.95, 0.5 + n * 0.25, in1 ), 0.0, 0.6 + 0.4 * in1 ); }` },
  brick: { size: 1024, amp: 0.008, tile: 1.92, src: `
    S surf( vec2 u ) { vec2 g = u * vec2( 8.0, 24.0 ); float row = floor( g.y ); g.x += mod( row, 2.0 ) * 0.5; vec2 id = vec2( mod( floor( g.x ), 8.0 ), row ); vec2 f = fract( g ) - 0.5;
      vec2 w = ( vec2( fbm( u, vec2( 50 ), 2 ), fbm( u + 0.3, vec2( 50 ), 2 ) ) - 0.5 ) * 0.006;
      float d = box( f * vec2( 0.24, 0.08 ) + w, vec2( 0.1145, 0.0345 ), 0.004 ); float in1 = 1.0 - ss( - 0.004, 0.0015, d );
      float r = h1( id + 1.0 ), r2 = h1( id + 9.0 ), n = fbm( u, vec2( 80 ), 4 ), big = fbm( u, vec2( 3 ), 4 );
      vec3 c = mix( vec3( 0.62 ), vec3( 1.0 ), r ); c *= mix( vec3( 1.0, 0.94, 0.9 ), vec3( 1.0, 1.05, 1.08 ), r2 ); c = mix( c, vec3( 0.42, 0.38, 0.4 ), step( 0.92, r2 ) * 0.7 ); c *= 0.75 + n * 0.45; c *= 0.86 + big * 0.28;
      vec3 mo = vec3( 1.12, 1.35, 1.45 ) * ( 0.62 + n * 0.3 );
      return S( mix( mo, c, in1 ) * 0.72, in1 * ( 0.85 + r * 0.2 ) + n * 0.25, mix( 0.98, 0.82 + n * 0.12, in1 ), 0.0, mix( 0.55, 1.0, in1 ) ); }` },
  stucco: { size: 1024, amp: 0.0022, tile: 3, src: `
    S surf( vec2 u ) { float n = fbm( u, vec2( 90 ), 4 ), b = fbm( u, vec2( 5 ), 5 ); float st = fbm( u * vec2( 1.0, 1.0 ) + vec2( 0.0 ), vec2( 26.0, 2.0 ), 4 );
      vec3 v = vor( u, vec2( 120 ) ); vec3 c = vec3( 0.84 ) * ( 0.88 + n * 0.12 + b * 0.12 ); c *= 1.0 - 0.13 * ss( 0.5, 0.75, st );
      return S( c, n * 0.6 + ( 1.0 - v.x ) * 0.5 + b * 0.5, 0.9 + n * 0.08, 0.0, 1.0 ); }` },
  ctile: { size: 1024, amp: 0.003, tile: 1.8, src: `
    S surf( vec2 u ) { vec2 g = u * vec2( 18.0, 36.0 ); float row = floor( g.y ); vec2 id = vec2( floor( g.x ), row ); vec2 f = fract( g ) - 0.5; float d = box( f * vec2( 0.1, 0.05 ), vec2( 0.0475, 0.0225 ), 0.003 ); float in1 = 1.0 - ss( - 0.002, 0.0, d );
      float r = h1( id + 4.0 ), b = fbm( u, vec2( 3 ), 5 ), st = fbm( u, vec2( 20.0, 2.0 ), 3 ); vec3 c = vec3( 0.8 + r * 0.14 ) * ( 0.9 + b * 0.14 ); c = mix( c * vec3( 0.55, 0.53, 0.5 ), c, in1 ); c *= 1.0 - 0.1 * ss( 0.5, 0.75, st );
      return S( c, in1 + ( r - 0.5 ) * 0.12, mix( 0.95, 0.3 + r * 0.14 + b * 0.12, in1 ), 0.0, mix( 0.7, 1.0, in1 ) ); }` },
  stone: { size: 1024, amp: 0.006, tile: 2.4, src: `
    S surf( vec2 u ) { vec2 g = u * vec2( 3.0, 6.0 ); float row = floor( g.y ); g.x += mod( row, 2.0 ) * 0.5; vec2 id = vec2( mod( floor( g.x ), 3.0 ), row ); vec2 f = fract( g ) - 0.5; float d = box( f * vec2( 0.8, 0.4 ), vec2( 0.393, 0.193 ), 0.01 ); float in1 = 1.0 - ss( - 0.012, 0.0, d );
      float r = h1( id + 3.0 ), n = fbm( u, vec2( 24 ), 6 ), b = fbm( u + 0.2, vec2( 4 ), 5 ); vec3 c = mix( vec3( 0.7, 0.68, 0.63 ), vec3( 0.86, 0.84, 0.79 ), r ) * ( 0.8 + n * 0.3 ) * ( 0.88 + b * 0.2 ); c = mix( c * 0.5, c, in1 );
      return S( c, in1 * 0.9 + n * 0.35, 0.8 + n * 0.15, 0.0, mix( 0.6, 1.0, in1 ) ); }` },
  concrete: { size: 1024, amp: 0.0024, tile: 4, src: `
    S surf( vec2 u ) { float n = fbm( u, vec2( 60 ), 5 ), b = fbm( u, vec2( 4 ), 6 ); vec3 v = vor( u, vec2( 46 ) ); float pore = ( 1.0 - ss( 0.04, 0.11, v.x ) ) * step( 0.55, v.z );
      vec2 f = abs( fract( u * 2.0 ) - 0.5 ); float j = ss( 0.4945, 0.498, max( f.x, f.y ) ); float st = ss( 0.52, 0.72, fbm( u + 0.6, vec2( 7 ), 5 ) );
      vec3 c = vec3( 0.66, 0.655, 0.635 ) * ( 0.74 + b * 0.32 + n * 0.16 ); c *= 1.0 - st * 0.07; c = mix( c, c * 0.45, j ); c *= 1.0 - pore * 0.35; return S( c, n * 0.4 + b * 0.4 - pore * 0.9 - j * 2.2, 0.86 + n * 0.1 - st * 0.12, 0.0, 1.0 - j * 0.5 - pore * 0.4 ); }` },
  roof: { size: 512, amp: 0.01, tile: 3, src: `
    S surf( vec2 u ) { vec3 v = vor( u, vec2( 56 ) ); vec3 v2 = vor( u + 0.4, vec2( 90 ) ); float b = fbm( u, vec2( 4 ), 4 ); float s = 1.0 - ss( 0.1, 0.6, v.x ); vec3 c = mix( vec3( 0.25 ), vec3( 0.56, 0.54, 0.51 ), v.z ) * ( 0.5 + 0.5 * s ); c *= 0.75 + b * 0.5; return S( c, s * ( 0.5 + v.z * 0.5 ) + v2.x * 0.1, 0.95, 0.0, 0.45 + 0.55 * s ); }` },
  corrug: { size: 512, amp: 0.028, tile: 1.2, src: `
    S surf( vec2 u ) { float w = sin( u.x * 6.28318 * 8.0 ); float p = ss( - 0.5, 0.5, w ); float n = fbm( u, vec2( 6.0, 3.0 ), 5 ); vec3 c = vec3( 0.8 ) * ( 0.86 + n * 0.2 ); return S( c, p * 0.8 + n * 0.02, 0.42 + n * 0.2, 0.0, 0.7 + 0.3 * p ); }` },
  diamond: { size: 512, amp: 0.012, tile: 0.4, src: `
    S surf( vec2 u ) { vec2 g = u * 8.0; vec2 id = floor( g ); vec2 f = fract( g ) - 0.5; float a = mod( id.x + id.y, 2.0 ) < 0.5 ? 0.785 : - 0.785; vec2 q = mat2( cos( a ), - sin( a ), sin( a ), cos( a ) ) * f; float d = length( q * vec2( 1.0, 3.4 ) ); float k = 1.0 - ss( 0.3, 0.44, d ); float n = fbm( u, vec2( 20 ), 4 );
      return S( vec3( 0.6, 0.61, 0.63 ) * ( 0.82 + n * 0.3 + k * 0.08 ), k, 0.42 - k * 0.12 + n * 0.16, 1.0, 0.75 + 0.25 * k ); }` },
  bark: { size: 512, amp: 0.05, tile: 1, src: `
    S surf( vec2 u ) { vec2 w = u + vec2( fbm( u, vec2( 4, 4 ), 4 ) - 0.5, 0.0 ) * 0.14; vec3 v = vor( w, vec2( 16.0, 5.0 ) ); float cr = ss( 0.02, 0.32, v.y ); float n = fbm( u, vec2( 30.0, 12.0 ), 5 ), b = fbm( u, vec2( 4 ), 4 );
      vec3 c = mix( vec3( 0.06, 0.045, 0.035 ), mix( vec3( 0.24, 0.185, 0.135 ), vec3( 0.36, 0.3, 0.24 ), v.z ), cr ) * ( 0.65 + n * 0.6 ); c = mix( c, vec3( 0.24, 0.28, 0.16 ), ss( 0.55, 0.72, b ) * 0.4 ); return S( c, cr * 0.8 + n * 0.4, 0.95, 0.0, 0.4 + 0.6 * cr ); }` },
  grass: { size: 1024, amp: 0.02, tile: 3.5, src: `
    S surf( vec2 u ) { float b = fbm( u, vec2( 4 ), 5 ), n = fbm( u + 0.3, vec2( 40.0, 40.0 ), 4 ); float bl = 0.0, sh = 0.0;
      for ( int i = 0; i < 4; i ++ ) { float a = float( i ) * 0.8 + 0.3; vec2 P = i < 2 ? vec2( 150.0, 44.0 ) : vec2( 44.0, 150.0 ); float x = vn( ( u + float( i ) * 0.21 ) * P, P ); if ( x > bl ) { bl = x; sh = a; } }
      vec3 c = mix( C( 58.0, 92.0, 34.0 ), C( 112.0, 150.0, 62.0 ), ss( 0.35, 0.95, bl ) ); c = mix( c, C( 150.0, 156.0, 86.0 ), ss( 0.62, 0.8, n ) * 0.5 ); c *= 0.7 + b * 0.55; return S( c, bl, 0.96, 0.0, 0.45 + 0.55 * bl ); }` },
  dirt: { size: 512, amp: 0.025, tile: 1.5, src: `
    S surf( vec2 u ) { float n = fbm( u, vec2( 14 ), 6 ), b = fbm( u + 0.4, vec2( 4 ), 4 ); vec3 v = vor( u, vec2( 26 ) ); float p = ( 1.0 - ss( 0.12, 0.34, v.x ) ) * step( 0.6, v.z ); vec3 c = mix( C( 84.0, 64.0, 46.0 ), C( 134.0, 108.0, 82.0 ), n ) * ( 0.7 + b * 0.5 ); c = mix( c, C( 148.0, 138.0, 124.0 ), p * 0.6 ); return S( c, n * 0.7 + p * 0.5, 0.96, 0.0, 0.6 + 0.4 * n ); }` },
  wood: { size: 512, amp: 0.006, tile: 1.2, src: `
    S surf( vec2 u ) { float r = floor( u.y * 8.0 ); float f = fract( u.y * 8.0 ); float g = 1.0 - ss( 0.02, 0.06, f ) + ss( 0.94, 0.98, f ); float id = h1( vec2( r, 3.0 ) ); vec2 w = vec2( u.x + id, u.y ); float gr = fbm( fract( w ), vec2( 4.0, 70.0 ), 5 ); float rg = sin( ( gr * 9.0 + id * 6.0 ) * 6.28 ) * 0.5 + 0.5;
      vec3 c = mix( vec3( 0.36, 0.215, 0.115 ), vec3( 0.6, 0.4, 0.235 ), gr ) * ( 0.8 + id * 0.35 ); c *= 0.88 + rg * 0.14; c *= 1.0 - g * 0.75; return S( c, gr * 0.5 - g * 2.0, 0.62 + gr * 0.2, 0.0, 1.0 - g * 0.6 ); }` },
  steel: { size: 512, amp: 0.0012, tile: 1, src: `
    S surf( vec2 u ) { float l = fbm( u, vec2( 3.0, 180.0 ), 4 ), b = fbm( u, vec2( 5 ), 5 ); return S( vec3( 0.74, 0.75, 0.77 ) * ( 0.86 + l * 0.18 ), l, 0.3 + l * 0.12 + b * 0.18, 1.0, 1.0 ); }` },
  iron: { size: 512, amp: 0.004, tile: 0.8, src: `
    S surf( vec2 u ) { float n = fbm( u, vec2( 50 ), 4 ), b = fbm( u + 0.2, vec2( 6 ), 5 ); float ru = ss( 0.58, 0.72, b ); vec3 c = mix( vec3( 0.17, 0.175, 0.185 ), vec3( 0.3, 0.15, 0.075 ), ru * 0.75 ) * ( 0.8 + n * 0.4 ); return S( c, n, mix( 0.48, 0.9, ru ) + n * 0.08, mix( 0.75, 0.1, ru ), 1.0 ); }` },
  paint: { size: 512, amp: 0.0009, tile: 1.6, src: `
    S surf( vec2 u ) { float b = fbm( u, vec2( 4 ), 6 ), n = fbm( u, vec2( 60 ), 3 ), st = fbm( u + 0.3, vec2( 24.0, 2.0 ), 4 ); float dirt = ss( 0.5, 0.8, b ) * 0.6 + ss( 0.55, 0.8, st ) * 0.4; vec3 c = mix( vec3( 1.0 ), vec3( 0.74, 0.7, 0.63 ), dirt * 0.42 ); return S( c, n, 0.3 + dirt * 0.4 + n * 0.05, 0.0, 1.0 ); }` },
  rubber: { size: 512, amp: 0.004, tile: 0.6, src: `
    S surf( vec2 u ) { float n = fbm( u, vec2( 60 ), 4 ), b = fbm( u, vec2( 6 ), 4 ); return S( mix( vec3( 0.022 ), vec3( 0.1, 0.092, 0.08 ), ss( 0.45, 0.8, b ) * 0.7 ) * ( 0.8 + n * 0.5 ), n, 0.86 + n * 0.1, 0.0, 1.0 ); }` },
  hedge: { size: 512, amp: 0.07, tile: 1.1, src: `
    S surf( vec2 u ) { vec3 v = vor( u, vec2( 20 ) ), v2 = vor( u + 0.37, vec2( 26 ) ); float a = 1.0 - ss( 0.0, 0.62, v.x ), b = 1.0 - ss( 0.0, 0.55, v2.x ); float h = max( a, b * 0.72 ); float id = a > b * 0.72 ? v.z : v2.z; vec3 c = mix( C( 38.0, 66.0, 26.0 ), C( 110.0, 150.0, 62.0 ), id * 0.75 ) * ( 0.22 + h * 0.95 ); return S( c, h * ( 0.6 + id * 0.4 ), 0.72, 0.0, 0.2 + 0.8 * h ); }` },
  fabric: { size: 256, amp: 0.006, tile: 0.3, src: `
    S surf( vec2 u ) { vec2 g = u * 48.0; float a = sin( g.x * 6.283 ) * 0.5 + 0.5, b = sin( g.y * 6.283 ) * 0.5 + 0.5; float w = mod( floor( g.x ) + floor( g.y ), 2.0 ) < 0.5 ? a : b; float n = fbm( u, vec2( 6 ), 4 ); return S( vec3( 0.85 + w * 0.13 ) * ( 0.86 + n * 0.2 ), w, 0.92, 0.0, 0.8 + 0.2 * w ); }` },
  tactile: { size: 512, amp: 0.02, tile: 0.6, src: `
    S surf( vec2 u ) { vec2 g = u * 2.0; vec2 q = abs( fract( g ) - 0.5 ); float j = ss( 0.485, 0.495, max( q.x, q.y ) ); vec2 f = fract( u * 12.0 ) - 0.5; float d = 1.0 - ss( 0.26, 0.36, length( f ) ); float n = fbm( u, vec2( 20 ), 5 ), b = fbm( u, vec2( 3 ), 4 ); return S( vec3( 0.86 ) * ( 0.7 + n * 0.3 + d * 0.12 ) * ( 0.8 + b * 0.35 ) * ( 1.0 - j * 0.6 ), d * 0.8 + n * 0.1 - j, 0.82 - d * 0.12, 0.0, 0.7 + 0.3 * d ); }` },
  gravel: { size: 512, amp: 0.02, tile: 1.6, src: `
    S surf( vec2 u ) { vec3 v = vor( u, vec2( 34 ) ); float s = 1.0 - ss( 0.05, 0.55, v.x ); float n = fbm( u, vec2( 5 ), 4 ); vec3 c = mix( vec3( 0.4, 0.36, 0.3 ), vec3( 0.72, 0.68, 0.6 ), v.z ) * ( 0.4 + 0.6 * s ) * ( 0.8 + n * 0.35 ); return S( c, s * ( 0.6 + 0.4 * v.z ), 0.88, 0.0, 0.4 + 0.6 * s ); }` },
  gtile: { size: 512, amp: 0.05, tile: 1, src: `
    S surf( vec2 u ) { float w = fract( u.x * 5.0 ) - 0.5; float r = sqrt( max( 0.0, 1.0 - pow( w / 0.3, 2.0 ) ) ); float y = fract( u.y * 4.0 ); float hh = max( r, 0.12 ) + ( 1.0 - y ) * 0.18; float n = fbm( u, vec2( 20 ), 4 ); return S( vec3( 0.2, 0.23, 0.235 ) * ( 0.6 + n * 0.5 + r * 0.25 ), hh, 0.62 + n * 0.2, 0.0, 0.35 + 0.65 * r ); }` },
};

export const PBR = {};
export const TILE = Object.fromEntries(Object.entries(SURF).map(([k, v]) => [k, v.tile]));

export async function buildPBR(renderer, aniso = 8) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new THREE.Scene();
  const jobs = [];
  for (const [name, d] of Object.entries(SURF)) {
    const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
      uniforms: { uTex: { value: d.size }, uAmp: { value: d.amp } },
      vertexShader: 'out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: LIB + d.src + MAIN,
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false;
    scene.add(q); jobs.push({ name, d, q });
  }
  if (renderer.compileAsync) await Promise.race([renderer.compileAsync(scene, cam), new Promise(r => setTimeout(r, 6000))]);
  for (const j of jobs) j.q.visible = false;
  for (const { name, d, q } of jobs) {
    const rt = new THREE.WebGLMultipleRenderTargets(d.size, d.size, 3, {
      generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso,
    });
    rt.texture[0].colorSpace = THREE.SRGBColorSpace;
    q.visible = true;
    renderer.setRenderTarget(rt); renderer.render(scene, cam); q.visible = false;
    PBR[name] = { map: rt.texture[0], normalMap: rt.texture[1], orm: rt.texture[2] };
    q.material.dispose();
  }
  renderer.setRenderTarget(null);
}

// ---------- PBR 材质工厂 ----------
const cache = new Map();
/**
 * o: color 着色, tile 世界尺寸, r 粗糙度倍率, m 金属度, n 法线强度, world 世界坐标 UV(默认 true), ground 1=地面 2=车行道,
 *    side, po 多边形偏移, env, cc 清漆, e/ei 自发光, vc 顶点色, nowet
 */
export function pmat(name, o = {}) {
  const key = name + JSON.stringify(o);
  let m = cache.get(key);
  if (m) return m;
  const t = PBR[name], world = o.world !== false;
  const P = { color: o.color ?? 0xffffff, map: t.map, normalMap: t.normalMap, roughnessMap: t.orm, aoMap: t.orm, roughness: o.r ?? 1, metalness: o.m ?? (['diamond', 'steel', 'iron'].includes(name) ? 1 : 0) };
  m = o.cc ? new THREE.MeshPhysicalMaterial({ ...P, clearcoat: o.cc, clearcoatRoughness: 0.12 }) : new THREE.MeshStandardMaterial(P);
  if (P.metalness > 0) m.metalnessMap = t.orm;
  m.normalScale.setScalar(o.n ?? 1);
  if (world) m.defines.WORLD_UV = (o.tile ?? TILE[name]).toFixed(3);
  if (o.ground) m.defines.GROUND = o.ground;
  if (o.nowet) m.defines.NO_WET = 1;
  if (o.side) m.side = o.side;
  if (o.vc) m.vertexColors = true;
  if (o.env !== undefined) m.envMapIntensity = o.env;
  if (o.e !== undefined) { m.emissive = new THREE.Color(o.e); m.emissiveIntensity = o.ei ?? 1; }
  if (o.po) { m.polygonOffset = true; m.polygonOffsetFactor = -o.po; m.polygonOffsetUnits = -o.po; }
  cache.set(key, m);
  return m;
}
