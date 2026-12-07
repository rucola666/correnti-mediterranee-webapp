// Cartelle candidato in archivio/in-arrivo/ (cap. 2 §1 e §4).
// Regola minima: una cartella con almeno un'immagine è un candidato valido.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { percorsiArchivio } from './archivio.js';
import { dentro, errore, leggiJson, scriviAtomico } from './fs-sicuro.js';
import { candidato as schemaCandidato } from '../shared/schema/schema.js';
import { slug } from '../shared/schema/codice.js';

export const ESTENSIONI_IMMAGINE = /\.(jpe?g|png|tiff?|webp)$/i;
const NASCOSTO = /^[._]/;
const SOTTOCARTELLE_AMMESSE = ['allegati', 'fonte'];
// una cartella già registrata altrove (da unire o importare, cap. 6) porta anche queste
const CARTELLE_OGGETTO = ['originali', 'lavoro', 'tassonomie', 'web'];

/** Titolo proposto dal nome della cartella o del file: "iccd_0900342189_incontro-per-le-scale" → "Incontro per le scale". */
export function titoloDaNome(nome) {
  let s = nome.replace(/\.[a-z0-9]{2,4}$/i, '');
  const parti = s.split('_').filter(Boolean);
  if (parti.length > 1) s = parti[parti.length - 1];
  s = s.replace(/[-_.]+/g, ' ').replace(/\b\d{3,}\b/g, ' ').replace(/\s+/g, ' ').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

/** Crea una cartella candidato vuota in in-arrivo/ e ne restituisce l'id (= nome della cartella). */
export async function creaCandidato(radice, nome) {
  const base = slug(nome || 'candidato', 50);
  const id = `${base}-${crypto.randomBytes(3).toString('hex')}`;
  await fs.mkdir(path.join(percorsiArchivio(radice).inArrivo, id), { recursive: true });
  return id;
}

/** Scrive un file ricevuto dal browser dentro un candidato (radice, allegati/ o fonte/). */
export async function scriviFileCandidato(radice, id, relativo, dati) {
  const dir = cartellaCandidato(radice, id);
  const parti = String(relativo).split(/[/\\]+/).filter(Boolean);
  if (!parti.length || parti.some((p) => NASCOSTO.test(p) || p === '..')) throw errore(400, 'Nome di file non valido');
  if (parti.length > 1 && ![...SOTTOCARTELLE_AMMESSE, ...CARTELLE_OGGETTO].includes(parti[0])) throw errore(400, 'Sono ammesse solo le sottocartelle allegati/, fonte/ e quelle di un oggetto registrato');
  await scriviAtomico(dentro(dir, parti.join('/')), dati);
}

export function cartellaCandidato(radice, id) {
  if (!/^[a-z0-9][a-z0-9._-]*(\/[a-z0-9A-Z][\w.-]*)?$/i.test(id ?? '')) throw errore(400, 'Candidato non valido');
  return dentro(percorsiArchivio(radice).inArrivo, id);
}

/**
 * Riconosce cosa c'è in una cartella (cap. 2 §4) e propone i campi obbligatori.
 * Restituisce null se la cartella non contiene immagini né sottocartelle con immagini.
 */
export async function analizzaCandidato(radice, id) {
  const dir = cartellaCandidato(radice, id);
  const voci = await fs.readdir(dir, { withFileTypes: true }).catch(() => null);
  if (!voci) return null;
  const nomi = voci.filter((v) => v.isFile() && !NASCOSTO.test(v.name)).map((v) => v.name);

  if (nomi.includes('oggetto.json')) {
    const o = await leggiJson(path.join(dir, 'oggetto.json'), null).catch(() => null);
    if (!o?.uid) return { id, tipo_cartella: 'registrata', immagini: [], avvisi: ['oggetto.json non si legge'], proposta: {} };
    const principale = o.immagini?.find((i) => i.ruolo === 'principale') ?? o.immagini?.[0];
    return {
      id, tipo_cartella: 'registrata', immagini: [], principale: null, avvisi: [],
      oggetto: { uid: o.uid, codice: o.codice, titolo: o.titolo, revisione: o.revisione, modificato_il: o.modificato_il, modificato_da: o.modificato_da, immagini: o.immagini?.length ?? 0 },
      copertina: o.copertina ? `web/${o.copertina.immagine}/${o.copertina.quadrante}.webp` : principale ? `web/${principale.id}/silhouette-piena.webp` : null,
      proposta: { titolo: o.titolo, provenienza: o.codice?.split('-')[2] ?? '' },
    };
  }

  let scheda = null, avvisi = [];
  if (nomi.includes('candidato.json')) {
    try {
      const dati = await leggiJson(path.join(dir, 'candidato.json'));
      const r = schemaCandidato.safeParse(dati);
      if (r.success) scheda = dati;
      else avvisi.push('candidato.json non è valido: uso solo le immagini');
    } catch { avvisi.push('candidato.json non si legge: uso solo le immagini'); }
  }

  let immagini = nomi.filter((n) => ESTENSIONI_IMMAGINE.test(n)).sort((a, b) => a.localeCompare(b, 'it', { numeric: true }));
  if (scheda?.immagini?.length) {
    const ordine = scheda.immagini.map((i) => i.file).filter((f) => immagini.includes(f));
    immagini = [...ordine, ...immagini.filter((f) => !ordine.includes(f))];
  }
  const principale = scheda?.immagini?.find((i) => i.ruolo === 'principale')?.file ?? immagini[0] ?? null;

  if (!immagini.length) {
    // lotto: cartella che contiene altre cartelle (cap. 2 §4)
    const sotto = voci.filter((v) => v.isDirectory() && !NASCOSTO.test(v.name) && ![...SOTTOCARTELLE_AMMESSE, ...CARTELLE_OGGETTO].includes(v.name));
    if (sotto.length && !id.includes('/')) return { id, tipo_cartella: 'lotto', figli: sotto.map((v) => `${id}/${v.name}`) };
    return null;
  }

  const n = scheda?.nativi ?? {};
  const fonte = n.fonte ?? null;
  const tipo = scheda?.tipo_proposto ?? (fonte?.categoria_fonte === 'PhotographicHeritage' ? 'ObjF' : null);
  const titoloFonte = n.descrizione?.titolo?.valore;
  const chiave = fonte?.id && fonte?.sigla ? `${fonte.sigla === 'ICCD' ? 'iccd' : fonte.sigla.toLowerCase()}:${fonte.id}` : null;
  const nomeCartella = id.split('/').pop().replace(/-[0-9a-f]{6}$/, '');

  return {
    id,
    tipo_cartella: scheda ? 'candidato-precompilato' : 'candidato-minimo',
    immagini,
    principale,
    allegati: voci.some((v) => v.isDirectory() && v.name === 'allegati'),
    fonte_grezza: voci.some((v) => v.isDirectory() && v.name === 'fonte'),
    proposta: {
      tipo,
      titolo: titoloFonte || titoloDaNome(nomeCartella) || titoloDaNome(immagini[0]),
      titolo_origine: titoloFonte ? 'catalogo' : 'file',
      provenienza: fonte?.sigla ?? 'CP',
      chiavi_fonte: chiave ? [chiave] : [],
    },
    scheda,
    avvisi,
  };
}

/** Tutti i candidati in in-arrivo/ (i lotti vengono aperti di un livello). */
export async function elencaCandidati(radice) {
  const dir = percorsiArchivio(radice).inArrivo;
  const voci = await fs.readdir(dir, { withFileTypes: true });
  const out = [];
  for (const v of voci) {
    if (!v.isDirectory() || NASCOSTO.test(v.name)) continue;
    const a = await analizzaCandidato(radice, v.name).catch(() => null);
    if (a?.tipo_cartella === 'lotto') {
      for (const f of a.figli) { const b = await analizzaCandidato(radice, f).catch(() => null); if (b) out.push(b); }
    } else if (a) out.push(a);
  }
  return out;
}

/** Dopo la registrazione il candidato si sposta in in-arrivo/_registrati/ (niente si cancella). */
export async function archiviaCandidato(radice, id) {
  const da = cartellaCandidato(radice, id);
  const a = path.join(percorsiArchivio(radice).inArrivo, '_registrati', id.replace('/', '__'));
  await fs.mkdir(path.dirname(a), { recursive: true });
  await fs.rename(da, a).catch(async () => { await fs.cp(da, a, { recursive: true }); await fs.rm(da, { recursive: true }); });
}
