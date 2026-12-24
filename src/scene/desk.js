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
    gl_FragColor = vec4(col + r * F * gloss * 1.15, 1.0);
  }`;

const VERT = VERT_WORLD
  .replace('void main(){', 'uniform mat4 textureMatrix; varying vec4 vProj;\nvoid main(){\n  vProj = textureMatrix * vec4(position, 1.0);');

export class Desk {
  // front: masanın kameraya doğru uzayan ek payı (m). Doku aynı yerde kalır, bu payda aynalanarak sürer.
  constructor(map, w, h, { high = true, front = 0 } = {}) {
    this.hide = []; // yansımada çizilmeyenler (sis perdeleri, toz)
    this.res = high ? 0.5 : 0.36;
    const plane = new THREE.PlaneGeometry(w, h + front).translate(0, -front / 2, 0);
    const uv = plane.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) * (h + front) - front) / h);
    map.wrapT = THREE.MirroredRepeatWrapping;
    const m = this.mesh = new Reflector(plane, {
      textureWidth: 640, textureHeight: 360, multisample: 0, clipBias: 0.002,
      shader: { uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } }, vertexShader: VERT, fragmentShader: FRAG },
    });
    Object.assign(m.material.uniforms, { map: { value: map }, ...lightUniforms, ...crtUniforms }); // ortak ışıklar kopyalanmadan bağlanır
    m.material.defines = high ? { TAPS: 12, SPREAD: '1.0' } : { TAPS: 6, SPREAD: '0.7' };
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
