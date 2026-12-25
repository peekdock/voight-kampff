// CRT'deki makro göz. Gerçek bir göz çekiminden ayrılmış katmanlar ekran kartında
// birleştirilir (kaynak ve ayırma: tools/goz/katman.py, dosyalar: assets/images/eye/):
//   göz akı → iris → göz bebeği → korneadaki pencere yansıması → kapaklar ve kirpikler
// Göz bebeğinin çapı milimetre olarak sürülür; bebek büyüyünce iris lifleri dışa doğru
// sıkışır, yansıma yerinde kalır. Göz küresi kapakların altında kayar (sakkad), kırpma
// çekimin kendi karelerinden gelir. Deneğe göre iris tonu, dokusu ve gözün yönü değişir.
import * as THREE from 'three';
import { clamp } from '../core/rng.js';
import { assets } from '../core/assets.js';
import { seeded } from '../scene/paint.js';
import { EKRAN } from './tema.js';

const ASPECT = 1700 / 974;
// Katmanların ölçüleri (katman.py yazdırır): kadrajın oranı, y yukarıdan aşağı
const GEO = { pupil: [0.54238, 0.49624], iris: [0.54418, 0.50586], r0: 0.08295, rt: 0.3493, ri: 0.37559, scale: 0.42 };
const IRIS_MM = 11.7;
const BLINK_FRAMES = 8;
const VIEW = [1152, 660];

const loader = new THREE.TextureLoader();
function layer(name, wrap = false) {
  const tex = loader.load(assets.image('images/eye', name));
  tex.anisotropy = 4;
  if (wrap) tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

const FRAG = /* glsl */ `
  uniform sampler2D tBall, tIris, tGlint, tLids, tBlink;
  uniform float uPupil, uShut, uBlur, uTone, uContrast, uTurn, uFlip, uSkin, uLive;
  uniform vec2 uGaze, uSway;
  uniform vec3 uInk, uHot;
  uniform float uEncode;
  varying vec2 vUv;

  const float ASPECT = ${ASPECT.toFixed(5)};
  const vec2 CP = vec2(${(GEO.pupil[0] * ASPECT).toFixed(5)}, ${(1 - GEO.pupil[1]).toFixed(5)});
  const vec2 CI = vec2(${(GEO.iris[0] * ASPECT).toFixed(5)}, ${(1 - GEO.iris[1]).toFixed(5)});
  const float RT = ${GEO.rt.toFixed(5)};
  vec2 uvOf(vec2 p){ return vec2(p.x / ASPECT, p.y); }

  // Kapaklar göz küresine gölge düşürür; kırpma karesi inerken gölge de iner.
  vec2 cell(vec2 uv, float i){
    uv = clamp(uv, 0.004, 0.996);
    return (vec2(mod(i, 2.0), 3.0 - floor(i / 2.0)) + uv) / vec2(2.0, 4.0);
  }
  vec4 lid(vec2 uv, float i){ return i < 0.5 ? textureLod(tLids, uv, uBlur) : textureLod(tBlink, cell(uv, i - 1.0), max(0.0, uBlur - 1.0)); }
  float lidShade(vec2 uv, float i){ return i < 0.5 ? textureLod(tLids, uv, 5.5).a : textureLod(tBlink, cell(uv, i - 1.0), 4.5).a; }

  // çekimde ışık sağdan gelir; sol taraf dengelenir
  float fillLight(float x){ return mix(1.5, 0.84, smoothstep(0.05, 0.85, x)); }

  float eyeball(vec2 p){
    vec2 q = p - uGaze;
    vec4 ball = textureLod(tBall, uvOf(q), uBlur);
    float l = pow(ball.r, 1.1) * 0.84 * fillLight(uvOf(q).x);

    // iris: bebek kenarı ile dış kenar arasında açılmış haritadan
    float v = 0.5;
    for (int i = 0; i < 4; i++) v = clamp((length(q - mix(CP, CI, v)) - uPupil) / (RT - uPupil), 0.0, 1.0);
    vec2 d = q - mix(CP, CI, v);
    float th = atan(-d.y, d.x) / 6.2831853;
    float fib = textureLod(tIris, vec2(th + uTurn, 1.0 - clamp(v, 0.004, 0.996)), 0.4 + uBlur).r / ${GEO.scale.toFixed(3)};
    float shade = textureLod(tBall, uvOf(q), 0.0).a * 2.0;
    float iris = pow(max(fib, 0.0), uContrast) * pow(shade, 0.55) * uTone * mix(1.12, 0.9, v);
    float r = length(q - CI);
    l = mix(l, iris, 1.0 - smoothstep(RT - 0.014, RT + 0.012, r));

    // göz bebeği: kenarı lif uçlarıyla hafif girintili
    float rp = length(q - CP) - uPupil - (fib - 1.0) * 0.004;
    l *= smoothstep(-0.004 - uBlur * 0.002, 0.008 + uBlur * 0.003, rp);
    l = max(l, 0.012);

    // kornea: yansıma göz dönerken geride kalır, titreşen gözyaşı filmiyle canlıdır
    float g = textureLod(tGlint, uvOf(p - uGaze * 0.45), uBlur * 0.6).r;
    return mix(l, l * 0.3 + pow(g, 1.25) * 1.25 * (1.0 + uLive), smoothstep(0.03, 0.26, g));
  }

  float scene(vec2 p, float live, float i){
    vec2 uv = uvOf(p - vec2(0.0, uGaze.y * 0.3));
    vec4 L = lid(uv, i);
    float sh = 1.0 - 0.75 * smoothstep(0.3, 1.0, lidShade(uv + vec2(0.0, 0.035), i));
    return mix(live * sh, pow(L.r, 1.2) * mix(1.55, 1.1, uShut) * fillLight(uv.x) * uSkin, L.a);
  }

  void main(){
    vec2 uv = vUv;
    if (uFlip > 0.5) uv.x = 1.0 - uv.x;
    vec2 p = vec2(uv.x * ASPECT, uv.y) + uSway;
    float live = eyeball(p);
    float t = uShut * ${BLINK_FRAMES.toFixed(1)}, i = floor(min(t, ${(BLINK_FRAMES - 0.001).toFixed(3)}));
    float l = mix(scene(p, live, i), scene(p, live, i + 1.0), clamp(t - i, 0.0, 1.0));

    // kenarlara ve yazı bantlarına doğru kararma
    vec2 c = vUv - vec2(0.5, 0.52);
    l *= 1.0 - smoothstep(0.3, 0.68, length(c * vec2(0.94, 0.86)));
    l *= mix(0.35, 1.0, smoothstep(0.02, 0.2, vUv.y)) * mix(1.0, 0.25, smoothstep(0.77, 0.93, vUv.y));

    // fosfor: koyular yeşil kalır, parlaklar nane beyazına döner
    float e = pow(clamp(l, 0.0, 1.3), 2.1) * 1.08;
    vec3 col = uInk * e * 1.35 + uHot * e * e * 0.55 + uInk * 0.004;
    if (uEncode > 0.5) col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)); // resim olarak alınırken
    gl_FragColor = vec4(col, 1.0);
  }`;

export class Eye {
  constructor(W, H) {
    this.W = W; this.H = H;          // ekran tuvalinin ölçüsü (nişangâh için)
    this.uniforms = {
      tBall: { value: layer('ball') }, tIris: { value: layer('iris', true) }, tGlint: { value: layer('glint') },
      tLids: { value: layer('lids') }, tBlink: { value: layer('blink') },
      uPupil: { value: GEO.r0 }, uShut: { value: 0 }, uBlur: { value: 0 }, uLive: { value: 0 },
      uTone: { value: 0.5 }, uContrast: { value: 1.6 }, uTurn: { value: 0 }, uFlip: { value: 0 }, uSkin: { value: 1 },
      uGaze: { value: new THREE.Vector2() }, uSway: { value: new THREE.Vector2() },
      uInk: { value: new THREE.Color(EKRAN.ink()) }, uHot: { value: new THREE.Vector3(0.75, 1, 0.92) }, uEncode: { value: 0 },
    };
    this.target = new THREE.WebGLRenderTarget(VIEW[0], VIEW[1], { type: THREE.HalfFloatType, depthBuffer: false });
    this.texture = this.target.texture;
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.uniforms, fragmentShader: FRAG, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    }));
    quad.frustumCulled = false;
    this.scene = new THREE.Scene().add(quad);
    this.camera = new THREE.Camera();
    this.R = GEO.ri * H;             // irisin ekrandaki yarıçapı
    this.pupilMM = 3.6; this.targetMM = 3.6; this.rate = 2.2;
    this.gx = 0; this.gy = 0; this.gxT = 0; this.gyT = 0; this.sacAt = 0;
    this.open = 1; this.blinkAt = 2.5; this.blinkT = -1;
    this.focus = 1; this.blur = 1; this.reduce = false;
    this.roam = 1; this.look = null; // ana menü: daha çok gezinir, fareyi izler
    this.time = 0;
    this.setSubject({});
    this.place();
  }

  // tone: iris açıklığı, contrast: liflerin belirginliği, turn: dokunun dönüşü (tur),
  // flip: öbür göz, skin: ten parlaklığı, blinkEvery: kırpma aralığı (sn)
  setSubject(p) {
    this.p = { seed: 23, tone: 0.38, contrast: 1.6, turn: 0, flip: false, skin: 1, blinkEvery: [3, 7], ...p };
    const u = this.uniforms;
    u.uTone.value = this.p.tone; u.uContrast.value = this.p.contrast; u.uTurn.value = this.p.turn;
    u.uFlip.value = this.p.flip ? 1 : 0; u.uSkin.value = this.p.skin;
    this.rand = seeded(this.p.seed * 31 + 5);
  }

  setPupil(mm, rate = 2.2) { this.targetMM = mm; this.rate = rate; }
  snapPupil(mm) { this.pupilMM = this.targetMM = mm; }

  update(dt, measuring) {
    const R = this.rand;
    this.time += dt;
    const t = this.time;
    if (t > this.sacAt) {
      // ölçümde göz sabitlenir, yalnızca çok küçük kaymalar kalır
      const amp = (measuring ? 0.006 : 0.024) * this.roam;
      this.gxT = (R() - 0.5) * 2 * amp; this.gyT = (R() - 0.5) * amp * 0.8;
      this.sacAt = t + (measuring ? 0.35 : 0.6) + R() * 2.4;
    }
    if (this.look) {
      // küçük sıçramalarla izler: hedef yeterince kayınca yeni yere atlar
      const x = (this.p.flip ? -1 : 1) * this.look.x, y = this.look.y;
      if (Math.hypot(x - this.gxT, y - this.gyT) > 0.012) { this.gxT = x; this.gyT = y; this.sacAt = t + 1.2 + R() * 2; }
    }
    const ks = 1 - Math.exp(-(this.reduce ? 8 : 34) * dt); // sakkad: birkaç karede biter
    this.gx += (this.gxT - this.gx) * ks; this.gy += (this.gyT - this.gy) * ks;
    const hip = this.reduce ? 0 : 0.05 * Math.sin(t * 1.3) + 0.03 * Math.sin(t * 3.7 + 1);
    this.pupilMM += (this.targetMM + hip - this.pupilMM) * (1 - Math.exp(-this.rate * dt));
    if (!this.reduce) {
      if (this.blinkT < 0 && t > this.blinkAt) this.blinkT = 0;
      if (this.blinkT >= 0) {
        // kapanış hızlı, açılış yavaşlayarak
        this.blinkT += dt;
        const a = this.blinkT / 0.11, b = (this.blinkT - 0.15) / 0.24;
        this.open = a < 1 ? 1 - a * a : b < 0 ? 0 : Math.min(1, 1 - (1 - b) * (1 - b));
        if (b >= 1) { this.open = 1; this.blinkT = -1; const [lo, hi] = this.p.blinkEvery; this.blinkAt = t + lo + R() * (hi - lo); }
      }
    } else { this.open = 1; this.blinkT = -1; }
    this.blur += ((this.focus < 1 ? 1.3 : 0) - this.blur) * (1 - Math.exp(-3.5 * dt));
    this.place();
  }

  // Uniform'ları ve nişangâhın okuduğu ekran konumlarını günceller.
  place() {
    const u = this.uniforms, t = this.time, f = this.p.flip ? -1 : 1, still = this.reduce ? 0 : 1;
    const pr = clamp((this.pupilMM / IRIS_MM) * GEO.ri, 0.05, 0.26);
    const sx = Math.sin(t * 0.7) * 0.0016 * still, sy = Math.sin(t * 0.93 + 2) * 0.0022 * still;
    u.uPupil.value = pr; u.uShut.value = 1 - this.open; u.uBlur.value = this.blur;
    u.uLive.value = still * 0.05 * Math.sin(t * 5.3) * Math.sin(t * 1.9);
    u.uGaze.value.set(this.gx, this.gy); u.uSway.value.set(sx, sy);
    const px = (c, g) => ((this.p.flip ? 1 - c : c) + (f * (g - sx)) / ASPECT) * this.W;
    this.cx = px(GEO.pupil[0], this.gx); this.cy = (GEO.pupil[1] - this.gy + sy) * this.H;
    this.ix = px(GEO.iris[0], this.gx); this.iy = (GEO.iris[1] - this.gy + sy) * this.H;
    this.pr = pr * this.H;
  }

  render(renderer) {
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
  }

  // Gözün o anki kişiye ait, açık ve kıpırtısız bir resmi (paylaşım kartı için).
  // Konumlar (cx, cy, px, R, pr) resmin pikseliyle döner. Canlı göz etkilenmez.
  snapshot(renderer, { height, pupil, ink, hot }) {
    const u = this.uniforms, w = Math.round(height * ASPECT), h = height, prev = {};
    const pr = clamp((pupil / IRIS_MM) * GEO.ri, 0.05, 0.26);
    const still = { uPupil: pr, uShut: 0, uBlur: 0, uLive: 0, uEncode: 1, uGaze: new THREE.Vector2(), uSway: new THREE.Vector2(), uInk: new THREE.Color(ink), uHot: new THREE.Vector3(...hot) };
    for (const k in still) { prev[k] = u[k].value; u[k].value = still[k]; }
    const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }), px = new Uint8Array(w * h * 4);
    renderer.setRenderTarget(rt);
    renderer.render(this.scene, this.camera);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
    renderer.setRenderTarget(null);
    rt.dispose();
    for (const k in prev) u[k].value = prev[k];
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const x = canvas.getContext('2d', { willReadFrequently: true }), img = x.createImageData(w, h);
    for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); // satırlar alttan üste gelir
    x.putImageData(img, 0, 0);
    const at = (c) => (this.p.flip ? 1 - c : c) * w;
    return { canvas, cx: at(GEO.iris[0]), cy: GEO.iris[1] * h, px: at(GEO.pupil[0]), R: GEO.ri * h, pr: pr * h };
  }
}
