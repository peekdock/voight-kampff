// Teşhis odası: denekler üçer üçer boy çizgili duvarın önünde, tepelerinde birer lamba.
// Seçilenin lambası yanar, ötekiler loşta kalır. Geniş ekranda üçü birden,
// dikey telefonda yalnızca seçilen görünür (kamera ona kayar).
import * as THREE from 'three';
import { mk } from './paint.js';
import { damp, rng as makeRng } from '../core/rng.js';

export const PER = 3; // aynı anda duvarın önünde duranlar
const GAP = 0.76, WALL_Z = -0.8, EYE = 1.6, WAIST = 1.07;

// Boyası solmuş duvar + 10 cm'de bir boy çizgisi
function paintWall() {
  const W = 2048, H = 1024, c = mk(W, H), x = c.getContext('2d'), r = makeRng(7);
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#59605e'); g.addColorStop(0.62, '#666c68'); g.addColorStop(0.63, '#39433f'); g.addColorStop(1, '#2c3532');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 1500; i++) { // leke, sıva dokusu
    const a = r.next() * 0.05, s = 8 + r.next() * 90;
    x.fillStyle = r.chance(0.55) ? `rgba(20,26,24,${a})` : `rgba(190,196,186,${a * 0.7})`;
    x.beginPath(); x.ellipse(r.next() * W, r.next() * H, s, s * (0.3 + r.next()), r.next() * 3, 0, 7); x.fill();
  }
  for (let i = 0; i < 26; i++) { // akıntı izleri
    const px = r.next() * W, w = 2 + r.next() * 9, l = 120 + r.next() * 500, gg = x.createLinearGradient(0, 0, 0, l);
    gg.addColorStop(0, 'rgba(24,28,24,.28)'); gg.addColorStop(1, 'rgba(24,28,24,0)');
    x.save(); x.translate(px, r.next() * 120); x.fillStyle = gg; x.fillRect(0, 0, w, l); x.restore();
  }
  // duvar 5 m × 2.5 m: y = 0..2.5 m
  const Y = (m) => H - (m / 2.5) * H;
  x.font = '600 30px "Plex Mono", monospace'; x.textBaseline = 'middle';
  for (let cm = 130; cm <= 210; cm += 5) {
    const big = cm % 10 === 0;
    x.fillStyle = big ? 'rgba(14,18,17,.72)' : 'rgba(14,18,17,.32)';
    x.fillRect(0, Y(cm / 100), W, big ? 3.5 : 1.5);
    if (big) for (const px of [214, 672, 1130, 1588, 2010]) { x.fillStyle = 'rgba(14,18,17,.78)'; x.fillText(String(cm), px - 40, Y(cm / 100) - 20); }
  }
  return c;
}

const CONE = {
  uniforms: { uI: { value: 0 }, uT: { value: 0 } },
  vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vec4 m=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-m.xyz); gl_Position=projectionMatrix*m; }',
  fragmentShader: 'uniform float uI; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float e=pow(abs(dot(vN,vV)),2.2); gl_FragColor=vec4(vec3(1.,.9,.72)*e*pow(max(vUv.y,0.),1.6)*uI*.1,1.); }',
};

export class Lineup {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020404);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
    this.people = [];
    this.out = false; // grup değişiyor: bütün lambalar söner
    this.sel = 0; this.hover = -1;
    this.called = false; // biri içeri alındı: ötekilerin lambası söner
    this.pan = 0; this.on = 0;
    this.panel = 0.4; // alttaki arayüzün kapladığı pay

    const tex = new THREE.CanvasTexture(paintWall());
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.5), new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 1.2, roughness: 0.9 }));
    wall.position.set(0, 1.25, WALL_Z);
    this.scene.add(wall);
    this.scene.add(new THREE.HemisphereLight(0x8fb5c4, 0x0c1210, 0.5));

    this.spots = [...Array(PER)].map((_, i) => {
      const x = (i - (PER - 1) / 2) * GAP;
      const s = new THREE.SpotLight(0xffe3b8, 0, 5, 0.34, 0.75, 1.6);
      s.position.set(x + 0.12, 2.6, 1.05); s.target.position.set(x, 1.4, -0.05);
      const rim = new THREE.PointLight(0x5fc4c9, 0, 0.9, 1.6);
      rim.position.set(x + (i % 2 ? 0.45 : -0.45), 1.72, -0.3);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.17, 0.12, 28, 1, true), new THREE.MeshBasicMaterial({ color: 0x0b0f0e, side: THREE.DoubleSide }));
      shade.position.set(x, 2.32, 0.12);
      const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), new THREE.MeshBasicMaterial({ color: 0xffdca8 }));
      bulb.position.set(x, 2.265, 0.12); bulb.rotation.x = Math.PI / 2;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 1), new THREE.MeshBasicMaterial({ color: 0x050706 }));
      cord.position.set(x, 2.87, 0.12);
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.62, 1.5, 40, 1, true), new THREE.ShaderMaterial({
        ...CONE, uniforms: THREE.UniformsUtils.clone(CONE.uniforms), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      cone.position.set(x, 1.5, 0.12);
      this.scene.add(s, s.target, rim, shade, bulb, cord, cone);
      return { x, s, rim, bulb, cone, k: 0.1, flick: 1, flickAt: 3 + Math.random() * 9 };
    });
  }

  show(people) {
    for (const p of this.people) if (p.group.parent === this.scene) p.group.removeFromParent();
    this.people = people;
    this.enter();
  }

  // Denekleri duvarın önüne dizer (odadan geri de buraya gelirler).
  enter() {
    this.people.forEach((p, i) => {
      p.group.position.set(this.spots[i].x, EYE - 0.02 + (p.eyeHeight - 1.62) * 0.8 - p.eyeHeight, 0);
      p.group.rotation.y = -this.spots[i].x * 0.16;
      p.glowT = p.glow = 0; p.hush();
      this.scene.add(p.group);
    });
    this.pan = this.targetPan(); this.on = 0; this.hover = -1; this.called = this.out = false;
  }

  get single() { return this.camera.aspect < 0.95; }
  targetPan() { return this.single ? this.spots[this.sel].x : this.spots[this.sel].x * 0.06; }

  resize(w, h) { this.w = w; this.h = h; this.camera.aspect = w / h; this.frame(); }

  // Kadraj: panelin üstünde kalan alana denekler sığar. Alan hep bel hizasında başlar
  // (modellerin altı yoktur), fazlalık yukarıya, lambalara kalır.
  frame() {
    const { w, h, camera: c } = this;
    if (!w) return;
    const areaH = h * (1 - this.panel), asp = w / areaH;
    const needW = this.single ? 0.86 : 2.36, needH = 0.84;
    const d = 4.2, viewH = Math.max(needH, needW / asp);
    const full = viewH / (1 - this.panel), mid = WAIST + viewH / 2;
    this.gapPx = (GAP / viewH) * areaH;
    c.fov = 2 * Math.atan(full / 2 / d) * 180 / Math.PI;
    c.position.set(this.pan, mid, d);
    c.lookAt(this.pan, mid, 0);
    c.setViewOffset(w, h, 0, h * this.panel / 2, w, h);
    c.updateProjectionMatrix();
  }

  update(dt, reduce) {
    this.on = Math.min(1, this.on + dt / 1.1);
    this.pan = damp(this.pan, this.targetPan(), 5, dt);
    this.spots.forEach((l, i) => {
      const sel = i === this.sel;
      l.flickAt -= dt;
      if (l.flickAt <= 0 && !reduce) { l.flick = 0.35 + Math.random() * 0.4; l.flickAt = Math.random() < 0.4 ? 0.07 : 5 + Math.random() * 12; }
      l.flick += (1 - l.flick) * Math.min(1, dt * 12);
      // lambalar sırayla yanar
      const start = Math.min(1, Math.max(0, this.on * 3 - i * 0.8));
      l.k = damp(l.k, this.out ? 0 : (sel ? 1 : this.called ? 0 : i === this.hover ? 0.5 : 0.26) * start, this.out ? 14 : 6, dt);
      l.o = damp(l.o ?? 0, this.out ? 0 : start, 9, dt);
      const k = l.k * l.flick;
      l.s.intensity = 17 * k; l.rim.intensity = 0.22 * l.o + 0.3 * k;
      l.bulb.material.color.setRGB(1, 0.86, 0.66).multiplyScalar(0.12 + k * 1.9);
      l.cone.material.uniforms.uI.value = k;
      const p = this.people[i];
      if (!p) return;
      p.attention = sel ? 1 : 0; p.reduce = reduce;
      p.update(dt);
    });
    this.frame();
  }
}
