// Sahnede kullanılan özel malzemeler. Hepsi ışıksız (unlit) ve ortak
// floresan armatür / CRT uniform'larını paylaşır.
import * as THREE from 'three';
import { NOISE, LIGHT, VERT_WORLD, lightUniforms } from './shaders/common.js';

// CRT'nin yeşil ışığının çevreye sızması için ortak uniform'lar.
export const crtUniforms = {
  uCrtPos: { value: new THREE.Vector3(0, 1.05, -0.4) },
  uCrtColor: { value: new THREE.Color('#7dffc4') },
  uCrtI: { value: 0.0 },
};

export const roomUniforms = {
  uTime: { value: 0 },
};

const shared = () => ({ ...lightUniforms, ...crtUniforms, ...roomUniforms });

// Duvarlar, masa, makine, objeler: doku × (ortam + floresan + CRT sızıntısı).
export function litMaterial(map, {
  ambient = 0.35, lamp = 1.0, crt = 1.0, tint = '#ffffff', transparent = true,
  alphaTest = 0.0, emissiveMap = null, side = THREE.FrontSide,
  shell = false, room = 1, // shell: duvar/tavan (köşe gölgesi, dip ışığı); room: pencere, masa lambası, projektör payı
} = {}) {
  return new THREE.ShaderMaterial({
    defines: shell ? { SHELL: 1 } : {},
    transparent,
    side,
    depthWrite: !transparent || alphaTest > 0.4,
    uniforms: {
      ...shared(),
      map: { value: map },
      emissiveMap: { value: emissiveMap },
      uHasEmissive: { value: emissiveMap ? 1 : 0 },
      uAmb: { value: ambient },
      uLampK: { value: lamp },
      uCrtK: { value: crt },
      uRoomK: { value: room },
      uTint: { value: new THREE.Color(tint) },
      uAlphaTest: { value: alphaTest },
      uOpacity: { value: 1 },
    },
    vertexShader: VERT_WORLD,
    fragmentShader: /* glsl */ `
      ${LIGHT}
      uniform sampler2D map; uniform sampler2D emissiveMap; uniform float uHasEmissive;
      uniform float uAmb, uLampK, uCrtK, uRoomK, uAlphaTest, uOpacity, uCrtI;
      uniform vec3 uTint, uCrtPos, uCrtColor;
      varying vec2 vUv; varying vec3 vWorld; varying vec3 vN;
      void main(){
        vec4 tex = texture2D(map, vUv);
        if (tex.a < uAlphaTest) discard;
        vec3 toCrt = vWorld - uCrtPos;
        float front = smoothstep(-0.12, 0.06, toCrt.z);
        float crt = uCrtI * front / (1.0 + dot(toCrt, toCrt) * 22.0);
        vec3 light = uTint * uAmb + uLampColor * lamp(vWorld) * uLampK;
        #ifdef SHELL
        light *= roomAO(vWorld, vN);
        light += coveLight(vWorld, vN);
        #endif
        light += uCrtColor * crt * uCrtK + roomLight(vWorld, vN) * uRoomK;
        vec3 col = tex.rgb * light;
        if (uHasEmissive > 0.5) col += texture2D(emissiveMap, vUv).rgb;
        gl_FragColor = vec4(col, tex.a * uOpacity);
      }`,
  });
}

// Havada asılı ince duman/toz perdesi: gürültü × armatür ışığı, toplamalı.
export function fogMaterial({ density = 0.2, scale = 0.55, speed = 1, seed = 0, ambient = 0.05, lampK = 0.6, color = '#9fb9b4' } = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      ...shared(),
      uDensity: { value: density },
      uScale: { value: scale },
      uSpeed: { value: speed },
      uSeed: { value: seed },
      uFogAmb: { value: ambient },
      uFogLamp: { value: lampK },
      uFogColor: { value: new THREE.Color(color) },
    },
    vertexShader: VERT_WORLD,
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${LIGHT}
      uniform float uTime, uDensity, uScale, uSpeed, uSeed, uFogAmb, uFogLamp, uCrtI;
      uniform vec3 uFogColor, uCrtPos, uCrtColor;
      varying vec2 vUv; varying vec3 vWorld;
      void main(){
        float t = uTime * uSpeed;
        vec2 p = vWorld.xy * uScale + vec2(uSeed * 3.1 + t * 0.03, uSeed * 1.7 - t * 0.01);
        vec2 warp = vec2(fbm(p + vec2(0.0, t * 0.02)), fbm(p + vec2(5.2, 1.3) - t * 0.015));
        float n = smoothstep(0.3, 0.95, fbm(p + warp * 1.6));
        float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x)
                   * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
        vec3 toCrt = vWorld - uCrtPos;
        float crt = uCrtI / (1.0 + dot(toCrt, toCrt) * 10.0);
        vec3 col = uFogColor * uFogAmb + uLampColor * lamp(vWorld) * uFogLamp * 0.35 + uCrtColor * crt * 0.4;
        // projektörün ve masa lambasının havadaki hüzmesi
        vec3 shaft = uBeamColor * uBeamI * beamMask(vWorld) * 0.16 + uTaskColor * uTaskI * taskCone(vWorld) * 0.03;
        col += uWinColor * uWinI * 0.012 * exp(-(vWorld.z + 4.2) * 0.6);
        gl_FragColor = vec4((col * n + shaft * (0.35 + 0.65 * n)) * edge * uDensity, 1.0);
      }`,
  });
}

// 3B eşyalar (masa lambası, çakmak, kupa, küllük, pervane): normal ve pürüz haritalı,
// odanın ışıklarını ve kaba yansımasını (roomEnv) kullanır. Harita verilmezse düz renk.
const BLANK = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); BLANK.needsUpdate = true;
export function propMaterial({ map = null, normalMap = null, roughMap = null, color = '#ffffff', rough = 0.5, metal = 0, emissive = '#000000', glow = 0, ambient = 0.3, side = THREE.FrontSide } = {}) {
  return new THREE.ShaderMaterial({
    defines: normalMap ? { BUMPY: 1 } : {},
    side,
    uniforms: {
      ...shared(),
      map: { value: map ?? BLANK }, normalMap: { value: normalMap ?? BLANK }, roughMap: { value: roughMap ?? BLANK },
      uColor: { value: new THREE.Color(color) }, uRough: { value: rough }, uMetal: { value: metal }, uAmb: { value: ambient },
      uEmissive: { value: new THREE.Color(emissive) }, uGlow: { value: glow },
    },
    vertexShader: VERT_WORLD,
    fragmentShader: /* glsl */ `
      ${LIGHT}
      uniform sampler2D map, normalMap, roughMap;
      uniform vec3 uColor, uEmissive, uCrtPos, uCrtColor; uniform float uRough, uMetal, uAmb, uGlow, uCrtI;
      varying vec2 vUv; varying vec3 vWorld; varying vec3 vN;
      void main(){
        vec3 V = normalize(cameraPosition - vWorld), N = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
        #ifdef BUMPY
        {
          vec3 m = texture2D(normalMap, vUv).xyz * 2.0 - 1.0; m.y = -m.y;
          vec3 q0 = dFdx(vWorld), q1 = dFdy(vWorld); vec2 s0 = dFdx(vUv), s1 = dFdy(vUv);
          vec3 a = cross(q1, N), b = cross(N, q0), T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
          float det = max(dot(T, T), dot(B, B)), k = det == 0.0 ? 0.0 : inversesqrt(det);
          N = normalize(T * (m.x * k) + B * (m.y * k) + N * m.z);
        }
        #endif
        vec3 orm = texture2D(roughMap, vUv).rgb;
        vec3 base = texture2D(map, vUv).rgb * uColor;
        float rough = clamp(orm.g * uRough, 0.05, 1.0), metal = orm.b * uMetal;
        vec3 toLamp = normalize(uLampPos - vWorld), toCrt = uCrtPos - vWorld;
        float crt = uCrtI / (1.0 + dot(toCrt, toCrt) * 9.0) * clamp(dot(N, normalize(toCrt)), 0.0, 1.0);
        vec3 light = vec3(uAmb) * (0.6 + 0.4 * N.y) + uLampColor * lamp(vWorld) * (clamp(dot(N, toLamp), 0.0, 1.0) * 0.85 + 0.1)
                   + roomLight(vWorld, N) + uCrtColor * crt;
        float nv = clamp(dot(N, V), 0.0, 1.0);
        vec3 F0 = mix(vec3(0.045), base, metal);
        vec3 F = F0 + (vec3(1.0 - rough) * 0.9 - F0 * (1.0 - rough)) * pow(1.0 - nv, 5.0);
        vec3 col = base * (1.0 - metal) * light + roomEnv(vWorld, reflect(-V, N), rough) * F * mix(1.0, orm.r, 0.7);
        gl_FragColor = vec4(col + uEmissive * uGlow, 1.0);
      }`,
  });
}

// Basit toplamalı parıltı (lamba, gösterge ışığı).
export function glowMaterial(color = '#ffffff', intensity = 1) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uI: { value: intensity } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uI; varying vec2 vUv;
      void main(){
        float d = length(vUv - 0.5) * 2.0;
        float g = exp(-d * d * 4.0) + 0.6 * exp(-d * d * 40.0);
        gl_FragColor = vec4(uColor * g * uI, 1.0);
      }`,
  });
}

export function updateRoomTime(t) { roomUniforms.uTime.value = t; }
