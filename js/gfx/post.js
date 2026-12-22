// 后期管线：HDR MSAA → 屏幕空间 AO → 泛光 → 体积光 → 景深 → ACES 色调映射与调色
import * as THREE from 'three';
import { GU } from './core.js';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

const DEPTH = `
uniform sampler2D tDepth; uniform vec2 uNF; uniform vec2 uProj;
float viewZ( vec2 uv ) { float d = texture2D( tDepth, uv ).x; return uNF.x * uNF.y / ( uNF.y - d * ( uNF.y - uNF.x ) ); }
vec3 viewPos( vec2 uv, float z ) { return vec3( ( uv * 2.0 - 1.0 ) * uProj * z, - z ); }
`;

export class Post {
  constructor(renderer) {
    this.r = renderer;
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.samples = 4; this.aoOn = true; this.ssrOn = true; this.dof = 0; this.focus = 12;
    this.grade = { exposure: 1, sat: 1.12, contrast: 1.06, tint: new THREE.Color(1, 1, 1), lift: new THREE.Color(0, 0, 0), vignette: 0.32, bloom: 0.9, thresh: 1.0, rays: 0.5 };
    this.fade = 0;
    const M = (fs, uniforms, defines) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, ...(defines ? { defines } : {}), depthTest: false, depthWrite: false, toneMapped: false });
    const T = () => ({ value: null }), V2 = () => ({ value: new THREE.Vector2() });

    this.mAO = M(DEPTH + `
      varying vec2 vUv; uniform vec2 uPx; uniform float uRad;
      void main(){
        float d0 = texture2D( tDepth, vUv ).x;
        float z = viewZ( vUv );
        if ( d0 >= 0.99999 || z > 170.0 ) { gl_FragColor = vec4( 1.0 ); return; }
        vec3 P = viewPos( vUv, z );
        vec2 ox = vec2( uPx.x, 0.0 ), oy = vec2( 0.0, uPx.y );
        float zl = viewZ( vUv - ox ), zr = viewZ( vUv + ox ), zd = viewZ( vUv - oy ), zu = viewZ( vUv + oy );
        vec3 dx = abs( zl - z ) < abs( zr - z ) ? P - viewPos( vUv - ox, zl ) : viewPos( vUv + ox, zr ) - P;
        vec3 dy = abs( zd - z ) < abs( zu - z ) ? P - viewPos( vUv - oy, zd ) : viewPos( vUv + oy, zu ) - P;
        vec3 N = normalize( cross( dx, dy ) );
        float rnd = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
        float R = uRad; float rs = R / z / uProj.y * 0.5;
        rs = min( rs, 0.18 );
        float ao = 0.0;
        for ( int i = 0; i < AO_N; i ++ ) {
          float t = ( float( i ) + rnd ) / float( AO_N );
          float a = ( float( i ) + rnd ) * 2.399963 * 1.7;
          vec2 o = vec2( cos( a ), sin( a ) ) * t * rs; o.x *= uPx.x / uPx.y;
          vec2 q = vUv + o;
          float qz = viewZ( q );
          vec3 V = viewPos( q, qz ) - P;
          float vv = dot( V, V ), vn = dot( V, N ) - 0.012 - z * 0.0012;
          float f = max( R * R - vv, 0.0 ) / ( R * R );
          ao += f * f * max( vn, 0.0 ) / sqrt( vv + 0.0025 );
        }
        ao = clamp( 1.0 - ao * 2.6 / float( AO_N ), 0.0, 1.0 );
        ao = mix( ao, 1.0, smoothstep( 90.0, 170.0, z ) );
        gl_FragColor = vec4( ao, z / 200.0, 0.0, 1.0 );
      }`, { tDepth: T(), uNF: V2(), uProj: V2(), uPx: V2(), uRad: { value: 1.5 } }, { AO_N: 14 });

    this.mBlur = M(`
      varying vec2 vUv; uniform sampler2D tA; uniform vec2 uDir;
      void main(){
        vec2 c = texture2D( tA, vUv ).xy; float s = c.x, w = 1.0;
        for ( int i = 1; i <= 4; i ++ ) for ( int k = 0; k < 2; k ++ ) {
          vec2 t = texture2D( tA, vUv + uDir * float( i ) * ( k == 0 ? 1.0 : - 1.0 ) ).xy;
          float g = exp( - float( i * i ) * 0.09 ) * exp( - abs( t.y - c.y ) * 200.0 * 2.2 / ( 0.3 + c.y * 12.0 ) );
          s += t.x * g; w += g;
        }
        gl_FragColor = vec4( s / w, c.y, 0.0, 1.0 );
      }`, { tA: T(), uDir: V2() });

    this.mDown = M(`
      varying vec2 vUv; uniform sampler2D tA; uniform vec2 uPx; uniform float uFirst, uTh;
      vec3 S( vec2 o ) { vec3 c = min( texture2D( tA, vUv + o * uPx ).rgb, vec3( 60.0 ) );
        if ( uFirst > 0.5 ) { float l = max( c.r, max( c.g, c.b ) ); float k = uTh * 0.5; float s = clamp( l - uTh + k, 0.0, 2.0 * k ); s = s * s / ( 4.0 * k + 0.0001 ); c *= max( s, l - uTh ) / max( l, 0.0001 ); c /= 1.0 + max( c.r, max( c.g, c.b ) ) * 0.12; }
        return c; }
      void main(){
        vec3 a = S( vec2( -2, 2 ) ), b = S( vec2( 0, 2 ) ), c = S( vec2( 2, 2 ) ), d = S( vec2( -2, 0 ) ), e = S( vec2( 0 ) ), f = S( vec2( 2, 0 ) ), g = S( vec2( -2, -2 ) ), h = S( vec2( 0, -2 ) ), i = S( vec2( 2, -2 ) );
        vec3 j = S( vec2( -1, 1 ) ), k = S( vec2( 1, 1 ) ), l = S( vec2( -1, -1 ) ), m = S( vec2( 1, -1 ) );
        vec3 r = e * 0.125 + ( a + c + g + i ) * 0.03125 + ( b + d + f + h ) * 0.0625 + ( j + k + l + m ) * 0.125;
        gl_FragColor = vec4( max( r, 0.0 ), 1.0 );
      }`, { tA: T(), uPx: V2(), uFirst: { value: 0 }, uTh: { value: 1 } });
    this.mUp = M(`
      varying vec2 vUv; uniform sampler2D tA, tB; uniform vec2 uPx; uniform float uK;
      void main(){
        vec3 s = vec3( 0.0 );
        for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) s += texture2D( tA, vUv + vec2( x, y ) * uPx ).rgb * float( ( 2 - abs( x ) ) * ( 2 - abs( y ) ) );
        gl_FragColor = vec4( texture2D( tB, vUv ).rgb + s / 16.0 * uK, 1.0 );
      }`, { tA: T(), tB: T(), uPx: V2(), uK: { value: 1 } });

    this.mRays = M(`
      varying vec2 vUv; uniform sampler2D tC, tDepth; uniform vec2 uSun; uniform float uAsp;
      void main(){
        vec2 d = ( uSun - vUv ) / 28.0; vec2 p = vUv + d * fract( 52.98 * fract( dot( gl_FragCoord.xy, vec2( 0.067, 0.00584 ) ) ) );
        float s = 0.0, w = 1.0;
        for ( int i = 0; i < 28; i ++ ) {
          float sky = step( 0.99999, texture2D( tDepth, clamp( p, 0.0, 1.0 ) ).x );
          vec2 q = p - uSun; q.x *= uAsp;
          s += sky * exp( - dot( q, q ) * 14.0 ) * w; w *= 0.965; p += d;
        }
        gl_FragColor = vec4( vec3( s / 28.0 ), 1.0 );
      }`, { tC: T(), tDepth: T(), uSun: V2(), uAsp: { value: 1 } });

    this.mDof = M(DEPTH + `
      varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; uniform float uF, uA;
      float coc( float z ) { return clamp( abs( z - uF ) / max( z, 0.1 ) * uA, 0.0, 1.0 ) * smoothstep( 0.3, 0.75, abs( z - uF ) / uF ); }
      void main(){
        float z0 = viewZ( vUv ), c0 = coc( z0 );
        vec3 s = texture2D( tC, vUv ).rgb; float w = 1.0;
        for ( int i = 1; i < 34; i ++ ) {
          float r = sqrt( float( i ) / 34.0 ), a = float( i ) * 2.399963;
          vec2 q = vUv + vec2( cos( a ), sin( a ) ) * r * 11.0 * uPx;
          float z = viewZ( q ), c = coc( z ); if ( z > z0 ) c = min( c, c0 );
          float k = smoothstep( r - 0.12, r + 0.12, c );
          s += min( texture2D( tC, q ).rgb, vec3( 12.0 ) ) * k; w += k;
        }
        gl_FragColor = vec4( s / w, 1.0 );
      }`, { tC: T(), tDepth: T(), uNF: V2(), uProj: V2(), uPx: V2(), uF: { value: 10 }, uA: { value: 1 } });

    this.mSSR = M(DEPTH + `
      varying vec2 vUv; uniform sampler2D tC; uniform mat4 uCW, uVP; uniform vec3 uCam; uniform float uWet, uT, uRain;
      float h1( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
      float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h1( i ), h1( i + vec2( 1, 0 ) ), f.x ), mix( h1( i + vec2( 0, 1 ) ), h1( i + vec2( 1, 1 ) ), f.x ), f.y ); }
      void main(){
        vec3 c = texture2D( tC, vUv ).rgb; gl_FragColor = vec4( c, 1.0 );
        if ( texture2D( tDepth, vUv ).x >= 0.99999 ) return;
        float z = viewZ( vUv ); vec3 W = ( uCW * vec4( viewPos( vUv, z ), 1.0 ) ).xyz;
        vec3 G = normalize( cross( dFdx( W ), dFdy( W ) ) );
        if ( W.y < - 0.12 || W.y > 0.24 || abs( G.y ) < 0.85 || z > 110.0 ) return;
        float pn = vn( W.xz * 0.23 + 5.0 ) * 0.62 + vn( W.xz * 0.9 ) * 0.28 + vn( W.xz * 3.1 ) * 0.1;
        float pud = smoothstep( 0.52, 0.66, pn ) * uWet;
        float am = mix( 0.075, 0.006 + 0.03 * uRain, pud ); vec2 jt = vec2( vn( W.xz * 23.0 + uT * 0.0 ), vn( W.zx * 21.0 + 7.0 ) ) - 0.5; jt += ( vec2( h1( gl_FragCoord.xy ), h1( gl_FragCoord.yx + 3.0 ) ) - 0.5 ) * ( 1.0 - pud ) * 0.7;
        jt += ( vec2( vn( W.xz * 6.0 + uT * 2.0 ), vn( W.zx * 6.0 - uT * 1.7 ) ) - 0.5 ) * pud;
        vec3 n = normalize( vec3( jt.x * am, 1.0, jt.y * am ) ), V = normalize( W - uCam ), R = reflect( V, n ); if ( R.y < 0.02 ) R.y = 0.02;
        float t = 0.25 + h1( gl_FragCoord.xy + 1.7 ) * 0.2, pt = 0.0; vec3 hit = vec3( 0.0 ); float ok = 0.0;
        for ( int i = 0; i < 30; i ++ ) {
          vec4 q = uVP * vec4( W + R * t, 1.0 ); vec2 uv = q.xy / q.w * 0.5 + 0.5; if ( q.w < 0.1 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 ) break;
          float df = q.w - viewZ( uv );
          if ( df > 0.02 && df < 0.35 + t * 0.32 ) {
            float a = pt, b = t; for ( int k = 0; k < 4; k ++ ) { float m = ( a + b ) * 0.5; vec4 r = uVP * vec4( W + R * m, 1.0 ); vec2 ru = r.xy / r.w * 0.5 + 0.5; if ( r.w - viewZ( ru ) > 0.02 ) { b = m; uv = ru; } else a = m; }
            vec2 e = smoothstep( 0.0, 0.12, uv ) * smoothstep( 1.0, 0.88, uv ); hit = min( texture2D( tC, uv ).rgb, vec3( 9.0 ) ); ok = e.x * e.y; break;
          }
          pt = t; t *= 1.24;
        }
        float F = 0.03 + 0.97 * pow( 1.0 - max( dot( - V, n ), 0.0 ), 4.0 );
        float k = clamp( F * mix( 0.62, 1.35, pud ) * uWet, 0.0, 0.92 ) * ok * smoothstep( 110.0, 60.0, z );
        gl_FragColor.rgb = mix( c, hit, k );
      }`, { tC: T(), tDepth: T(), uNF: V2(), uProj: V2(), uCW: { value: new THREE.Matrix4() }, uVP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uWet: { value: 0 }, uRain: { value: 0 }, uT: { value: 0 } });

    this.mFinal = M(`
      varying vec2 vUv; uniform sampler2D tC, tAO, tB, tR, tDepth;
      uniform float uExp, uSat, uCon, uVig, uBloom, uRays, uAO, uT, uFade; uniform vec3 uTint, uLift, uRayCol;
      vec3 aces( vec3 c ) {
        const mat3 A = mat3( 0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 );
        const mat3 B = mat3( 1.60475, - 0.10208, - 0.00327, - 0.53108, 1.10813, - 0.07276, - 0.07367, - 0.00605, 1.07602 );
        c = A * c; vec3 a = c * ( c + 0.0245786 ) - 0.000090537, b = c * ( 0.983729 * c + 0.4329510 ) + 0.238081; return clamp( B * ( a / b ), 0.0, 1.0 );
      }
      void main(){
        vec3 c = texture2D( tC, vUv ).rgb;
        float ao = texture2D( tAO, vUv ).x;
        float l0 = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
        ao = mix( ao, 1.0, smoothstep( 0.6, 2.5, l0 ) * 0.65 );
        c *= mix( vec3( 1.0 ), mix( vec3( ao * 0.94, ao * 0.96, ao ), vec3( ao ), 0.5 ), uAO );
        c += texture2D( tB, vUv ).rgb * uBloom * 0.06;
        c += texture2D( tR, vUv ).x * uRays * uRayCol;
        c *= uExp * uTint;
        vec2 q = vUv - 0.5; c *= 1.0 - uVig * smoothstep( 0.25, 0.95, length( q ) * 1.25 );
        c = aces( c );
        float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
        c = max( mix( vec3( l ), c, uSat ), 0.0 );
        c = pow( c, vec3( 1.0 / 2.2 ) );
        c = mix( c, c * c * ( 3.0 - 2.0 * c ), uCon ) + uLift * ( 1.0 - l );
        c += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uT, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0;
        c *= 1.0 - uFade;
        gl_FragColor = vec4( clamp( c, 0.0, 1.0 ), 1.0 );
      }`, {
      tC: T(), tAO: T(), tB: T(), tR: T(), tDepth: T(), uExp: { value: 1 }, uSat: { value: 1.1 }, uCon: { value: 1.05 }, uVig: { value: 0.3 },
      uBloom: { value: 1 }, uRays: { value: 0 }, uAO: { value: 1 }, uT: { value: 0 }, uFade: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uLift: { value: new THREE.Color(0, 0, 0) }, uRayCol: { value: new THREE.Color(1, 1, 1) },
    });
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.v = new THREE.Vector3();
  }

  setSize(w, h) {
    this.w = w; this.h = h;
    this.dispose();
    const H = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.rtS = new THREE.WebGLRenderTarget(w, h, { ...H, depthBuffer: true, samples: this.samples });
    this.rtS.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.rtS.depthTexture.minFilter = this.rtS.depthTexture.magFilter = THREE.NearestFilter;
    const aw = Math.ceil(w / 2), ah = Math.ceil(h / 2);
    const A = { ...H };
    this.rtA = new THREE.WebGLRenderTarget(aw, ah, A); this.rtA2 = new THREE.WebGLRenderTarget(aw, ah, A);
    this.rtR = new THREE.WebGLRenderTarget(Math.ceil(w / 4), Math.ceil(h / 4), H);
    this.rtD = new THREE.WebGLRenderTarget(w, h, H);
    this.mips = []; this.ups = [];
    let mw = w, mh = h;
    for (let i = 0; i < 6; i++) {
      mw = Math.max(2, mw >> 1); mh = Math.max(2, mh >> 1);
      this.mips.push(new THREE.WebGLRenderTarget(mw, mh, H));
      if (i < 5) this.ups.push(new THREE.WebGLRenderTarget(mw, mh, H));
    }
  }
  dispose() {
    for (const k of ['rtS', 'rtA', 'rtA2', 'rtR', 'rtD']) if (this[k]) { if (this[k].depthTexture) this[k].depthTexture.dispose(); this[k].dispose(); this[k] = null; }
    for (const l of [this.mips, this.ups]) if (l) l.forEach(t => t.dispose());
  }
  pass(m, rt) { this.quad.material = m; this.r.setRenderTarget(rt); this.r.render(this.scene, this.cam); }

  render(scene, camera, sunDir, sunCol) {
    const r = this.r, U = (m) => m.uniforms, g = this.grade;
    r.setRenderTarget(this.rtS);
    r.render(scene, camera);
    const info = { calls: r.info.render.calls, tris: r.info.render.triangles };
    const shadowAuto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    const dt = this.rtS.depthTexture;
    const ty = Math.tan(camera.fov * Math.PI / 360), tx = ty * camera.aspect;
    if (this.aoOn) {
      const u = U(this.mAO);
      u.tDepth.value = dt; u.uNF.value.set(camera.near, camera.far); u.uProj.value.set(tx, ty);
      u.uPx.value.set(1 / this.rtA.width, 1 / this.rtA.height);
      this.pass(this.mAO, this.rtA);
      const b = U(this.mBlur);
      b.tA.value = this.rtA.texture; b.uDir.value.set(1 / this.rtA.width, 0); this.pass(this.mBlur, this.rtA2);
      b.tA.value = this.rtA2.texture; b.uDir.value.set(0, 1 / this.rtA.height); this.pass(this.mBlur, this.rtA);
    }
    let src = this.rtS.texture;
    if (this.ssrOn && GU.uWet.value > 0.3) {
      const u = U(this.mSSR); u.tC.value = src; u.tDepth.value = dt; u.uNF.value.set(camera.near, camera.far); u.uProj.value.set(tx, ty); u.uCW.value.copy(camera.matrixWorld); u.uVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      u.uCam.value.copy(camera.position); u.uWet.value = GU.uWet.value; u.uRain.value = GU.uRain.value; u.uT.value = GU.uTime.value % 500; this.pass(this.mSSR, this.rtD); src = this.rtD.texture;
    } else if (this.dof > 0.01) {
      const u = U(this.mDof);
      u.tC.value = src; u.tDepth.value = dt; u.uNF.value.set(camera.near, camera.far); u.uProj.value.set(tx, ty);
      u.uPx.value.set(1 / this.h, 1 / this.h).multiplyScalar(this.h / 1000); u.uPx.value.x /= camera.aspect;
      u.uF.value = this.focus; u.uA.value = this.dof;
      this.pass(this.mDof, this.rtD); src = this.rtD.texture;
    }
    // 泛光
    let prev = src, pw = this.w, ph = this.h;
    this.mips.forEach((t, i) => {
      const u = U(this.mDown); u.tA.value = prev; u.uPx.value.set(1 / pw, 1 / ph); u.uFirst.value = i === 0 ? 1 : 0; u.uTh.value = g.thresh;
      this.pass(this.mDown, t); prev = t.texture; pw = t.width; ph = t.height;
    });
    let up = this.mips[5];
    for (let i = 4; i >= 0; i--) {
      const u = U(this.mUp); u.tA.value = up.texture; u.tB.value = this.mips[i].texture; u.uPx.value.set(1 / up.width, 1 / up.height); u.uK.value = 1.0;
      this.pass(this.mUp, this.ups[i]); up = this.ups[i];
    }
    // 体积光
    let rays = 0;
    this.v.copy(sunDir).multiplyScalar(1000).add(camera.position).project(camera);
    if (g.rays > 0 && this.v.z < 1 && Math.abs(this.v.x) < 1.6 && Math.abs(this.v.y) < 1.6) {
      rays = g.rays * Math.min(1, (1.6 - Math.max(Math.abs(this.v.x), Math.abs(this.v.y))) * 2);
      const u = U(this.mRays); u.tDepth.value = dt; u.uSun.value.set(this.v.x * 0.5 + 0.5, this.v.y * 0.5 + 0.5); u.uAsp.value = camera.aspect;
      this.pass(this.mRays, this.rtR);
    }
    const u = U(this.mFinal);
    u.tC.value = src; u.tAO.value = this.aoOn ? this.rtA.texture : this.white; u.tB.value = up.texture; u.tR.value = rays > 0 ? this.rtR.texture : this.black;
    u.uExp.value = g.exposure; u.uSat.value = g.sat; u.uCon.value = g.contrast; u.uVig.value = g.vignette; u.uBloom.value = g.bloom; u.uRays.value = rays; u.uAO.value = 0.95;
    u.uT.value = (u.uT.value + 5.588) % 64; u.uFade.value = this.fade;
    u.uTint.value.copy(g.tint); u.uLift.value.copy(g.lift); u.uRayCol.value.copy(sunCol);
    this.pass(this.mFinal, null);
    r.shadowMap.autoUpdate = shadowAuto;
    return info;
  }
}
