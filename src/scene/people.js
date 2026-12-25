// Sorgucu modunun denekleri: göğüsten yukarısı görünen, yaşayan 3B insanlar.
// Modeller Microsoft Rocketbox arşivinden (MIT, bkz. assets/models/LICENSE-rocketbox.txt);
// bel altı atılmış, mimikler azaltılmıştır (tools/insan/). Hareketlerin hepsi burada
// üretilir: nefes, göz kırpma, bakış, baş oynaması, konuşma. Beden dili ipucu VERMEZ;
// insan ve replikant aynı görünür (fark yalnızca makinenin okumalarındadır).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assets } from '../core/assets.js';
import { glowMaterial } from '../fx/materials.js';
import { damp, clamp } from '../core/rng.js';
import { retry } from '../core/async.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader();
const R = Math.random;

// Kişilik: yüz ifadesi, göz kırpma aralığı, huzursuzluk (0–1), nefes hızı
const MANNER = {
  x1: { face: { smile: 0.22, browUp: 0.12 }, blink: [3.2, 6.5], restless: 0.25, breath: 0.24 },
  x2: { face: { frown: 0.25, squint: 0.3, browDown: 0.15 }, lids: 0.16, blink: [2.2, 5], restless: 0.15, breath: 0.2 },
  x3: { face: { browUp: 0.55, frown: 0.2, wide: 0.25 }, blink: [1.2, 3], restless: 0.9, breath: 0.42 },
  x4: { face: { press: 0.2, browDown: 0.08 }, blink: [4, 8], restless: 0.08, breath: 0.2 },
  x5: { face: { browDown: 0.12, smile: 0.1, squint: 0.12 }, lids: 0.06, blink: [3, 6], restless: 0.12, breath: 0.18 },
  x6: { face: { browUp: 0.4, wide: 0.12 }, blink: [1.6, 3.6], restless: 0.7, breath: 0.36 },
};

function texture(id, part, srgb = true) {
  const url = assets.image('images/people', `${id}-${part}`);
  if (!url) return null; // saçı ya da kirpiği ayrı ağ olmayan modelde opacity dokusu yoktur
  return retry(() => texLoader.loadAsync(url)).then((tx) => {
    // FBX'ten gelen UV'ler alttan başlar: TextureLoader'ın varsayılan çevirmesi doğru
    if (srgb) tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = 4;
    return tx;
  });
}

const qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), eul = new THREE.Euler();
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();

export class Person {
  static async load(id) {
    const [gltf, head, headN, body, bodyN, hair] = await Promise.all([
      retry(() => loader.loadAsync(assets.model('models', id))),
      texture(id, 'head'), texture(id, 'head-normal', false),
      texture(id, 'body'), texture(id, 'body-normal', false), texture(id, 'opacity'),
    ]);
    return new Person(id, gltf.scene, { head, headN, body, bodyN, hair });
  }

  constructor(id, scene, tx) {
    this.id = id;
    this.textures = Object.values(tx).filter(Boolean);
    this.manner = MANNER[id];
    this.group = new THREE.Group();   // yerleştirilen kap; içi metre ölçeğinde
    this.model = scene;
    this.group.add(scene);
    this.reduce = false;
    this.faces = [];                  // mimikli ağlar

    scene.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      const kind = o.material.name;
      o.material = kind === 'opacity'
        ? new THREE.MeshStandardMaterial({ map: tx.hair, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.75 })
        : new THREE.MeshStandardMaterial(kind === 'head'
          ? { map: tx.head, normalMap: tx.headN, roughness: 0.62 }
          : { map: tx.body, normalMap: tx.bodyN, roughness: 0.72 });
      o.frustumCulled = false; // iskeletle taşındığı için sınır kutusu güvenilmez
      if (o.morphTargetDictionary) this.faces.push(o);
    });

    this.bones = {};
    scene.traverse((o) => { if (o.isBone) this.bones[o.name.replace(/^Bip01_?/, '') || 'root'] = o; });
    scene.updateMatrixWorld(true);
    // arşiv santimetre kullanır
    const eyeY = this.bones.LEye.getWorldPosition(v1).y;
    if (eyeY > 10) scene.scale.setScalar(0.01);
    scene.updateMatrixWorld(true);
    this.eyeHeight = this.bones.LEye.getWorldPosition(v1).y;

    // A duruşundaki kolları indir
    for (const [s, x] of [['L', 1], ['R', -1]]) {
      this.aim(`${s}_UpperArm`, `${s}_Forearm`, new THREE.Vector3(x * 0.16, -1, 0.06));
      this.aim(`${s}_Forearm`, `${s}_Hand`, new THREE.Vector3(x * 0.02, -0.9, 0.42));
    }
    // dinlenme duruşu: yerel dönüş + üst kemiğin model uzayındaki dönüşü
    this.rest = {};
    for (const n of ['Spine1', 'Spine2', 'Neck', 'Head', 'LEye', 'REye', 'L_Clavicle', 'R_Clavicle']) {
      const b = this.bones[n];
      const p = b.parent.getWorldQuaternion(new THREE.Quaternion());
      this.rest[n] = { b, q: b.quaternion.clone(), p, pi: p.clone().invert() };
    }

    // replikant göz parıltısı (yalnızca mühürlü kayıt açılınca)
    this.glows = ['LEye', 'REye'].map((n) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMaterial('#ff9a2e', 0));
      m.material.depthTest = false; // göz yuvasında kaybolmasın; yüz hep kameraya dönüktür
      scene.parent.add(m);
      m.renderOrder = 50; m.frustumCulled = false;
      return { m, bone: this.bones[n] };
    });

    this.f = {};               // anlık mimik değerleri
    this.head = new THREE.Vector3(); this.headT = new THREE.Vector3();   // yaw, pitch, roll
    this.eye = new THREE.Vector2(); this.eyeT = new THREE.Vector2();
    this.t = R() * 50; this.blinkAt = 1 + R() * 3; this.blinkT = -1;
    this.moveAt = 0; this.talkT = 0; this.visT = 0; this.vis = {};
    this.tense = 0; this.tenseT = 0;
    this.stare = false;
    this.attention = 1;        // 1: kameraya bakar, 0: başka yere
    this.glow = 0; this.glowT = 0;
  }

  aim(name, child, dir) {
    const b = this.bones[name], c = this.bones[child];
    b.getWorldPosition(v1); c.getWorldPosition(v2);
    qA.setFromUnitVectors(v2.sub(v1).normalize(), dir.clone().normalize());
    const pw = b.parent.getWorldQuaternion(new THREE.Quaternion());
    b.quaternion.premultiply(qB.copy(pw).invert().multiply(qA).multiply(pw));
    b.updateMatrixWorld(true);
  }

  // Kemiği dinlenme duruşundan model eksenlerinde döndürür (x: öne eğ, y: sağa sola, z: yana yat).
  turn(name, x, y, z = 0) {
    const r = this.rest[name];
    qA.setFromEuler(eul.set(x, y, z, 'YXZ'));
    r.b.quaternion.copy(r.pi).multiply(qA).multiply(r.p).multiply(r.q);
  }

  // mouth: çalan kaydın ağız biçimini veren işlev (voice.mouth); yoksa hece hızında rastgele oynar.
  talk(ms, mouth = null) { this.talkT = ms / 1000; this.mouth = mouth; this.moveAt = Math.min(this.moveAt, 0.2); }
  hush() { this.talkT = 0; }
  // Üstüne gidilince kısa bir irkilme; sakinleşir.
  flinch(k = 1) { this.tense = Math.min(1.2, this.tense + k); this.blinkAt = 0; this.moveAt = 0.1; }

  update(dt) {
    this.t += dt;
    const M = this.manner, t = this.t, calm = this.reduce ? 0.35 : 1;
    this.tense = damp(this.tense, 0, 0.5, dt);
    const nerv = M.restless + this.tense * 0.6;

    // bakış ve baş: aralıklarla yeni hedef
    this.moveAt -= dt;
    if (this.moveAt <= 0) {
      const away = !this.stare && R() < (this.attention ? 0.18 + nerv * 0.3 : 0.8); // stare: gözünü ayırmaz (ana menü)
      const yaw = away ? (R() - 0.5) * 0.9 : (R() - 0.5) * 0.08, pitch = away ? 0.05 + R() * 0.25 : (R() - 0.5) * 0.05;
      this.eyeT.set(yaw * 0.55, pitch * 0.6);
      this.headT.set(yaw * 0.5 + (R() - 0.5) * 0.05, pitch * 0.5, (R() - 0.5) * 0.09);
      this.moveAt = (away ? 0.6 + R() * 1.6 : 1.4 + R() * 3.2) / (0.6 + nerv);
      if (R() < 0.35) this.blinkAt = Math.min(this.blinkAt, 0.05); // bakış değişirken göz kırpılır
    }
    this.head.x = damp(this.head.x, this.headT.x * calm, 3.2, dt);
    this.head.y = damp(this.head.y, this.headT.y * calm, 3.2, dt);
    this.head.z = damp(this.head.z, this.headT.z * calm, 2.2, dt);
    // göz baştan önce gider ve başın dönüşünü telafi eder
    this.eye.x = damp(this.eye.x, this.eyeT.x * calm, 26, dt);
    this.eye.y = damp(this.eye.y, this.eyeT.y * calm, 26, dt);

    const br = Math.sin(t * M.breath * (1 + this.tense * 0.5) * Math.PI * 2);
    const sway = Math.sin(t * 0.37) * 0.012 + Math.sin(t * 0.23 + 2) * 0.01;
    const shiver = nerv > 0.7 ? Math.sin(t * 23) * 0.0016 * nerv : 0;
    const nod = this.talkT > 0 ? Math.sin(t * 5.1) * 0.018 + Math.sin(t * 3.3) * 0.016 : 0;
    this.turn('Spine1', -0.008 * br, sway * 0.5, sway);
    this.turn('Spine2', -0.014 * br + 0.02, 0, -sway * 0.4);
    this.turn('L_Clavicle', 0, 0, 0.012 * br); this.turn('R_Clavicle', 0, 0, -0.012 * br);
    this.turn('Neck', this.head.y * 0.4 + 0.01 * br, this.head.x * 0.4, this.head.z * 0.4);
    this.turn('Head', this.head.y * 0.6 + nod + shiver, this.head.x * 0.6 + shiver, this.head.z * 0.6);
    const ex = this.eye.x - this.head.x * 0.6 + (R() - 0.5) * 0.004, ey = this.eye.y - this.head.y * 0.6;
    this.turn('LEye', ey, ex); this.turn('REye', ey, ex);

    // göz kırpma
    this.blinkAt -= dt;
    if (this.blinkAt <= 0 && this.blinkT < 0) this.blinkT = 0;
    let lid = M.lids ?? 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const p = this.blinkT / 0.2;
      lid = Math.max(lid, p < 0.35 ? p / 0.35 : 1 - (p - 0.35) / 0.65);
      if (p >= 1) { this.blinkT = -1; const [a, b] = M.blink; this.blinkAt = (a + R() * (b - a)) / (1 + this.tense); }
    }

    // konuşma: ağız kaydın sesini izler; kayıt yoksa hece hızında değişen biçimler
    if (this.talkT > 0) {
      this.talkT -= dt; this.visT -= dt;
      const m = this.mouth?.();
      if (m) this.vis = { jaw: m.open * 0.24, aa: Math.max(0, m.open - m.wide * 0.5 - m.round * 0.5) * 0.55, ee: m.wide * 0.55, oh: m.round * 0.6, pp: m.open < 0.06 ? 0.25 : 0 };
      else if (this.mouth) this.vis = {};
      else if (this.visT <= 0) {
        this.visT = 0.09 + R() * 0.09;
        const k = ['aa', 'ee', 'oh', 'pp', 'jaw'][R() * 5 | 0];
        this.vis = R() < 0.12 ? {} : { [k]: 0.35 + R() * 0.4, jaw: 0.08 + R() * 0.16 };
      }
    } else this.vis = {};

    const face = M.face, T = this.tense;
    const target = {
      ...Object.fromEntries(Object.entries(face)), ...this.vis,
      browDown: (face.browDown ?? 0) + T * 0.5, press: this.talkT > 0 ? 0 : (face.press ?? 0) + T * 0.35,
      jaw: this.vis.jaw ?? 0, aa: this.vis.aa ?? 0, ee: this.vis.ee ?? 0, oh: this.vis.oh ?? 0, pp: this.vis.pp ?? 0,
    };
    for (const k of Object.keys(target)) this.f[k] = damp(this.f[k] ?? 0, clamp(target[k], 0, 1), this.mouth ? 26 : 16, dt);
    this.f.blinkL = this.f.blinkR = clamp(lid, 0, 1);
    for (const m of this.faces) for (const [k, i] of Object.entries(m.morphTargetDictionary)) m.morphTargetInfluences[i] = this.f[k] ?? 0;

    // göz parıltısı: gözün önünde, kapak kapanınca söner
    this.glow = damp(this.glow, this.glowT, 1.6, dt);
    for (const { m, bone } of this.glows) {
      m.visible = this.glow > 0.01;
      if (!m.visible) continue;
      bone.getWorldPosition(v1); this.group.worldToLocal(v1);
      m.position.copy(v1); m.position.z += 0.0145; m.position.x += ex * 0.012; m.position.y -= ey * 0.012;
      m.scale.setScalar(0.022);
      m.material.uniforms.uI.value = this.glow * (1 - this.f.blinkL) * 0.95;
    }
  }
}

const jobs = {};
// Her denek bir kez, gerektiğinde iner (~0,6 MB).
export function loadPerson(id) {
  if (!jobs[id]) { jobs[id] = Person.load(id); jobs[id].catch(() => { delete jobs[id]; }); } // ağ hatasında yeniden denenebilsin
  return jobs[id];
}
