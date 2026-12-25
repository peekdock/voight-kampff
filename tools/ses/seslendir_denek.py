"""Sorgucu modundaki deneklerin cevaplarını seslendirir (VoxCPM2, Desktop\\voice-loop).

data/strings.en.json → examiner.subjects.<x>.answers ve .press satırlarını
tools/ses/referans-<x>.wav sesiyle okur, assets/audio/voice/en/<kimlik>.mp3 yazar
(ör. examiner-subjects-x1-answers-q1, examiner-subjects-x2-press-0). Sesler aday_denek.py
ile yazılı tariften tasarlandı, kimsenin sesi klonlanmadı. Cevap insanda da replikantta da
aynı kayıttır: sesten kimin ne olduğu anlaşılmaz.

  $env:PYTHONUTF8=1
  & "$env:USERPROFILE\\Desktop\\voice-loop\\freya-env\\Scripts\\python.exe" tools\\ses\\seslendir_denek.py
Seçenekler:
  --denek x1,x3            yalnızca bu denekler
  --sadece x1-q5,x2-press-0  yalnızca bunları yeniden üret (başka okuma için --tohum)
  --hepsi                  var olanların da üzerine yaz

Her kayıt ölçülür (konuşma hızı, ses perdesi, fısıltı, içindeki uzun boşluk); beklenenden uzaksa
başka tohumla yeniden okunur ve en iyisi kalır. Ölçümler rapor-denek.json'a yazılır.
"""

import argparse
import json
import re
import sys
from pathlib import Path

VOICE_LOOP = Path.home() / "Desktop" / "voice-loop"
sys.path.insert(0, str(VOICE_LOOP / "araclar"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import librosa
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

from seslendir import CIKTI, PROJE, kirp, seviyele

BURASI = Path(__file__).resolve().parent
RAPOR = PROJE / "tasarim" / "ses-adaylari" / "denekler" / "rapor-denek.json"
DENEME = 6


def oda(y, sr):
    """Denek masanın karşısında, aynı odada: doğal ses, kısa ve hafif oda yankısı."""
    y = sosfilt(butter(2, 75, btype="high", fs=sr, output="sos"), y)
    rng = np.random.default_rng(5)
    n = int(sr * 0.26)
    ir = rng.standard_normal(n) * np.exp(-np.linspace(0, 8, n))
    ir[: int(sr * 0.006)] = 0
    ir = sosfilt(butter(2, [250, 3800], btype="band", fs=sr, output="sos"), ir)
    y = np.concatenate([y, np.zeros(int(sr * 0.18))])
    yanki = np.convolve(y, ir)[: len(y)]
    return y + yanki * 0.16 * np.sqrt(np.mean(y**2)) / max(np.sqrt(np.mean(yanki**2)), 1e-9)


def perde(y, sr, ust=400):
    """Ses perdesi (Hz) ve sesli oranı: 0'a yakınsa cümle fısıltıyla okunmuştur."""
    y = librosa.resample(y.astype(np.float32), orig_sr=sr, target_sr=16000)
    f0, _, _ = librosa.pyin(y, fmin=60, fmax=ust, sr=16000, frame_length=1024)
    e = librosa.feature.rms(y=y, hop_length=256)[0]
    f = f0[~np.isnan(f0)]
    return (float(np.median(f)) if len(f) > 4 else 0.0), len(f) / max(1, int(np.sum(e > 0.15 * e.max())))


def hece(metin):
    return max(1, len(re.findall(r"[aeiouy]+", metin.lower())))


def bosluk(y, sr):
    """Konuşmanın içindeki en uzun sessizlik (sn)."""
    e = librosa.feature.rms(y=y, hop_length=512)[0]
    uzun = say = 0
    for s in e < 0.05 * e.max():
        say = say + 1 if s else 0
        uzun = max(uzun, say)
    return uzun * 512 / sr


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--denek", default="x1,x2,x3,x4,x5,x6")
    p.add_argument("--sadece", default="")
    p.add_argument("--tohum", type=int, default=5)
    p.add_argument("--cfg", type=float, default=2.0)
    p.add_argument("--hepsi", action="store_true")
    p.add_argument("--referans", default="", help="başka örnek ses (ör. referans-x2-net.wav: fısıltıya kaçan kısa cümleler için)")
    a = p.parse_args()

    from hisirti_temizle import temizle
    from voxcpm_motor import ornekleme_hizi, parca_seslendir

    veri = json.loads((PROJE / "data" / "strings.en.json").read_text(encoding="utf-8"))["examiner"]["subjects"]
    secili = {s.strip() for s in a.sadece.split(",") if s.strip()}
    CIKTI.mkdir(parents=True, exist_ok=True)
    sr = ornekleme_hizi()
    rapor = json.loads(RAPOR.read_text(encoding="utf-8")) if RAPOR.exists() else {}

    for x in [d.strip() for d in a.denek.split(",")]:
        referans = BURASI / (a.referans or f"referans-{x}.wav")
        r, rsr = sf.read(referans)
        ust = 400 if perde(r, rsr)[0] > 150 else 260  # kalın seste hışırtı tiz perde sanılmasın
        rf, rs = perde(r, rsr, ust)
        print(f"{x}: referans {rf:.0f} Hz, sesli %{rs * 100:.0f}", flush=True)
        satir = {f"{x}-{q}": (f"examiner-subjects-{x}-answers-{q}", m) for q, m in veri[x]["answers"].items()}
        satir |= {f"{x}-press-{i}": (f"examiner-subjects-{x}-press-{i}", m) for i, m in enumerate(veri[x]["press"])}
        hizlar = [v["hiz"] for k, v in rapor.items() if k.startswith(x)]
        for n, (kisa, (kimlik, metin)) in enumerate(satir.items(), 1):
            yol = CIKTI / f"{kimlik}.mp3"
            if (secili and kisa not in secili) or (yol.exists() and not (a.hepsi or secili)):
                continue
            beklenen = float(np.median(hizlar)) if len(hizlar) >= 5 else 3.6
            en = None
            for k in range(DENEME):
                ham = kirp(temizle(parca_seslendir(metin, referans=str(referans), tohum=a.tohum + n * 10 + k, cfg=a.cfg), sr, 1.2), sr)
                hiz, (f, sesli), b = hece(metin) / (len(ham) / sr), perde(ham, sr, ust), bosluk(ham, sr)
                # ceza: hız beklenenden, perde referanstan uzaksa; cümle içinde takılma varsa
                ceza = max(0, abs(np.log2(hiz / beklenen)) - 0.45) * 3 + max(0, b - 0.75) * 2
                ceza += max(0, abs(12 * np.log2(f / rf)) - 3.0) * 0.4 if f else 1
                ceza += max(0, 0.5 - sesli / rs) * 6  # fısıltı
                if a.referans and kisa in rapor and k == 0:
                    print(f"  {kisa}: eski ceza {rapor[kisa]['ceza']}", flush=True)
                if en is None or ceza < en[0]:
                    en = (ceza, ham, hiz, f, b, k, sesli)
                if ceza < 0.05:
                    break
            ceza, ham, hiz, f, b, k, sesli = en
            hizlar.append(hiz)
            ses = seviyele(oda(ham, sr), 0.08)
            sf.write(yol, ses, sr, format="MP3")
            rapor[kisa] = {"sn": round(len(ses) / sr, 2), "hiz": round(hiz, 2), "perde": round(f), "bosluk": round(b, 2), "sesli": round(sesli, 2), "ceza": round(float(ceza), 2), "okuma": k + 1, "metin": metin}
            RAPOR.write_text(json.dumps(rapor, ensure_ascii=False, indent=1), encoding="utf-8")
            print(f"  {kisa:12} {len(ses) / sr:4.1f} sn  {hiz:.1f} hece/sn  {f:.0f} Hz  bosluk {b:.2f}  sesli %{sesli * 100:.0f}  ceza {ceza:.2f}  okuma {k + 1}  \"{metin}\"", flush=True)
    print("BİTTİ")


if __name__ == "__main__":
    main()
