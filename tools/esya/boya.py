"""Masa lambasının turuncu boyasını mat siyaha çevirir (beyaz iç yüzey ve metal kalır).
Kullanım: python boya.py <diff.jpg> <cikti.png>"""
import sys
import numpy as np
from PIL import Image

a = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(float) / 255
mx, mn = a.max(2), a.min(2)
sat = (mx - mn) / np.maximum(mx, 1e-3)
k = np.clip((sat - 0.35) / 0.25, 0, 1)[..., None] * (a[..., 0] > a[..., 2])[..., None]
lum = a.mean(2, keepdims=True)
black = np.array([0.105, 0.112, 0.115]) * (0.55 + 0.9 * lum)
Image.fromarray(((a * (1 - k) + black * k) * 255).round().astype('uint8')).save(sys.argv[2])
