// Visualizzazioni aggiuntive dei record a partire dai tag (il lavoro di "personalizzazione" fatto in Catalogazione).
// - Indice dei tag: elenco a macchina da scrivere, con il conteggio e una barra di quadratini.
// Solo nero su bianco: entra nella tavola come gli altri elementi e si stampa.

import { el } from '/comune.js';

/**
 * Conta i tag di un insieme di record.
 * @param {{o:object, tag:Map<string,{campo:string, voce:string}>}[]} records
 * @returns {Map<string,{chiave:string, campo:string, voce:string, n:number}>}
 */
export function contaTag(records) {
  const out = new Map();
  for (const r of records) for (const [k, v] of r.tag) {
    const x = out.get(k) ?? { chiave: k, ...v, n: 0 };
    x.n++; out.set(k, x);
  }
  return out;
}

/**
 * Indice dei tag: per ogni campo, le voci con il numero di oggetti e una barra di quadratini.
 * @param {Array} records
 * @param {Record<string,{etichetta:string}>} campi
 * @param {{soloRicorrenti?:boolean}} opz
 */
export function indiceTag(records, campi, { soloRicorrenti = false } = {}) {
  const conti = [...contaTag(records).values()].filter((x) => !soloRicorrenti || x.n >= 2);
  if (!conti.length) return null;
  const ordineCampi = Object.keys(campi);
  const perCampo = new Map();
  for (const x of conti.sort((a, b) => b.n - a.n || a.voce.localeCompare(b.voce, 'it'))) {
    if (!perCampo.has(x.campo)) perCampo.set(x.campo, []);
    perCampo.get(x.campo).push(x);
  }
  const campiOrdinati = [...perCampo.keys()].sort((a, b) => (ordineCampi.indexOf(a) + 1 || 99) - (ordineCampi.indexOf(b) + 1 || 99));
  return el('div', { class: 'tv-indice' }, campiOrdinati.map((c) => el('div', { class: 'tv-indice-gruppo' },
    el('p', { class: 'tv-indice-campo' }, campi[c]?.etichetta ?? c),
    perCampo.get(c).map((x) => el('p', { class: 'tv-indice-riga' },
      el('span', { class: 'tv-indice-voce' }, x.voce),
      el('span', { class: 'tv-indice-puntini' }),
      el('span', { class: 'tv-indice-n' }, String(x.n).padStart(2, '0')),
      el('span', { class: 'tv-indice-barra' }, Array.from({ length: Math.min(12, x.n) }, () => el('i'))))))));
}
