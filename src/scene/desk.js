// Masa üstü: yarı parlak koyu metal. Odanın gerçek (düzlemsel) yansımasını taşır: ekranlar,
// pencere ve lamba masaya vurur. Sahne bunun için küçük bir dokuya ikinci kez çizilir;
// düşük kalitede (telefon) bu doku ve bulanıklık örnekleri daha azdır.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { NOISE, LIGHT, VERT_WORLD, lightUniforms } from '../fx/shaders/common.js';
import { crtUniforms } from '../fx/materials.js';

const FRAG = /* glsl */ `
  ${NOISE}
  ${LIGHT}
  uniform sampler2D map, tDiffuse; uniform float uCrtI; uniform vec3 uCrtPos, uCrtColor;
  varying vec2 vUv; varying vec3 vWorld; varying vec3 vN; varying vec4 vProj;
  void main(){
    vec3 n = vec3(0.0, 1.0, 0.0), V = normalize(cameraPosition - vWorld);
    vec3 tex = texture2D(map, vUv).rgb;
    vec3 toCrt = vWorld - uCrtPos;
    float crt = uCrtI * smoothstep(-0.12, 0.06, toCrt.z) / (1.0 + dot(toCrt, toCrt) * 22.0);
    vec3 col = tex * (vec3(0.34) + uLampColor * lamp(vWorld) * 0.8 + uCrtColor * crt * 1.8 + roomLight(vWorld, n));

    // silinmiş, parmak izli yüzey: parlaklık yer yer değişir
    float worn = fbm(vWorld.xz * vec2(2.3, 3.1)), wipe = vnoise(vWorld.xz * vec2(1.4, 9.0) + worn * 3.0);
    float gloss = mix(0.55, 1.0, smoothstep(0.25, 0.7, worn)) * mix(0.82, 1.0, wipe);
    float F = 0.1 + 0.9 * pow(1.0 - clamp(V.y, 0.0, 1.0), 3.2);
    vec2 uv = vProj.xy / vProj.w, px = vec2(1.0, 1.0) / vec2(textureSize(tDiffuse, 0));
    vec3 r = vec3(0.0); float a = 0.6, sum = 0.0;
    float spread = mix(6.0, 2.2, gloss) * SPREAD;
    for (int i = 0; i < TAPS; i++) {
      float k = (float(i) + 0.5) / float(TAPS), w = 1.0 - k * 0.6;
      vec2 o = vec2(cos(a), sin(a) * 2.6) * sqrt(k) * spread * px;   // düşey yönde uzayan bulanıklık
      r += min(texture2D(tDiffuse, uv + o, 1.2).rgb, vec3(3.0)) * w; sum += w; a += 2.3999632;
    }
    r /= sum;
    // kenar: yuvarlatılmış metal pah, tepedeki ve penceredeki ışığı ince bir çizgi gibi yakalar
    vec2 q = abs(vUv - 0.5) * 2.0 * HALF - (HALF - ROUND);
    float e = ROUND - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0);
    float bevel = 1.0 - smoothstep(0.007, 0.011, e), groove = smoothstep(0.009, 0.012, e) * (1.0 - smoothstep(0.014, 0.02, e));
    vec2 o = q.x > q.y ? vec2(sign(vUv.x - 0.5), 0.0) : vec2(0.0, sign(0.5 - vUv.y)); // pahın baktığı yön (x, z)
    vec3 trim = vec3(0.3, 0.29, 0.27) * (vec3(0.25) + uLampColor * lamp(vWorld) * 0.9 + roomLight(vWorld, normalize(vec3(o.x * 0.75, 1.0, o.y * 0.75))));
    gl_FragColor = vec4(mix((col + r * F * gloss * 1.15) * (1.0 - groove * 0.6), trim, bevel), 1.0);
  }`;

const VERT = VERT_WORLD
  .replace('void main(){', 'uniform mat4 textureMatrix; varying vec4 vProj;\nvoid main(){\n  vProj = textureMatrix * vec4(position, 1.0);');

// Köşeleri yuvarlak dikdörtgen; doku koordinatları bütün levhaya yayılır.
function slab(w, h, r) {
  const s = new THREE.Shape(), x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0).lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2)
    .lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI).lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  const g = new THREE.ShapeGeometry(s, 10), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}

export class Desk {
  constructor(map, w, h, { high = true, r = 0.09 } = {}) {
    this.hide = []; // yansımada çizilmeyenler (sis perdeleri, toz)
    this.res = high ? 0.5 : 0.36;
    const m = this.mesh = new Reflector(slab(w, h, r), {
      textureWidth: 640, textureHeight: 360, multisample: 0, clipBias: 0.002,
      shader: { uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } }, vertexShader: VERT, fragmentShader: FRAG },
    });
    Object.assign(m.material.uniforms, { map: { value: map }, ...lightUniforms, ...crtUniforms }); // ortak ışıklar kopyalanmadan bağlanır
    m.material.defines = { ...(high ? { TAPS: 12, SPREAD: '1.0' } : { TAPS: 6, SPREAD: '0.7' }), HALF: `vec2(${(w / 2).toFixed(3)}, ${(h / 2).toFixed(3)})`, ROUND: r.toFixed(3) };
    const rt = this.target = m.getRenderTarget();
    rt.texture.generateMipmaps = true;
    rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
    const draw = m.onBeforeRender;
    m.onBeforeRender = (...args) => {
      const on = this.hide.filter((o) => o.visible);
      for (const o of on) o.visible = false;
      draw.apply(m, args);
      for (const o of on) o.visible = true;
    };
  }

  // w, h: tuvalin gerçek pikseli
  resize(w, h) { this.target.setSize(Math.max(2, Math.round(w * this.res)), Math.max(2, Math.round(h * this.res))); }
}
