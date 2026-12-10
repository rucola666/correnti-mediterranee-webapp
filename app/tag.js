// Editor dei tag (catalogazione): voci a "chip" per ogni campo, con suggerimenti e "nuovo campo".
// Usato da Registra (passo c) e dalla scheda dell'oggetto in Archivio.
import { t, el, api, conferma } from '/comune.js';

const elencoVoci = (campi, c) => [...new Set([...(campi[c]?.voci_suggerite ?? []), ...(campi[c]?.voci_usate ?? [])])];
function datalist(campi, c) {
  const id = `voci-${c}`;
  if (!document.getElementById(id)) document.body.append(el('datalist', { id }, elencoVoci(campi, c).map((v) => el('option', { value: v }))));
  return id;
}

/**
 * Cancella un campo da tutto il catalogo, dopo un avviso che va approvato (dice quanti oggetti lo
 * usano). Risolve true se il campo è stato cancellato.
 */
export async function cancellaCampoGlobale(campi, c) {
  const nome = campi[c]?.etichetta ?? c;
  let n = null;
  try { n = (await api('GET', `/campi/${encodeURIComponent(c)}/uso`)).oggetti; } catch { /* il numero è solo un'informazione */ }
  const ok = await conferma({
    titolo: t('tag.cancella_titolo').replace('{campo}', nome),
    testo: `${t('tag.cancella_testo')}${n == null ? '' : ` ${n === 0 ? t('tag.cancella_uso_0') : n === 1 ? t('tag.cancella_uso_1') : t('tag.cancella_uso').replace('{n}', n)}`}`,
    si: t('tag.cancella_si'),
  });
  if (!ok) return false;
  await api('DELETE', `/campi/${encodeURIComponent(c)}`);
  delete campi[c];
  return true;
}

/** Campo con le sue voci a "chip": Invio o virgola aggiungono, × toglie. */
function campoTag(campi, blocco, c, onCambio, cancella) {
  const chips = el('div', { class: 'chips' });
  const input = el('input', { type: 'text', list: datalist(campi, c), 'aria-label': campi[c]?.etichetta ?? c, placeholder: t('tag.scrivi') });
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
  const nome = campi[c]?.etichetta ?? c;
  // un campo appena creato qui si toglie e basta; uno che esiste già nel catalogo si cancella da tutto l'archivio
  const nuovo = !!campi[c]?.solo_qui;
  const titolo = `${t(nuovo ? 'tag.togli_campo' : 'tag.cancella_campo')}: ${nome}`;
  const etichetta = cancella
    ? el('span', { class: 'etichetta-campo' }, el('span', { class: 't-etichetta' }, nome),
      el('button', { type: 'button', class: 'piccolo cancella-campo', title: titolo, 'aria-label': titolo, onclick: () => cancella(c) }, '×'))
    : el('span', { class: 'etichetta-campo' }, el('span', { class: 't-etichetta' }, nome));
  return el('div', { class: 'tag-campo' }, etichetta, chips);
}

/**
 * Blocco di campi per un livello ('oggetto' o 'immagine'), con "nuovo campo".
 * Modifica `blocco` sul posto e chiama `onCambio()` a ogni modifica. Ogni campo ha una ×: un campo
 * appena creato qui si toglie subito; uno che esiste già nel catalogo passa a `cancella(campo)`
 * (cancellazione da tutto l'archivio, con avviso), se è data, altrimenti non ha la ×.
 */
const BASE = ['soggetti', 'tema', 'evoca'];

export function bloccoTag(campi, blocco, livello, onCambio = () => {}, cancella = null) {
  const contenitore = el('div', { class: 'campi-tag' });
  const togliNuovo = (c) => {
    delete blocco[c];
    const d = campi[c];
    if (d) { d.livelli = (d.livelli ?? []).filter((l) => l !== livello); if (!d.livelli.length) delete campi[c]; }
    disegna(); onCambio();
  };
  const disegna = () => {
    const nomi = Object.keys(campi).filter((c) => campi[c].livelli?.includes(livello));
    for (const c of Object.keys(blocco)) if (!nomi.includes(c)) nomi.push(c);
    // prima i campi di base, nel loro ordine (Soggetti, Tema, Evoca), poi gli altri
    const posto = (c) => { const i = BASE.indexOf(c); return i < 0 ? BASE.length : i; };
    nomi.sort((a, b) => posto(a) - posto(b));
    // la scelta si fa al clic: un campo "solo qui" diventa del catalogo appena viene salvato.
    // I campi di base (iniziale: true) non hanno la ×.
    const togli = (c) => (campi[c]?.solo_qui ? togliNuovo(c) : cancella?.(c));
    contenitore.replaceChildren(...nomi.map((c) => campoTag(campi, blocco, c, onCambio,
      campi[c]?.solo_qui || (cancella && !campi[c]?.iniziale) ? togli : null)));
  };
  const nuovo = el('input', { type: 'text', placeholder: t('registra.nuovo_campo'), 'aria-label': t('registra.nuovo_campo') });
  const aggiungi = () => {
    const c = nuovo.value.toLowerCase().trim().replace(/[^a-z0-9àèéìòù]+/g, '_').replace(/^_+|_+$/g, '');
    nuovo.value = '';
    if (!c) return;
    // un campo appena creato qui non è ancora nel catalogo: la sua × lo toglie e basta
    campi[c] ??= { etichetta: c[0].toUpperCase() + c.slice(1).replace(/_/g, ' '), livelli: [], solo_qui: true };
    campi[c].livelli ??= [];
    if (!campi[c].livelli.includes(livello)) campi[c].livelli.push(livello);
    disegna();
  };
  nuovo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); aggiungi(); } });
  disegna();
  return el('div', { class: 'blocco-tag' }, contenitore, el('div', { class: 'nuovo-campo' }, nuovo, el('button', { type: 'button', onclick: aggiungi }, `+ ${t('registra.aggiungi_campo')}`)));
}
