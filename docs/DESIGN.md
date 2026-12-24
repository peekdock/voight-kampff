# Voight-Kampff — Tasarım Planı

Tarayıcıda çalışan, sinematik bir empati sorgusu. **Oyuncu denektir**: masaya oturur, karşıdaki
sorgucu sorular sorar, oyuncu cevaplar. Makine yalan ölçmez; empatik tepkiyi ölçer ve **hüküm vermez**,
yalnızca temel ölçüme göre **sapma** gösterir. Kararı makine değil, sorgucu verir.

> Test adı ("Voight-Kampff") yalnızca saygı göndermesidir ve tek bir yerden yönetilir:
> `data/strings.<dil>.json → brand.testName`. Oyun adı `brand.gameTitle` ("Voight-Kampff").

---

## 1. Teknik mimari

| Katman | Klasör | Sorumluluk |
|---|---|---|
| Çekirdek | `src/core/` | olay sistemi, durum makinesi, döngü, kayıt, metinler, asset manifesti, klavye, akış (`game.js`) |
| Sahne | `src/scene/` | Three.js sahnesi, oda katmanları, prototip pervanesi, kamera planları ve paralaks, duman, toz |
| Makine | `src/machine/` | krem plastik gövde, CRT (shader), göz, göstergeler, körük, LED çubuğu, canlı sinyaller |
| Test | `src/test/` | soru deposu, sorgu oturumu (`interview.js`), okuma üretimi, temel ölçüm, çapraz referans, kalibrasyon kayması |
| Arayüz | `src/ui/` | altyazı, cevap seçenekleri, sonuç raporu, ayarlar, giriş ekranı, HUD |
| Ses | `src/audio/` | Web Audio motoru, müzik, efektler, ortam, seslendirme |
| Efekt | `src/fx/` | shader'lar (CRT, film greni + kontrast, hüzme, sis) ve post-processing |

- Asset tespiti `import.meta.glob('/assets/**')` ile; dosya yoksa prosedürel yer tutucu. (Bkz. `docs/ASSETS.md`.)
- Tüm görünür metin `data/strings.tr.json`; `data/questions.json` yalnızca yapı ve puan taşır.

## 2. Veri modeli

### Soru (`data/questions.json`)
```jsonc
{ "id": "q1", "origin": "film" | "ozgun", "theme": "hayvan", "pair": "hayvan-aci", "provocation": 0.75,
  "options": [{ "id": "a", "score": 2 }, { "id": "b", "score": 1 }, { "id": "c", "score": 0 }, { "id": "d", "score": 0 }] }
```
- 7 soru: 5'i filmdeki sahnelerden esinlenir (kaplumbağa, cüzdan, kelebek koleksiyonu, arı, ziyafet),
  2'si özgündür (tilki, fotoğraf). Metinler özgün ifadeyle yazılmıştır, film diyaloğu çevirisi değildir.
- **İlk soru sabit (kaplumbağa)**, diğerleri ve cevap seçeneklerinin sırası her oyunda karışır.
- `score`: 2 empatik, 1 kaçamak, 0 soğuk. `pair`: çapraz referans çekirdeği.

### Denek (`data/subjects/player.json`)
Oyuncunun dinlenim değerleri (`vitals`), makine güvenilmezliği (`machine`) ve göz parametreleri (`eye`).

### Okuma
```jsonc
{ "qid": "q3", "score": 2, "rt": 2.41, "none": false, "onset": 0.42, "anomaly": null,
  "raw": { "pupil": 4.4, "blush": 31.2, "pulse": 84, "resp": 16.1, "latency": 2.41, "particles": 455 },
  "dev": { "pupil": +24.1, "blush": +32.5, "pulse": +12, ... } }
```

## 3. Durum makinesi

```
TITLE → INTRO (sorgucu oturtur, makineyi açar, kaydı başlatır)
      → BASELINE (sessiz temel ölçüm: körük çeker, dinlenim örnekleri)
      → QUESTION ×7 (sahne satırları → soru → cevap seçenekleri + süre → makine okur)
      → ANALYZE → VERDICT (sorgucunun kararı + rapor) → AGAIN → INTRO
```

## 4. Okumaların üretimi

1. **Uyarılma:** `a = (0.15 + puan × 0.42) × (0.6 + kışkırtma × 0.6) × (1 ± gürültü)`.
   Cevap yoksa `a ≈ 0.05`; 1 saniyeden kısa cevapta tepki düz kalır (`a × 0.55`).
2. **Kanallar:** göz bebeği `+a×30%`, kızarma `+a×40%`, nabız `+a×14`, solunum `+a×4`, parçacık `+a×18%`.
   Tepki süresi oyuncunun **gerçek** süresidir.
3. **Makine katmanı:** kalibrasyon kayması (göz bebeği/kızarma/nabıza yanlılık), gürültü, ara sıra anomali.
4. **Sapma:** `ölçülen − temel` (temel, sorgu başındaki sessiz ölçümde o anki kalibrasyonla alınır).

### Sorgucunun kararı (makinenin değil)
`etkin = toplam puan − 1.5 × (cevapsız + 1 sn altı) − 2 × (aynı çekirdekte 2 puan fark)`
14 üzerinden: ≥ %68 İNSAN, ≤ %36 REPLİKANT, arası BELİRSİZ. Rapor ham veriyi ve damgayı gösterir.

## 5. Sahne

Konsept şemasına göre, masaya karşıdan ve göz hizasından bakan simetrik oda:

- **Işık** (`src/fx/shaders/common.js`, `room.lights()`; bütün oda malzemeleri aynı uniform'ları kullanır):
  - tavanda krem beyazı, yaşlı floresan (`lamp()`), ara sıra titrer; pervanenin gölgesi düşer;
  - pencereden soğuk şehir ışığı (`windowLight()`), rengi ağır ağır maviden mora kayar, şimşekte parlar;
  - solda sıcak masa lambası (`taskLight()`); duvar dibinde gizli ışık şeridi (`coveLight()`);
  - 22–48 sn'de bir dışarıdan geçen aracın projektörü (`beamMask()`): pencere biçimli leke duvarları yalar.
    Hareketi azalt açıkken geçmez.
- **Duvarlar:** krem, yuvarlak köşeli paneller; köşelere doğru kararır (`roomAO()`). Arkada geniş pencere
  (camında TYRELL CORP., dışarıda yağmurlu gece şehri ve süzülen araçlar), sağda ızgara, sağ üstte kamera.
- **Zemin:** cilalı gri plakalar; pencereyi hafifçe yansıtır, masanın gölgesi dokuya işlidir (`paintFloor()`).
- **Masa** (`src/scene/desk.js`): 2,85 × 1,7 m, köşeleri yuvarlak, yarı parlak koyu metal; çevresinde zemin
  görünür. Odayı gerçekten yansıtır (sahne küçük bir dokuya ikinci kez çizilir; düşük kalitede daha küçük).
  Denek planlarında kişiye doğru kayar ki beli masanın ardında kalsın (`room.deskNear()`). Solda masa lambası, dosyalar, test kâğıdı ve kalem;
  ortada makine; sağda kaset, kupa, küllük, çakmak. Lamba, kupa, küllük ve çakmak 3B (`src/scene/props.js`).
- Shader'larda `pow()` tabanı eksiye düşmemeli: kenar yumuşatmada (MSAA) uv 0'ın altına inebilir, çıkan
  tek NaN piksel bloom ile bütün ekranı karartır.
- **Hava:** camda yağmur (`src/fx/shaders/rain.js`), seyrek şimşek ve gök gürültüsü (`room.weather()`).
  Hareketi azalt açıkken ışık çakmaz, yalnızca gürler.
- **Rapor** (`casefile.report()`): sağdaki koyu panel, sorgucu modunun karar ekranıyla aynı dil. Sırasıyla karar,
  sorgucunun nedeni (`examinerNotes()`; içerik, hız, tutarlılık), okumaların grafiği ve açılır rakam dökümü.
- Planlar: `wide`, `machine`, `crt`, `report`; sorgucu modunda ayrıca `subject` ve `face`. Sahne satırlarında geniş plan, soru ve cevapta göz yakın planı,
  okumalarda makine planı. Her planda yavaş içeri kayma; fare/jiroskop paralaksı.
- Her katman `tasarim/` üzerinden düzenlenebilir; yerleşim: `tasarim/_rehber/oda-yerlesim.png`.

## 6. CRT ekranı

Göz görüntüsü yeşil monokrom bir taramaya çevrilir ve üstüne arayüz çizilir (`src/machine/screen.js`).
Durumlar: **bekleme** (DENEK BEKLENİYOR), **tarama** (başlık, denek kimliği, soru no, nişangâh, halkalar,
tarama bandı, ilerleme, sıcaklık), **tamamlandı**, **veri** (cevabın ham sapmaları + duygusal tepki izi),
**hata** (kırmızı: cevapsız soruda göz takibi kayboldu, anomalide açıklanamayan okuma).
Akış: makine açılınca bekleme → temel ölçümde tarama → her soruda tarama → okuma bitince tamamlandı ve
~3 sn veri (ya da hata). Makine yine hüküm vermez; yalnızca ham değer gösterir.


## 7. Sorgucu modu

Giriş ekranındaki "Testi sen yap": oyuncu sorar, denek cevaplar. Akış `src/core/examiner.js`, oturum
`src/test/examination.js`, denekler `data/examiner.json`, metinler `strings → examiner.*`, ekranlar `src/ui/casefile.js` + `src/styles/examiner.css`.

```
TITLE → X_FILES (teşhis odası, 3 kişi) → X_INTRO → X_ASK (7 soru, eldeki 4 karttan; 3 kez üstüne gitme hakkı)
      → X_DECIDE (grafik + insan/replikant) → X_OPEN (mühürlü kayıt) → LEAVE → denekler / yeniden / menü
```

- **İnsanlar 3B ve canlıdır** (`src/scene/people.js`): nefes, göz kırpma, bakış, konuşma kodla üretilir.
  Modeller ilk sorgucu oyununda iner (~2 MB); inmezse `*-portrait.webp` portreleriyle devam edilir.
  Hareketler ipucu vermez: insan ve replikant aynı davranır. Göz parıltısı yalnızca mühürlü kayıtta görünür.
- `src/scene/lineup.js` teşhis odasının kendi sahnesidir. Test odasında denek masanın arkasında oturur;
  ışıkları `src/scene/interview-light.js` (yalnızca insana vurur, oda ışıksız shader kullanır).
- Kadraj panele göre ayarlanır: `lineup.panel` ve `rig.setPanel({ side, top, bottom })`.
- Her soruda: denek dinler (`subject`) → gözü okunur (`crt`) → cevap verirken yüzü (`face`) → veri (`crt`).

- Deneğin gerçeği her oyunda yarı yarıya belirlenir. **Sözler iki durumda da aynıdır**, yalnızca beden değişir.
- İki ipucu: göz bebeğinin gecikmesi (`onset`) ve kızarmanın göz bebeğini izlemesi (`couple`).
  Dosya notu hangisine güvenileceğini söyler: 07 ikisi de, 12 (ilaçlı) gecikme, 19 (korkmuş) kızarma.
- Denge ölçümü (denek başına 4000 oyun, 7 okumanın ortalaması): 07 gecikme %99 / kızarma %93;
  12 gecikme %95 / kızarma %63; 19 gecikme %57 / kızarma %93. Sayıları değiştirince yeniden ölç.
- Şıkkı olmayan sorular (q8–q12) yalnızca bu modda sorulur. q12 boş sorudur, deneği sakinleştirir.
