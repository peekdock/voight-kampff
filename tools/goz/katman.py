"""CRT'deki gözün katmanlarını gerçek bir makro çekimden çıkarır -> assets/images/eye/

Kaynak: https://www.pexels.com/video/close-up-of-a-human-brown-eye-flickering-32198166/
        (Emirhan Emiroğlu, Pexels lisansı; 3840x2160, 60 kare/sn, 4,4 sn)
Kareler: ffmpeg -i goz4k.mp4 -vf scale=1920:-1 -start_number 0 -q:v 2 kare/k%03d.jpg
Çalıştırma: python tools/goz/katman.py <kare klasörü> [çıktı klasörü]

Çıktılar (gri; hepsi aynı kadrajda, src/machine/eye.js okur):
  ball.webp   göz akı; alfa = irise düşen ışığın yumuşak dağılımı
  iris.webp   irisin açılmış hali: x = açı, y = bebek kenarından dışa. Işıktan ve
              yansımadan arındırılmıştır; bebek büyüyünce lifler sıkışır, denekte döner
  glint.webp  korneadaki pencere yansıması (yerinde kalır, üste eklenir)
  lids.webp   açık göz kapakları, kirpikler ve cilt; alfa = göz açıklığının dışı
  blink.webp  kırpmanın 8 karesi (2 sütun x 4 satır), aynı alfa düzeni
Sonunda eye.js'teki sabitler (GEO) yazdırılır.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

SRC = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'images', 'eye')
os.makedirs(OUT, exist_ok=True)

# kadraj (1920x1080 karede): ekranla aynı en-boy oranı, sağda karenin dışına taşar
X0, Y0, CW, CH = 370, 8, 1700, 974
PAD = X0 + CW - 1920
W, H = 1280, 734           # tam katmanlar
BW, BH = 640, 367          # kırpma kareleri
PLATE = [202, 204, 205, 206, 207]
BLINK = [213, 217, 220, 223, 226, 229, 232, 240]
IW, IH = 1536, 256         # açılmış iris

# göz açıklığı: x -> (üst kapak kenarı, alt kapak kenarı), 960x540 ölçeğinde elle izlendi
XS = [300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950]
EDGE = {
    0:   ([228, 158, 138, 119, 102, 93, 89, 89, 95, 108, 126, 152, 190, 235], [347, 358, 384, 404, 419, 431, 437, 439, 438, 432, 420, 400, 369, 325]),
    213: ([235, 175, 145, 128, 114, 109, 107, 107, 110, 120, 138, 165, 200, 245], [346, 352, 375, 397, 415, 425, 431, 433, 432, 424, 411, 391, 364, 325]),
    217: ([245, 190, 165, 148, 136, 131, 129, 129, 133, 143, 160, 185, 222, 262], [335, 350, 375, 393, 405, 415, 420, 422, 422, 416, 404, 387, 359, 325]),
    220: ([262, 215, 180, 160, 150, 148, 146, 147, 152, 163, 180, 205, 235, 275], [325, 345, 368, 387, 400, 408, 412, 414, 413, 407, 396, 380, 355, 325]),
    223: ([275, 238, 208, 190, 178, 170, 166, 167, 171, 180, 195, 215, 245, 285], [308, 335, 358, 376, 388, 396, 402, 403, 402, 396, 386, 372, 350, 322]),
    226: ([286, 258, 232, 212, 200, 194, 191, 191, 195, 203, 217, 237, 268, 308], [310, 335, 353, 368, 380, 388, 392, 394, 393, 388, 380, 365, 342, 312]),
    229: ([306, 285, 262, 245, 234, 229, 227, 227, 230, 237, 250, 272, 300, 322], [308, 330, 348, 362, 373, 382, 386, 387, 386, 381, 371, 357, 338, 322]),
}


def load(k):
    return np.asarray(Image.open(os.path.join(SRC, f'k{k:03d}.jpg')).convert('RGB'), np.float32) / 255


def grey(a, w=(0.3, 0.55, 0.15)):
    return a @ np.asarray(w, np.float32)


def edges(k):
    """1920 ölçeğinde, her x için açıklığın üst ve alt sınırı; sağda göz köşesine kapanır."""
    up, lo = EDGE[k]
    xs = np.array(XS + [1030], float) * 2
    mid = (up[-1] + lo[-1]) / 2 + 4
    x = np.arange(0, X0 + CW, dtype=float)
    from scipy.interpolate import PchipInterpolator as P
    u = P(xs, np.array(up + [mid]) * 2)(np.clip(x, 600, 2060))
    l = P(xs, np.array(lo + [mid]) * 2)(np.clip(x, 600, 2060))
    return u, l


def lid_alpha(k, soft):
    """1 = kapak/cilt, 0 = göz açıklığı."""
    h, w = 1080, X0 + CW
    if k not in EDGE:
        return np.ones((h, w), np.float32)
    u, l = edges(k)
    y = np.arange(h, dtype=float)[:, None]
    ap = np.minimum(y - u[None], l[None] - y)
    x = np.arange(w, dtype=float)[None]
    ap = np.minimum(ap, (x - 596) * 0.8)           # iç köşe kıvrımı kapak katmanında kalır
    return (1 - np.clip(ap / soft + 0.5, 0, 1)).astype(np.float32)


def extend(a, k):
    """Kare dışında kalan sağ şerit: aynalanır, kapaklar göz köşesine doğru kapatılır."""
    pad = a[:, ::-1][:, :PAD]
    if k in EDGE:
        u, l = edges(k)
        yc = (u[1919] + l[1919]) / 2
        y = np.arange(1080, dtype=float)
        out = np.empty_like(pad)
        for i in range(PAD):
            sx = 1919 - i
            du, dl = u[1920 + i] - u[sx], l[1920 + i] - l[sx]
            sy = np.where(y < yc, y - du, y - dl)
            out[:, i] = np.interp(np.clip(sy, 0, 1079), y, a[:, sx])
        pad = out
    return np.concatenate([a, pad], 1)


def crop(a, w, h):
    im = Image.fromarray(a[Y0:Y0 + CH, X0:X0 + CW].astype(np.float32), 'F')
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def save(name, a, alpha=None, q=82):
    u8 = lambda v: (np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)
    g = u8(a)
    im = Image.merge('RGBA', [Image.fromarray(g)] * 3 + [Image.fromarray(u8(alpha))]) if alpha is not None else Image.fromarray(g).convert('RGB')
    p = os.path.join(OUT, name + '.webp')
    im.save(p, quality=q, method=6, alpha_quality=90, exact=True)
    print(f'{name}: {im.size} {os.path.getsize(p) / 1024:.0f} KB')


def nblur(a, m, s, mode='nearest'):
    """Yalnızca geçerli (m=1) piksellerden bulanık ortalama (geniş olanlar küçük ölçekte)."""
    if np.isscalar(s) and s >= 14:
        k = max(2, int(s // 5)); h, w = a.shape
        sm = lambda v: np.asarray(Image.fromarray(v.astype(np.float32), 'F').resize((w // k, h // k), Image.BOX))
        up = lambda v: np.asarray(Image.fromarray(v, 'F').resize((w, h), Image.BICUBIC))
        n, d = (ndi.gaussian_filter(sm(v), s / k, mode=mode) for v in (a * m, m))
        return up(n / (d + 1e-5))
    return ndi.gaussian_filter(a * m, s, mode=mode) / (ndi.gaussian_filter(m, s, mode=mode) + 1e-5)


def fill(a, m):
    """m=0 olan yerleri çevreden yumuşakça doldurur (büyükten küçüğe)."""
    out = nblur(a, m, 160)
    for s in (80, 40, 20, 10, 5):
        w = ndi.gaussian_filter(m, s)
        c = np.clip(w * 2.2, 0, 1)
        out = out * (1 - c) + nblur(a, m, s) * c
    return out * (1 - m) + a * m


# ---- açık göz
plate = sum(load(k) for k in PLATE) / len(PLATE)
L = grey(plate)
Li = grey(plate, (0.62, 0.33, 0.05))      # iris için: kahverengi lifler kırmızıda daha açık

# göz bebeği (en koyu bölge) ve iris çemberi (yatay/alt yönde en sert geçiş)
box = ndi.gaussian_filter(L, 2)[380:640, 1160:1420]
dark = box < 0.022
lab, n = ndi.label(dark)
big = 1 + np.argmax(ndi.sum(dark, lab, range(1, n + 1)))
py, px = ndi.center_of_mass(lab == big)
px += 1160; py += 380
r0 = float(np.sqrt(ndi.sum(lab == big) / np.pi))
G = ndi.gaussian_filter(L, 5)
pts = []
for a in np.deg2rad(np.r_[np.arange(-12, 32, 2), np.arange(150, 200, 2), np.arange(74, 108, 2)]):
    rr = np.arange(310, 400, 1.0)
    v = ndi.map_coordinates(G, [518 + np.sin(a) * rr, 1304 + np.cos(a) * rr], order=1)
    i = np.argmax(np.gradient(v)); pts.append((1304 + np.cos(a) * rr[i], 518 + np.sin(a) * rr[i]))
pts = np.array(pts)
for _ in range(4):
    A = np.c_[2 * pts, np.ones(len(pts))]
    c = np.linalg.lstsq(A, (pts ** 2).sum(1), rcond=None)[0]
    ix, iy = c[:2]; ri = float(np.sqrt(c[2] + ix * ix + iy * iy))
    e = np.abs(np.hypot(pts[:, 0] - ix, pts[:, 1] - iy) - ri); pts = pts[e < max(4, np.percentile(e, 85))]
print(f'bebek ({px:.1f},{py:.1f}) r={r0:.1f}  iris ({ix:.1f},{iy:.1f}) r={ri:.1f}')

full_w = X0 + CW
Lx = extend(L, 0); Lix = extend(Li, 0)
yy, xx = np.mgrid[0:1080, 0:full_w].astype(np.float32)
alid = lid_alpha(0, 7)

# ---- irisi aç: merkez bebekten irise doğru kayar (eye.js'teki formülün aynısı)
rt = ri * 0.93                                        # haritanın dış kenarı: limbal halkanın içi
th = (np.arange(IW) + 0.5) / IW * 2 * np.pi
v = (np.arange(IH) + 0.5) / IH
VV, TT = np.meshgrid(v, th, indexing='ij')
RR = r0 + (rt - r0) * VV
PX = px + (ix - px) * VV + np.cos(TT) * RR
PY = py + (iy - py) * VV + np.sin(TT) * RR
samp = lambda a: ndi.map_coordinates(a, [PY, PX], order=1, mode='nearest')
P = samp(Lix)
# geçersiz: parlak yansımalar ve kapağın altında kalan üst kenar
thr = nblur(P, (P < 0.24).astype(np.float32), (24, 90), mode=('nearest', 'wrap'))
hot = P > thr * 1.7 + 0.03
hot = ndi.binary_opening(hot, iterations=1)
hot = ndi.binary_dilation(np.concatenate([hot[:, -40:], hot, hot[:, :40]], 1), iterations=11)[:, 40:-40]
bad = hot | (samp(ndi.gaussian_filter(alid, 12)) > 0.02)
ok = ndi.gaussian_filter(1 - bad.astype(np.float32), (3, 3), mode=('nearest', 'wrap'))
ok = np.clip(ok * 2 - 1, 0, 1)
low = nblur(P, ok, (26, 70), mode=('nearest', 'wrap'))
prof = (low * ok).sum(1) / (ok.sum(1) + 1e-5)      # yalnızca yarıçapa bağlı parlaklık
det = P / np.maximum(low, 0.01)
# eksik yerlerin dokusu irisin başka bir açısından gelir
for sh in (0.44, 0.36, 0.55, 0.28):
    s = int(IW * sh); d2, o2 = np.roll(det, s, 1), np.roll(ok, s, 1)
    take = np.clip(o2 - ok, 0, 1)
    det = det * (1 - take) + d2 * take; ok = np.maximum(ok, o2 * take)
det = np.where(ok > 0.05, det, 1.0)
shade_p = low / prof[:, None]                       # ışığın açıya bağlı kısmı
pn = prof / prof[(v > 0.35) & (v < 0.75)].mean()
iris = det * pn[:, None]
SCALE = 0.42                                         # 1.0 = orta parlaklık -> 0.42
save('iris', iris * SCALE, q=86)

# ---- irise düşen ışık (kadraj uzayında, yumuşak)
dx, dy = xx - ix, yy - iy
rd = np.hypot(dx, dy)
ex = np.clip((rd - r0) / (rt - r0), 0, 1)
for _ in range(3):
    ex = np.clip((np.hypot(xx - (px + (ix - px) * ex), yy - (py + (iy - py) * ex)) - r0) / (rt - r0), 0, 1)
ax = np.arctan2(yy - (py + (iy - py) * ex), xx - (px + (ix - px) * ex)) % (2 * np.pi)
polar = lambda a, vv: ndi.map_coordinates(np.concatenate([a[:, -1:], a, a[:, :1]], 1), [np.clip(vv * IH - 0.5, 0, IH - 1), ax / (2 * np.pi) * IW + 0.5], order=1, mode='nearest')
gain = float(prof[(v > 0.35) & (v < 0.75)].mean())
shade = np.where(rd < ri * 1.12, polar(shade_p, ex), 1.0)
shade = ndi.gaussian_filter(np.clip(shade, 0.3, 1.9), 14) / 2

# ---- göz akı: iris ve kapakların altı çevreden doldurulur
inside = np.clip((rt - 8 - rd) / 12, 0, 1)            # limbal halka çekimdeki gibi kalır
m = (1 - np.clip(alid * 3, 0, 1)) * (1 - inside)
m = ndi.minimum_filter(m, 5)
ring = np.clip((rd - ri * 1.04) / 8, 0, 1)
scl = fill(Lx, m * ring)                             # yalnızca aktan doldurulan zemin
ball = scl * (1 - m) + Lx * m
# kapak altındaki limbus: komşu açılardan
edge_dark = nblur(Lx, m * (np.abs(rd - ri) < 14), 30)
band = np.exp(-((rd - ri * 0.985) / 16) ** 2) * (1 - m)
ball = ball * (1 - band) + np.minimum(ball, edge_dark) * band
save('ball', crop(ball, W, H), crop(shade, W, H))

# ---- yansıma = çekim - yansımasız iris
recon = polar(iris, ex) * gain * shade * 2
recon = np.where(rd < r0, L[int(py), int(px)], recon)
bad_c = ndi.map_coordinates(np.concatenate([hot[:, -1:], hot, hot[:, :1]], 1).astype(np.float32), [np.clip(ex * IH - 0.5, 0, IH - 1), ax / (2 * np.pi) * IW + 0.5], order=1, mode='nearest')
bad_c = np.where(rd < rt, np.where(rd < r0 * 0.9, 0, bad_c), 0)
# yansıma maviye çalar, kahverengi iris mavide koyudur: ayrım mavi ağırlıklı griyle temizleşir
Lb = extend(grey(plate, (0.2, 0.3, 0.5)), 0)
gl = np.clip(Lb * 1.15 - recon * 0.7, 0, 1) * np.clip(ndi.gaussian_filter(bad_c, 3) * 1.6, 0, 1) * (1 - alid)
save('glint', crop(gl, W, H), q=80)

# ---- kapaklar ve kırpma
save('lids', crop(Lx, W, H), crop(alid, W, H), q=84)
atlas = np.zeros((BH * 4, BW * 2), np.float32); aa = np.zeros_like(atlas)
for i, k in enumerate(BLINK):
    f = extend(grey(load(k)), k)
    r, c = divmod(i, 2)
    atlas[r * BH:(r + 1) * BH, c * BW:(c + 1) * BW] = crop(f, BW, BH)
    aa[r * BH:(r + 1) * BH, c * BW:(c + 1) * BW] = crop(lid_alpha(k, 16), BW, BH)
save('blink', atlas, aa, q=80)

f = lambda val, d: round(float(val) / d, 5)
print('GEO', json.dumps({
    'pupil': [f(px - X0, CW), f(py - Y0, CH)], 'iris': [f(ix - X0, CW), f(iy - Y0, CH)],
    'r0': f(r0, CH), 'rt': f(rt, CH), 'ri': f(ri, CH), 'scale': SCALE}))
