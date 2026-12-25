// Ana menü: ekran üç eğik panele bölünür, üçü de aynı odanın canlı görüntüsüdür.
//   0 göz: makinenin ekranı │ 1 sorgu: masanın karşısındaki denek │ 2 vardiya: makine ve
//   arkasında dizilmiş altı denek. Dikey ekranda paneller alt alta gelir.
// Her panel kendi kamerasıyla kendi dokusuna çizilir; son geçişte eğik sınırlarla birleşir
// (MenuPass, post.js zincirinde sahne geçişinin yerine geçer). Sınırların yeri tek yerden,
// buradan çıkar: onLayout aynı ölçüleri düğmelere (gate.js) verir.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { SHOTS } from './camera.js';
import { setPointScale } from './particles.js';
import { lightUniforms } from '../fx/shaders/common.js';
import { damp, clamp } from '../core/rng.js';

const SITTER = 'x2';
// makinenin arkasındaki sıra, soldan sağa; tek sayılı yerler bir adım geride durur
const CREW = ['x3', 'x6', 'x1', 'x5', 'x4', 'x2'];
const SHARE = [1.45, 0.86, 0.86]; // panellerin payı: ilki hep biraz büyük, üstüne gelince boyut değişmez

const COMBINE = {
  uniforms: {
    t0: { value: null }, t1: { value: null }, t2: { value: null },
    uSize: { value: new THREE.Vector2(1, 1) }, uRows: { value: 0 }, uK: { value: 0 },
    uB: { value: new THREE.Vector4() }, uStart: { value: new THREE.Vector3() }, uLen: { value: new THREE.Vector3(1, 1, 1) },
    uFrac: { value: new THREE.Vector3(1, 1, 1) }, uLit: { value: new THREE.Vector3(1, 0, 0) },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D t0, t1, t2;
    uniform vec2 uSize; uniform float uRows, uK; uniform vec4 uB; uniform vec3 uStart, uLen, uFrac, uLit;
    varying vec2 vUv;
    void main(){
      vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize;                 // sol üstten, piksel
      bool rows = uRows > 0.5;
      float s = rows ? p.y : p.x, c = rows ? p.x / uSize.x : p.y / uSize.y;
      vec4 line = uB + (0.5 - c) * uK;                             // eğik sınırlar
      float slope = uK / (rows ? uSize.x : uSize.y), n = 1.0 / sqrt(1.0 + slope * slope);
      int i = s < line.y ? 0 : s < line.z ? 1 : 2;
      float a = clamp((s - uStart[i]) / uLen[i], 0.0, 1.0);
      vec2 uv = rows ? vec2(vUv.x, (1.0 - a) * uFrac[i]) : vec2(a * uFrac[i], vUv.y);
      vec3 col = i == 0 ? texture2D(t0, uv).rgb : i == 1 ? texture2D(t1, uv).rgb : texture2D(t2, uv).rgb;
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(l), col, 0.72 + 0.28 * uLit[i]) * (0.5 + 0.5 * uLit[i]);
      float d = min(abs(s - line.y), abs(s - line.z)) * n;
      if (rows) { d = min(d, min(abs(s - line.x), abs(s - line.w)) * n); if (s < line.x || s > line.w) d = 0.0; }
      gl_FragColor = vec4(col * smoothstep(1.6, 3.0, d), 1.0);
    }`,
};

export class MenuPass extends Pass {
  constructor(menu) {
    super();
    this.menu = menu; this.needsSwap = false; this.enabled = false;
    this.mat = new THREE.ShaderMaterial({ ...COMBINE, uniforms: THREE.UniformsUtils.clone(COMBINE.uniforms), depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.mat);
  }
  render(renderer, _write, read) {
    this.menu.draw(renderer);
    renderer.setRenderTarget(this.renderToScreen ? null : read);
    this.quad.render(renderer);
  }
}

export class MenuView {
  constructor(stage) {
    this.stage = stage;
    this.pass = new MenuPass(this);
    this.u = this.pass.mat.uniforms;
    this.cams = [0, 1, 2].map(() => new THREE.PerspectiveCamera(30, 1, 0.03, 60));
    this.weight = [...SHARE]; this.lit = [1, 0, 0];
    this.sel = 0; this.picked = -1; this.active = false;
    this.pr = 1; this.w = 1; this.h = 1;
    this.fade = {};      // kişi başına: yeni inen denek karanlıktan çıkar
    this.onLayout = null;
  }

  // ---------- giriş, çıkış ----------
  enter() {
    const { machine: M } = this.stage;
    this.active = true; this.picked = -1; this.weight = [...SHARE]; this.fade = {};
    this.targets ??= [0, 1, 2].map(() => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.stage.quality === 'high' ? 4 : 0 }));
    // makine çoktan çalışıyor: ekranda bir göz taranıyor
    M.setPower(true); M.crt.power = 1; M.crt.screen.set('scan', { phase: 1, progress: 0.35, progressDur: 45 });
    M.crt.eye.roam = 2.1;
    this.layout();
    this.load();
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    const { machine: M, people, scene, seatLight } = this.stage;
    for (const id of CREW) {
      const p = people[id];
      if (!p) continue;
      if (p.group.parent === scene) p.group.removeFromParent();
      p.group.visible = true; p.stare = false; this.tint(p, 1);
    }
    seatLight?.set(0);
    M.setPower(false); M.crt.power = 0; M.crt.eye.roam = 1; M.crt.eye.look = null;
    for (const t of this.targets) t.dispose(); // oyun sürerken bellek boşa gitmesin
    this.targets = null;
  }

  // Önce masadaki denek, sonra ötekiler birer birer iner; inen hemen yerine geçer.
  // Veri tasarrufu açıksa yalnızca masadaki yüklenir.
  async load() {
    const ids = navigator.connection?.saveData ? [SITTER] : [SITTER, ...CREW.filter((id) => id !== SITTER)];
    for (const id of ids) {
      if (!this.active) return;
      try { await this.stage.loadPeople([id]); } catch (e) { console.warn('[menü]', e); return; }
    }
  }

  tint(p, k) { p.model.traverse((o) => { if (o.isMesh) o.material.color.setScalar(k); }); }

  // ---------- yerleşim ----------
  resize(w, h, pr) { this.w = w; this.h = h; this.pr = pr; if (this.active) this.layout(); }

  hover(i) {
    if (this.sel === i || this.picked >= 0) return;
    this.sel = i;
    const P = this.stage.people;
    for (const id of i === 1 ? [SITTER] : i === 2 ? CREW : []) if (P[id]) P[id].moveAt = Math.random() * 0.25; // dönüp bakar
  }

  // Seçilen panel bütün ekrana açılır (bu sırada görüntü kararır).
  pick(i) { this.sel = i; this.picked = i; }

  layout() {
    const { w, h, u, weight: W } = this, rows = (this.rows = w / h < 0.9), sum = W[0] + W[1] + W[2];
    // satır düzeninde üstte logo, altta bağlantılar için yer kalır
    const from = rows ? Math.round(clamp(h * 0.115, 74, 104)) : 0, to = rows ? h - (h < 700 ? 122 : 134) - (w < 440 ? 24 : 0) : w; // dar telefonda bağlantılar iki satır
    const k = (this.k = rows ? clamp(w * 0.09, 24, 60) : clamp(w * 0.07, 30, 150));
    const b = [from, 0, 0, to];
    b[1] = from + ((to - from) * W[0]) / sum; b[2] = b[1] + ((to - from) * W[1]) / sum;
    this.b = b;
    this.rects = [0, 1, 2].map((i) => {
      const s = b[i] - (rows || i > 0 ? k / 2 : 0), e = b[i + 1] + (rows || i < 2 ? k / 2 : 0);
      return { s, len: Math.max(8, e - s) };
    });
    // her doku kendi panelinin boyunda; seçilen panel açılırken yeniden ayrılmaz, büyütülür
    const all = SHARE[0] + SHARE[1] + SHARE[2];
    this.full = SHARE.map((s) => ((to - from) * s) / all + k + 2);
    this.targets.forEach((t, i) => {
      const tw = Math.ceil((rows ? w : this.full[i]) * this.pr), th = Math.ceil((rows ? this.full[i] : h) * this.pr);
      if (t.width !== tw || t.height !== th) t.setSize(tw, th);
    });
    u.uSize.value.set(w, h); u.uRows.value = rows ? 1 : 0; u.uK.value = k; u.uB.value.set(...b);
    u.uStart.value.set(...this.rects.map((r) => r.s)); u.uLen.value.set(...this.rects.map((r) => r.len));
    u.uFrac.value.set(...this.rects.map((r, i) => Math.min(1, r.len / this.full[i])));
    this.onLayout?.({ rows, b, k });
  }

  // Kamerayı panele yerleştirir: içerik (cw × ch metre) yazıya ve logoya yer bırakıp sığar.
  aim(i, pos, look, cw, ch) {
    const { rows, w, h, k, stage: S } = this, r = this.rects[i], cam = this.cams[i];
    const W = rows ? w : r.len, H = rows ? r.len : h;
    const top = rows ? k * 0.6 : h * 0.13, bottom = rows ? k * 0.6 : h * 0.24;
    const areaH = H - top - bottom, d = Math.hypot(pos[0] - look[0], pos[1] - look[1], pos[2] - look[2]);
    const px = Math.min((W - (rows ? 0 : k)) / cw, areaH / ch), mid = top + areaH / 2;
    cam.fov = (2 * Math.atan(H / px / 2 / d) * 180) / Math.PI;
    cam.aspect = W / H;
    // satır düzeninde yazı solda durur: konu sağa kayar
    const ox = rows ? -w * 0.17 : -(0.5 - mid / h) * k * 0.8;
    cam.setViewOffset(W, H, ox, H / 2 - mid, W, H);
    cam.updateProjectionMatrix();
    const par = S.rig.par, amp = S.reduce ? 0 : d * 0.02, t = performance.now() / 1000, hand = S.reduce ? 0 : d * 0.004;
    cam.position.set(pos[0] + par.x * amp + Math.sin(t * 0.31 + i * 2) * hand, pos[1] - par.y * amp * 0.5 + Math.sin(t * 0.23 + i) * hand, pos[2]);
    cam.lookAt(look[0] + par.x * amp * 0.25, look[1], look[2]);
    this.viewH = H / 1;
  }

  // ---------- kare ----------
  update(dt) {
    const S = this.stage, M = S.machine, P = S.people, slow = S.reduce;
    for (let i = 0; i < 3; i++) {
      const on = i === this.sel, goal = on ? 30 : 0.02;
      if (this.picked >= 0 && !slow) this.weight[i] = damp(this.weight[i], goal, 4, dt);
      this.lit[i] = damp(this.lit[i], on ? 1 : 0, 8, dt);
    }
    this.layout();
    this.u.uLit.value.set(...this.lit);

    // göz: fare kendi panelindeyken onu izler, değilse gezinir
    const eye = M.crt.eye, ptr = S.rig.pointer;
    eye.look = this.sel === 0 && !slow && matchMedia('(hover: hover)').matches && S.rig.moved ? { x: clamp((ptr.x + 0.66) * 0.06, -0.055, 0.055), y: clamp(ptr.y * 0.035, -0.03, 0.03) } : null;
    if (M.crt.screen.mode === 'scan' && M.crt.screen.progress > 0.95) M.crt.screen.progress = 0;

    for (const id of CREW) {
      const p = P[id];
      if (!p) continue;
      if (p.group.parent !== S.scene) { S.scene.add(p.group); p.group.rotation.y = 0; p.glow = p.glowT = 0; p.hush(); this.fade[id] = 0; }
      if (this.fade[id] < 1) { this.fade[id] = Math.min(1, this.fade[id] + dt / 1.2); this.tint(p, this.fade[id] ** 2); }
      p.reduce = slow;
      p.stare = (this.sel === 1 && id === SITTER) || this.sel === 2;
      p.attention = 0;
      p.update(dt);
    }
    S.seatLight?.set(1); S.seatLight?.update(dt, S.room);
  }

  points(cam, H) {
    const R = this.stage.room;
    setPointScale(R.dust.points, H, cam.fov); setPointScale(R.smoke.points, H, cam.fov);
  }

  // Üç paneli kendi dokularına çizer.
  draw(renderer) {
    if (!this.active) return;
    const S = this.stage, P = S.people, R = S.room, L = lightUniforms, SL = S.seatLight;
    const show = (f) => { for (const id of CREW) if (P[id]) P[id].group.visible = f(id); };
    const shoot = (i) => {
      const t = this.targets[i], r = this.rects[i], f = Math.min(1, r.len / this.full[i]), cam = this.cams[i];
      t.viewport.set(0, 0, this.rows ? t.width : t.width * f, this.rows ? t.height * f : t.height);
      t.scissor.copy(t.viewport); t.scissorTest = true;
      this.points(cam, this.rows ? r.len : this.h);
      renderer.setRenderTarget(t);
      renderer.clear();
      renderer.render(S.scene, cam);
      this.u[`t${i}`].value = t.texture;
    };

    // göz: masa kadrajda değildir, yansıması boşuna çizilmesin
    show(() => false);
    const c = SHOTS.crt;
    this.aim(0, c.pos, c.look, 0.27, 0.36);
    R.desk.mesh.visible = false; shoot(0); R.desk.mesh.visible = true;

    // sorgu
    show((id) => id === SITTER);
    const sit = P[SITTER];
    if (sit) sit.group.position.set(0, 1.3 - sit.eyeHeight, -1.78);
    this.aim(1, SHOTS.face.pos, SHOTS.face.look, 0.4, 0.46);
    shoot(1);

    // vardiya: ışıklar kısık, ötekiler makinenin arkasında
    show(() => true);
    CREW.forEach((id, i) => {
      const p = P[id], back = i % 2;
      if (p) p.group.position.set((i - 2.5) * (back ? 0.235 : 0.215), (back ? 1.66 : 1.6) + (p.eyeHeight - 1.62) * 0.7 - p.eyeHeight, back ? -1.15 : -0.8);
    });
    const keep = { lamp: L.uLampI.value, cove: L.uCoveI.value };
    L.uLampI.value *= 0.4; L.uCoveI.value *= 0.5;
    let back;
    if (SL) {
      const all = [SL.lamp, SL.lamp.target, SL.city, SL.neon, SL.crt];
      back = all.map((o) => o.position.clone());
      const I = [SL.lamp.intensity, SL.city.intensity, SL.neon.intensity, SL.crt.intensity];
      SL.lamp.position.set(-0.4, 2.7, 0.5); SL.lamp.target.position.set(0, 1.35, -0.95);
      SL.city.position.set(-1.1, 1.8, -1.9); SL.neon.position.set(1.15, 1.6, -1.8); SL.crt.position.set(0, 1.25, -0.2);
      SL.lamp.intensity *= 0.6; SL.city.intensity *= 1.3; SL.neon.intensity *= 1.4; SL.crt.intensity *= 1.2;
      back.push(I);
    }
    this.aim(2, [0, 1.5, 2.7], [0, 1.21, 0.35], 1.36, 0.98);
    shoot(2);
    L.uLampI.value = keep.lamp; L.uCoveI.value = keep.cove;
    if (SL) {
      const I = back.pop();
      [SL.lamp, SL.lamp.target, SL.city, SL.neon, SL.crt].forEach((o, i) => o.position.copy(back[i]));
      [SL.lamp.intensity, SL.city.intensity, SL.neon.intensity, SL.crt.intensity] = I;
    }
  }
}
