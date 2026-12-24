// Ortak GLSL parçaları: gürültü, tavandaki floresan armatürün ışığı ve pervane gölgesi.
// Işık, dikdörtgen bir alan ışığı gibi yaklaşık hesaplanır: armatürün altındaki
// noktalar en çok, uzaklaştıkça yumuşakça azalan ışık alır.
// Odanın öbür ışıkları (roomLight): pencereden giren soğuk şehir ışığı, soldaki sıcak masa
// lambası, dışarıdan geçen aracın projektörü ve duvar dibindeki gizli ışık şeridi.
import * as THREE from 'three';

export const NOISE = /* glsl */ `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f*f*(3.0-2.0*f);
  float a = hash12(i), b = hash12(i+vec2(1,0)), c = hash12(i+vec2(0,1)), d = hash12(i+vec2(1,1));
  return mix(mix(a,b,u.x), mix(c,d,u.x), u.y);
}
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  for(int i=0;i<5;i++){ s += a*vnoise(p); p = p*2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return s;
}
`;

export const LIGHT = /* glsl */ `
uniform vec3 uLampColor;
uniform vec3 uLampPos;    // armatürün merkezi (tavanda)
uniform vec2 uLampHalf;   // armatürün yarı genişliği (x) ve yarı derinliği (z)
uniform float uLampI;     // anlık parlaklık (titreme dahil)
uniform vec3 uFanPos;     // tavan pervanesinin göbeği (armatürün altında)
uniform float uFanR;      // kanat ucu yarıçapı
uniform float uFanAngle;  // dönüş açısı
uniform float uBladeW;    // kanat genişliği
uniform float uFanShadow; // gölge koyuluğu (0: yok)

// Pervane kanatlarının floresan ışığında düşürdüğü gölge: noktadan armatüre giden
// ışın pervane düzlemini bir kanadın içinden geçiyorsa nokta gölgededir.
float fanShadow(vec3 p){
  if (uFanShadow <= 0.0 || p.y > uFanPos.y - 0.01) return 1.0;
  vec3 L = uLampPos;
  float k = (uFanPos.y - p.y) / max(0.001, L.y - p.y);
  vec3 q = p + (L - p) * k;
  vec2 d = q.xz - uFanPos.xz;
  float r = length(d);
  float a = atan(d.y, d.x) - uFanAngle;
  float seg = 6.2831853 / 5.0;
  float ang = a - seg * floor(a / seg + 0.5);
  float perp = abs(r * sin(ang));
  float dist = length(p - q);
  float soft = 0.02 + dist * 0.05;            // uzaklaştıkça yumuşayan yarı gölge
  float halfW = uBladeW * 0.5 * (0.75 + 0.25 * smoothstep(0.1, uFanR, r));
  float blade = (1.0 - smoothstep(halfW - soft, halfW + soft, perp)) * step(0.0, cos(ang))
              * (1.0 - smoothstep(uFanR - soft, uFanR + soft, r));
  float hub = 1.0 - smoothstep(0.1 - soft, 0.1 + soft, r);
  return 1.0 - max(blade, hub) * uFanShadow;
}

float lamp(vec3 p){
  vec3 d = p - uLampPos;
  float h = max(0.05, -d.y);
  vec2 q = max(abs(d.xz) - uLampHalf, 0.0);
  float r2 = dot(q, q) + h * h;
  return uLampI / (1.0 + r2 * 0.42) * fanShadow(p);
}

uniform vec3 uWinColor; uniform float uWinI;                         // pencere (şehir + şimşek)
uniform vec3 uBeamDir, uBeamColor; uniform float uBeamI;             // geçen aracın projektörü
uniform vec3 uTaskPos, uTaskDir, uTaskColor; uniform float uTaskI;   // masa lambası
uniform vec3 uCoveColor; uniform float uCoveI;                       // duvar dibi ışık şeridi
const vec3 WIN_C = vec3(0.0, 1.75, -4.2);  // pencerenin ortası ve yarı boyutu (room.js, WALL.win)
const vec2 WIN_H = vec2(1.9, 0.8);

vec3 windowLight(vec3 p, vec3 n){
  vec3 q = vec3(clamp(p.x, -WIN_H.x, WIN_H.x), clamp(p.y, WIN_C.y - WIN_H.y, WIN_C.y + WIN_H.y), WIN_C.z);
  vec3 v = mix(q, WIN_C, 0.35) - p;
  float d = max(length(v), 0.001); v /= d;
  float direct = clamp(dot(n, v) * 0.85 + 0.15, 0.0, 1.0) * clamp(-v.z, 0.0, 1.0) / (1.0 + d * d * 0.3);
  // camın kenarından çerçeveye ve duvara taşan parıltı
  float e = length(max(abs(p.xy - WIN_C.xy) - WIN_H, 0.0));
  float halo = exp(-e * 3.0) * 0.3 * (1.0 - smoothstep(0.0, 0.5, abs(p.z - WIN_C.z)));
  return uWinColor * uWinI * (direct + halo);
}
// Projektör pencereden paralel girer: odada pencere biçiminde, yumuşak kenarlı bir leke gezer.
float beamMask(vec3 p){
  float k = (p.z - WIN_C.z) / max(uBeamDir.z, 0.05);
  vec2 q = abs(p.xy - uBeamDir.xy * k - WIN_C.xy) - WIN_H;
  float s = 0.06 + k * 0.07;
  return (1.0 - smoothstep(-s, s, q.x)) * (1.0 - smoothstep(-s, s, q.y)) * step(0.0, k);
}
float taskCone(vec3 p){
  vec3 v = p - uTaskPos; float d = max(length(v), 0.001);
  return smoothstep(0.62, 0.9, dot(v / d, uTaskDir)) / (0.16 + d * d);
}
vec3 taskLight(vec3 p, vec3 n){
  vec3 v = p - uTaskPos; float d = max(length(v), 0.001); v /= d;
  float recv = clamp(dot(n, -v) * 0.9 + 0.1, 0.0, 1.0);
  // abajurun dışına ve masadan geri seken ışık
  float bounce = 0.05 / (0.35 + d * d);
  return uTaskColor * uTaskI * (taskCone(p) * recv + bounce);
}
vec3 roomLight(vec3 p, vec3 n){
  return windowLight(p, n) + taskLight(p, n)
       + uBeamColor * uBeamI * beamMask(p) * clamp(dot(n, -uBeamDir) + 0.05, 0.0, 1.0);
}
// Oda kabuğu (duvar, tavan): köşelere doğru kararma ve dipteki ışık şeridi.
float roomAO(vec3 p, vec3 n){
  vec3 a = 1.0 - abs(n);
  float x = mix(0.5, 1.0, smoothstep(0.0, 1.3, 3.6 - abs(p.x)));
  float z = mix(0.5, 1.0, smoothstep(0.0, 1.3, p.z + 4.2));
  float y = mix(0.62, 1.0, smoothstep(0.0, 0.7, 3.2 - p.y));
  return mix(1.0, x, a.x) * mix(1.0, z, a.z) * mix(1.0, y, a.y);
}
vec3 coveLight(vec3 p, vec3 n){
  float h = p.y - 0.36;
  return uCoveColor * uCoveI * (1.0 - abs(n.y)) * (h > 0.0 ? exp(-h * 2.4) : exp(h * 9.0));
}
// Işının odada çarptığı yerin kaba rengi: metal ve cam yüzeylerin yansıması.
vec3 roomEnv(vec3 p, vec3 r, float rough){
  vec3 inv = 1.0 / (r + vec3(1e-4));
  vec3 tm = max((vec3(-3.6, 0.0, -4.2) - p) * inv, (vec3(3.6, 3.2, 3.0) - p) * inv);
  vec3 h = p + r * min(tm.x, min(tm.y, tm.z));
  float s = 0.04 + rough * 0.9;
  vec3 c = vec3(0.19, 0.18, 0.165) * (0.3 + uLampI * 0.5) * smoothstep(0.2, 2.2, h.y);
  vec2 l = abs(h.xz - uLampPos.xz) - uLampHalf;
  c += uLampColor * uLampI * 0.9 * (1.0 - smoothstep(-s * 0.4, s, max(l.x, l.y))) * smoothstep(0.0, 0.2, r.y) / (1.0 + rough * 7.0);
  vec2 w = abs(h.xy - WIN_C.xy) - WIN_H;
  c += uWinColor * uWinI * 0.5 * (1.0 - smoothstep(-s, s, max(w.x, w.y))) * smoothstep(0.0, -0.2, r.z) / (1.0 + rough * 3.0);
  vec3 t = normalize(uTaskPos - p);
  c += uTaskColor * uTaskI * 0.8 * pow(max(dot(r, t), 0.0), mix(180.0, 6.0, rough)) / (1.0 + rough * 6.0);
  return c;
}
`;

// Bütün ışık kullanan malzemelerin paylaştığı uniform nesneleri.
export const lightUniforms = {
  uLampPos: { value: new THREE.Vector3(0, 3.14, -2.4) },
  uLampHalf: { value: new THREE.Vector2(1.5, 0.18) },
  uLampI: { value: 1.0 },
  uFanPos: { value: new THREE.Vector3(0, 2.6, -1.65) },
  uFanR: { value: 1.2 },
  uFanAngle: { value: 0 },
  uBladeW: { value: 0.16 },
  uFanShadow: { value: 0.42 },
  uLampColor: { value: new THREE.Color('#f3ecdb') }, // krem beyazı
  uWinColor: { value: new THREE.Color('#7fa9e6') }, uWinI: { value: 1.0 },
  uBeamDir: { value: new THREE.Vector3(0, -0.17, 0.98) }, uBeamColor: { value: new THREE.Color('#cfe4ff') }, uBeamI: { value: 0 },
  uTaskPos: { value: new THREE.Vector3(-1.1, 1.4, 0.2) }, uTaskDir: { value: new THREE.Vector3(0, -1, 0) },
  uTaskColor: { value: new THREE.Color('#ffae5c') }, uTaskI: { value: 0 },
  uCoveColor: { value: new THREE.Color('#ffdcae') }, uCoveI: { value: 0.5 },
};

export const VERT_WORLD = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vN;
void main(){
  vUv = uv;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
