// Sorgucu modu: roller değişir, oyuncu sorar. Dosya seç → deneği oturt → temel ölçüm
// → 7 soru (elindeki 4 karttan seç, istersen son cevabın üstüne git) → karar → mühürlü kayıt.
// Makine yine hüküm vermez. Oyuncunun kendi satırları seslendirilmez.
import { sleep, guard } from './async.js';
import { t } from './strings.js';
import { save } from './save.js';
import { Examination } from '../test/examination.js';
import { questions } from '../test/questions.js';
import { hud, screen } from '../ui/overlay.js';
import { choices } from '../ui/choices.js';
import { casefile } from '../ui/casefile.js';
import { sfx } from '../audio/sfx.js';
import { music } from '../audio/music.js';

export function examinerStates(G) {
  const X = (k, vars) => t(`examiner.${k}`, vars);
  const mine = (text, tk, opts) => G.subs.say(text, { speaker: 'you', token: tk, ...opts });
  const counter = () => hud.counter(G.iv.baseline
    ? X('counter', { n: Math.max(1, G.iv.asked), total: G.iv.total }) : t('hud.baseline'));

  // Deneğin cevabı ve okuması. Soru biter bitmez ölçüm başlar: göz bebeği cevaptan önce tepki verir.
  async function measure(reading, answer, tk) {
    const M = G.machine;
    G.cut('crt');
    sfx.play('relay');
    M.bellows.inhale();
    sfx.play('bellows');
    M.signals.onBeat = () => sfx.play('heartbeat', { v: 0.4 });
    let answeredAt = 0;
    await guard(new Promise((resolve) => {
      M.signals.sample(reading, {
        onPupil: () => M.crt.pupil(reading.raw.pupil, 4),
        onAnswer: () => { answeredAt = performance.now(); G.subs.show(answer, 'subject'); },
        onAnomaly: () => sfx.play('anomaly'),
        onSettled: resolve,
      }, { answerAt: reading.rt });
    }), tk);
    M.signals.onBeat = null;
    sfx.play('chirp');
    M.crt.screen.set('data', { reading, onset: true });
    // cevabın okunması için kalan süre (Boşluk geçer); cevap menü açıkken de durur
    await G.subs.wait(Math.max(1200, G.subs.duration(answer) - (performance.now() - answeredAt)), tk);
  }

  function scan(phase) {
    const M = G.machine;
    M.signals.release();
    M.crt.pupil(G.iv.subject.vitals.pupil, 1.6);
    M.crt.kick(0.35, 0.2);
    M.crt.screen.set('scan', { phase, progress: 0, progressDur: 12 });
    sfx.play('static', { d: 0.25 });
  }

  return {
    X_FILES: {
      enter() {
        G.iv = null;
        hud.show(false);
        G.cut('wide');
        screen.fade(0.45, 900);
        sfx.play('paper');
        casefile.list({ onOpen: (s) => G.fsm.go('X_INTRO', s), onBack: () => G.fsm.go('TITLE') });
      },
      exit() { casefile.hide(); },
    },

    X_INTRO: {
      async enter(subject, tk) {
        G.seat(subject, new Examination(subject));
        const name = X(`subjects.${subject.id}.name`);
        counter();
        screen.fade(1, 500);
        await sleep(600, tk);
        await screen.card({ kicker: t('hud.subject', { n: subject.number }), title: name }, 1800, tk);
        screen.fade(0, 1800);
        hud.show(true);
        hud.resetClock();
        await sleep(900, tk);
        await mine(X('seat'), tk);
        await G.startMachine(tk);
        await mine(X('look'), tk);
        await G.takeBaseline(tk);
        counter();
        await mine(X('ready'), tk);
        G.fsm.go('X_ASK');
      },
    },

    X_ASK: {
      async enter(_, tk) {
        const iv = G.iv, M = G.machine, id = iv.subject.id;
        for (;;) {
          if (!iv.readings.length) G.cut('machine'); // sonra ekrandaki okuma yakın planda kalır
          const opts = iv.hand.map((q) => ({ q, text: questions.short(q.id), tag: X(`themes.${q.theme}`) }));
          if (iv.canPress) opts.push({ press: true, quiet: true, text: X('press', { n: iv.pressesLeft }) });
          if (iv.done) opts.push({ finish: true, text: X('finish') });
          const { option } = await choices.ask(opts, null, tk, { label: X('menuAria') });
          G.subs.hide();
          if (option.finish) break;

          if (option.press) {
            scan(iv.asked);
            const line = X(`subjects.${id}.press`)[iv.pressCount];
            await mine(X('pressLine'), tk);
            await measure(iv.press(), line, tk);
            continue;
          }
          const q = option.q;
          const reading = iv.ask(q);
          counter();
          scan(iv.asked);
          for (const l of questions.lines(q.id)) await mine(l, tk);
          await mine(questions.prompt(q.id), tk);
          await measure(reading, X(`subjects.${id}.answers.${q.id}`), tk);
        }
        M.signals.release();
        G.fsm.go('X_DECIDE');
      },
    },

    X_DECIDE: {
      async enter(_, tk) {
        await mine(X('end'), tk);
        await G.analyze(tk);
        G.cut('wide');
        music.sting('decision');
        sfx.play('paper');
        casefile.decide(G.iv, { onDecide: (kind) => G.fsm.go('X_OPEN', kind) });
      },
    },

    X_OPEN: {
      async enter(kind) {
        const v = G.iv.decide(kind);
        const all = (save.data.examiner ??= {});
        const rec = (all[G.iv.subject.id] ??= { played: 0, right: 0 });
        rec.played++;
        if (v.right) rec.right++;
        rec.last = v.right;
        save.write();
        const subject = G.iv.subject;
        casefile.reveal(G.iv, v, {
          onAgain: () => G.fsm.go('LEAVE', { to: 'X_INTRO', payload: subject }),
          onFiles: () => G.fsm.go('LEAVE', { to: 'X_FILES' }),
          onMenu: () => G.fsm.go('LEAVE', { to: 'TITLE' }),
        });
        setTimeout(() => sfx.play('stamp'), 350);
        setTimeout(() => music.sting(v.right ? 'resolve' : 'dread'), 1500);
      },
    },
  };
}
