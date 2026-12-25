// Sorgucu modu: roller değişir, oyuncu sorar. Teşhis odasında denek seç → oturt → temel ölçüm
// → 7 soru (elindeki 4 karttan seç, istersen son cevabın üstüne git) → karar → mühürlü kayıt.
// Makine yine hüküm vermez. Oyuncunun satırları da deneğin cevapları da seslidir
// (tools/ses/seslendir.py, seslendir_denek.py).
import { sleep, guard } from './async.js';
import { t, voiceId } from './strings.js';
import { save } from './save.js';
import { Examination, subjects } from '../test/examination.js';
import { Shift } from '../test/shift.js';
import { questions } from '../test/questions.js';
import { hud, screen } from '../ui/overlay.js';
import { choices } from '../ui/choices.js';
import { casefile } from '../ui/casefile.js';
import { sfx } from '../audio/sfx.js';
import { voice } from '../audio/voice.js';
import { music } from '../audio/music.js';
import { isAbort } from './async.js';

export function examinerStates(G) {
  const X = (k, vars) => t(`examiner.${k}`, vars);
  // Oyuncunun (sorgucunun) kendi sözleri: diğer modla aynı ses, aynı kayıtlar.
  const mine = (text, tk, vid) => G.subs.say(text, { speaker: 'you', token: tk, voiceId: vid });
  const line = (key, tk) => mine(X(key), tk, voiceId(`examiner.${key}`));
  const counter = () => hud.counter(G.iv.baseline
    ? X('counter', { n: Math.max(1, G.iv.asked), total: G.iv.total }) : t('hud.baseline'));

  const seated = () => G.stage.seated;
  // Denek karşımızdayken onu, 3B yoksa makineyi göster.
  const cutTo = (shot) => G.cut(seated() ? shot : 'machine');

  // Deneğin cevabı ve okuması. Soru biter bitmez ölçüm başlar: göz bebeği cevaptan önce tepki verir.
  // path, index: cevabın metin anahtarı; seslendirme dosyası da bu adla aranır.
  async function measure(reading, path, index, tk) {
    const M = G.machine, answer = index == null ? X(path) : X(path)[index], vid = voiceId(`examiner.${path}`, index);
    let length = G.subs.duration(answer), over = false;
    voice.preload(vid);
    const cut = () => voice.stop();
    tk.onCancel(cut);
    G.cut('crt');
    sfx.play('relay');
    M.bellows.inhale();
    sfx.play('bellows');
    M.signals.onBeat = () => sfx.play('heartbeat', { v: 0.4 });
    let answeredAt = 0;
    await guard(new Promise((resolve) => {
      M.signals.sample(reading, {
        onPupil: () => M.crt.pupil(reading.raw.pupil, 4),
        onAnswer: () => {
          answeredAt = performance.now();
          G.subs.show(answer, 'subject');
          // gözün tepkisi görüldü; konuşurken yüzünü görürüz
          if (seated()) G.cut('face');
          voice.play(vid).then((sec) => {
            if (over || !tk.alive) return;
            if (sec) length = Math.max(1600 / G.subs.speed, sec * 1000 + 450);
            seated()?.talk(sec ? sec * 1000 + 150 : length * 0.8, sec ? voice.mouth : null);
          });
        },
        onAnomaly: () => sfx.play('anomaly'),
        onSettled: resolve,
      }, { answerAt: reading.rt });
    }), tk);
    M.signals.onBeat = null;
    M.crt.screen.set('data', { reading, onset: true });
    // cevabın okunması için kalan süre (Boşluk geçer); cevap menü açıkken de durur
    await G.subs.wait(Math.max(700, length - (performance.now() - answeredAt)), tk);
    over = true;
    tk.offCancel(cut);
    seated()?.hush();
    G.cut('crt');
    sfx.play('chirp');
    await G.subs.wait(1100, tk);
  }

  function scan(phase) {
    const M = G.machine;
    M.signals.release();
    M.crt.pupil(G.iv.subject.vitals.pupil, 1.6);
    M.crt.kick(0.35, 0.2);
    M.crt.screen.set('scan', { phase, progress: 0, progressDur: 12 });
    sfx.play('static', { d: 0.25 });
  }

  let lastId = null; // teşhis odasına dönünce aynı kişi seçili kalsın

  return {
    // Vardiya masası: iki denek arasında haber, sıradaki dosya ve testin kuralları.
    X_SHIFT: {
      async enter(_, tk) {
        G.iv = null;
        hud.show(false);
        screen.fade(1, 500);
        casefile.loading();
        G.shift = Shift.resume(save.data.shift) ?? Shift.start(save.data.nights.played + 1);
        save.data.shift = G.shift.s;
        save.write();
        const coming = G.shift.s.queue.slice(G.shift.step, G.shift.step + 2).map((q) => q.id);
        const people = G.stage.loadPeople(coming.slice(0, 1)).then(() => { G.stage.loadPeople(coming).catch(() => {}); });
        await guard(Promise.race([people, sleep(15000)]), tk)
          .catch((e) => { if (isAbort(e)) throw e; console.warn('[denekler]', e); });
        G.stage.setView('room');
        G.stage.unseat();
        G.cut('wide');
        if (G.shift.over) return G.fsm.go('X_DAWN');
        casefile.desk(G.stage, G.shift, {
          onNext: () => { casefile.hide(); sfx.play('cell-door', { gain: 0.8 }); G.fsm.go('X_INTRO', G.shift.subject); },
          onMenu: () => G.fsm.go('LEAVE', { to: 'TITLE' }),
        });
        screen.fade(0.25, 1400);
        sfx.play(G.shift.effect ? 'warn' : 'relays', { n: 3 });
      },
    },

    // Karar dosyaya girer; doğru olup olmadığı şimdi söylenmez.
    X_FILED: {
      async enter(kind, tk) {
        G.shift.file(kind, G.iv.readings);
        save.write();
        sfx.play('stamp');
        await sleep(500, tk);
        G.fsm.go('LEAVE', { to: G.shift.over ? 'X_DAWN' : 'X_SHIFT' });
      },
    },

    // Sabah (ya da vardiya elden alınınca): dosyalar tek tek açılır.
    X_DAWN: {
      async enter(_, tk) {
        const S = G.shift, N = save.data.nights;
        G.iv = null;
        hud.show(false);
        G.stage.unseat();
        G.cut('wide');
        if (!S.s.counted) { S.s.counted = true; N.played++; N.best = Math.max(N.best, S.right); save.write(); }
        const leave = (to) => { save.data.shift = null; save.write(); G.fsm.go('LEAVE', { to }); };
        casefile.dawn(G.stage, S, { best: N.best, onNew: () => leave('X_SHIFT'), onMenu: () => leave('TITLE') });
        screen.fade(0.2, 2200);
        await sleep(900, tk);
        for (let i = 0; i < S.log.length; i++) { await sleep(620, tk); sfx.play('stamp', { gain: 0.5 }); }
        await sleep(700, tk);
        music.sting(S.over === 'dawn' && S.right * 2 > S.log.length ? 'resolve' : 'dread');
      },
    },

    X_FILES: {
      async enter(_, tk) {
        G.shift = null;
        G.iv = null;
        hud.show(false);
        screen.fade(1, 500);
        casefile.loading();
        // önce son seçilenin yanındakiler iner (~2 MB), ötekiler arkadan gelir; olmazsa portrelerle devam edilir
        const first = Math.max(0, subjects.findIndex((s) => s.id === lastId)), at = first - (first % 3), ids = subjects.map((s) => s.id);
        const people = G.stage.showLineup(ids.slice(at, at + 3)).then(() => { G.stage.loadPeople(ids).catch(() => {}); return true; });
        const ok = await guard(Promise.race([people, sleep(15000).then(() => false)]), tk)
          .catch((e) => { if (isAbort(e)) throw e; console.warn('[denekler]', e); return false; });
        if (ok) G.stage.setView('lineup');
        casefile.list(G.stage, {
          first,
          onBack: () => G.fsm.go('TITLE'),
          onOpen: async (s) => {
            lastId = s.id;
            if (ok) G.stage.lineup.called = true;
            sfx.play('cell-door', { gain: 0.8 });
            screen.fade(1, 1100);
            await sleep(1400, tk).then(() => G.fsm.go('X_INTRO', s), () => {});
          },
        });
        screen.fade(0, 1400);
        sfx.play('relays', { n: 3 });
      },
      exit(next) { casefile.hide(); G.stage.setView('room'); if (next === 'TITLE') screen.fade(0.55, 600); },
    },

    X_INTRO: {
      async enter(subject, tk) {
        G.seat(subject, new Examination(subject, save.data.examined[subject.id] ??= [], undefined, G.shift?.rules()));
        const name = X(`subjects.${subject.id}.name`);
        counter();
        screen.fade(1, 500);
        // denek daha inmediyse kısa bir süre beklenir; gelmezse makine planıyla devam edilir
        const come = G.stage.loadPeople([subject.id]).catch((e) => console.warn('[denekler]', e));
        await Promise.all([guard(Promise.race([come, sleep(10000)]), tk), sleep(600, tk)]);
        G.stage.seatPerson(subject.id);
        cutTo('subject');
        sfx.play('steps', { gain: 0.8 });
        await screen.card({ kicker: t('hud.subject', { n: subject.number }), title: name }, 1800, tk);
        sfx.play('chair');
        screen.fade(0, 1800);
        hud.show(true);
        hud.resetClock();
        await sleep(900, tk);
        await line('seat', tk);
        await G.startMachine(tk);
        await line('look', tk);
        await G.takeBaseline(tk);
        counter();
        await line('ready', tk);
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
            const nth = iv.pressCount;
            cutTo('face');
            seated()?.flinch();
            await line('pressLine', tk);
            await measure(iv.press(), `subjects.${id}.press`, nth, tk);
            continue;
          }
          const q = option.q;
          const reading = iv.ask(q);
          save.write();
          counter();
          scan(iv.asked);
          cutTo('subject');
          const said = questions.lines(q.id), ask = `questions.${q.id}`;
          voice.preload(voiceId(`${ask}.prompt`));
          for (let k = 0; k < said.length; k++) await mine(said[k], tk, voiceId(`${ask}.lines`, k));
          await mine(questions.prompt(q.id), tk, voiceId(`${ask}.prompt`));
          await measure(reading, `subjects.${id}.answers.${q.id}`, null, tk);
        }
        M.signals.release();
        G.fsm.go('X_DECIDE');
      },
    },

    X_DECIDE: {
      async enter(_, tk) {
        cutTo('subject');
        await line('end', tk);
        await G.analyze(tk);
        G.cut(seated() ? 'subject' : 'wide');
        hud.show(false);
        music.sting('decision');
        casefile.decide(G.stage, G.iv, { onDecide: (kind) => G.fsm.go(G.shift ? 'X_FILED' : 'X_OPEN', kind) });
      },
    },

    X_OPEN: {
      async enter(kind, tk) {
        const v = G.iv.decide(kind);
        const all = (save.data.examiner ??= {});
        const rec = (all[G.iv.subject.id] ??= { played: 0, right: 0 });
        rec.played++;
        if (v.right) rec.right++;
        rec.last = v.right;
        save.write();
        const subject = G.iv.subject, P = seated();
        sfx.play('stamp');
        screen.fade(1, 250);
        await sleep(700, tk);
        // mühürlü kayıt: loşta yüzü; replikantsa gözleri o an parlar
        cutTo('face');
        if (P) { P.attention = 1; G.stage.seatLight.dimT = 0.3; }
        casefile.reveal(G.stage, G.iv, v, {
          onAgain: () => G.fsm.go('LEAVE', { to: 'X_INTRO', payload: subject }),
          onFiles: () => G.fsm.go('LEAVE', { to: 'X_FILES' }),
          onMenu: () => G.fsm.go('LEAVE', { to: 'TITLE' }),
        });
        screen.fade(0, 1200);
        await sleep(1500, tk);
        if (P && v.truth === 'replicant') P.glowT = 1;
        music.sting(v.right ? 'resolve' : 'dread');
      },
    },
  };
}
