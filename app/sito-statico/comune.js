// Funzioni comuni del sito statico: le stesse della webapp (app/comune.js), senza server né archivista.

let TESTI = null;
export async function caricaTesti() {
  TESTI ??= await (await fetch(new URL('testi/it.json', import.meta.url))).json();
  return TESTI;
}
export const t = (chiave) => chiave.split('.').reduce((o, k) => o?.[k], TESTI) ?? chiave;
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function el(tag, attr = {}, ...figli) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attr ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...figli.flat().filter((f) => f != null && f !== false));
  return e;
}

export async function api() { throw new Error('Il sito è in sola lettura'); }

/** Testata della bozza grafica, senza menu né archivista (il sito ha una sola pagina). */
export async function intestazione() {
  await caricaTesti();
  document.body.prepend(el('header', { class: 'testata solo-titolo' },
    el('div', { class: 'testata-titolo cornice' },
      el('h1', { class: 't-display' }, el('a', { href: './' }, t('app.marchio_1'), el('br'), t('app.marchio_2'))),
      el('p', { class: 't-testo' }, t('app.sottotitolo')))));
  return {};
}
