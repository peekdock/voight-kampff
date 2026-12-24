// Masanın karşısındaki deneğin ışığı. Odanın kendi malzemeleri ışıksızdır (shader ile
// boyanır), bu ışıklar yalnızca 3B insana vurur: tepeden floresan, arkadan pencerenin
// soğuk şehir ışığı, önden makinenin yeşil ekranı.
import * as THREE from 'three';
import { damp } from '../core/rng.js';

export class SeatLight {
  constructor(scene) {
    this.on = 0; this.dim = 1; this.dimT = 1;
    this.lamp = new THREE.SpotLight(0xe4efe9, 0, 6, 0.8, 1, 1.5);
    this.lamp.position.set(0.3, 2.9, -0.75); this.lamp.target.position.set(0, 1.1, -1.78);
    this.city = new THREE.PointLight(0x7fa6ff, 0, 5, 1.6);
    this.city.position.set(-0.9, 1.7, -2.8);
    this.neon = new THREE.PointLight(0xff6a8c, 0, 5, 1.6);
    this.neon.position.set(1.0, 1.45, -2.7);
    this.crt = new THREE.PointLight(0x66ffbf, 0, 3, 1.8);
    this.crt.position.set(-0.45, 0.95, -0.85);
    this.fill = new THREE.HemisphereLight(0xaec6cc, 0x141a18, 0);
    this.base = [new THREE.AmbientLight(0x8fa6a2, 0.35), new THREE.PointLight(0xdbe9e4, 1.4, 0, 2)]; // odanın genel ışığı
    this.base[1].position.set(0, 3.12, -2.4);
    this.t = 0;
    scene.add(...this.base, this.lamp, this.lamp.target, this.city, this.neon, this.crt, this.fill);
  }

  set(on) { this.on = on; this.dim = this.dimT = 1; }

  update(dt, room) {
    this.t += dt;
    this.dim = damp(this.dim, this.dimT, 1.8, dt);
    const flick = room.flick, f = (room.flash ?? 0) + (room.beam ?? 0) * 0.35;
    // karşı tabela ağır ağır renk değiştirir
    const n = 0.65 + 0.35 * Math.sin(this.t * 0.6) * Math.sin(this.t * 0.23 + 1);
    this.lamp.intensity = this.on * 12 * flick * this.dim;
    this.city.intensity = this.on * (1.5 + f * 12) * (0.4 + 0.6 * this.dim);
    this.neon.intensity = this.on * 1.15 * n * (0.4 + 0.6 * this.dim);
    this.crt.intensity = this.on * 0.16 * this.dim;
    this.fill.intensity = this.on * 0.7 * this.dim;
  }
}
