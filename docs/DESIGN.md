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
  "options": [{ "id": "a", "score": 2, "heat": 0.45 }, { "id": "b", "score": 1, "heat": 0.7 }, …] }
```
- 35 soru, oyun başına 7. 5'i filmdeki sahnelerden esinlenir (kaplumbağa, cüzdan, kelebek koleksiyonu, arı, ziyafet),
  30'u özgündür. Metinler özgün ifadeyle yazılmıştır, film diyaloğu çevirisi değildir.
- **Dağıtım** (`src/test/questions.js`): sorular 5 ellik bir desteye bölünür, deste bitene kadar soru tekrar etmez.
  Yeni destenin ilk eli son iki oyunun sorularını almaz. Her elde en çok 3 hayvan, en çok 1 boş soru ve aynı
  duyguyu yoklayan en az iki çift olur. Yeni oyuncunun ilk sorusu kaplumbağadır. Deste `save.deck` içinde durur.
- **Her şıkta iki değer var.** `score` sözün kendisi (2 şefkatli, 1 arada, 0 soğuk), `heat` o sözü söyleyen bedenin
  tepkisi (0–1). Bilerek ayrışırlar: kitabi cevap iyi ama soluk, beceriksiz cevap kötü ama canlı olabilir.
  Yeni soru yazarken dört şıkkın da makul durmasına, "doğru cevabın" sırıtmamasına dikkat et.
- `pair`: çapraz referans çekirdeği. `theme: "notr"`: boş soru; süresi sayılır, içeriği karara girmez.

### Denek (`data/subjects/player.json`)
Oyuncunun dinlenim değerleri (`vitals`), makine güvenilmezliği (`machine`) ve göz parametreleri (`eye`).

### Okuma
```jsonc
{ "qid": "q3", "score": 2, "heat": 0.6, "body": 0.71, "rt": 2.41, "none": false, "onset": 0.42, "anomaly": null,
  "raw": { "pupil": 4.4, "blush": 31.2, "pulse": 84, "resp": 16.1, "latency": 2.41, "particles": 455 },
  "dev": { "pupil": +24.1, "blush": +32.5, "pulse": +12, ... } }
```

## 3. Durum makinesi

Ana menü (TITLE) canlıdır: `src/scene/menu.js` aynı odayı üç kamerayla üç eğik panele çizer (makinenin
ekranındaki göz, masadaki denek, makinenin arkasında altı denek). Düğmeler (`src/ui/gate.js`) panellerin
üstünde durur; sınırların yeri `MenuView.onLayout` ile gelir. İlk panel hep biraz büyüktür; üstüne gelinen
panel yalnızca aydınlanır, denekler oyuncuya döner. Dikey ekranda paneller alt alta dizilir. Seçince panel ekrana açılır, görüntü kararır.

```
TITLE → INTRO (sorgucu oturtur, makineyi açar, kaydı başlatır)
      → BASELINE (sessiz temel ölçüm: körük çeker, dinlenim örnekleri)
      → QUESTION ×7 (sahne satırları → soru → cevap seçenekleri + süre → makine okur)
      → ANALYZE → VERDICT (sorgucunun kararı + rapor) → AGAIN → INTRO
```

## 4. Okumaların üretimi

1. **Uyarılma:** `a = (0.08 + heat × 0.92) × (0.8 + kışkırtma × 0.35) × (1 ± gürültü)`.
   Cevap yoksa `a ≈ 0.05`; 1 saniyeden kısa cevapta tepki düz kalır (`a × 0.55`) ve göz geç kalır (0,85–1,3 sn).
2. **Kanallar:** göz bebeği `+(0.2 + a×0.75)×30%` (göz her soruya biraz açılır), kızarma `+a×40%`, nabız `+a×14`, solunum `+a×4`, parçacık `+a×18%`.
   Tepki süresi oyuncunun **gerçek** süresidir.
3. **Makine katmanı:** kalibrasyon kayması (göz bebeği/kızarma/nabıza yanlılık), gürültü, ara sıra anomali.
4. **Sapma:** `ölçülen − temel` (temel, sorgu başındaki sessiz ölçümde o anki kalibrasyonla alınır).

### Sorgucunun kararı (makinenin değil)
`etkin = söz × 0.3 + beden × 0.7 − 0.05 × (ezber cevap) − 0.1 × (cevapsız + 1 sn altı) − 0.03 × (aynı çekirdekte 2 puan fark)`
Söz: `score / 2` ortalaması. Beden: oyuncunun raporda gördüğü göz bebeği ve kızarma sapması (`bodySignal()`; bozuk kanal sayılmaz).
Ezber cevap: şefkatli söz, tepkisiz beden. ≥ 0.52 İNSAN, ≤ 0.38 REPLİKANT, arası BELİRSİZ.
Ölçülen dağılım (900'er oyun, 2–10 sn'de cevap): içten oynayan %100 insan; soğuk oynayan %98 replikant; hep kitabi cevabı
seçen %40 insan, %37 belirsiz, %23 replikant; rastgele %45 / %42 / %12. Sayıları değiştirince yeniden ölç.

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
- **Masa** (`src/scene/desk.js`): 4 × 3 m, yarı parlak koyu metal; odayı gerçekten yansıtır (sahne küçük bir dokuya
  ikinci kez çizilir; düşük kalitede daha küçük). Büyüklüğü bilerek böyle: küçüğü denendi, beğenilmedi.
  Ayrıca kameraya doğru 1 m daha uzar (`front`): kare ekranda ön kenar kadraja girmesin. Solda masa lambası, dosyalar, test kâğıdı ve kalem;
  ortada makine ve arka kenara giden kablosu (`makeCable()`); sağda kaset, kupa, küllük, çakmak. Lamba, kupa, küllük ve çakmak 3B (`src/scene/props.js`).
- Shader'larda `pow()` tabanı eksiye düşmemeli: kenar yumuşatmada (MSAA) uv 0'ın altına inebilir, çıkan
  tek NaN piksel bloom ile bütün ekranı karartır.
- **Hava:** camda yağmur (`src/fx/shaders/rain.js`), seyrek şimşek ve gök gürültüsü (`room.weather()`).
  Hareketi azalt açıkken ışık çakmaz, yalnızca gürler.
- **Rapor** (`casefile.report()`): sağdaki koyu panel, sorgucu modunun karar ekranıyla aynı dil. Sırasıyla karar,
  sorgucunun nedeni (`examinerNotes()`; içerik, hız, tutarlılık), okumaların grafiği ve açılır rakam dökümü.
- **Vardiya** (`src/test/shift.js`, `data/shift.json`): bir gecede altı denek; `X_SHIFT` (masa) → `X_INTRO`…`X_DECIDE` → `X_FILED` → `X_SHIFT` ya da `X_DAWN` (sabah raporu).
  Soru ve baskı hakkı azalır, replikantın değerleri insana yaklaşır (`blur`), makine bozulur (`anomaly`, `drift`). Bir kararın haberi bir denek sonra gelir: serbest
  kalan replikant sıradakini gerer (`nerves`), haksız yere replikant denen insan bir soru eksiltir (`cut`); üç şikâyette vardiya biter. Durum `save.data.shift` içindedir.
- **Denek sesleri:** 228 cevap İngilizce kayıtlıdır (`examiner-subjects-<x>-answers-<q>`, `-press-<n>`), `tools/ses/seslendir_denek.py` üretir. Aynı kayıt insanda da
  replikantta da çalar: ses ipucu vermez. Ağız hareketi çalan sesin frekanslarından gelir (`voice.mouth()` → `Person.talk`); kayıt yoksa rastgele oynar.
- **Paylaşım kartı** (`src/ui/sharecard.js`): iki modun sonunda "Sonucu paylaş". 1080×1350 JPEG tarayıcıda çizilir, sunucuya gitmez: oyuncunun
  (ya da deneğin) gözü, karar, sorgucunun cümlesi, okumaların izi ve adres. Gözün rengi sonucu söyler: insan yeşil, replikant amber, belirsiz gri.
  Oyuncunun irisi tarayıcı başına bir kez seçilir (`save.data.eye`).
- Planlar: `wide`, `machine`, `crt`, `report`; sorgucu modunda ayrıca `subject` ve `face`. Sahne satırlarında geniş plan, soru ve cevapta göz yakın planı,
  okumalarda makine planı. Her planda yavaş içeri kayma; fare/jiroskop paralaksı.
- Her katman `tasarim/` üzerinden düzenlenebilir; yerleşim: `tasarim/_rehber/oda-yerlesim.png`.

## 6. CRT ekranı

Göz gerçek bir makro çekimin katmanlarından canlı birleştirilir (`src/machine/eye.js`, `tools/goz/katman.py`): göz bebeği
okumaya göre açılır, iris lifleri sıkışır, pencere yansıması yerinde kalır, kırpma çekimin kendi kareleridir. Her deneğin
gözü ayrıdır (`eye`: `tone`, `contrast`, `turn`, `flip`, `skin`). Arayüz üstüne saydam çizilir (`src/machine/screen.js`).
Durumlar: **bekleme** (DENEK BEKLENİYOR), **tarama** (başlık, denek kimliği, soru no, göze kilitli nişangâh,
tarama bandı, ilerleme, sıcaklık), **tamamlandı**, **veri** (cevabın ham sapmaları + duygusal tepki izi),
**hata** (kırmızı: cevapsız soruda göz takibi kayboldu, anomalide açıklanamayan okuma).
Akış: makine açılınca bekleme → temel ölçümde tarama → her soruda tarama → okuma bitince tamamlandı ve
~3 sn veri (ya da hata). Makine yine hüküm vermez; yalnızca ham değer gösterir.


## 7. Sorgucu modu

Giriş ekranındaki "Testi sen yap": oyuncu sorar, denek cevaplar. Akış `src/core/examiner.js`, oturum
`src/test/examination.js`, denekler `data/examiner.json`, metinler `strings → examiner.*`, ekranlar `src/ui/casefile.js` + `src/styles/examiner.css`.

```
TITLE → X_FILES (teşhis odası, 3 + 3 kişi) → X_INTRO → X_ASK (7 soru, eldeki 4 karttan; 3 kez üstüne gitme hakkı)
      → X_DECIDE (grafik + insan/replikant) → X_OPEN (mühürlü kayıt) → LEAVE → denekler / yeniden / menü
```

- **İnsanlar 3B ve canlıdır** (`src/scene/people.js`): nefes, göz kırpma, bakış, konuşma kodla üretilir.
  Her kişi gerektiğinde iner (~0,6 MB; `stage.loadPeople(ids)`); inmezse `*-portrait.webp` portreleriyle devam edilir.
  Hareketler ipucu vermez: insan ve replikant aynı davranır. Göz parıltısı yalnızca mühürlü kayıtta görünür.
- **Her deneğin kendi zorluğu vardır** (`data/examiner.json`, dosya notu ipucunu verir): x1 fazla iyi sözler, x2 ilaç yüzünden zayıf okuma,
  x3 korku yüzünden düzensiz zamanlama, x4 hazır cevaplar (replikantsa göz ancak üstüne gidilince geç kalır, `lag`), x5 hayvan ve anı
  sorularına tepkisiz (`numb`), x6 gergin: okumalar zıplar, boş soru yatıştırır (`nerves`, `settle`).
- `src/scene/lineup.js` teşhis odasının kendi sahnesidir. Test odasında denek masanın arkasında oturur;
  ışıkları `src/scene/interview-light.js` (yalnızca insana vurur, oda ışıksız shader kullanır).
- Kadraj panele göre ayarlanır: `lineup.panel` ve `rig.setPanel({ side, top, bottom })`.
- Her soruda: denek dinler (`subject`) → gözü okunur (`crt`) → cevap verirken yüzü (`face`) → veri (`crt`).

- Deneğin gerçeği her oyunda yarı yarıya belirlenir. **Sözler iki durumda da aynıdır**, yalnızca beden değişir.
- İki ipucu: göz bebeğinin gecikmesi (`onset`) ve kızarmanın göz bebeğini izlemesi (`couple`).
  Dosya notu hangisine güvenileceğini söyler: 07 ikisi de, 12 (ilaçlı) gecikme, 19 (korkmuş) kızarma.
- Denge ölçümü (denek başına 4000 oyun, 7 okumanın ortalaması): 07 gecikme %99 / kızarma %93;
  12 gecikme %95 / kızarma %63; 19 gecikme %57 / kızarma %93. Sayıları değiştirince yeniden ölç.
- 35 sorunun hepsi bu modda da sorulur; her deneğin her soruya kendi cevabı vardır. Bir deneğe son üç oyunda sorulanlar
  yeniden desteye girmez (`save.examined`). İlk 10 kartta mutlaka bir boş soru bulunur: deneği sakinleştirir.
