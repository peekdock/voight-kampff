// Giriş noktası: sahneyi, sesi, arayüzü ve akış yöneticisini bağlar.
import './styles/fonts.css';
import './styles/base.css';
import './styles/typography.css';
import './styles/ui.css';
import './styles/result.css';
import './styles/examiner.css';

import { Stage } from './scene/stage.js';
import { Loop } from './core/loop.js';
import { bus } from './core/events.js';
import { save } from './core/save.js';
import { initInput } from './core/input.js';
import { Game } from './core/game.js';
import { Subtitles } from './ui/subtitles.js';
import { hud } from './ui/overlay.js';
import { settingsUI } from './ui/settings.js';
import { audio } from './audio/engine.js';
import { ambience } from './audio/ambience.js';


// Kanvas yazıları (göstergeler, gövde etiketleri) için fontlar hazır olmalı.
await Promise.race([
  Promise.all(['400 20px "Plex Mono"', '600 20px "Plex Mono"', '700 20px "Courier Prime"'].map((f) => document.fonts.load(f))),
  new Promise((r) => setTimeout(r, 2500)),
]).catch(() => {});

const s = save.settings;
const root = document.documentElement;
const applyClasses = () => {
  root.classList.toggle('reduce', !!s.reduceMotion);
  root.classList.toggle('sub-large', s.subSize === 'large');
};
applyClasses();

const stage = new Stage(document.getElementById('scene'), { quality: s.quality, reduceMotion: s.reduceMotion });
const subs = new Subtitles();
const game = new Game({ stage, subs });

// Sesi kapatmak yalnızca o oturum için: telefonda küçük düğmeye yanlışlıkla dokunulunca
// ses sonraki ziyaretlerde de kapalı kalıyordu.
s.muted = false;

hud.init({
  onSound: () => { s.muted = !s.muted; save.write(); audio.apply(s); hud.sound(!s.muted); },
  onSettings: () => settingsUI.toggle(),
});
hud.sound(!s.muted);

bus.on('thunder', (e) => ambience.thunder(e));
bus.on('settings', ({ key }) => {
  audio.apply(s);
  hud.sound(!s.muted);
  if (key === 'reduceMotion') stage.setReduceMotion(s.reduceMotion);
  applyClasses();
});

// Altyazı ve seçenekler için görüntünün altı boş kalır; sahne yukarı kayar.
// Dikey telefonda şıklar daha çok satıra yayılır: alt boşluk daha büyük.
const insets = () => {
  const portrait = innerWidth / innerHeight < 0.8;
  stage.setInsets(40, Math.round(portrait ? innerHeight * 0.36 : Math.min(260, Math.max(120, innerHeight * 0.24))));
};
insets();
addEventListener('resize', insets);

initInput();

const loop = new Loop();
loop.add((dt, t) => {
  game.frame(dt);
  stage.update(dt, t, { recording: game.machine.recording });
  stage.render();
});
loop.start();
game.start();

document.addEventListener('visibilitychange', () => { if (!document.hidden) audio.resume(); });
// telefonda ses bir kesintiden sonra susarsa ilk dokunuş yeniden açar (tarayıcılar yalnızca dokunuşla izin verir)
for (const ev of ['pointerdown', 'touchend', 'keydown']) addEventListener(ev, () => audio.resume(), { passive: true });

if (import.meta.env.DEV) {
  window.__sapma = { stage, game, save };
  // Geliştirme: ?hizli ile altyazılar hızlanır (test için).
  if (new URLSearchParams(location.search).has('hizli')) subs.speed = 5;
  // Geliştirme: ?disa-aktar ile dokular düzenlenebilir PNG olarak tasarim/ klasörüne yazılır.
  if (new URLSearchParams(location.search).has('disa-aktar')) import('./dev/export.js').then((m) => setTimeout(() => m.runExport(stage), 1500));
}
