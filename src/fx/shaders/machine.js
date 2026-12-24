// Makine kasasının malzemesi: yarı parlak boyalı metal ve cilalı plastik. Boya dokusu
// (kasa çizimi) rengi, kabartma haritası (kasalar/kabartma.js) eğimi ve parlaklığı verir.
// Tavan armatürü, masa lambası, pencere, geçen projektör ve üç ekranın ışığı yüzeye vurur.
import * as THREE from 'three';
import { LIGHT, VERT_WORLD, lightUniforms } from './common.js';

// Kameranın arkasında kalan, hiç görünmeyen taraf: solda buzlu cam bölme ve sorgucunun tavan
// ışığı. Yalnızca parlak yüzeylerde ve tüp camlarında yansıma olarak görünür.
export const FRONT_ENV = /* glsl */ `
vec3 frontEnv(vec3 p, vec3 r, float rough){
  if (r.z <= 0.02) return vec3(0.0);
  float s = 0.03 + rough * 0.9;
  vec3 h = p + r * ((3.0 - p.z) / r.z);
  vec2 q = abs(h.xy - vec2(-1.7, 1.95)) - vec2(0.75, 0.8);
  float pane = (1.0 - smoothstep(-s, s, q.x)) * (1.0 - smoothstep(-s, s, q.y));
  vec3 c = vec3(0.95, 1.12, 1.2) * pane * mix(0.45, 1.0, clamp((h.y - 1.15) / 1.6, 0.0, 1.0));
  if (r.y > 0.02) {
    vec3 u = p + r * ((3.2 - p.y) / r.y);
    vec2 l = abs(u.xz - vec2(0.0, 1.7)) - vec2(1.3, 0.22);
    c += vec3(1.0, 0.93, 0.82) * 2.2 * (1.0 - smoothstep(-s * 0.5, s, max(l.x, l.y))) / (1.0 + rough * 4.0);
  }
  return c * uLampI;
}
`;

export function machineMaterial(map, relief, { screens, colors, px, tint = '#ffffff', crt }) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      ...lightUniforms, uCrtPos: crt.uCrtPos, uCrtColor: crt.uCrtColor,
      map: { value: map }, tRelief: { value: relief },
      uTint: { value: new THREE.Color(tint) },
      uPx: { value: new THREE.Vector2(px[0], px[1]) },
      uScr: { value: screens.map((s) => new THREE.Vector4(s.x + s.w / 2, s.y + s.h / 2, s.w / 2, s.h / 2)) }, // tuval pikseli
      uScrColor: { value: colors.map((c) => new THREE.Color(c)) },
      uScrI: { value: 0 },
      uKey: { value: new THREE.Vector3(0, 0, 0) },   // yanan tuş: x, y (piksel), parlaklık
    },
    vertexShader: VERT_WORLD,
    fragmentShader: /* glsl */ `
      ${LIGHT}
      ${FRONT_ENV}
      uniform sampler2D map, tRelief; uniform vec3 uTint, uScrColor[3], uKey, uCrtPos, uCrtColor; uniform vec4 uScr[3];
      uniform vec2 uPx; uniform float uScrI;
      varying vec2 vUv; varying vec3 vWorld; varying vec3 vN;
      void main(){
        vec4 tex = texture2D(map, vUv);
        if (tex.a < 0.02) discard;
        vec4 m = texture2D(tRelief, vUv);
        vec2 s = (m.xy * 255.0 - 128.0) / 127.0;
        vec3 N = normalize(vec3(s, sqrt(max(1.0 - dot(s, s), 0.02))));
        vec3 V = normalize(cameraPosition - vWorld), R = reflect(-V, N);
        float ao = m.z, metal = smoothstep(0.84, 0.92, m.w), gloss = min(m.w / 0.8, 1.0), rough = mix(0.8, 0.06, gloss);

        // boya: yukarı bakan pahlar ışık alır, aşağı bakanlar kararır; alt taraf masaya yaklaştıkça söner
        float up = max(N.y, 0.0), dn = max(-N.y, 0.0);
        vec3 light = uTint * 0.72 * (0.95 + 0.35 * N.y) + uLampColor * lamp(vWorld) * (1.22 + 0.7 * up - 0.95 * dn);
        light += uLampColor * uLampI * 0.3 * max(dot(N, normalize(vec3(-0.35, 0.62, 0.7))) - 0.7, 0.0);
        light *= mix(0.78, 1.1, smoothstep(0.76, 1.55, vWorld.y));
        light += roomLight(vWorld, N);
        vec3 tl = vWorld - uTaskPos; // soldaki sıcak lamba kasayı yandan yalar
        light += uTaskColor * uTaskI * (0.05 + 0.22 * max(-N.x, 0.0)) / (0.3 + dot(tl, tl));
        vec3 spec = roomEnv(vWorld, R, rough) * 1.5 + frontEnv(vWorld, R, rough);

        // ekranların ve yanan tuşun ışığı: içe eğimli çerçeveye vurur, kasaya hafifçe sızar
        vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uPx;
        for (int i = 0; i < 3; i++) {
          vec2 q = p - uScr[i].xy, e = clamp(q, -uScr[i].zw, uScr[i].zw) - q;
          float d = length(e);
          vec3 L = normalize(vec3(e.x, -e.y, 9.0 + d * 0.12));
          float fall = uScrI / (1.0 + d * d * 0.0035);
          light += uScrColor[i] * fall * (0.12 + 1.2 * max(dot(N, L) - 0.3, 0.0));
          spec += uScrColor[i] * fall * pow(max(dot(N, normalize(L + V)), 0.0), mix(6.0, 60.0, gloss)) * gloss * 2.4 * smoothstep(60.0, 8.0, d);
        }
        vec3 tc = vWorld - uCrtPos;
        light += uCrtColor * uScrI * 0.4 / (1.0 + dot(tc, tc) * 16.0);
        vec2 k = p - uKey.xy; float kd = max(length(k) - 20.0, 0.0);
        light += vec3(1.0, 0.72, 0.36) * uKey.z / (1.0 + kd * kd * 0.004);

        float nv = clamp(dot(N, V), 0.0, 1.0);
        vec3 F0 = mix(vec3(0.06 + 0.06 * gloss), tex.rgb * 1.3, metal);
        vec3 F = F0 + (1.0 - F0) * gloss * pow(1.0 - nv, 5.0);
        vec3 col = tex.rgb * light * ao * (1.0 - 0.45 * metal) + spec * F * mix(0.35, 1.0, ao);
        // arkadan gelen şehir ışığı ve projektör üst kenarı yalar
        col += (uWinColor * uWinI * 0.05 + uBeamColor * uBeamI * 0.35) * smoothstep(0.45, 0.9, s.y) * (0.3 + tex.rgb);
        gl_FragColor = vec4(col, tex.a);
      }`,
  });
}
