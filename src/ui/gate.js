// Giriş ekranı. Ses yalnızca "Odaya gir"e basıldığında açılır.
// #gate iki bölümdür: .gate-hero (ilk ekran; JS her açılışta yeniden kurar) ve #guide
// (nasıl oynanır, sorular, SSS). #guide index.html / tr/index.html içinde statik durur,
// böylece JavaScript çalışmadan da okunur; JS ona dokunmaz, yalnızca [data-start]
// düğmelerini oyuna bağlar (data-start="examine" sorgucu modunu açar). Statik .gate-hero ile buradaki yapı aynı tutulmalı.
import { $, h } from './dom.js';
import { t, LANG, setLang, langHref, siteHref } from '../core/strings.js';

const WORDMARK = `${import.meta.env.BASE_URL}brand/wordmark.png`;
// Destek sayfası (Buy Me a Coffee).
const SUPPORT = 'https://buymeacoffee.com/alperinc';

export const gate = {
  el: $('#gate'),
  // menu: panelleri çizen MenuView (scene/menu.js). Düğmeler tam panellerin üstünde durur:
  // sınırların yeri oradan gelir (--b0…--b3, --k), üstüne gelinen panel oraya bildirilir.
  show({ menu, onStart, onExamine, onShift, shift = null, onSettings }) {
    const buttons = [];
    const light = (i) => { menu.hover(i); buttons.forEach((b, k) => b.classList.toggle('on', k === i)); };
    const mode = (name, note, onclick) => {
      const i = buttons.length;
      const b = h('button', { type: 'button', class: `mode${i ? '' : ' on'}`, onclick: () => { light(i); onclick(); }, onpointerenter: () => light(i), onfocus: () => light(i) },
        h('span', { class: 'label' }, h('b', { text: name }), h('span', { text: note })));
      buttons.push(b);
      return b;
    };
    let hero = this.el.querySelector('.gate-hero');
    if (!hero) { hero = h('div', { class: 'gate-hero' }); this.el.prepend(hero); }
    hero.replaceChildren(
      h('div', { class: 'modes' },
        mode(t('title.start'), t('title.startNote'), () => onStart()),
        mode(t('title.examine'), t('title.examineNote'), () => onExamine()),
        // shift: süren vardiyanın kaçıncı deneğinde kalındığı
        mode(shift ? t('title.shiftOn', shift) : t('title.shift'), t('title.shiftNote'), () => onShift())),
      // başlık: yazı logosu (metin alt'ta; arama motorları ve ekran okuyucular için h1)
      h('div', { class: 'brand' },
        h('h1', {}, h('img', { class: 'wordmark', src: WORDMARK, alt: t('title.heading'), width: 1400, height: 117, decoding: 'async' })),
        h('p', { class: 'inspired', text: t('title.inspired') })),
      h('div', { class: 'disclaimer' },
        h('nav', { class: 'links' },
          h('button', { type: 'button', text: t('title.settings'), onclick: () => onSettings() }),
          h('a', { href: '#guide', text: t('title.guideLink'), onclick: (e) => { e.preventDefault(); this.el.querySelector('#guide')?.scrollIntoView({ behavior: 'smooth' }); } }),
          h('a', { href: siteHref(t('title.aboutHref')), text: t('title.about') }),
          h('a', { href: langHref(LANG === 'en' ? 'tr' : 'en'), hreflang: LANG === 'en' ? 'tr' : 'en', lang: LANG === 'en' ? 'tr' : 'en', text: t('title.otherLang'),
            onclick: (e) => { e.preventDefault(); setLang(LANG === 'en' ? 'tr' : 'en'); } }),
          h('a', { class: 'support', href: SUPPORT, target: '_blank', rel: 'noopener', text: t('title.support') })),
        h('p', {}, h('span', { lang: 'en', text: t('title.disclaimer') }), ' © 2026 ', h('a', { href: 'https://peekdock.com/', text: 'peekdock.com' }))),
    );
    menu.onLayout = ({ rows, b, k }) => {
      const key = `${rows}|${b.map((v) => v.toFixed(1))}|${k.toFixed(1)}`;
      if (key === this.key) return;
      this.key = key;
      hero.classList.toggle('rows', rows);
      b.forEach((v, i) => hero.style.setProperty(`--b${i}`, `${v.toFixed(1)}px`));
      hero.style.setProperty('--k', `${k.toFixed(1)}px`);
    };
    this.key = null;
    light(0); // menüye her dönüşte ilk panel açık
    const start = buttons[0];
    // rehberin sonundaki "Odaya gir" düğmeleri
    for (const b of this.el.querySelectorAll('[data-start]')) { b.disabled = false; b.onclick = () => (b.dataset.start === 'examine' ? onExamine() : onStart()); }
    clearTimeout(this.timer);
    this.el.scrollTop = 0;
    this.el.hidden = false;
    this.el.classList.remove('gone');
    start.focus({ preventScroll: true });
  },
  hide() {
    this.el.classList.add('gone');
    this.timer = setTimeout(() => { this.el.hidden = true; }, 1000);
  },
};
