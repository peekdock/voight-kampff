// Akış yöneticisi. Burada oyuncu denektir; sorular karşıdaki sorgucudan gelir.
// (Oyuncunun sorduğu sorgucu modu: examiner.js. Makine adımları iki modda ortaktır.)
// giriş → makine açılır → sessiz temel ölçüm → 7 soru (ilki sabit, diğerleri karışık)
// → analiz → sorgucunun kararı ve damgalı rapor.
import { FSM } from './fsm.js';
import { bus } from './events.js';
import { sleep, guard } from './async.js';
import { t, voiceId } from './strings.js';
import { save } from './save.js';
import { rng as makeRng } from './rng.js';
import { Interview } from '../test/interview.js';
import { questions } from '../test/questions.js';
import { hud, screen } from '../ui/overlay.js';
import { choices } from '../ui/choices.js';
import { casefile } from '../ui/casefile.js';
import { settingsUI } from '../ui/settings.js';
import { gate } from '../ui/gate.js';
import { audio } from '../audio/engine.js';
import { sfx } from '../audio/sfx.js';
import { ambience } from '../audio/ambience.js';
import { music } from '../audio/music.js';
import { examinerStates } from './examiner.js';
import { Shift, SIZE } from '../test/shift.js';
import player from '../../data/subjects/player.json';

// Her oyuncunun gözü kendine özgüdür: ilk oyunda seçilir, bu tarayıcıda hep aynı kalır.
function ownEye() {
  if (!save.data.eye) { save.data.eye = 1 + Math.floor(Math.random() * 1e6); save.write(); }
  const r = makeRng(save.data.eye);
  return { ...player.eye, tone: r.range(0.35, 0.46), contrast: r.range(1.45, 1.75), turn: r.next(), flip: r.chance(0.5) };
}

export class Game {
  constructor({ stage, subs }) {
    this.stage = stage;
    this.machine = stage.machine;
    this.subs = subs;
    this.iv = null;
    this.fsm = new FSM(this.states(), bus);
    this.bindGlobal();
  }

  start() { this.fsm.go('TITLE'); }

  // ---------- yardımcılar ----------
  say(path, opts = {}) {
    return this.subs.say(t(path, opts.vars), { speaker: 'interrogator', voiceId: voiceId(path), ...opts });
  }
  cut(name) { this.stage.rig.cut(name); }

  counter() {
    const iv = this.iv;
    if (!iv?.baseline) hud.counter(t('hud.baseline'));
    else hud.counter(`${t('hud.question')} ${Math.min(iv.readings.length + 1, iv.total)} / ${iv.total}`);
  }

  bindGlobal() {
    bus.on('input', ({ action }) => {
      if (action === 'escape') { settingsUI.open ? settingsUI.hide() : (this.fsm.current !== 'TITLE' && settingsUI.show()); return; }
      if (settingsUI.open) return;
      if (action === 'skip') this.subs.skip();
    });
    document.getElementById('subtitles').addEventListener('pointerdown', () => this.subs.skip());
  }

  // Her karede (main.js çağırır)
  frame(dt) {
    const shot = this.stage.rig.name;
    if (this.stage.view === 'lineup') ambience.rain(0.1, 420);
    else ambience.rain(shot === 'subject' || shot === 'face' ? 0.42 : shot === 'crt' ? 0.2 : 0.3, shot === 'subject' || shot === 'face' ? 2600 : 1500);
    if (!this.iv) return;
    this.iv.update(dt);
    const s = this.machine.signals;
    const dev = s.dev();
    this.machine.calError = Math.max(-1, Math.min(1, this.iv.calib.error() / 10));
    this.machine.stress = dev ? Math.max(0, dev.pulse) * 6 : 0;
    ambience.machine(this.machine.crt.power, this.stage.rig.name === 'crt' || this.stage.rig.name === 'machine');
    ambience.lamp(this.stage.room.flick);
    ambience.fan(this.stage.room.fanSpeed);
  }

  powerOn() {
    sfx.play('switchOn');
    this.stage.rig.kick(0.3);
    setTimeout(() => sfx.play('crtOn'), 250);
    this.machine.setPower(true);
  }

  // Deneği oturtur: yeni oturum, makinede onun gözü ve ekranda yeni kimlik.
  seat(subject, iv) {
    this.iv = iv;
    const M = this.machine;
    M.setSubject(subject);
    M.crt.screen.id = `${subject.number}-${100 + (iv.rng.next() * 900 | 0)}${'ABCDEFGH'[iv.rng.next() * 8 | 0]}`;
    M.signals.setBaseline(null);
    M.signals.particleHistory = [];
    hud.subject(subject.number);
    this.stage.rig.setPanel(null);
    this.stage.unseat();
    this.cut('wide');
  }

  // Makineyi açar ve kaydı başlatır; ekranda göz taraması belirir.
  async startMachine(tk) {
    this.cut('machine');
    await sleep(500, tk);
    this.powerOn();
    this.machine.recording = true;
    document.documentElement.classList.add('recording');
    sfx.play('cassetteIn');
    ambience.recording(true);
    await sleep(2200, tk);
    this.machine.crt.screen.set('scan', { title: t('screen.scanTitle'), progressDur: 40 });
    this.cut('crt');
  }

  // Sessiz temel ölçüm.
  async takeBaseline(tk) {
    const iv = this.iv, M = this.machine;
    M.crt.screen.set('scan', { title: t('screen.baselineTitle'), progress: 0, progressDur: 4.4 });
    M.signals.status = 'sampling';
    for (let i = 0; i < 6; i++) {
      if (i % 3 === 0) { M.bellows.inhale(); sfx.play('bellows'); sfx.play('relays', { n: 3 }); }
      iv.sampleRest();
      await sleep(700, tk);
    }
    iv.finishBaseline();
    M.crt.screen.set('complete', { title: t('screen.baselineTitle') });
    M.signals.setBaseline(iv.baseline);
    M.signals.release();
    sfx.play('chirp');
  }

  // Sorgu sonu: makine veriyi toparlar.
  async analyze(tk) {
    const M = this.machine;
    this.cut('machine');
    sfx.play('analyze');
    M.crt.screen.set('scan', { title: t('screen.dataTitle'), progress: 0.2, progressDur: 2.6 });
    M.signals.status = 'sampling';
    for (let k = 0; k < 18; k++) {
      M.signals.level = Math.random() * 0.8;
      if (k % 6 === 0) M.crt.kick(0.3, 0.1);
      await sleep(130, tk);
    }
    M.signals.release();
    M.crt.screen.set('complete', { title: t('screen.dataTitle') });
    await sleep(500, tk);
  }

  // ---------- durumlar ----------
  states() {
    const G = this;
    // giriş ekranından çıkış: ses kullanıcının dokunuşuyla açılır
    const begin = (panel, state, payload) => {
      audio.start(save.settings);
      ambience.start();
      if (!G.scored) { G.scored = true; music.start(); }
      gate.hide();
      // seçilen panel ekrana açılırken görüntü kararır, sonra asıl sahneye geçilir
      G.stage.menu.pick(panel);
      screen.fade(1, 650);
      setTimeout(() => { G.stage.setView('room'); G.fsm.go(state, payload); }, 700);
    };
    return {
      ...examinerStates(G),

      TITLE: {
        enter() {
          G.shift = null;
          G.iv = null;
          G.machine.setSubject({ ...player, eye: ownEye() });
          G.machine.signals.setBaseline(null);
          G.cut('wide');
          screen.fade(1, 0);
          G.stage.setView('menu');
          setTimeout(() => { if (G.fsm.current === 'TITLE' && G.stage.menu.picked < 0) screen.fade(0, 1100); }, 150);
          const on = Shift.resume(save.data.shift);
          hud.show(false);
          gate.show({
            menu: G.stage.menu,
            onStart: () => begin(0, 'INTRO', { first: true }),
            onExamine: () => begin(1, 'X_FILES'),
            shift: on && !on.over ? { n: on.step + 1, total: SIZE } : null,
            onShift: () => begin(2, 'X_SHIFT'),
            onSettings: () => settingsUI.show(),
          });
        },
      },

      INTRO: {
        async enter({ first }, tk) {
          const me = { ...player, eye: ownEye() };
          G.seat(me, new Interview(me, questions.deal(save.data.deck, makeRng(Date.now()))));
          G.counter();
          if (first) {
            screen.cinema(true);
            screen.fade(1, 0);
            await sleep(300, tk);
            music.sting('title');
            await screen.card({ kicker: t('intro.card1'), title: t('intro.card2') }, 3400, tk);
            screen.fade(0, 3600);
            hud.show(true);
            hud.resetClock();
            await sleep(2400, tk);
            await G.say('lines.sit', { token: tk });
            await G.say('lines.relax', { token: tk });
            screen.cinema(false);
          } else {
            screen.fade(0, 1600);
            hud.show(true);
            hud.resetClock();
            await sleep(1200, tk);
          }
          // sorgucu makineyi açar ve kaydı başlatır
          await G.startMachine(tk);
          if (first) {
            await G.say('lines.eye', { token: tk });
            await G.say('lines.speed', { token: tk });
          }
          G.fsm.go('BASELINE');
        },
      },

      BASELINE: {
        async enter(_, tk) {
          G.cut('machine');
          await G.say('lines.baseline', { token: tk });
          await G.takeBaseline(tk);
          G.counter();
          await G.say('lines.baselineDone', { token: tk });
          G.fsm.go('QUESTION', 0);
        },
      },

      QUESTION: {
        async enter(i, tk) {
          const iv = G.iv, M = G.machine, q = iv.list[i];
          if (i === 0) { questions.spend(save.data.deck, iv.list); save.write(); }
          G.counter();
          M.signals.release();
          M.crt.pupil(iv.subject.vitals.pupil, 1.6); // göz yeni soruya dinlenmiş başlar
          M.crt.kick(0.35, 0.2);
          M.crt.screen.set('scan', { phase: i + 1, progress: 0, progressDur: 14 });
          sfx.play('static', { d: 0.25 });
          await sleep(300, tk);

          // sahne satırları: geniş plan; son satır ve soru: göz yakın planı
          const lines = questions.lines(q.id);
          for (let k = 0; k < lines.length; k++) {
            G.cut(k === 0 ? 'wide' : 'machine');
            await G.subs.say(lines[k], { speaker: 'interrogator', voiceId: voiceId(`questions.${q.id}.lines`, k), token: tk });
          }
          G.cut('crt');
          sfx.play('chirp');
          G.subs.say(questions.prompt(q.id), { speaker: 'interrogator', voiceId: voiceId(`questions.${q.id}.prompt`), token: tk, hold: true });
          await sleep(500, tk);

          // cevap: gerçek tepki süresi ölçülür
          const opts = questions.options(q, iv.rng);
          const { option, rt } = await choices.ask(opts, questions.timeLimit, tk, {
            onTick: (sec, lim) => sfx.play('dialTick', { loud: sec >= lim - 4 }),
          });
          const reading = iv.answer(q, option, rt);

          // makine okur
          sfx.play('relay');
          setTimeout(() => sfx.play('relays', { n: 5 }), 120);
          M.bellows.inhale();
          sfx.play('bellows');
          G.subs.show(option ? option.text : t('choices.none'), 'you');
          const settled = new Promise((resolve) => {
            M.signals.sample(reading, {
              onPupil: () => M.crt.pupil(reading.raw.pupil, 2.6),
              onAnomaly: () => sfx.play('anomaly'),
              onSettled: resolve,
            }, { answerAt: 0.15 });
          });
          M.signals.onBeat = () => sfx.play('heartbeat', { v: 0.45 });
          setTimeout(() => { if (tk.alive) G.cut('machine'); }, 1400);
          await guard(settled, tk);
          // ekran: hata (cevapsız / anomali) ya da tamamlandı → veri
          if (reading.none || reading.anomaly) {
            M.crt.screen.set('error', { kind: reading.none ? 'lost' : 'anomaly' });
            M.crt.kick(0.5, 0.3);
            sfx.play('warn');
          } else {
            M.crt.screen.set('complete', { phase: i + 1 });
            setTimeout(() => { if (tk.alive) M.crt.screen.set('data', { reading }); }, 700);
          }
          // veri ekranı okunabilsin diye bir süre kalır
          await G.subs.wait(reading.none || reading.anomaly ? 1600 : 3200, tk);
          M.signals.onBeat = null;
          G.subs.hide();
          // ses, sözün değil okumanın büyüklüğünü duyurur
          sfx.play(reading.body >= 0.6 ? 'warm' : reading.none || reading.body < 0.3 ? 'buzz' : 'chirp');
          await sleep(500, tk);

          if (reading.none) await G.say('lines.noAnswer', { token: tk });
          else if (rt < 1.0) await G.say('lines.fast', { token: tk });
          else if (i < iv.total - 1 && iv.rng.chance(0.35)) {
            const next = t('lines.next');
            const k = iv.rng.next() * next.length | 0;
            await G.subs.say(next[k], { speaker: 'interrogator', voiceId: voiceId('lines.next', k), token: tk });
          }
          if (i + 1 < iv.total) G.fsm.go('QUESTION', i + 1);
          else G.fsm.go('ANALYZE');
        },
      },

      ANALYZE: {
        async enter(_, tk) {
          G.machine.signals.release();
          await G.say('lines.end', { token: tk });
          await G.analyze(tk);
          G.fsm.go('VERDICT');
        },
      },

      VERDICT: {
        async enter(_, tk) {
          const iv = G.iv;
          const v = iv.verdict();
          save.data.last = { kind: v.kind, at: Date.now() };
          save.write();
          G.cut('wide');
          music.sting(v.kind === 'replicant' ? 'dread' : v.kind === 'human' ? 'resolve' : 'decision');
          await G.say(`lines.verdict.${v.kind}`, { token: tk, min: 2200 });
          G.cut('report');
          sfx.play('relays');
          casefile.report(G.stage, iv, v, {
            onAgain: () => G.fsm.go('LEAVE', { to: 'INTRO', payload: { first: false } }),
            onMenu: () => G.fsm.go('LEAVE', { to: 'TITLE' }),
          });
          setTimeout(() => { if (tk.alive) sfx.play('stamp'); }, 1100); // karar yazısıyla aynı anda (examiner.css)
          await guard(new Promise(() => {}), tk);
        },
      },

      // Odadan çıkış: makine kapanır, ekran kararır, sıradaki duruma geçilir.
      LEAVE: {
        async enter({ to, payload }, tk) {
          casefile.hide();
          const M = G.machine;
          M.setPower(false);
          sfx.play('switchOff');
          M.recording = false;
          document.documentElement.classList.remove('recording');
          ambience.recording(false);
          screen.fade(1, 900);
          await sleep(1100, tk);
          screen.cinema(false);
          G.fsm.go(to, payload);
        },
      },
    };
  }
}
