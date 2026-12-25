// Kamera planları, kesmeler, her planda yavaş içeri kayma, paralaks ve sarsıntı.
// Her plan, bakılan noktadaki uzaklıkta görünmesi gereken genişlik/yüksekliği
// tanımlar; görüş açısı ekran oranına göre hesaplanır. Alttaki kontrol paneli
// için görüntü merkezi yukarı kaydırılır (setViewOffset).
// mw: dar (dikey telefon) ekranda bile görünmesi gereken genişlik. Ekran daraldıkça
// kadraj w'den mw'ye iner: kenarlar kesilir, sahne ekranı doldurur ve yaklaşır.
// my: dar ekranda kadrajın yukarı kayması (m); konu alta oturur, üstte oda görünür.
import * as THREE from 'three';
import { damp } from '../core/rng.js';

export const SHOTS = {
  wide: { pos: [0, 1.55, 2.6], look: [0, 1.62, -3.0], w: 6.9, h: 3.7, mw: 3.1, push: 0.04 },
  machine: { pos: [0, 1.29, 2.5], look: [0, 1.21, 0.35], w: 1.68, h: 1.07, mw: 0.98, my: 0.24, push: 0.035 },
  crt: { pos: [0, 1.144, 1.35], look: [0, 1.144, 0.36], w: 0.5, h: 0.3, mw: 0.44, push: 0.05 },
  // karşı plan: makinenin öbür yanındaki denek (sorgucu modu)
  subject: { pos: [0.1, 1.38, 0.1], look: [0, 1.22, -1.78], w: 1.5, h: 0.74, mw: 0.74, push: 0.05 },
  face: { pos: [0.02, 1.33, -0.55], look: [0, 1.285, -1.78], w: 0.74, h: 0.4, mw: 0.42, push: 0.07 },
  // rapor: makine, yanındaki panelden kalan dar alana bütünüyle sığar
  report: { pos: [0, 1.5, 2.6], look: [0, 1.2, 0.35], w: 2.3, h: 1.35, mw: 1.62, push: 0.04 },
  desk: { pos: [-0.2, 1.6, 2.0], look: [-0.4, 0.8, 0.5], w: 1.8, h: 1.1, mw: 1.1, push: 0.03 },
};

export class CameraRig {
  constructor() {
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.03, 60);
    this.name = 'wide';
    this.shotT = 0;
    this.from = null; this.blend = 1; this.blendDur = 0;
    this.pointer = new THREE.Vector2();
    this.par = new THREE.Vector2();
    this.shake = 0;
    this.reduce = false;
    this.size = { w: 1, h: 1, top: 0, bottom: 0 };
    this.tmpPos = new THREE.Vector3();
    this.tmpLook = new THREE.Vector3();
    addEventListener('pointermove', (e) => {
      this.moved = true;
      this.pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    }, { passive: true });
    addEventListener('deviceorientation', (e) => {
      if (e.gamma == null) return;
      this.pointer.set(Math.max(-1, Math.min(1, e.gamma / 25)), Math.max(-1, Math.min(1, (e.beta - 45) / 25)));
    }, { passive: true });
  }

  cut(name) {
    if (!SHOTS[name]) return;
    this.name = name; this.shotT = 0; this.blend = 1; this.from = null;
  }

  // Yumuşak geçiş (nadiren; çoğunlukla kesme kullanılır).
  move(name, dur = 1.6) {
    if (!SHOTS[name]) return;
    this.from = this.current();
    this.name = name; this.shotT = 0; this.blend = 0; this.blendDur = dur;
  }

  kick(amount = 1) { if (!this.reduce) this.shake = Math.max(this.shake, amount); }

  setInsets(top, bottom) { this.size.top = top; this.size.bottom = bottom; this.apply(); }

  // Ekranın bir kısmını kaplayan panel: konu kalan alanın ortasına oturur.
  // side: sağdaki panelin payı (0–1), top/bottom: piksel. null: altyazı boşluğuna döner.
  setPanel(p) { this.panel = p; this.apply(); }

  resize(w, h) { this.size.w = w; this.size.h = h; this.apply(); }

  current() {
    const s = SHOTS[this.name];
    const pos = new THREE.Vector3(...s.pos), look = new THREE.Vector3(...s.look);
    const k = this.reduce ? 0 : Math.min(1, this.shotT / 22) * s.push;
    pos.lerp(look, k);
    const z = 1 - k * 0.8;
    return { pos, look, w: s.w * z, h: s.h * z, mw: (s.mw ?? s.w) * z };
  }

  apply() {
    const { w, h } = this.size;
    const { top, bottom, side = 0 } = this.panel ?? this.size;
    if (!w || !h) return;
    const cam = this.camera;
    let cur = this.current();
    if (this.from && this.blend < 1) {
      const e = this.blend * this.blend * (3 - 2 * this.blend);
      cur = {
        pos: this.from.pos.clone().lerp(cur.pos, e), look: this.from.look.clone().lerp(cur.look, e),
        w: this.from.w + (cur.w - this.from.w) * e, h: this.from.h + (cur.h - this.from.h) * e,
        mw: this.from.mw + (cur.mw - this.from.mw) * e,
      };
    }
    const d = cur.pos.distanceTo(cur.look);
    const Ha = Math.max(1, h - top - bottom);
    const aspA = (w * (1 - side)) / Ha;
    // geniş ekranda (≥1.6) tam genişlik, dikey telefonda (≤0.8) yalnızca mw
    const narrow = Math.min(1, Math.max(0, (1.6 - aspA) / 0.8));
    const needW = cur.w + (cur.mw - cur.w) * narrow;
    const tanH = Math.max(cur.h / 2 / d, needW / 2 / d / aspA);
    const lift = (SHOTS[this.name].my ?? 0) * narrow;
    if (lift) { cur.pos = cur.pos.clone(); cur.look = cur.look.clone(); cur.pos.y += lift; cur.look.y += lift; }
    const yc = top + Ha / 2;
    let F, offY;
    if (yc <= h / 2) { F = 2 * (h - yc); offY = h - 2 * yc; } else { F = 2 * yc; offY = 0; }
    const tanF = tanH * (F / Ha);
    cam.fov = (2 * Math.atan(tanF) * 180) / Math.PI;
    cam.aspect = w / F;
    cam.setViewOffset(w, F, (w * side) / 2, offY, w, h);
    cam.updateProjectionMatrix();
    this.viewHeightPx = F;

    // paralaks + el kamerası salınımı + sarsıntı
    const amp = this.reduce ? 0 : d * 0.018;
    const t = performance.now() / 1000;
    const hand = this.reduce ? 0 : d * 0.0025;
    this.tmpPos.copy(cur.pos);
    this.tmpPos.x += this.par.x * amp + Math.sin(t * 0.13) * hand + (Math.random() - 0.5) * this.shake * 0.02;
    this.tmpPos.y += -this.par.y * amp * 0.6 + Math.sin(t * 0.11 + 1) * hand + (Math.random() - 0.5) * this.shake * 0.02;
    this.tmpPos.z += cur.pos.z > cur.look.z ? 0 : 0;
    cam.position.copy(this.tmpPos);
    this.tmpLook.copy(cur.look);
    this.tmpLook.x += this.par.x * amp * 0.25;
    cam.lookAt(this.tmpLook);
  }

  update(dt) {
    this.shotT += dt;
    if (this.blend < 1) this.blend = Math.min(1, this.blend + dt / Math.max(0.01, this.blendDur));
    const target = this.reduce ? new THREE.Vector2() : this.pointer;
    this.par.x = damp(this.par.x, target.x, 2.2, dt);
    this.par.y = damp(this.par.y, target.y, 2.2, dt);
    this.shake = damp(this.shake, 0, 5, dt);
    this.apply();
  }
}
