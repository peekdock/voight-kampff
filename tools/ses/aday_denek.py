"""Sorgucu modundaki denekler için aday sesler tasarlar (VoxCPM2, Desktop\\voice-loop).

Sesler yalnızca yazılı tarifle tasarlanır, gerçek bir kişinin sesi klonlanmaz.
Adaylar tasarim/ses-adaylari/denekler/ altına yazılır; seçilen dosya
tools/ses/referans-<x1…x6>.wav olur ve seslendir_denek.py bütün cevapları onunla üretir.

  $env:PYTHONUTF8=1
  & "$env:USERPROFILE\\Desktop\\voice-loop\\freya-env\\Scripts\\python.exe" tools\\ses\\aday_denek.py [x4 x5 x6]
"""

import sys
from pathlib import Path

VOICE_LOOP = Path.home() / "Desktop" / "voice-loop"
sys.path.insert(0, str(VOICE_LOOP / "araclar"))

import librosa
import numpy as np
import soundfile as sf

from hisirti_temizle import temizle
from voxcpm_motor import ornekleme_hizi, parca_seslendir

CIKTI = Path(__file__).resolve().parents[2] / "tasarim" / "ses-adaylari" / "denekler"
TOHUM = (11, 23)

# her denek: deneme metni (kendi cevaplarından) ve iki tarif
DENEK = {
    "x1": ("I'd never walk on. I'd kneel down and turn it back over. It's white. A little lonely, maybe. "
           "Maybe someone was happy there. I'd like to think so.", {
        "A-yumusak": "A woman in her thirties with a soft, warm, gentle voice, speaking slowly and politely, calm and composed, almost too kind",
        "B-duru": "A woman in her mid thirties with a clear, quiet, soothing voice, unhurried and serene, tender but strangely even, intimate and close",
    }),
    "x2": ("I'm slow on my feet. I'd get back to it. Eventually. Leave it. It'll get bored of me. "
           "The pills do that. You get used to missing things.", {
        "A-hirilti": "A man in his late fifties with a hoarse, breathy, low voice, drowsy and slow, a tired night porter, dry and indifferent",
        "B-uykulu": "An older working-class British man, sixty years old, with a gravelly, sleepy voice, slightly slurred, slow and resigned",
    }),
    "x3": ("I didn't flip it over. Why are you saying I did? It's a bird. They hit windows all the time. "
           "Is this a trick? It's a cup. It's empty.", {
        "A-gergin": "A young woman in her mid twenties with a tense, nervous, breathy voice, speaking quickly, frightened and defensive",
        "B-diken": "A twenty-six year old woman, street-smart courier with a slightly husky voice, on edge, anxious and impatient, words tumbling out",
    }),
    "x4": ("I'd stop, check the time, and walk back. In that order. White. Undamaged. Worth very little. "
           "It has no value. I'd keep it.", {
        "A-olculu": "A woman in her late thirties with a low, cool, precise voice, measured and formal, every word chosen, calm and professional",
        "B-kuru": "A thirty-eight year old woman, an insurance investigator with a clear, firm alto voice, dry and matter-of-fact, controlled, no warmth on show",
    }),
    "x5": ("It's only walking. I'd let it walk. I'd tell her a joke. I know four. "
           "The smell goes in the ninth year. I tell people it never does.", {
        "A-yumusak-bas": "A man in his early fifties with a deep, warm, smooth baritone voice, quiet and unhurried, an undertaker, kind and composed",
        "B-kadife": "An older man, fifty years old, with a low, rounded, gentle voice, slow and courteous, a faint dry humour, at peace",
    }),
    "x6": ("What was the name? I'd pick it up. You have to use both hands. "
           "Like a pigeon. Not the neck. The back.", {
        "A-cekingen": "A shy young man in his early twenties with a soft, light, hesitant voice, quiet and careful, a little nervous, sincere",
        "B-alcak": "A twenty-two year old man with a gentle, low-key voice, speaking softly and simply, uneasy with strangers, tender when he talks about animals",
    }),
}


def olc(y, sr):
    """Ses perdesi (Hz), perde oynaklığı (yarım ton) ve sessizlik oranı."""
    f0, _, _ = librosa.pyin(librosa.resample(y, orig_sr=sr, target_sr=16000), fmin=60, fmax=400, sr=16000, frame_length=1024)
    f = f0[~np.isnan(f0)]
    e = librosa.feature.rms(y=y)[0]
    return np.median(f), np.std(12 * np.log2(f / np.median(f))), float(np.mean(e < 0.06 * e.max()))


def main():
    CIKTI.mkdir(parents=True, exist_ok=True)
    sr = ornekleme_hizi()
    for x in sys.argv[1:] or DENEK:
        metin, tarifler = DENEK[x]
        for ad, tarif in tarifler.items():
            for tohum in TOHUM:
                ses = temizle(parca_seslendir(metin, tarif=tarif, tohum=tohum), sr, 1.2)
                ses = ses / max(np.abs(ses).max(), 1e-6) * 0.9
                yol = CIKTI / f"{x}-{ad}-{tohum}.wav"
                sf.write(yol, ses, sr)
                f, o, b = olc(ses, sr)
                hiz = len(metin.split()) / (len(ses) / sr)
                print(f"  {yol.name:26} {len(ses) / sr:5.1f} sn  {hiz:.2f} kelime/sn  perde {f:.0f} Hz  oynaklik {o:.1f}  sessiz %{b * 100:.0f}", flush=True)
    print("BİTTİ")


if __name__ == "__main__":
    main()
