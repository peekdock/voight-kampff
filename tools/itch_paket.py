"""itch.io paketi: dist-itch/ (npm run build:itch çıktısı) → tasarim/itch/voight-kampff-itch.zip

itch.io oyunu kendi alt klasöründe bir iframe içinde açar. Bu yüzden:
- site içi bağlantılar (hakkında, Türkçe) asıl siteye ya da ?lang= ile aynı sayfaya çevrilir,
- yalnızca sitenin kendisine ait dosyalar (CNAME, sitemap, about/ ...) pakete girmez.
"""

import re
import zipfile
from pathlib import Path

PROJE = Path(__file__).resolve().parents[1]
DIST = PROJE / "dist-itch"
SITE = "https://voight-kampff.peekdock.com"
DISARIDA = {"CNAME", "robots.txt", "sitemap.xml", "404.html", "site.webmanifest", "og-image.jpg"}
DISARIDA_KLASOR = {"about", "hakkinda", "en", "tr"}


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
    n = 0
    with zipfile.ZipFile(cikti, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(DIST.rglob("*")):
            rel = f.relative_to(DIST)
            if f.is_dir() or rel.parts[0] in DISARIDA_KLASOR or (len(rel.parts) == 1 and rel.name in DISARIDA):
                continue
            z.write(f, rel.as_posix())
            n += 1
    print(f"{cikti}  ({n} dosya, {cikti.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
