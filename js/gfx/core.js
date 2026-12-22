// 渲染核心：全局 uniform + three 着色器片段改写
// —— 双级联软阴影（近景动态 + 全城静态）、解析式路灯、高度雾、雨湿、树叶透光、世界坐标 UV ——
import * as THREE from 'three';

export const CITY = { half: 146, period: 56, road: 12 };

// 所有内置材质共享的全局 uniform（由 Material.prototype 注入）
export const GU = {
  uTime: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 }, uEnvI: { value: 1 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunRight: { value: new THREE.Vector3(1, 0, 0) }, uSunUp: { value: new THREE.Vector3(0, 0, 1) },
  uFogSun: { value: new THREE.Color(1, 1, 1) }, uFogDen: { value: 0.0012 }, uFogH: { value: 0.012 },
  uCloudSh: { value: 0.3 }, uLampCol: { value: new THREE.Color(1, 0.8, 0.5) },
  uShW: { value: new THREE.Vector2(90, 430) }, uShRange: { value: new THREE.Vector2(280, 460) }, uShSoft: { value: 1 },
  uFocus: { value: new THREE.Vector4(0, 0, 0, 0) },
  uLampX: { value: Array.from({ length: 6 }, () => new THREE.Vector3(0, -999, 0)) },
};

const inject = (sh) => { for (const k in GU) sh.uniforms[k] = GU[k]; };
THREE.Material.prototype.onBeforeCompile = function (sh) { for (const k in GU) sh.uniforms[k] = GU[k]; };

/** 在保留全局 uniform 的前提下为材质追加着色器改写 */
export function patchMaterial(m, key, fn) {
  m.onBeforeCompile = (sh, r) => { inject(sh); fn(sh, r); };
  m.customProgramCacheKey = () => 'cc:' + key;
  return m;
}

const C = THREE.ShaderChunk;

C.common += `
uniform float uTime, uNight, uWet, uRain, uEnvI, uFogDen, uFogH, uCloudSh, uShSoft;
uniform vec3 uSunDir, uSunRight, uSunUp, uFogSun, uLampCol;
uniform vec2 uShW, uShRange;
uniform vec3 uLampX[ 6 ];
uniform vec4 uFocus;
float cHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float cNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( cHash( i ), cHash( i + vec2( 1, 0 ) ), f.x ), mix( cHash( i + vec2( 0, 1 ) ), cHash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
`;

// ---------- 高度雾 + 朝阳散射 ----------
C.fog_pars_vertex = `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vWPos;
#endif`;
C.fog_vertex = `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vWPos = cameraPosition + ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
#endif`;
C.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vWPos;
#endif`;
C.fog_fragment = `
#ifdef USE_FOG
  {
    vec3 fv = vWPos - cameraPosition; float fd = max( length( fv ), 0.001 ); vec3 fn = fv / fd;
    float hk = fv.y * uFogH;
    float fi = fd * exp( - max( cameraPosition.y, 0.0 ) * uFogH ) * ( abs( hk ) > 0.001 ? ( 1.0 - exp( - hk ) ) / hk : 1.0 );
    float ff = 1.0 - exp( - fi * uFogDen );
    vec3 fc = mix( fogColor, uFogSun, pow( max( dot( fn, uSunDir ), 0.0 ), 5.0 ) * 0.85 );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fc, clamp( ff, 0.0, 1.0 ) );
  }
#endif`;

// ---------- 世界坐标 UV（轴对齐建筑/地面无缝贴图） ----------
C.uv_vertex += `
#ifdef WORLD_UV
  {
    vec4 wuP = vec4( position, 1.0 ); vec3 wuN = normal;
    #ifdef USE_INSTANCING
      wuP = instanceMatrix * wuP; wuN = mat3( instanceMatrix ) * wuN;
    #endif
    wuP = modelMatrix * wuP; wuN = abs( mat3( modelMatrix ) * wuN );
    vec2 wuv = wuN.y > max( wuN.x, wuN.z ) * 1.01 ? vec2( wuP.x, - wuP.z ) : ( wuN.x > wuN.z ? vec2( wuP.z, wuP.y ) : wuP.xy );
    wuv /= WORLD_UV;
    #ifdef USE_MAP
      vMapUv = wuv;
    #endif
    #ifdef USE_NORMALMAP
      vNormalMapUv = wuv;
    #endif
    #ifdef USE_ROUGHNESSMAP
      vRoughnessMapUv = wuv;
    #endif
    #ifdef USE_METALNESSMAP
      vMetalnessMapUv = wuv;
    #endif
    #ifdef USE_AOMAP
      vAoMapUv = wuv;
    #endif
  }
#endif`;

// ---------- 地面宏观变化 + 车辙 ----------
C.map_fragment += `
#if defined( GROUND ) && defined( USE_FOG )
  {
    float mv = cNoise( vWPos.xz * 0.11 ) * 0.55 + cNoise( vWPos.xz * 0.37 + 9.7 ) * 0.3 + cNoise( vWPos.xz * 1.3 + 3.1 ) * 0.15;
    diffuseColor.rgb *= mix( 0.8, 1.17, mv );
    #if GROUND == 2
      vec2 rp = mod( vWPos.xz + 140.0 + 28.0, 56.0 ) - 28.0;
      vec2 ar = abs( rp );
      float inX = step( ar.y, 6.0 ), inZ = step( ar.x, 6.0 );
      float lat = inX > inZ ? ar.y : ( inZ > inX ? ar.x : 99.0 );
      float w = 0.0;
      if ( lat < 7.0 ) w = exp( - pow2( ( abs( lat - 1.55 ) - 0.78 ) * 3.0 ) ) + exp( - pow2( ( abs( lat - 4.25 ) - 0.78 ) * 3.0 ) );
      w *= 0.6 + 0.4 * mv;
      diffuseColor.rgb *= 1.0 - 0.17 * w;
      float gut = smoothstep( 5.2, 6.0, lat ) * step( lat, 6.05 );
      diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.72, 0.68, 0.6 ), gut * 0.8 );
    #endif
  }
#endif`;

// ---------- 树叶 alpha：mip 覆盖率补偿 + 锐化 ----------
C.alphatest_fragment = `
#ifdef USE_ALPHATEST
  #ifdef LEAF
    {
      vec2 ldx = dFdx( vMapUv * 512.0 ), ldy = dFdy( vMapUv * 512.0 );
      float lmip = max( 0.0, 0.5 * log2( max( dot( ldx, ldx ), dot( ldy, ldy ) ) ) );
      float la = diffuseColor.a * ( 1.0 + lmip * 0.28 );
      la = ( la - alphaTest ) / max( fwidth( la ), 0.0001 ) + 0.5;
      if ( la <= 0.02 ) discard;
      #ifdef USE_FOG
      if ( uFocus.w > 0.5 ) { // 贴近镜头、或挡在镜头与车辆之间的树叶逐渐镂空
        float cd = distance( vWPos, cameraPosition ); vec3 fv = uFocus.xyz - cameraPosition; float fl = length( fv ), ft = dot( vWPos - cameraPosition, fv / fl );
        float fd = smoothstep( 1.8, 5.0, cd ); if ( ft < fl + 0.5 ) fd *= smoothstep( 1.5, 3.4, length( vWPos - cameraPosition - fv / fl * ft ) );
        if ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) > fd * 0.97 + 0.03 ) discard;
      }
      #endif
      diffuseColor.a = clamp( la, 0.0, 1.0 );
    }
  #else
    if ( diffuseColor.a < alphaTest ) discard;
  #endif
#endif`;
C.normal_fragment_begin = C.normal_fragment_begin
  .replace('#ifdef DOUBLE_SIDED\n\t\tnormal *= faceDirection;', '#if defined( DOUBLE_SIDED ) && ! defined( LEAF )\n\t\tnormal *= faceDirection;');

// ---------- 雨湿路面 ----------
C.emissivemap_fragment += `
#if defined( STANDARD ) && defined( USE_FOG ) && ! defined( NO_WET )
  if ( uWet > 0.001 ) {
    vec3 wN = inverseTransformDirection( normal, viewMatrix );
    float up = smoothstep( 0.55, 0.95, wN.y );
    float porous = smoothstep( 0.25, 0.8, roughnessFactor ) * ( 1.0 - metalnessFactor );
    float wa = uWet * mix( 0.45, 1.0, up );
    diffuseColor.rgb *= mix( 1.0, 0.52, wa * porous );
    roughnessFactor = mix( roughnessFactor, max( 0.16, roughnessFactor * 0.42 ), wa );
    #ifdef GROUND
      float pn = cNoise( vWPos.xz * 0.23 + 5.0 ) * 0.62 + cNoise( vWPos.xz * 0.9 ) * 0.28 + cNoise( vWPos.xz * 3.1 ) * 0.1;
      float pud = smoothstep( 0.52, 0.66, pn ) * up * uWet * float( GROUND > 0 );
      diffuseColor.rgb *= 1.0 - 0.35 * pud;
      roughnessFactor = mix( roughnessFactor, 0.035, pud );
      vec3 flatN = vec3( 0.0, 1.0, 0.0 );
      if ( uRain > 0.01 ) {
        vec2 rc = vWPos.xz * 3.2; vec2 dn = vec2( 0.0 );
        for ( int k = 0; k < 2; k ++ ) {
          vec2 ic = floor( rc ), fc2 = fract( rc ) - 0.5; float hh = cHash( ic + float( k ) * 17.0 );
          vec2 o = ( vec2( hh, fract( hh * 57.0 ) ) - 0.5 ) * 0.5; vec2 dd = fc2 - o; float dl = length( dd );
          float ph = fract( uTime * 1.3 + hh * 9.0 );
          float ring = sin( ( dl - ph * 0.5 ) * 60.0 ) * smoothstep( 0.09, 0.0, abs( dl - ph * 0.5 ) ) * ( 1.0 - ph );
          dn += dd / max( dl, 0.01 ) * ring; rc = rc * 1.37 + 7.3;
        }
        flatN = normalize( vec3( dn.x * 0.22 * uRain, 1.0, dn.y * 0.22 * uRain ) );
      }
      normal = normalize( mix( normal, ( viewMatrix * vec4( flatN, 0.0 ) ).xyz, pud * 0.96 ) );
    #endif
  }
#endif`;

// ---------- 环境光强度 ----------
C.envmap_physical_pars_fragment = C.envmap_physical_pars_fragment.replaceAll('* envMapIntensity', '* envMapIntensity * uEnvI');

// ---------- 阴影：近景 PCSS + 远景 PCF ----------
C.shadowmap_pars_fragment += `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
  float shIGN( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
  vec2 shVogel( float i, float n, float r ) { float a = i * 2.399963 + r; return sqrt( ( i + 0.5 ) / n ) * vec2( cos( a ), sin( a ) ); }
  float shSoft( sampler2D m, vec3 c, vec2 slope, float W, float bias, float rnd, float minR, float maxR, bool search ) {
    float R = minR;
    float zr = c.z + bias;
    if ( search ) {
      float zb = 0.0, nb = 0.0; float sr = maxR * 0.9;
      for ( int i = 0; i < 8; i ++ ) {
        vec2 o = shVogel( float( i ), 8.0, rnd ) * sr;
        float d = unpackRGBAToDepth( textureLod( m, c.xy + o / W, 0.0 ) );
        if ( d < zr + dot( o, slope ) - 0.00012 ) { zb += d; nb += 1.0; }
      }
      if ( nb < 0.5 ) return 1.0;
      R = clamp( ( zr - zb / nb ) * uShRange.x * 0.03 * uShSoft, minR, maxR );
    }
    float s = 0.0;
    for ( int i = 0; i < 14; i ++ ) {
      vec2 o = shVogel( float( i ), 14.0, rnd ) * R;
      s += step( zr + dot( o, slope ), unpackRGBAToDepth( textureLod( m, c.xy + o / W, 0.0 ) ) );
    }
    return s / 14.0;
  }
  float sunShadow( vec3 wn ) {
    float nl = dot( wn, uSunDir );
    #ifndef LEAF
      if ( nl <= 0.0 ) return 0.0;
      vec2 slope = clamp( vec2( dot( wn, uSunRight ), dot( wn, uSunUp ) ) / max( nl, 0.12 ), - 5.0, 5.0 ); float lb = 0.0;
    #else
      vec2 slope = vec2( 0.0 ); float lb = 0.0007;
    #endif
    float rnd = shIGN( gl_FragCoord.xy ) * 6.2831853;
    vec3 a = vDirectionalShadowCoord[ 0 ].xyz; vec2 e = abs( a.xy - 0.5 ) * 2.0;
    float edge = smoothstep( 0.86, 0.98, max( e.x, e.y ) );
    float s = 1.0;
    if ( edge < 1.0 ) s = shSoft( directionalShadowMap[ 0 ], a, slope / uShRange.x, uShW.x, directionalLightShadows[ 0 ].shadowBias - lb, rnd, 0.028, 0.7, true );
    if ( edge > 0.0 ) {
      vec3 b = vDirectionalShadowCoord[ 1 ].xyz; vec2 e2 = abs( b.xy - 0.5 ) * 2.0;
      float s2 = max( e2.x, e2.y ) < 0.995 ? shSoft( directionalShadowMap[ 1 ], b, slope / uShRange.y, uShW.y, directionalLightShadows[ 1 ].shadowBias - lb, rnd, 0.22, 0.22, false ) : 1.0;
      s = mix( s, s2, edge );
    }
    return s;
  }
#endif`;

// ---------- 灯光：太阳（合并级联）+ 解析式路灯 ----------
C.lights_pars_begin += `
float cloudShade( vec3 p ) {
  vec2 q = ( p.xz + uSunDir.xz / max( uSunDir.y, 0.2 ) * ( 160.0 - p.y ) ) * 0.0085 + uTime * vec2( 0.012, 0.007 );
  float n = cNoise( q ) * 0.65 + cNoise( q * 2.3 + 4.1 ) * 0.35;
  return 1.0 - uCloudSh * smoothstep( 0.42, 0.72, n );
}`;
{
  const src = C.lights_fragment_begin;
  const a = src.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  const b = src.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  C.lights_fragment_begin = src.slice(0, a) + `
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  {
    directLight.direction = directionalLights[ 0 ].direction;
    directLight.color = directionalLights[ 0 ].color;
    directLight.visible = true;
    float sunVis = 1.0;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
      if ( receiveShadow ) sunVis = sunShadow( inverseTransformDirection( nonPerturbedNormal, viewMatrix ) );
    #endif
    #ifdef USE_FOG
      sunVis *= cloudShade( vWPos );
    #endif
    directLight.color *= sunVis;
    #ifdef LEAF
      float lt = pow( saturate( dot( - geometryViewDir, directLight.direction ) ), 3.0 ) * 0.9 + 0.28;
      reflectedLight.directDiffuse += directLight.color * lt * RECIPROCAL_PI * material.diffuseColor * vec3( 1.25, 1.2, 0.55 );
    #endif
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
#endif
#if defined( RE_Direct ) && defined( USE_FOG )
  if ( uNight > 0.01 && vWPos.y < 14.0 ) {
    vec2 g = vWPos.xz + 140.0;
    vec2 ri = clamp( floor( g / 56.0 + 0.5 ), 0.0, 5.0 );
    vec2 rl = g - ri * 56.0;
    for ( int ax = 0; ax < 2; ax ++ ) {
      float across = ax == 0 ? rl.y : rl.x;
      float fade = smoothstep( 21.0, 13.0, abs( across ) );
      if ( fade <= 0.0 ) continue;
      float al = ax == 0 ? g.x : g.y; float cj = floor( al / 56.0 ); float off = al - cj * 56.0;
      vec2 cand = off < 19.0 ? vec2( - 19.0, 19.0 ) : ( off < 37.0 ? vec2( 19.0, 37.0 ) : vec2( 37.0, 75.0 ) );
      for ( int k = 0; k < 2; k ++ ) {
        float lp = cj * 56.0 + ( k == 0 ? cand.x : cand.y );
        if ( lp < 5.0 || lp > 275.0 ) continue;
        for ( int s = 0; s < 2; s ++ ) {
          float sz = s == 0 ? 4.95 : - 4.95;
          vec3 L = ax == 0 ? vec3( lp - g.x, 6.2 - vWPos.y, sz - rl.y ) : vec3( sz - rl.x, 6.2 - vWPos.y, lp - g.y );
          float d2 = dot( L, L ); if ( d2 > 420.0 ) continue; L /= sqrt( d2 );
          float at = smoothstep( 0.16, 0.8, L.y ) / ( d2 + 2.0 ) * fade * smoothstep( 420.0, 200.0, d2 );
          directLight.direction = normalize( ( viewMatrix * vec4( L, 0.0 ) ).xyz );
          directLight.color = uLampCol * at * uNight;
          RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
        }
      }
    }
    for ( int i = 0; i < 6; i ++ ) {
      vec3 L = uLampX[ i ] - vWPos; float d2 = dot( L, L ); if ( d2 > 420.0 ) continue; L /= sqrt( d2 );
      directLight.direction = normalize( ( viewMatrix * vec4( L, 0.0 ) ).xyz );
      directLight.color = uLampCol * uNight * smoothstep( 0.16, 0.8, L.y ) / ( d2 + 2.0 ) * smoothstep( 420.0, 200.0, d2 );
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
  }
#endif
` + src.slice(b);
}

// ---------- 透明玻璃：高光不随透明度衰减 ----------
C.opaque_fragment = C.opaque_fragment.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', `
#ifdef GLASS
  {
    float gl = clamp( luminance( totalSpecular ), 0.0, 1.0 );
    float ga = clamp( diffuseColor.a + gl * ( 1.0 - diffuseColor.a ), 0.0, 1.0 );
    outgoingLight = ( totalDiffuse * diffuseColor.a + totalSpecular + totalEmissiveRadiance ) / max( ga, 0.05 );
    diffuseColor.a = ga;
  }
#endif
gl_FragColor = vec4( outgoingLight, diffuseColor.a );`);

// ---------- 太阳光照装置 ----------
export class SunRig {
  constructor(scene) {
    this.scene = scene;
    this.dir = new THREE.Vector3(0.4, 0.8, 0.3).normalize();
    this.x = new THREE.Vector3(); this.y = new THREE.Vector3();
    const make = (half, size, bias, nb) => {
      const l = new THREE.DirectionalLight(0xffffff, 1);
      l.castShadow = true;
      l.shadow.mapSize.set(size, size);
      const c = l.shadow.camera;
      c.left = -half; c.right = half; c.top = half; c.bottom = -half; c.near = 0; c.far = 460;
      l.shadow.bias = bias; l.shadow.normalBias = nb;
      l.userData.half = half;
      scene.add(l, l.target);
      return l;
    };
    this.near = make(45, 4096, -0.0001, 0.025); this.near.userData.back = 230;
    this.far = make(215, 4096, -0.0004, 0.12);
    this.far.shadow.autoUpdate = false;
    GU.uShW.value.set(90, 430);
  }
  setSize(n) {
    for (const l of [this.near, this.far]) {
      if (l.shadow.mapSize.x === n) continue;
      l.shadow.mapSize.set(n, n);
      if (l.shadow.map) { l.shadow.map.dispose(); l.shadow.map = null; }
    }
    this.farDirty = true;
  }
  setNearHalf(h) {
    const c = this.near.shadow.camera;
    if (this.near.userData.half === h) return;
    this.near.userData.half = h;
    c.left = -h; c.right = h; c.top = h; c.bottom = -h; c.updateProjectionMatrix();
    GU.uShW.value.x = h * 2;
  }
  setSun(dir, color, intensity) {
    this.dir.copy(dir).normalize();
    for (const l of [this.near, this.far]) { l.color.copy(color); l.intensity = intensity; }
    this.x.crossVectors(new THREE.Vector3(0, 1, 0), this.dir).normalize();
    this.y.crossVectors(this.dir, this.x).normalize();
    GU.uSunDir.value.copy(this.dir); GU.uSunRight.value.copy(this.x); GU.uSunUp.value.copy(this.y);
    this.farDirty = true;
    // 近景级联只覆盖“能投影到此处”的一侧，减少无效投影体
    const bk = Math.max(80, Math.min(240, 66 / Math.max(this.dir.y, 0.05))), nc = this.near.shadow.camera;
    this.near.userData.back = bk; nc.far = bk + 55; nc.updateProjectionMatrix(); GU.uShRange.value.x = nc.far;
    this.place(this.far, 0, 0);
  }
  place(l, fx, fz) {
    const tx = l.userData.half * 2 / l.shadow.mapSize.x;
    const f = new THREE.Vector3(fx, 0, fz);
    const a = f.dot(this.x), b = f.dot(this.y);
    f.addScaledVector(this.x, Math.round(a / tx) * tx - a).addScaledVector(this.y, Math.round(b / tx) * tx - b);
    l.target.position.copy(f); l.position.copy(f).addScaledVector(this.dir, l.userData.back || 230);
    l.target.updateMatrixWorld(); l.updateMatrixWorld();
  }
  follow(x, z) { this.place(this.near, x, z); }
  /** 全城静态阴影：隐藏动态物体后渲染一次 */
  bakeFar(renderer, scene, camera, dynamics) {
    if (!this.farDirty) return;
    this.farDirty = false;
    const vis = dynamics.map(o => o.visible);
    dynamics.forEach(o => { o.visible = false; });
    this.far.shadow.needsUpdate = true;
    if (!this._rt) this._rt = new THREE.WebGLRenderTarget(4, 4);
    renderer.setRenderTarget(this._rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    dynamics.forEach((o, i) => { o.visible = vis[i]; });
  }
}
