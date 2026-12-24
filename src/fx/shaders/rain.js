// Pencerenin dışındaki şehir ve camdaki yağmur. Görüntü şehir atlasından gelir; bakış ışını
// cam düzlemini nerede kesiyorsa oradaki damla görüntüyü kırar. Sabit damlacıklar yavaşça
// belirip kaybolur, iri olanlar takıla takıla aşağı süzülür ve iz bırakır.
import * as THREE from 'three';
import { NOISE, lightUniforms } from './common.js';

export function cityMaterial(map, cols, rows, glassZ, high = true) {
  return new THREE.ShaderMaterial({
    defines: high ? { RAIN_HIGH: 1 } : {}, // düşük kalitede damla katmanlarının yarısı
    uniforms: {
      map: { value: map }, uCell: { value: new THREE.Vector2(1 / cols, 1 / rows) }, uOff: { value: new THREE.Vector2() },
      uTint: { value: new THREE.Color(0.82, 0.84, 0.9) }, uTime: { value: 0 }, uFlash: { value: 0 }, uRain: { value: 1 }, uGlassZ: { value: glassZ },
      uBeamDir: lightUniforms.uBeamDir, uBeamColor: lightUniforms.uBeamColor, uBeamI: lightUniforms.uBeamI,
    },
    vertexShader: 'varying vec2 vUv; varying vec3 vWorld; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vWorld=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */ `
      ${NOISE}
      uniform sampler2D map; uniform vec2 uCell, uOff; uniform vec3 uTint; uniform float uTime, uFlash, uRain, uGlassZ, uBeamI;
      uniform vec3 uBeamDir, uBeamColor;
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
      // Uzakta süzülen araç: iki far ve yanıp sönen tepe ışığı (uv; en-boy 16:9)
      vec3 craft(vec2 uv, float y, float speed, float seed){
        float t = uTime * speed + seed, lap = floor(t), k = fract(t), h = hash12(vec2(lap, seed));
        float s = h < 0.5 ? 1.0 : -1.0;
        vec2 c = vec2(s > 0.0 ? k : 1.0 - k, y + (h - 0.5) * 0.12 + sin(k * 5.0 + h * 6.0) * 0.012);
        vec2 p = (uv - c) * vec2(1.778, 1.0);
        float a = length(p), b = length(p - vec2(0.0075 * s, -0.001)), z = 0.6 + h * 0.8;
        float glow = 0.0000105 * z / (a * a + 0.0000045) + 0.0000105 * z / (b * b + 0.0000045);
        float blink = step(0.55, fract(uTime * 0.9 + h * 3.0)), e = length(p + vec2(0.009 * s, -0.004));
        return vec3(1.0, 0.86, 0.62) * min(glow, 3.0) + vec3(0.35, 0.9, 1.0) * blink * min(0.000007 / (e * e + 0.000004), 1.6);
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
        vec3 c = texture2D(map, uOff + uv * uCell).rgb;
        // görüntüdeki gri perde atılır, ışıklar ve renkler öne çıkar; ufka sıcak şehir pusu
        c = max(c - 0.036, 0.0) * 2.8;
        c = max(mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 1.7), 0.0) * uTint;
        c = c / (1.0 + c * 0.75) * 1.15;                                  // en parlak tabelalar patlamasın
        c += mix(vec3(0.085, 0.045, 0.026), vec3(0.012, 0.022, 0.04), smoothstep(0.28, 0.66, uv.y)) * 0.5;
        c += craft(uv, 0.6, 0.031, 0.3) + craft(uv, 0.5, 0.019, 4.7) * 0.6;
        // projektörün kaynağı: camın üstünde, damlalarda da parlar
        float src = max(dot(normalize(dir + vec3(d.xy * 0.5, 0.0)), -uBeamDir), 0.0);
        c += uBeamColor * uBeamI * (pow(src, 30.0) * 0.28 + pow(src, 900.0) * 1.2 + pow(src, 14000.0) * 6.0);
        float rim = d.z * smoothstep(-0.2, 0.9, d.y);                       // üst kenar gökten ışık alır
        c = c * (1.0 + d.z * 0.5) + vec3(0.32, 0.4, 0.46) * rim * 0.32 - c * d.z * smoothstep(0.1, 1.0, -d.y) * 0.6;
        // şimşek: gökyüzü yukarıdan aydınlanır
        c += vec3(0.62, 0.74, 0.95) * uFlash * (0.25 + 0.75 * vUv.y) * (0.6 + d.z);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}
