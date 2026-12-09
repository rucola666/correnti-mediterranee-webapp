// Interfaccia di ritaglio (tappa 4, cap. 4 "Ritagli", D9): l'unico punto in cui si vede l'originale.
// Il rettangolo si sceglie sull'anteprima e si salva in pixel dell'originale orientato.

import { intestazione, t, $, el, api } from '/comune.js';
import { creaSelettore } from '/ritaglia/selettore.js';

await intestazione();
const pagina = $('#pagina');
const p = new URLSearchParams(location.search);
const uid = p.get('uid');

try {
  await avvia(await api('GET', `/oggetti/${uid}`), p.get('img'));
} catch (e) {
  pagina.replaceChildren(el('p', { class: 'avviso t-testo', role: 'alert' }, `⚠ ${e.message}`), el('a', { href: '/archivio/' }, t('app.torna')));
}

async function avvia(dati, idScelto) {
  const { oggetto: o, nativi: n } = dati;
  const intere = o.immagini.filter((i) => !i.derivata_da);
  const richiesta = o.immagini.find((i) => i.id === idScelto);
  const src = intere.find((i) => i.id === idScelto) ?? intere.find((i) => i.ruolo === 'principale') ?? intere[0];
  const nat = n.immagini.find((i) => i.id === src.id);
  const W = nat.larghezza, H = nat.altezza;
  const indietro = document.referrer && new URL(document.referrer).origin === location.origin ? document.referrer : `/archivio/`;

  // --- selezione in pixel dell'originale
  const info = el('p', { class: 't-dato', role: 'status' });
  const crea = el('button', { type: 'button', class: 'primario', disabled: true }, t('ritaglia.crea'));
  const errore = el('p', { class: 't-didascalia messaggio-campo', role: 'alert' });
  const qualitaDi = (lato) => (lato < 1000 ? 'bassa' : lato < 2500 ? 'media' : lato < 4961 ? 'alta' : 'stampa');
  const selettore = creaSelettore({
    src: `/api/oggetti/${uid}/originale?img=${src.id}`, W, H, alt: o.titolo,
    onCambio: (sel) => {
      if (!sel) { info.textContent = t('ritaglia.nessuna_selezione'); crea.disabled = true; return; }
      const lato = Math.max(sel.w, sel.h);
      const cm = Math.round((Math.min(lato, 4961) / 300) * 2.54 * 10) / 10;
      info.textContent = `${t('ritaglia.selezione')}: ${sel.w} × ${sel.h} ${t('ritaglia.px_originale')} · ${t('ritaglia.qualita')} ${qualitaDi(lato)} · ${t('ritaglia.stampa_max')} ${String(cm).replace('.', ',')} cm`;
      crea.disabled = sel.w < 16 || sel.h < 16;
    },
  });
  const disegna = () => selettore.ridisegna();

  crea.addEventListener('click', async () => {
    crea.disabled = true; errore.textContent = ''; info.textContent = t('ritaglia.creazione');
    try {
      await api('POST', `/oggetti/${uid}/ritagli`, { da: src.id, ...selettore.valore() });
      location.href = `/registra/?uid=${uid}&passo=c`;
    } catch (e) { errore.textContent = `⚠ ${e.message}`; disegna(); }
  });

  const ritagli = o.immagini.filter((i) => i.derivata_da === src.id);
  pagina.replaceChildren(...[
    el('header', { class: 'intro' },
      el('p', { class: 't-dato secondario' }, o.codice),
      el('h1', { class: 't-titolo' }, t('ritaglia.titolo')),
      el('p', { class: 't-sottotitolo' }, o.titolo),
      el('p', { class: 't-didascalia' }, t('ritaglia.intro'), ' ', t('ritaglia.solo_qui'))),
    richiesta?.derivata_da ? el('p', { class: 'avviso t-testo' }, t('ritaglia.solo_intere')) : null,
    intere.length > 1 ? el('div', { class: 'pulsanti', role: 'group', 'aria-label': t('ritaglia.sorgente') }, intere.map((i) => el('a', {
      class: 'pulsante', href: `?uid=${uid}&img=${i.id}`, 'aria-current': i.id === src.id ? 'true' : null,
    }, i.id))) : null,
    el('div', { class: 'area-ritaglio' }, selettore.nodo,
      el('aside', { class: 'pannello-ritaglio' },
        info,
        el('button', { type: 'button', onclick: () => selettore.imposta({ x: 0, y: 0, w: W, h: H }) }, t('ritaglia.tutta')),
        crea, errore,
        el('a', { class: 'pulsante', href: indietro }, t('ritaglia.annulla')),
        el('h2', { class: 't-sottotitolo' }, t('ritaglia.ritagli_esistenti')),
        ritagli.length ? el('ul', { class: 'ritagli' }, ritagli.map((r) => el('li', { class: 't-dato' }, `${r.id} · ${r.ritaglio.w} × ${r.ritaglio.h} px`)))
          : el('p', { class: 't-didascalia' }, t('ritaglia.nessun_ritaglio')))),
  ].filter(Boolean));

  await selettore.pronto;
}
