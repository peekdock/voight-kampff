// Three.js sahnesi: renderer, oda, makine, kamera ve post-processing.
import * as THREE from 'three';
import { Room } from './room.js';
import { CameraRig, SHOTS } from './camera.js';
import { Machine } from '../machine/machine.js';
import { BODY, rectLocal } from '../machine/layout.js';
import { createPost } from '../fx/post.js';
import { crtUniforms } from '../fx/materials.js';
import { setPointScale } from './particles.js';
import { retry } from '../core/async.js';
import { MenuView } from './menu.js';

export class Stage {
  constructor(canvas, { quality = 'high', reduceMotion = false } = {}) {
    this.canvas = canvas;
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(0x020506, 1);

    this.scene = new THREE.Scene();
    this.rig = new CameraRig();
    this.room = new Room({ quality });
    this.scene.add(this.room.group);

    this.machine = new Machine({ quality });
    // makine masanın ortasında: ne dibimizde ne arka uçta
    // (konseptteki gibi baskın: %45 büyük)
    const MS = 1.45;
    this.machine.group.scale.setScalar(MS);
    this.machine.group.position.set(0, 0.76 + (BODY.worldH * MS) / 2, 0.35);


    this.scene.add(this.machine.group);
    this.scene.updateMatrixWorld(true);
    // yakın CRT planı, seçili kasada ekranın durduğu yere bakar
    const cw = this.machine.crtWorld(new THREE.Vector3()), cs = rectLocal(this.machine.L.crt);
    Object.assign(SHOTS.crt, { pos: [cw.x, cw.y, cw.z + 0.99], look: [cw.x, cw.y, cw.z + 0.01], w: cs.w * MS * 1.22, h: cs.h * MS * 1.28 });
    this.machine.crtWorld(crtUniforms.uCrtPos.value);
    crtUniforms.uCrtPos.value.z += 0.03;
    this.room.dust.attractor = this.machine.intakeWorld();

    this.post = createPost(this.renderer, this.scene, this.rig.camera, { quality });
    this.film = this.post.film.uniforms;
    this.menu = new MenuView(this);
    this.post.composer.insertPass(this.menu.pass, 1); // yalnızca menüde açık, sahne geçişinin yerine
    this.setReduceMotion(reduceMotion);

    this.glass = this.room.group.getObjectByName('glass');
    this.people = {}; this.lineup = null; this.seated = null;
    this.insets = { top: 0, bottom: 0 };
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  setReduceMotion(on) {
    this.reduce = on;
    this.rig.reduce = on;
    this.room.reduce = on;
    this.machine.reduce = on;
    this.film.uMotion.value = on ? 0 : 1;
  }

  // Sorgucu modunun insanları ve teşhis odası ilk gerektiğinde yüklenir; yalnızca istenen kişiler iner.
  async loadPeople(ids) {
    this.peopleJob ??= retry(() => Promise.all([import('./people.js'), import('./lineup.js'), import('./interview-light.js')])).then(([P, L, I]) => {
      this.lineup = new L.Lineup();
      this.lineup.resize(innerWidth, innerHeight);
      this.seatLight = new I.SeatLight(this.scene);
      return P;
    }).catch((e) => { this.peopleJob = null; throw e; });
    const P = await this.peopleJob;
    await Promise.all(ids.map(async (id) => {
      const p = await P.loadPerson(id);
      if (this.people[id]) return;
      // dokular ekran kartına birer birer gider: kişi ilk göründüğünde takılma olmaz
      for (const tx of p.textures) { this.renderer.initTexture(tx); await new Promise((r) => setTimeout(r, 0)); }
      this.people[id] = p;
    }));
  }

  // Teşhis odasındaki üç kişiyi değiştirir: lambalar söner, yenileri gelince yeniden yanar.
  async showLineup(ids) {
    const want = (this.lineupWant = ids.join());
    if (this.lineup?.people.length) this.lineup.out = true;
    await Promise.all([this.loadPeople(ids), this.view === 'lineup' && new Promise((r) => setTimeout(r, 380))]);
    if (this.lineupWant !== want) return; // bu arada başka grup istendi
    this.lineup.show(ids.map((id) => this.people[id]));
    await this.renderer.compileAsync(this.lineup.scene, this.lineup.camera).catch(() => {});
  }

  // 'room', 'lineup' ya da 'menu'
  setView(name) {
    const M = name === 'menu';
    if (!M) this.menu.exit();
    this.post.view.enabled = !M; this.menu.pass.enabled = M;
    if (M) { this.view = 'menu'; this.unseat(); this.menu.enter(); return; }
    const L = name === 'lineup' && this.lineup;
    this.view = L ? 'lineup' : 'room';
    this.rig.setPanel(null);
    if (L) { this.unseat(); L.enter(); }
    this.post.view.scene = L ? L.scene : this.scene;
    this.post.view.camera = L ? L.camera : this.rig.camera;
  }

  // Deneği masanın karşısına oturtur.
  seatPerson(id) {
    const p = this.people[id];
    if (!p) return null;
    this.unseat();
    this.seated = p;
    p.group.position.set(0, 1.3 - p.eyeHeight, -1.78); // oturuyor: beli masanın arkasında kalır
    p.group.rotation.y = 0;
    p.attention = 1; p.glow = p.glowT = 0;
    this.scene.add(p.group);
    this.seatLight.set(1);
    return p;
  }

  unseat() {
    if (!this.seated) return;
    this.seated.group.removeFromParent();
    this.seated.glowT = 0; this.seated = null;
    this.room.dim = 1;
    this.seatLight.set(0);
  }

  setInsets(top, bottom) {
    this.insets = { top, bottom };
    this.rig.setInsets(top, bottom);
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 1.5 : 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h, pr);
    this.rig.resize(w, h);
    this.lineup?.resize(w, h);
    this.room.desk.resize(w * pr, h * pr);
    this.menu.resize(w, h, pr);
  }

  update(dt, t, ctx = {}) {
    this.film.uTime.value = t;
    if (this.view === 'lineup') { this.lineup.update(dt, this.reduce); this.room.weather(dt, this.reduce); return; }
    if (this.view === 'menu') {
      this.glass.material.opacity = 0; // camdaki yazı kafaların arkasında yarım kalırdı
      this.room.dim = 1;
      this.rig.update(dt);
      this.room.update(dt, t, ctx);
      this.machine.update(dt, t);
      this.menu.update(dt);
      return;
    }
    const near = this.rig.name === 'subject' || this.rig.name === 'face';
    if (this.seated) {
      this.seated.reduce = this.reduce;
      this.seated.group.visible = near; // öteki planlarda makinenin arkasında kalır
      if (near) { this.seated.update(dt); this.seatLight.update(dt, this.room); }
      this.room.dim = near ? 0.25 + 0.75 * this.seatLight.dim : 1; // mühürlü kayıtta oda da kararır
    }
    // denek planlarında camdaki yazı kafanın üstünde yarım kalır; o planlarda silinir
    this.glass.material.opacity = near ? 0 : 1;
    this.rig.update(dt);
    this.room.dust.pull = this.machine.bellows.pulling ? 1 : 0;
    this.room.update(dt, t, ctx);
    this.machine.update(dt, t);
    setPointScale(this.room.dust.points, this.rig.viewHeightPx || innerHeight, this.rig.camera.fov);
    setPointScale(this.room.smoke.points, this.rig.viewHeightPx || innerHeight, this.rig.camera.fov);
  }

  render() {
    this.machine.crt.renderEye(this.renderer);
    this.post.composer.render();
  }
}
