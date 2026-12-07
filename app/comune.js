// Funzioni comuni a tutte le pagine della webapp: testi, intestazione, nome dell'archivista,
// avviso per i browser non Chromium.

import { siglaArchivista } from '/shared/schema/codice.js';

let TESTI = null;
export async function caricaTesti() {
  TESTI ??= await (await fetch('/testi/it.json')).json();
  return TESTI;
}
/** Testo dell'interfaccia: t('tassonomie.titolo'). */
export const t = (chiave) => chiave.split('.').reduce((o, k) => o?.[k], TESTI) ?? chiave;

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/** Crea un elemento: el('p', { class: 't-didascalia' }, 'testo', figlio…) */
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

export async function api(metodo, percorso, corpo) {
  let r;
  try {
    r = await fetch(`/api${percorso}`, {
      method: metodo,
      headers: corpo ? { 'Content-Type': 'application/json' } : {},
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
  } catch {
    throw new Error(t('app.errore_server'));
  }
  const dati = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(dati.errore ?? `Errore ${r.status}`);
  return dati;
}

/** Chromium? (Chrome, Edge, Brave, Arc, Opera…) */
export const eChromium = () =>
  !!navigator.userAgentData?.brands?.some((b) => /Chromium/.test(b.brand)) || /Chrome\/\d+/.test(navigator.userAgent) && !/Firefox|FxiOS/.test(navigator.userAgent);

/** Intestazione comune: nome dell'app, archivista, avviso browser. */
export async function intestazione({ home = false } = {}) {
  await caricaTesti();
  const imp = await api('GET', '/impostazioni');
  const nome = el('span', { class: 't-testo' });
  const sigla = el('span', { class: 't-dato secondario' });
  const aggiorna = (i) => { nome.textContent = i.archivista ?? '—'; sigla.textContent = i.sigla ?? ''; };
  aggiorna(imp);
  const testata = el('header', { class: 'testata separatore-sotto' },
    el('a', { href: '/', class: 't-testo t-evidenza marchio' }, home ? t('app.nome') : t('app.torna')),
    el('div', { class: 'archivista' },
      el('span', { class: 't-didascalia' }, `${t('app.archivista')}:`), nome, sigla,
      el('button', { type: 'button', class: 't-didascalia', onclick: async () => aggiorna(await chiediNome(imp)) }, t('app.cambia'))));
  document.body.prepend(testata);
  $$('[data-t]').forEach((e) => (e.textContent = t(e.dataset.t)));
  if (!eChromium()) {
    testata.after(el('p', { class: 'avviso t-testo avviso-browser', role: 'status' }, '⚠ ', t('app.avviso_browser')));
  }
  if (!imp.archivista) aggiorna(await chiediNome(imp, { obbligatorio: true }));
  return imp;
}

/**
 * Finestra "Come ti chiami?" (cap. 3 §4.1). Al primo avvio non si può chiudere.
 * Calcola la sigla dal server man mano che si scrive.
 */
export function chiediNome(imp, { obbligatorio = false } = {}) {
  return new Promise((risolvi) => {
    const campo = el('input', { type: 'text', id: 'nome-archivista', required: true, minlength: 2, autocomplete: 'name', value: imp.archivista ?? '', class: 'obbligatorio' });
    const sigla = el('input', { type: 'text', id: 'sigla-archivista', maxlength: 2, value: imp.sigla ?? '', class: 't-dato campo-sigla' });
    const errore = el('p', { class: 't-didascalia messaggio-campo', role: 'alert' });
    let siglaToccata = false;
    sigla.addEventListener('input', () => { siglaToccata = true; sigla.value = sigla.value.toUpperCase().replace(/[^A-Z]/g, ''); });
    campo.addEventListener('input', () => {
      if (!siglaToccata) sigla.value = siglaArchivista(campo.value) ?? '';
    });
    const conferma = el('button', { type: 'submit', class: 'primario' }, t('nome.conferma'));
    const modulo = el('form', { method: 'dialog', class: 'modulo-nome' },
      el('h2', { class: 't-sottotitolo' }, t('nome.titolo')),
      el('p', { class: 't-didascalia' }, t('nome.aiuto')),
      el('label', { for: 'nome-archivista', class: 't-didascalia' }, `${t('nome.campo')} *`), campo,
      el('label', { for: 'sigla-archivista', class: 't-didascalia' }, t('nome.sigla')), sigla,
      el('p', { class: 't-didascalia' }, t('nome.sigla_aiuto')),
      errore,
      el('div', { class: 'azioni' }, obbligatorio ? null : el('button', { type: 'button', onclick: () => { d.close(); risolvi(imp); } }, '×'), conferma));
    const d = el('dialog', { class: 'finestra' }, modulo);
    d.addEventListener('cancel', (e) => { if (obbligatorio) e.preventDefault(); else risolvi(imp); });
    modulo.addEventListener('submit', async (e) => {
      e.preventDefault();
      errore.textContent = '';
      if (campo.value.trim().length < 2) { errore.textContent = `⚠ ${t('nome.errore_corto')}`; campo.focus(); return; }
      if (!/^[A-Z]{2}$/.test(sigla.value)) { errore.textContent = `⚠ ${t('nome.errore_sigla')}`; sigla.focus(); return; }
      try {
        const nuove = await api('PUT', '/impostazioni', { archivista: campo.value, sigla: sigla.value });
        Object.assign(imp, nuove);
        d.close(); d.remove(); risolvi(nuove);
      } catch (err) { errore.textContent = `⚠ ${err.message}`; }
    });
    document.body.append(d);
    d.showModal();
    campo.focus();
  });
}
