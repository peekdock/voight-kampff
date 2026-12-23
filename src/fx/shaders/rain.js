// Pencerenin dışındaki şehir ve camdaki yağmur. Görüntü şehir atlasından gelir; bakış ışını
// cam düzlemini nerede kesiyorsa oradaki damla görüntüyü kırar. Sabit damlacıklar yavaşça
// belirip kaybolur, iri olanlar takıla takıla aşağı süzülür ve iz bırakır.
import * as THREE from 'three';
import { NOISE } from './common.js';

export function cityMaterial(map, cols, rows, glassZ, high = true) {
  return new THREE.ShaderMaterial({
    defines: high ? { RAIN_HIGH: 1 } : {}, // düşük kalitede damla katmanlarının yarısı
    uniforms: {
      map: { value: map }, uCell: { value: new THREE.Vector2(1 / cols, 1 / rows) }, uOff: { value: new THREE.Vector2() },
      uTint: { value: new THREE.Color(0.82, 0.84, 0.9) }, uTime: { value: 0 }, uFlash: { value: 0 }, uRain: { value: 1 }, uGlassZ: { value: glassZ },
    },
    vertexShader: 'varying vec2 vUv; varying vec3 vWorld; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vWorld=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */ `
      ${NOISE}
      uniform sampler2D map; uniform vec2 uCell, uOff; uniform vec3 uTint; uniform float uTime, uFlash, uRain, uGlassZ;
      varying vec2 vUv; varying vec3 vWorld;
      // xy: kırılma yönü, z: damlanın içi (0–1)
      vec3 still(vec2 p, float size, float seed){
        vec2 q = p / size, id = floor(q); vec2 f = fract(q) - 0.5;
        float a = hash12(id + seed), b = hash12(id * 1.7 + seed + 9.1);
        vec2 o = f - (vec2(a, b) - 0.5) * 0.5;
        o.x += sin(q.y * 7.0 + a * 40.0) * 0.045;                          // kusurlu biçim
        float life = fract(a * 7.0 + uTime * (0.015 + b * 0.03));
        float r = (0.1 + b * 0.24) * smoothstep(0.0, 0.25, life) * (1.0 - smoothstep(0.85, 1.0, life)) * step(0.42, a);
        float m = r > 0.001 ? 1.0 - smoothstep(r * 0.72, r, length(o)) : 0.0;
        return vec3(o / max(r, 0.02) * m, m);
      }
      vec3 runner(vec2 p, float w, float seed){
        float col = floor(p.x / w), h = hash12(vec2(col, seed));
        if (h < 0.45) return vec3(0.0);
        float x = (fract(p.x / w) - 0.5) * w, H = 1.7 + h;
        float t = uTime * (0.05 + h * 0.09) + h * 31.0;
        t += 0.035 * sin(t * 9.0) + 0.02 * sin(t * 23.0 + h * 9.0);       // takılıp kayma
        float y = p.y + t, cell = floor(y / H), fy = y - cell * H;          // damla fy = 0.1'de
        x -= (hash12(vec2(col, cell + seed)) - 0.5) * w * 0.5 + (sin(p.y * 15.0 + col * 7.0) * 0.3 + sin(p.y * 37.0 + h * 50.0) * 0.14) * w * 0.35; // eğri büğrü yol
        vec2 o = vec2(x, (fy - 0.1) * 0.72);
        float r = 0.0065 + h * 0.004, m = 1.0 - smoothstep(r * 0.7, r, length(o));
        vec3 d = vec3(o / r * m, m);
        float up = fy - 0.1, fade = smoothstep(0.0, 0.012, up) * (1.0 - smoothstep(0.1, 0.55, up));
        float tr = (1.0 - smoothstep(r * 0.3, r * 0.62, abs(x))) * fade;     // ıslak iz
        d.xy += vec2(x / r, 0.0) * tr * 0.8; d.z = max(d.z, tr * 0.55);
        return d;
      }
      void main(){
        vec3 dir = vWorld - cameraPosition;
        vec2 g = (cameraPosition + dir * ((uGlassZ - cameraPosition.z) / dir.z)).xy;
        vec3 d = still(g, 0.028, 1.0) + runner(g, 0.085, 2.0);
        #ifdef RAIN_HIGH
        d += still(g + 3.7, 0.05, 5.0) * 0.9 + runner(g + 1.3, 0.14, 7.0);
        #endif
        d *= uRain;
        vec2 uv = clamp(vUv - d.xy * vec2(0.05, 0.085), 0.004, 0.996);
        vec3 c = texture2D(map, uOff + uv * uCell).rgb * uTint;
        float rim = d.z * smoothstep(-0.2, 0.9, d.y);                       // üst kenar gökten ışık alır
        c = c * (1.0 + d.z * 0.5) + vec3(0.32, 0.4, 0.46) * rim * 0.32 - c * d.z * smoothstep(0.1, 1.0, -d.y) * 0.6;
        // şimşek: gökyüzü yukarıdan aydınlanır
        c += vec3(0.62, 0.74, 0.95) * uFlash * (0.25 + 0.75 * vUv.y) * (0.6 + d.z);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}
