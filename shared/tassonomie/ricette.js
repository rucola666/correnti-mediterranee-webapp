// Costruzione e controllo delle ricette (cap. 5 §4, formato cm-ricette/1).
// Puro JS: i dati di motori.json e preset.json vengono passati dall'esterno
// (il browser li carica con fetch, Node con fs), così il modulo gira ovunque.

import { VERSIONE_MOTORI } from './motori.js';

// In ordine di presentazione. Il "contorno silhouette" non è più un quadrante a sé: è un motore del tratto.
export const QUADRANTI = ['mezzitoni', 'tratto', 'silhouette-piena'];
export const QUADRANTI_DISMESSI = ['silhouette-contorno'];

/** Un quadrante che si può mostrare: i dismessi passano al loro erede. */
export const quadranteValido = (q) => (QUADRANTI.includes(q) ? q : q === 'silhouette-contorno' ? 'tratto' : 'silhouette-piena');

/**
 * Ricetta di una versione precedente: il quadrante "silhouette-contorno" diventa una variante
 * del disegno al tratto (motore outline), così non si perde nulla.
 */
export function migraRicetta(ricetta) {
  if (!ricetta?.quadranti) return ricetta;
  const r = structuredClone(ricetta);
  const vecchio = r.quadranti['silhouette-contorno'];
  if (vecchio) {
    delete r.quadranti['silhouette-contorno'];
    const tr = r.quadranti.tratto;
    if (tr) {
      const variante = { motore: vecchio.motore, parametri: { ...vecchio.parametri } };
      if (!stessaRicettaQuadrante(tr, variante) && !(tr.alternative ?? []).some((a) => stessaRicettaQuadrante(a, variante))) tr.alternative = [...(tr.alternative ?? []), variante];
    }
  }
  for (const q of Object.values(r.quadranti)) for (const a of q.alternative ?? []) a.id ??= prossimoIdVariante(q);
  return r;
}

/**
 * Ogni variante salvata ha un nome stabile (v1, v2…): i suoi file sono `<quadrante>--<id>.png`
 * (tassonomie/) e `.webp` (web/), così riordinarle non chiede di ricalcolarle.
 */
export function prossimoIdVariante(q) {
  const usati = new Set((q.alternative ?? []).map((a) => a.id).filter(Boolean));
  let n = 1;
  while (usati.has(`v${n}`)) n++;
  return `v${n}`;
}
/** Nome del file di una variante (senza estensione). */
export const fileVariante = (q, id) => `${q}--${id}`;

export const COLORI_PREDEFINITI = { inchiostro: '#0F1215', carta: '#FFFFFF' }; // --nero e --bianco (cap. 11.2)

/** Aggancia al passo contando dal minimo (es. finestre 3, 5, 7… restano dispari). */
const aggancia = (v, { min, max, passo }) => {
  const dec = Math.max(...[passo, min].map((x) => (String(x).split('.')[1] ?? '').length));
  let r = min + Math.round((v - min) / passo) * passo;
  if (r > max + 1e-9) r -= passo;
  return Number(r.toFixed(dec));
};

/** Parametri completi e dentro gli intervalli: i mancanti prendono il valore iniziale. */
export function normalizzaParametri(motori, motore, parametri = {}) {
  const def = motori.motori[motore];
  if (!def) throw new Error(`Motore sconosciuto: ${motore}`);
  const out = {};
  for (const p of def.parametri) {
    let v = Number(parametri[p.k]);
    if (!Number.isFinite(v)) v = p.iniziale;
    out[p.k] = aggancia(Math.min(p.max, Math.max(p.min, v)), p);
  }
  return out;
}

/** Un motore è ammesso in un quadrante? (solo i 7 del brief, ciascuno nel suo quadrante) */
export const motoreAmmesso = (motori, quadrante, motore) => motori.quadranti[quadrante]?.motori.includes(motore) ?? false;

/** Ricetta completa a partire da un preset. */
export function ricettaDaPreset(motori, preset, chiavePreset, extra = {}) {
  const pr = preset.preset[chiavePreset ?? preset.predefinito];
  if (!pr) throw new Error(`Preset sconosciuto: ${chiavePreset}`);
  const quadranti = {};
  for (const q of QUADRANTI) {
    const { motore, parametri } = pr.quadranti[q];
    quadranti[q] = { motore, parametri: normalizzaParametri(motori, motore, parametri), inverti: false, file: motori.quadranti[q].file };
  }
  return {
    formato: 'cm-ricette/1',
    immagine: extra.immagine ?? 'img01',
    sorgente_sha256: extra.sorgente_sha256 ?? null,
    master: extra.master ?? undefined,
    sfondo: { attivo: false, metodo: 'riempimento-bordi', ...valoriSfondo(motori), trasparente: true, correzioni: [] },
    globali: { canale: motori.globali.canale.iniziale, pre_sfocatura: motori.globali.pre_sfocatura.iniziale, ...COLORI_PREDEFINITI },
    quadranti,
    preset: chiavePreset ?? preset.predefinito,
    versione_motori: VERSIONE_MOTORI,
  };
}

export const valoriSfondo = (motori) => Object.fromEntries(motori.sfondo.parametri.map((p) => [p.k, p.iniziale]));

/** Applica un preset a una ricetta esistente: cambia solo motori e parametri, non sfondo né globali. */
export function applicaPreset(motori, preset, ricetta, chiavePreset) {
  const nuova = ricettaDaPreset(motori, preset, chiavePreset);
  const r = structuredClone(ricetta);
  for (const q of QUADRANTI) {
    r.quadranti[q] = { ...nuova.quadranti[q], inverti: r.quadranti[q]?.inverti ?? false, alternative: r.quadranti[q]?.alternative };
    if (!r.quadranti[q].alternative?.length) delete r.quadranti[q].alternative;
  }
  r.preset = chiavePreset;
  return r;
}

/** Due ricette di quadrante sono la stessa? (serve all'unione, cap. 6 §3) */
export const stessaRicettaQuadrante = (a, b) =>
  a?.motore === b?.motore && !!a?.inverti === !!b?.inverti &&
  JSON.stringify(Object.entries(a?.parametri ?? {}).sort()) === JSON.stringify(Object.entries(b?.parametri ?? {}).sort());
