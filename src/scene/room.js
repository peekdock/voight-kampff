// Sorgu odası. Kamera masaya karşıdan, göz hizasından bakar; oda simetrik.
//
//  IŞIK ── tavanda krem floresan, pencereden soğuk şehir ışığı, solda sıcak masa lambası,
//           duvar dibinde gizli şerit, ara sıra dışarıdan geçen aracın projektörü (common.js)
//  TAVAN ── uzun floresan armatür ve altında yavaş dönen pervane
//  DUVARLAR ── fütüristik krem paneller, yuvarlak köşeler, zemine kavisle inen alt bant
//  ARKA DUVAR ── orta: pencere (camında TYRELL CORP. yazısı, dışarıda sisli gece şehri)
//               │ sağ: havalandırma │ sağ üst köşe: tavana asılı taret kamera
//  MASA ── sol: dosya yığını, test kâğıdı + kalem │ orta: test makinesi (stage.js)
//          │ sağ: kaset kaydedici, metal kupa, küllük, çakmak (aralarında boşluk)
//
// Her katmanın dokusu assets/images/room/<ad>.png ile değiştirilebilir.
import * as THREE from 'three';
import { textureOr, assets } from '../core/assets.js';
import { litMaterial, propMaterial, fogMaterial, glowMaterial, roomUniforms } from '../fx/materials.js';
import { lightUniforms } from '../fx/shaders/common.js';
import * as P from './procedural.js';
import { Dust, Smoke } from './particles.js';
import { CeilingFan } from './fan.js';
import CITY from './window-city.json';
import { cityMaterial } from '../fx/shaders/rain.js';
import { bus } from '../core/events.js';
import { Desk } from './desk.js';
import { contactShadow, makeMug, makeAshtray, loadDeskLamp, loadLighter } from './props.js';

export const DESK_Y = 0.76;
// masa: 2,85 × 1,7 m; çevresinde zemin görünür. nearZ: denek planlarında durduğu yer (bkz. deskNear)
export const DESK = { w: 2.85, d: 1.7, z: 0.55, nearZ: -0.75 };
const BACK_Z = -4.2;
const CEIL_Y = 3.2;

function plane(w, h, mat) { return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); }
function flat(mesh) { mesh.rotation.x = -Math.PI / 2; return mesh; }
const tex = (name, painter) => textureOr('images/room', name, painter);

export class Room {
  constructor({ quality = 'high' } = {}) {
    this.group = new THREE.Group();
    this.quality = quality;
    this.reduce = false;
    this.flickT = 4;
    this.flick = 1;
    const add = (m, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); this.group.add(m); return m; };
    // dikey katman: alt kenarı verilen yükseklikte duran düzlem
    const stand = (name, painter, w, h, x, bottom, z, opts = {}) => {
      const m = add(plane(w, h, litMaterial(tex(name, painter), { alphaTest: 0.02, ...opts })), x, bottom + h / 2, z);
      m.name = name; // yerleşim rehberinde etiket
      return m;
    };
    const named = (m, name) => { m.name = name; return m; };

    // --- oda kabuğu
    const W = 7.2, H = CEIL_Y;
    named(add(plane(W, H, litMaterial(tex('wall', P.paintWall), { ambient: 0.2, lamp: 1.0, alphaTest: 0.5, shell: true })), 0, H / 2, BACK_Z), 'wall')
      .userData.labelAt = new THREE.Vector3(-1.2, 2.85, BACK_Z); // etiket yeri (yerleşim rehberi)
    // Arka duvar saydam katmanların hepsinden önce çizilir. Saydam nesneler merkezlerinin
    // uzaklığına göre sıralanır; bazı açılardan (fareyle kayan kamera) dev duvar önündeki
    // tabela, havalandırma, kamera gibi küçük katmanlardan "yakın" sayılıp üstlerine çiziliyordu.
    // Masadaki yansımada da sıra bozulur: duvardakiler (cam, ızgara, kamera) hep ikinci çizilir.
    this.group.children.at(-1).renderOrder = -3;
    const onWall = (m) => { m.renderOrder = -2; return m; };
    for (const s of [-1, 1]) {
      const side = add(plane(7, H, litMaterial(tex('side-wall', P.paintSideWall), { ambient: 0.1, lamp: 0.8, transparent: false, shell: true })), s * W / 2, H / 2, BACK_Z + 3.5);
      side.rotation.y = -s * Math.PI / 2;
    }
    const ceil = add(plane(W, 7, litMaterial(tex('ceiling', P.paintCeiling), { ambient: 0.1, lamp: 0.55, transparent: false, shell: true })), 0, H, BACK_Z + 3.5);
    ceil.rotation.x = Math.PI / 2;
    // zemin: cilalı gri döşeme; pencereyi ve armatürü hafifçe yansıtır, masanın gölgesi dokuda
    named(add(flat(plane(W, 7, propMaterial({ map: tex('floor', () => P.paintFloor(DESK)), rough: 0.3, ambient: 0.34 }))), 0, 0, BACK_Z + 3.5), 'floor');

    // --- pencerenin dışı: sisli gece şehri (assets/images/room/window-city-sis.jpg, kare
    // atlası; tools/pencere_atlas.py üretir). Uzakta ve geniş durur; kamera kaydıkça
    // pencereden farklı bir kesiti görünür.
    {
      const CW = 9, CH = CW * 9 / 16, url = assets.image('images/room', 'window-city-sis');
      let mat = new THREE.MeshBasicMaterial({ color: 0x3a3934 });
      if (url) {
        const tx = new THREE.TextureLoader().load(url);
        tx.colorSpace = THREE.SRGBColorSpace;
        tx.generateMipmaps = false; tx.minFilter = THREE.LinearFilter; // kareler yan yana: komşuya taşmasın
        mat = cityMaterial(tx, CITY.cols, CITY.rows, BACK_Z + 0.01, quality === 'high'); // camda yağmur
        this.city = { u: mat.uniforms, t: 0, frame: -1 };
      }
      named(add(plane(CW, CH, mat), 0, 1.9, -8), 'window-city');
    }
    this.flash = 0; this.stormAt = 14 + Math.random() * 20;
    // cam: hafif yansımalar
    onWall(named(add(plane(3.8, 1.6, new THREE.MeshBasicMaterial({ map: tex('glass', P.paintGlass), transparent: true, depthWrite: false })), 0, 1.75, BACK_Z + 0.01), 'glass'));

    // --- sağ duvar: havalandırma ızgarası
    onWall(stand('vent', P.paintVent, 0.6, 0.35, 2.85, 1.575, BACK_Z + 0.02, { ambient: 0.2 }));

    // --- sağ üst köşe: güvenlik kamerası (kırmızı kayıt ışığı)
    // güvenlik kamerası: sağ üst köşede tavana asılı, merceği masaya dönük
    {
      const CW = 0.5, CH = CW * 228 / 330, CX = 2.55, CZ = -3.9, bottom = CEIL_Y - CH;
      onWall(stand('camera', P.paintWallCamera, CW, CH, CX, bottom, CZ, { ambient: 0.5 }));
      const [lx, ly] = P.CAMERA_LED;
      this.camLed = add(plane(0.042, 0.042, glowMaterial('#ff3a2a', 0.8)), CX + (lx / 330 - 0.5) * CW, bottom + (1 - ly / 228) * CH, CZ + 0.01);
    }

    // --- tavan: floresan armatür (aşağı bakar)
    const lp = lightUniforms.uLampPos.value;
    this.lampMat = new THREE.MeshBasicMaterial({ map: tex('lamp', P.paintLamp), color: new THREE.Color(1.5, 1.52, 1.48) });
    const lampMesh = add(plane(3.0, 0.36, this.lampMat), lp.x, CEIL_Y - 0.03, lp.z);
    lampMesh.rotation.x = Math.PI / 2;
    lampMesh.name = 'lamp';

    // --- tavan pervanesi: armatürün altında ve önünde, yavaş döner; kanat gölgeleri
    // floresan ışığında masaya, duvarlara ve dumana düşer (common.js → fanShadow)
    const fp = lightUniforms.uFanPos.value;
    this.fan = new CeilingFan({ ceilY: CEIL_Y, hubY: fp.y, radius: lightUniforms.uFanR.value });
    this.fan.place(fp.x, fp.z);
    this.group.add(this.fan.group);
    this.fanSpeed = 0.75; // rad/sn (yavaş)

    // --- havada ince duman perdesi (çok hafif)
    this.volumes = [];
    const fogDefs = quality === 'high' ? [[-3.8, 0.16, 0.45], [-2.6, 0.12, 0.55], [-1.3, 0.08, 0.65]] : [[-3.2, 0.18, 0.5], [-1.4, 0.1, 0.65]];
    fogDefs.forEach(([z, d, sc], i) => {
      this.volumes.push(add(plane(7, 3.2, fogMaterial({ density: d, scale: sc, seed: i * 2.3, speed: 1 + i * 0.15 })), 0, 1.7, z));
    });

    // --- masa (koyu metal)
    this.desk = new Desk(tex('desk', P.paintDesk), DESK.w, DESK.d, { high: quality === 'high' });
    named(add(flat(this.desk.mesh), 0, DESK_Y, DESK.z), 'desk')
      .userData.labelAt = new THREE.Vector3(-0.3, DESK_Y, 1.0);
    add(plane(DESK.w - 0.18, 0.06, litMaterial(tex('desk-edge', P.paintDeskEdge), { ambient: 0.3, transparent: false })), 0, DESK_Y - 0.03, DESK.z - DESK.d / 2 + 0.01);

    // eşyaların masadaki gölgesi (makineninki dahil)
    const shade = (x, z, w, d, a) => add(contactShadow(w, d, a), x, DESK_Y + 0.0015, z).renderOrder = -1;
    shade(0, 0.36, 2.05, 0.42, 1); shade(0, 0.36, 2.3, 0.7, 0.6); shade(-1.08, 0.06, 0.84, 0.22, 1); shade(1.02, 0.09, 0.56, 0.16, 1); shade(1.02, 0.09, 0.7, 0.3, 0.6);

    // --- masanın solu: dosya yığını, test kâğıdı ve çapraz kalem
    stand('files', P.paintFiles, 0.6, 0.26, -1.08, DESK_Y, 0.04, { ambient: 0.38, crt: 1.2 });
    const sheet = add(flat(plane(0.3, 0.4, litMaterial(tex('sheet', P.paintSheet), { ambient: 0.4, crt: 1.4, room: 0.6, transparent: false }))), -0.8, DESK_Y + 0.002, 0.7);
    sheet.rotation.z = 0.2;
    sheet.name = 'sheet';
    const pen = add(flat(plane(0.17, 0.022, litMaterial(tex('pen', P.paintPen), { ambient: 0.45, crt: 1.2, alphaTest: 0.02 }))), -0.78, DESK_Y + 0.005, 0.72);
    pen.rotation.z = -0.65;
    pen.name = 'pen';

    // --- masanın sağı: kaset kaydedici, metal kupa, küllük (aralarında boşluk)
    // boyutlar soldaki test kâğıdına (0.3 × 0.4 m) göre ayarlı
    const CW = 0.42, CH = CW / 2.56;
    const GAP = 0.015; // çizimin altındaki boşluk kadar aşağı: kasa masaya değsin
    const CAS = new THREE.Vector3(1.02, DESK_Y + CH / 2 - GAP, 0.08);
    stand('cassette', P.paintCassettePlayer, CW, CH, CAS.x, DESK_Y - GAP, CAS.z, { ambient: 0.4, crt: 1.4 });
    this.cassetteRec = add(plane(0.04, 0.04, glowMaterial('#ff3a2a', 0)), CAS.x - CW / 2 + CW * 0.68, CAS.y + CH * (0.5 - 0.37), CAS.z + 0.003);
    // kupa ve küllük 3B; assets/images/room altına aynı adla PNG konursa o çizim kullanılır
    if (assets.image('images/room', 'mug')) stand('mug', P.paintMug, 0.207, 0.22, 1.22, DESK_Y, 0.44, { ambient: 0.55, crt: 1.0 });
    else { const mug = named(add(makeMug(), 1.2, DESK_Y, 0.44), 'mug'); mug.rotation.y = -0.35; }
    shade(1.205, 0.45, 0.26, 0.24, 0.9);
    const ASH = new THREE.Vector3(0.82, DESK_Y, 0.76), tip = new THREE.Vector3();
    if (assets.image('images/room', 'ashtray')) {
      const AW = 0.3, AH = 0.15;
      stand('ashtray', P.paintAshtray, AW, AH, ASH.x, DESK_Y - 0.002, ASH.z, { ambient: 0.4, crt: 1.2 });
      tip.set(ASH.x + AW * (206 / 256 - 0.5), DESK_Y + AH * (1 - 57 / 128), ASH.z + 0.002);
    } else {
      const a = makeAshtray();
      named(add(a.group, ASH.x, DESK_Y, ASH.z), 'ashtray');
      this.coal = a.coal.material.uniforms.uGlow;
      tip.copy(ASH).add(a.tip);
    }
    shade(ASH.x, ASH.z + 0.005, 0.32, 0.3, 0.9);
    this.ember = add(plane(0.05, 0.05, glowMaterial('#ff8a3a', 1.0)), tip.x, tip.y, tip.z + 0.003);
    this.smoke = new Smoke(tip, { max: quality === 'high' ? 70 : 35, rate: 5 });
    this.group.add(this.smoke.points);

    this.dust = new Dust(quality === 'high' ? 200 : 100);
    this.group.add(this.dust.points);
    // yansımada gereksiz olanlar ikinci kez çizilmez
    this.desk.hide.push(...this.volumes, this.dust.points, this.smoke.points);

    this.beam = 0; this.patrolAt = 7;
    this.taskOn = 0;
    this.loadProps(shade).catch((e) => console.warn('Masa eşyaları yüklenemedi, oda onlarsız devam ediyor.', e));
  }

  // Masa lambası ve çakmak arkadan yüklenir; lamba gelince kısa bir titremeyle yanar.
  async loadProps(shade) {
    const LAMP = { x: -1.27, z: -0.14 }; // dosyaların arkasında
    const [lamp, lighter] = await Promise.all([
      loadDeskLamp({ pos: new THREE.Vector3(LAMP.x, DESK_Y + 0.004, LAMP.z), turn: -2.0, scale: 1.2 }),
      loadLighter({ pos: new THREE.Vector3(1.08, DESK_Y + 0.0285 * 1.75, 0.7), turn: -0.45, scale: 1.75 }),
    ]);
    lamp.group.name = 'desk-lamp'; lighter.name = 'lighter';
    this.group.add(lamp.group, lamp.halo, lighter);
    shade(LAMP.x, LAMP.z, 0.2, 0.18, 0.8); shade(1.08, 0.7, 0.13, 0.08, 0.9);
    lightUniforms.uTaskPos.value.copy(lamp.center);
    lightUniforms.uTaskDir.value.set(-1.0, DESK_Y, 0.22).sub(lamp.center).normalize();
    this.deskLamp = lamp; this.taskT = 0;
  }

  // Denek planlarında kamera makinenin arkasına geçer; masa karşıdaki kişiye doğru kayar ki
  // beli masanın ardında kalsın. Eşyalar o planlarda kameranın arkasındadır, kayma görünmez.
  deskNear(on) { this.desk.mesh.position.z = on ? DESK.nearZ : DESK.z; }

  update(dt, t, { recording = false } = {}) {
    const motion = this.reduce ? 0.35 : 1;
    roomUniforms.uTime.value = t;
    this.fan.update(dt, this.fanSpeed * motion);
    lightUniforms.uFanAngle.value = -this.fan.angle;
    // yaşlı floresan: hafif dalgalanma ve ara sıra kısa titreme
    this.flickT -= dt;
    if (this.flickT <= 0 && !this.reduce) { this.flick = 0.55 + Math.random() * 0.3; this.flickT = Math.random() < 0.3 ? 0.06 : 5 + Math.random() * 12; }
    this.flick += (1 - this.flick) * Math.min(1, dt * 14);
    const hum = 0.985 + 0.015 * Math.sin(t * 2 * Math.PI * 0.7);
    lightUniforms.uLampI.value = this.flick * hum * 1.4 * (this.dim ?? 1);
    this.lampMat.color.setRGB(1.5, 1.52, 1.48).multiplyScalar(this.flick * hum);

    const puff = 0.7 + 0.35 * Math.sin(t * 1.7) * Math.sin(t * 0.7 + 1);
    this.ember.material.uniforms.uI.value = puff * 0.6;
    if (this.coal) this.coal.value = 1.2 + puff * 1.4;
    this.lights(dt, t);
    this.cassetteRec.material.uniforms.uI.value = recording ? 0.6 + 0.3 * Math.sin(t * 3) : 0;
    this.camLed.material.uniforms.uI.value = 0.45 + 0.4 * (Math.sin(t * 3.1) > 0 ? 1 : 0.2);
    this.weather(dt, this.reduce);
    if (this.city) {
      this.city.u.uTime.value += dt * (this.reduce ? 0.25 : 1);
      this.city.u.uFlash.value = this.flash;
      // hareketi azalt açıkken şehir durur (ilk karede kalır)
      if (!this.reduce) this.city.t += dt;
      const f = Math.floor(this.city.t * CITY.fps) % CITY.frames;
      if (f !== this.city.frame) {
        this.city.frame = f;
        this.city.u.uOff.value.set((f % CITY.cols) / CITY.cols, 1 - (Math.floor(f / CITY.cols) + 1) / CITY.rows);
      }
    }
    this.smoke.update(dt, t, motion);
    this.dust.update(dt, t, motion);
  }

  // Pencere, masa lambası ve dışarıdan geçen aracın projektörü.
  lights(dt, t) {
    const L = lightUniforms, dim = this.dim ?? 1;
    // karşı cephedeki tabelalar ağır ağır renk değiştirir
    const n = 0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1.7);
    L.uWinColor.value.setRGB(0.2 + 0.2 * n, 0.4 - 0.04 * n, 0.8);
    L.uWinI.value = (2.0 + 0.15 * Math.sin(t * 0.9) + this.flash * 14) * (0.35 + 0.65 * dim);
    L.uCoveI.value = 0.5 * (0.15 + 0.85 * dim);
    if (this.deskLamp) {
      this.taskT += dt;
      const warm = this.reduce ? 1 : this.taskT < 0.5 ? (Math.sin(this.taskT * 60) > 0.2 ? 0.5 : 0.05) : 1;
      this.taskOn += (warm * (0.2 + 0.8 * dim) - this.taskOn) * Math.min(1, dt * 16);
      L.uTaskI.value = this.taskOn * 3.6;
      this.deskLamp.bulb.value = this.taskOn * 3;
      this.deskLamp.halo.material.uniforms.uI.value = this.taskOn * 0.22;
    }
    // devriye aracı: ışığı odayı bir uçtan öbürüne ağır ağır yalar
    if (!this.reduce && !this.patrol && (this.patrolAt -= dt) <= 0) this.patrol = { t: 0, dur: 8 + Math.random() * 3, dir: Math.random() < 0.5 ? 1 : -1 };
    if (this.patrol) {
      const p = this.patrol, k = (p.t += dt) / p.dur, yaw = (k * 2 - 1) * 1.3 * p.dir;
      L.uBeamDir.value.set(Math.sin(yaw), -0.1 - 0.05 * Math.sin(k * 5), Math.cos(yaw)).normalize();
      this.beam = Math.min(1, k / 0.14, (1 - k) / 0.14) * 0.85 * dim;
      if (k >= 1) { this.patrol = null; this.beam = 0; this.patrolAt = 22 + Math.random() * 26; }
    }
    L.uBeamI.value = this.beam;
  }

  // Fırtına: seyrek ve yumuşak şimşek, ardından gök gürültüsü ('thunder' olayı → main.js).
  // Hareketi azalt açıkken ışık çakmaz, yalnızca gürler.
  weather(dt, reduce) {
    this.stormAt -= dt;
    if (this.stormAt <= 0) {
      const near = Math.random();
      if (!reduce) this.bolt = { t: 0, k: 0.12 + near * 0.3 };
      bus.emit('thunder', { delay: 0.7 + (1 - near) * 2.6, near });
      this.stormAt = 28 + Math.random() * 45;
    }
    if (!this.bolt) { this.flash = 0; return; }
    const b = this.bolt; b.t += dt;
    // iki kısa parlama, sonra uzun sönüş
    this.flash = b.k * (Math.exp(-b.t * 9) * 0.7 + (b.t > 0.16 ? Math.exp(-(b.t - 0.16) * 3.2) : 0));
    if (b.t > 2) this.bolt = null;
  }
}
