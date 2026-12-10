// Ritaglio (inquadratura) di un'immagine nella card "Immagine" dell'editor delle tassonomie.
// Usato dal passo c della registrazione e dal pannello "Modifica" della scheda dell'oggetto.
// Applicare un ritaglio riscrive subito il master sul server: le tassonomie salvate vanno rifatte.

import { t, el, api } from '/comune.js';
import { creaSelettore } from '/ritaglia/selettore.js';

/** Correzioni a pennello (frazioni dell'inquadratura vecchia) riportate sull'inquadratura nuova. */
export function rimappaCorrezioni(correzioni, da, a) {
  const Lda = Math.max(da.w, da.h), La = Math.max(a.w, a.h);
  return (correzioni ?? []).map((c) => ({
    ...c, r: Number((c.r * Lda / La).toFixed(4)),
    punti: c.punti.map(([x, y]) => [Number(((da.x + x * da.w - a.x) / a.w).toFixed(4)), Number(((da.y + y * da.h - a.y) / a.h).toFixed(4))]),
  }));
}

/** Ritaglio nella card "Immagine": l'inquadratura dell'immagine di partenza (il master), scelta in una finestra. */
export function contenutoRitaglio(dati, voce, { ricettaCorrente, riapri, onAggiornato }) {
  const o = dati.oggetto;
  const nat = dati.nativi.immagini.find((i) => i.id === voce.id);
  const scheda = el('div', { class: 'ritaglio' });
  const intera = { x: 0, y: 0, w: nat.larghezza, h: nat.altezza };
  const attuale = voce.inquadratura ?? intera;
  const stato = el('p', { class: 't-didascalia messaggio-campo', role: 'alert' });
  if (voce.derivata_da) {
    scheda.append(el('p', { class: 't-didascalia' }, `${t('registra.ritaglio_di')} ${voce.derivata_da}: ${t('registra.ritaglio_dettaglio')}`));
    return scheda;
  }
  async function applica(rett) {
    stato.textContent = `${t('registra.salvataggio_breve')}…`;
    try {
      const nuovi = await api('PUT', `/oggetti/${o.uid}/immagini/${voce.id}/inquadratura`, { rettangolo: rett });
      const r = structuredClone(ricettaCorrente());
      r.sfondo.correzioni = rimappaCorrezioni(r.sfondo.correzioni, attuale, rett ?? intera);
      onAggiornato?.(nuovi);
      riapri(r);
    } catch (e) { stato.textContent = `⚠ ${e.message}`; }
  }

  const apri = el('button', { type: 'button', class: 'primario' }, t('registra.ritaglia_apri'));
  apri.addEventListener('click', async () => {
    const info = el('p', { class: 't-dato', role: 'status' });
    const applicaBtn = el('button', { type: 'button', class: 'primario' }, t('registra.ritaglio_applica'));
    const sel = creaSelettore({
      src: `/api/oggetti/${o.uid}/originale?img=${voce.id}`, W: nat.larghezza, H: nat.altezza, alt: o.titolo, iniziale: attuale,
      onCambio: (r) => {
        applicaBtn.disabled = !r || r.w < 16 || r.h < 16;
        info.textContent = r ? `${r.w} × ${r.h} ${t('ritaglia.px_originale')}` : t('ritaglia.nessuna_selezione');
      },
    });
    const finestra = el('dialog', { class: 'finestra-pennello finestra-ritaglio' },
      el('header', {}, el('h2', { class: 't-sottotitolo' }, t('registra.ritaglio_titolo')),
        el('div', { class: 'azioni-scheda' }, el('button', { type: 'button', onclick: () => finestra.close() }, t('app.annulla')), applicaBtn)),
      el('div', { class: 'corpo-pennello' },
        el('div', { class: 'posto-maschera' }, sel.nodo),
        el('div', { class: 'strumenti' },
          el('p', { class: 't-didascalia' }, t('registra.ritaglio_aiuto')),
          info,
          el('button', { type: 'button', onclick: () => sel.imposta(intera) }, t('ritaglia.tutta')),
          dati.tassonomie[voce.id] ? el('p', { class: 'avviso t-didascalia' }, `⚠ ${t('registra.ritaglio_risalva')}`) : null)));
    finestra.addEventListener('close', () => finestra.remove());
    applicaBtn.addEventListener('click', () => {
      const r = sel.valore();
      finestra.close();
      const tutta = r.x === 0 && r.y === 0 && r.w === intera.w && r.h === intera.h;
      if (['x', 'y', 'w', 'h'].every((k) => r[k] === attuale[k])) return;
      applica(tutta ? null : r);
    });
    document.body.append(finestra);
    finestra.showModal();
  });

  scheda.append(
    el('div', { class: 'azioni-scheda' }, apri,
      voce.inquadratura ? el('button', { type: 'button', onclick: () => applica(null) }, t('registra.immagine_intera_usa')) : null,
      el('span', { class: 't-didascalia' }, `${voce.inquadratura ? t('registra.inquadrata') : t('registra.immagine_intera')} · `, el('span', { class: 't-dato' }, `${attuale.w} × ${attuale.h} ${t('ritaglia.px_originale')}`))),
    stato);
  return scheda;
}

