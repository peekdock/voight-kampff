// Masadaki 3B eşyalar. Kupa ve küllük burada üretilir; masa lambası ve çakmak Poly Haven'dan
// (CC0, tools/esya/ ile küçültüldü) sonradan yüklenir. Hepsi odanın ışığını kullanır.
import * as THREE from 'three';
import { assets } from '../core/assets.js';
import { propMaterial, glowMaterial } from '../fx/materials.js';
import { mk, rg } from './paint.js';

const lathe = (pts, mat, seg = 48) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), mat);

// Eşyanın masaya oturduğu yerdeki yumuşak gölge.
let shadowTex = null;
export function contactShadow(w, d, alpha = 0.7) {
  if (!shadowTex) {
    const c = mk(128, 128), x = c.getContext('2d');
    x.fillStyle = rg(x, 64, 64, 0, 64, 64, 64, [[0, 'rgba(0,0,0,1)'], [0.45, 'rgba(0,0,0,0.75)'], [0.75, 'rgba(0,0,0,0.25)'], [1, 'rgba(0,0,0,0)']]);
    x.fillRect(0, 0, 128, 128);
    shadowTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: alpha, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

// Metal kupa; içinde kahve. Taban y = 0.
export function makeMug() {
  const g = new THREE.Group(), R = 0.073, H = 0.2;
  const steel = propMaterial({ color: '#a9b0ad', rough: 0.3, metal: 0.6, ambient: 0.25, side: THREE.DoubleSide });
  g.add(lathe([[0, 0.004], [R - 0.012, 0], [R - 0.003, 0.004], [R, 0.014], [R, 0.06], [R - 0.0015, 0.063], [R, 0.066], [R, H - 0.006], [R + 0.002, H - 0.002], [R, H], [R - 0.004, H - 0.002], [R - 0.005, H - 0.03], [R - 0.006, 0.02]], steel));
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(R - 0.005, 40), propMaterial({ color: '#150b06', rough: 0.06, ambient: 0.1 }));
  coffee.rotation.x = -Math.PI / 2; coffee.position.y = H - 0.035;
  const path = new THREE.CatmullRomCurve3([[R - 0.004, 0.158], [R + 0.03, 0.166], [R + 0.052, 0.135], [R + 0.05, 0.085], [R + 0.026, 0.05], [R - 0.004, 0.052]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const handle = new THREE.Mesh(new THREE.TubeGeometry(path, 32, 0.0085, 12), steel);
  g.add(coffee, handle);
  return g;
}

// Kalın camdan/metalden alçak küllük ve kenarına bırakılmış sigara. tip: korun yeri (yerel).
export function makeAshtray() {
  const g = new THREE.Group();
  const body = propMaterial({ color: '#6a7274', rough: 0.2, metal: 0.55, ambient: 0.25, side: THREE.DoubleSide });
  g.add(lathe([[0, 0], [0.085, 0], [0.108, 0.006], [0.116, 0.022], [0.115, 0.036], [0.108, 0.041], [0.098, 0.038], [0.09, 0.018], [0.075, 0.011], [0, 0.01]], body, 56));
  const ash = new THREE.Mesh(new THREE.CircleGeometry(0.066, 24), propMaterial({ color: '#4c4a46', rough: 1, ambient: 0.2 }));
  ash.rotation.x = -Math.PI / 2; ash.position.y = 0.0125;
  g.add(ash);
  // sigara: filtre içeride, kor dışarıda
  const a = new THREE.Vector3(-0.045, 0.02, 0.03), b = new THREE.Vector3(0.112, 0.056, 0.052);
  const dir = b.clone().sub(a).normalize(), len = a.distanceTo(b), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const stick = (from, to, r, mat) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, (to - from) * len, 16), mat);
    m.quaternion.copy(q); m.position.copy(a).addScaledVector(dir, ((from + to) / 2) * len); g.add(m); return m;
  };
  stick(0, 0.27, 0.0068, propMaterial({ color: '#b98849', rough: 0.9, ambient: 0.35 }));
  stick(0.27, 0.88, 0.0066, propMaterial({ color: '#e6e0d2', rough: 0.95, ambient: 0.4 }));
  stick(0.88, 0.94, 0.0064, propMaterial({ color: '#3a3532', rough: 1 }));
  const coal = stick(0.94, 0.985, 0.0062, propMaterial({ color: '#2a0f06', rough: 1, emissive: '#ff5a18', glow: 1.6 }));
  return { group: g, tip: b, coal };
}

// Masada yatan kablo ve altındaki ince gölge. pts: [x, z] masa üstündeki yol; son noktadan
// masanın arkasına sarkar. Yükseklik masaya göredir (y = 0 masa yüzeyi).
export function makeCable(pts, r = 0.0075) {
  const g = new THREE.Group();
  const path = pts.map(([x, z]) => new THREE.Vector3(x, r, z)), [ex, ez] = pts.at(-1);
  const tube = (points, radius, mat) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'centripetal'), 140, radius, 10), mat);
  const shadow = tube(path, r * 2.1, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
  shadow.scale.y = 0.02; shadow.position.y = 0.001; shadow.renderOrder = -1;
  const drop = [[0, r * 0.4, -0.02], [-0.004, -0.05, -0.045], [-0.01, -0.3, -0.05]].map(([x, y, z]) => new THREE.Vector3(ex + x, y, ez + z));
  g.add(shadow, tube([...path, ...drop], r, propMaterial({ color: '#2b2e2f', rough: 0.38, ambient: 0.4 })));
  return g;
}

async function gltf(id) {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js'),
  ]);
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(assets.model('models', id));
  return scene;
}
const dress = (root, opts = () => ({})) => root.traverse((o) => {
  if (!o.isMesh) return;
  const m = o.material;
  o.material = propMaterial({ map: m.map, normalMap: m.normalMap, roughMap: m.roughnessMap, metal: 1, rough: 1, ...opts(m) });
});

// Masa lambası: sola yerleşir, başı dosyalara bakar. Yanınca ışığı uTask* ile odaya verilir.
export async function loadDeskLamp({ pos, turn, scale }) {
  const g = await gltf('desk-lamp');
  let bulb = null;
  dress(g, (m) => (/light/.test(m.name) ? { emissive: '#ffd9a0', glow: 0, metal: 0 } : { ambient: 0.3 }));
  g.traverse((o) => { if (o.material?.uniforms?.uEmissive.value.r > 0.5) bulb = o; });
  g.scale.setScalar(scale); g.position.copy(pos); g.rotation.y = turn;
  g.updateMatrixWorld(true);
  // ampulün ortası ve abajurun baktığı yön
  const box = new THREE.Box3().setFromObject(bulb), c = box.getCenter(new THREE.Vector3());
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), glowMaterial('#ff9a45', 0));
  halo.position.copy(c); halo.position.z += 0.02;
  return { group: g, bulb: bulb.material.uniforms.uGlow, center: c, halo };
}

export async function loadLighter({ pos, turn, scale }) {
  const g = await gltf('lighter');
  dress(g, () => ({ ambient: 0.3 }));
  g.scale.setScalar(scale); g.rotation.y = turn;
  g.position.copy(pos);
  return g;
}
