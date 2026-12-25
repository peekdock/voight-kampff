"""itch.io paketi: dist-itch/ (npm run build:itch çıktısı) → tasarim/itch/voight-kampff-itch.zip

itch.io oyunu kendi alt klasöründe bir iframe içinde açar. Bu yüzden:
- site içi bağlantılar (hakkında, Türkçe) asıl siteye ya da ?lang= ile aynı sayfaya çevrilir,
- yalnızca sitenin kendisine ait dosyalar (CNAME, sitemap, about/ ...) pakete girmez,
- konuşma kayıtları ffmpeg ile 24 kHz / 40 kbps yapılır (sitedekiler olduğu gibi kalır): paket küçük kalsın.
"""

import re
import shutil
import subprocess
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

PROJE = Path(__file__).resolve().parents[1]
DIST = PROJE / "dist-itch"
SITE = "https://voight-kampff.peekdock.com"
DISARIDA = {"CNAME", "robots.txt", "sitemap.xml", "404.html", "site.webmanifest", "og-image.jpg", "android-chrome-512x512.png"}
DISARIDA_KLASOR = {"about", "hakkinda", "en", "tr"}

KONUSMA = re.compile(r"^(examiner|questions|lines)-.*\.mp3$")


def kucult(f):
    """Konuşma kaydının küçük hâli; ffmpeg yoksa ya da kazanç olmazsa dosyanın kendisi."""
    ham = f.read_bytes()
    if not KONUSMA.match(f.name) or not shutil.which("ffmpeg"):
        return ham
    c = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-ac", "1", "-ar", "24000", "-b:a", "40k", "-map_metadata", "-1", "-f", "mp3", "-"], capture_output=True, check=True).stdout
    return c if 0 < len(c) < len(ham) else ham


def main():
    html = DIST / "index.html"
    s = html.read_text(encoding="utf-8")
    s = s.replace('href="/about/"', f'href="{SITE}/about/"')
    s = s.replace('href="/tr/"', 'href="?lang=tr"')
    s = s.replace('href="https://peekdock.com/"', 'href="https://peekdock.com/" target="_blank" rel="noopener"')
    # kalan kök-göreli yollar (simge, logo) göreli olsun
    s = re.sub(r'(src|href)="/(?!/)', r'\1="./', s)
    html.write_text(s, encoding="utf-8")

    cikti = PROJE / "tasarim" / "itch" / "voight-kampff-itch.zip"
    cikti.parent.mkdir(parents=True, exist_ok=True)
    dosyalar = []
    for f in sorted(DIST.rglob("*")):
        rel = f.relative_to(DIST)
        if not (f.is_dir() or rel.parts[0] in DISARIDA_KLASOR or (len(rel.parts) == 1 and rel.name in DISARIDA)):
            dosyalar.append(f)
    with ThreadPoolExecutor(4) as havuz, zipfile.ZipFile(cikti, "w", zipfile.ZIP_DEFLATED) as z:
        for f, veri in zip(dosyalar, havuz.map(kucult, dosyalar)):
            z.writestr(f.relative_to(DIST).as_posix(), veri)
    n = len(dosyalar)
    print(f"{cikti}  ({n} dosya, {cikti.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
