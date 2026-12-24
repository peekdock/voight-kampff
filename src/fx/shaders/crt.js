// CRT ekran shader'ı: bombe, tarama çizgileri, fosfor, renk kayması,
// kayan parazit bandı, sinyal bozulması, açılış/kapanış çizgisi. opts.under verilirse
// (ana ekran) map saydam arayüzdür, altında o doku (göz) görünür.
import * as THREE from 'three';
import { NOISE, LIGHT, VERT_WORLD, lightUniforms } from './common.js';
import { FRONT_ENV } from './machine.js';

export function crtMaterial(map, opts = {}) {
  const o = {
    curvature: 3.4, scan: 0.55, lines: 240, chroma: 1.2, noise: 0.04, roll: 0.07,
    tint: '#e4f7e8', bright: 1.3, mask: 0.12, reflect: 0.06, under: null, ...opts,
  };
  return new THREE.ShaderMaterial({
    defines: o.under ? { UNDER: 1 } : {},
    uniforms: {
      ...lightUniforms,
      map: { value: map },
      tUnder: { value: o.under },
      uUnder: { value: 0 },
      uTime: { value: 0 },
      uPower: { value: 0 },
      uGlitch: { value: 0 },
      uRoll: { value: o.roll },
      uCurv: { value: o.curvature },
      uScan: { value: o.scan },
      uLines: { value: o.lines },
      uChroma: { value: o.chroma },
      uNoise: { value: o.noise },
      uBright: { value: o.bright },
      uTint: { value: new THREE.Color(o.tint) },
      uMask: { value: o.mask },
      uReflect: { value: o.reflect },
      uFlicker: { value: 0.03 },
      uMotion: { value: 1 },
    },
    vertexShader: VERT_WORLD,
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${LIGHT}
      ${FRONT_ENV}
      uniform sampler2D map, tUnder; uniform float uUnder;
      uniform float uTime, uPower, uGlitch, uRoll, uCurv, uScan, uLines, uChroma, uNoise, uBright, uMask, uReflect, uFlicker, uMotion;
      uniform vec3 uTint;
      varying vec2 vUv; varying vec3 vWorld;

      #ifdef UNDER
        vec3 pic(vec2 uv){ vec4 ui = texture2D(map, uv); return ui.rgb + texture2D(tUnder, uv).rgb * uUnder * (1.0 - ui.a); }
      #else
        vec3 pic(vec2 uv){ return texture2D(map, uv).rgb; }
      #endif

      vec2 bend(vec2 uv){
        uv = uv * 2.0 - 1.0;
        vec2 off = abs(uv.yx) / vec2(uCurv, uCurv * 0.85);
        uv = uv + uv * off * off;
        return uv * 0.5 + 0.5;
      }

      void main(){
        vec2 uv = bend(vUv);
        float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
        float t = uTime * uMotion;

        // açılış: önce parlak yatay çizgi, sonra dikey açılma
        float p = clamp(uPower, 0.0, 1.0);
        float openY = smoothstep(0.3, 0.9, p);
        float openX = smoothstep(0.02, 0.3, p);
        float xMask = 1.0 - smoothstep(openX * 0.5, openX * 0.5 + 0.02, abs(uv.x - 0.5));
        float halfH = mix(0.003, 0.5, openY);
        float yMask = 1.0 - smoothstep(halfH, halfH + 0.01, abs(uv.y - 0.5));
        float vy = (uv.y - 0.5) * (0.5 / halfH) + 0.5;

        // sinyal bozulması: satır bantlarında yatay kayma
        float band = floor(uv.y * 48.0 + floor(t * 9.0) * 7.0);
        float jump = step(0.82, hash12(vec2(band, floor(t * 17.0))));
        float g = uGlitch * (hash12(vec2(band * 1.7, floor(t * 23.0))) - 0.5) * jump;
        float wobble = sin(uv.y * 140.0 + t * 40.0) * uGlitch * 0.004;
        vec2 suv = vec2(uv.x + g * 0.18 + wobble, mix(0.5, vy, openY));
        suv.y += uGlitch * 0.05 * step(0.9, hash12(vec2(floor(t * 11.0), 3.0))) * (hash12(vec2(floor(t * 11.0), 9.0)) - 0.5);

        float ca = (uChroma + uGlitch * 6.0) / 640.0;
        vec3 col;
        col.r = pic(suv + vec2(ca, 0.0)).r;
        col.g = pic(suv).g;
        col.b = pic(suv - vec2(ca, 0.0)).b;
        // fosfor yayılması
        vec3 halo = pic(suv + vec2(0.0, 1.5 / uLines)) + pic(suv - vec2(0.0, 1.5 / uLines));
        col = mix(col, halo * 0.5, 0.22);
        col *= uTint;

        float sl = 0.5 + 0.5 * sin(uv.y * uLines * 3.14159265);
        col *= mix(1.0, 0.45 + 0.75 * sl, uScan);
        float m = 0.5 + 0.5 * sin(uv.x * uLines * 4.0 * 3.14159265);
        col *= 1.0 - uMask * m;

        // kayan parazit bandı
        float roll = fract(t * uRoll);
        float rb = exp(-pow((uv.y - roll) * 14.0, 2.0));
        col += vec3(0.05, 0.07, 0.06) * rb;
        col *= 1.0 - rb * 0.1;

        // kar
        float sn = hash12(uv * vec2(640.0, 480.0) + fract(t * 7.3) * 91.0);
        col += (sn - 0.5) * (uNoise + uGlitch * 0.25);

        // tüp kenarı kararması
        vec2 q = uv * (1.0 - uv.yx);
        float vig = pow(clamp(q.x * q.y * 18.0, 0.0, 1.0), 0.35);
        col *= vig;

        float flick = 1.0 - uFlicker * hash12(vec2(floor(t * 50.0), 1.0)) * uMotion;
        col *= uBright * flick;

        col *= mix(yMask * xMask, 1.0, openY) * smoothstep(0.0, 0.04, p);
        // açılış çizgisinin parlaması
        col += vec3(0.7, 1.0, 0.85) * (1.0 - openY) * yMask * xMask * smoothstep(0.0, 0.08, p) * 2.2;

        col *= inside;
        // cam yansıması (tüp kapalıyken de görünür); bombeli görüntünün dışı tam siyah
        vec3 N = normalize(vec3((vUv - 0.5) * vec2(0.8, 0.62), 1.0)), V = normalize(cameraPosition - vWorld);
        col += (frontEnv(vWorld, reflect(-V, N), 0.45) * 0.7 + vec3(0.1, 0.13, 0.13) * vUv.y) * uReflect * inside;
        gl_FragColor = vec4(max(col, 0.0), 1.0);
      }`,
  });
}
