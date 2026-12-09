// Editor dei tag (catalogazione): voci a "chip" per ogni campo, con suggerimenti e "nuovo campo".
// Usato da Registra (passo c) e dalla scheda dell'oggetto in Archivio.
import { t, el } from '/comune.js';

const elencoVoci = (campi, c) => [...new Set([...(campi[c]?.voci_suggerite ?? []), ...(campi[c]?.voci_usate ?? [])])];
function datalist(campi, c) {
  const id = `voci-${c}`;
  if (!document.getElementById(id)) document.body.append(el('datalist', { id }, elencoVoci(campi, c).map((v) => el('option', { value: v }))));
  return id;
}

/** Campo con le sue voci a "chip": Invio o virgola aggiungono, × toglie. */
function campoTag(campi, blocco, c, onCambio) {
  const chips = el('div', { class: 'chips' });
  const input = el('input', { type: 'text', list: datalist(campi, c), 'aria-label': campi[c]?.etichetta ?? c });
  const disegna = () => {
    chips.replaceChildren(...(blocco[c] ?? []).map((v) => el('span', { class: 'chip t-testo' }, v,
      el('button', { type: 'button', 'aria-label': `${t('tassonomie.rimuovi')} ${v}`, onclick: () => {
        blocco[c] = blocco[c].filter((x) => x !== v); if (!blocco[c].length) delete blocco[c]; disegna(); onCambio();
      } }, '×'))), input);
  };
  const aggiungi = () => {
    const v = input.value.toLowerCase().replace(/\s+/g, ' ').trim().replace(/,$/, '');
    input.value = '';
    if (!v) return;
    blocco[c] = [...new Set([...(blocco[c] ?? []), v])];
    disegna(); input.focus(); onCambio();
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); aggiungi(); } });
  input.addEventListener('change', () => { if (elencoVoci(campi, c).includes(input.value)) aggiungi(); });
  disegna();
  return el('div', { class: 'tag-campo' }, el('span', { class: 't-didascalia' }, campi[c]?.etichetta ?? c), chips);
}

/**
 * Blocco di campi per un livello ('oggetto' o 'immagine'), con "nuovo campo".
 * Modifica `blocco` sul posto e chiama `onCambio()` a ogni modifica.
 */
export function bloccoTag(campi, blocco, livello, onCambio = () => {}) {
  const contenitore = el('div', { class: 'cursori' });
  const disegna = () => {
    const nomi = Object.keys(campi).filter((c) => campi[c].livelli?.includes(livello));
    for (const c of Object.keys(blocco)) if (!nomi.includes(c)) nomi.push(c);
    contenitore.replaceChildren(...nomi.map((c) => campoTag(campi, blocco, c, onCambio)));
  };
  const nuovo = el('input', { type: 'text', placeholder: t('registra.nuovo_campo'), 'aria-label': t('registra.nuovo_campo') });
  const aggiungi = () => {
    const c = nuovo.value.toLowerCase().trim().replace(/[^a-z0-9àèéìòù]+/g, '_').replace(/^_+|_+$/g, '');
    nuovo.value = '';
    if (!c) return;
    campi[c] ??= { etichetta: c[0].toUpperCase() + c.slice(1).replace(/_/g, ' '), livelli: [] };
    campi[c].livelli ??= [];
    if (!campi[c].livelli.includes(livello)) campi[c].livelli.push(livello);
    disegna();
  };
  nuovo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); aggiungi(); } });
  disegna();
  return el('div', { class: 'cursori' }, contenitore, el('div', { class: 'nuovo-campo' }, nuovo, el('button', { type: 'button', onclick: aggiungi }, t('registra.aggiungi_campo'))));
}
