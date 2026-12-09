// Indice compatto dell'archivio per le viste (cap. 7 §1, C1) e viste salvate in archivio/viste/.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { percorsiArchivio } from './archivio.js';
import { leggiJson, scriviJson, dentro, errore } from './fs-sicuro.js';
import { vista as schemaVista, QUADRANTI, mancantiPerPubblicare } from '../shared/schema/schema.js';
import { slug } from '../shared/schema/codice.js';

const val = (x) => (x && typeof x === 'object' && 'valore' in x ? x.valore : x) ?? null;
const pulito = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && !v.length)));

/** I nativi ridotti a valori semplici: sono quelli su cui si filtra "secondo il catalogo". */
function nativiCompatti(n) {
  const d = n.descrizione ?? {};
  const dz = d.datazione ?? null;
  return pulito({
    fonte: n.fonte ? pulito({ tipo: n.fonte.tipo, sigla: n.fonte.sigla, nome: n.fonte.nome, id: n.fonte.id, url: n.fonte.url, attribuzione: n.fonte.attribuzione, diritti_immagini: n.fonte.diritti_immagini }) : null,
    titolo: val(d.titolo),
    tipologia: val(d.tipologia),
    descrizione: val(d.descrizione),
    autori: (d.autori ?? []).map((a) => a.nome).filter(Boolean),
    datazione: dz ? pulito({ valore: dz.valore, da: dz.da, a: dz.a }) : null,
    periodo: val(d.periodo),
    cultura: val(d.cultura),
    luogo_rinvenimento: val(d.luogo_rinvenimento),
    luogo_conservazione: val(d.luogo_conservazione),
    luogo: val(d.luogo),
    soggetti_fonte: d.soggetti_fonte ?? [],
    materiali: n.artefatto?.materiali ?? [],
    tecniche: n.artefatto?.tecniche ?? [],
    categoria: n.artefatto?.categoria,
    fotografo: n.foto?.fotografo,
    supporto: n.foto?.supporto,
    tecnica_foto: n.foto?.tecnica,
    luogo_ripresa: n.foto?.luogo_ripresa,
  });
}

async function esiste(f) { try { await fs.access(f); return true; } catch { return false; } }

/** Una voce dell'indice per ogni oggetto in registrati/ (anche quelli in registrazione). */
export const indiceArchivio = (radice) => indiceCartelle(percorsiArchivio(radice).registrati);

/** Indice di una cartella che contiene cartelle di oggetti (registrati/ o sito/oggetti/). */
export async function indiceCartelle(dir) {
  const out = [];
  for (const nome of (await fs.readdir(dir)).sort()) {
    if (nome.startsWith('.')) continue;
    const cartella = path.join(dir, nome);
    const [o, n, a] = await Promise.all(['oggetto', 'nativi', 'aggiunti'].map((f) => leggiJson(path.join(cartella, `${f}.json`), null).catch(() => null)));
    if (!o?.uid) continue;
    const immagini = [];
    for (const i of o.immagini ?? []) {
      const ni = n?.immagini?.find((x) => x.id === i.id) ?? {};
      immagini.push(pulito({
        id: i.id, ruolo: i.ruolo, derivata_da: i.derivata_da,
        // proporzioni dell'immagine che si vede (quella finale, o il ritaglio), per impaginare le colonne
        larghezza: i.uscita?.larghezza ?? i.inquadratura?.w ?? ni.larghezza, altezza: i.uscita?.altezza ?? i.inquadratura?.h ?? ni.altezza, qualita: ni.qualita,
        tassonomie: await esiste(path.join(cartella, 'web', i.id, `${QUADRANTI[0]}.webp`)),
        aggiunti: a?.immagini?.[i.id],
      }));
    }
    out.push(pulito({
      uid: o.uid, codice: o.codice, titolo: o.titolo, tipo: o.tipo_confermato ? o.tipo : null, stato: o.stato, passo: o.passo,
      cartella: nome, revisione: o.revisione, modificato_il: o.modificato_il, copertina: o.copertina,
      nativi: n ? nativiCompatti(n) : {}, aggiunti: a?.oggetto ?? {}, immagini,
      pubblicabile: o.stato === 'registrato' && immagini.every((i) => i.tassonomie) && !mancantiPerPubblicare({ ...o, tipo: o.tipo_confermato ? o.tipo : null }, n).length,
    }));
  }
  return out;
}

// ---------------------------------------------------------------- viste salvate

const cartellaViste = (radice) => path.join(radice, 'viste');

export async function elencaViste(radice) {
  const dir = cartellaViste(radice);
  const nomi = await fs.readdir(dir).catch(() => []);
  const out = [];
  for (const f of nomi.sort()) {
    if (!f.endsWith('.json') || f.startsWith('.')) continue;
    const v = await leggiJson(path.join(dir, f), null).catch(() => null);
    if (v && schemaVista.safeParse(v).success) out.push({ nome: f.replace(/\.json$/, ''), vista: v });
  }
  return out;
}

/** Salva una vista; il nome del file viene dal titolo. Con lo stesso titolo si sovrascrive. */
export async function salvaVista(radice, vista) {
  const v = schemaVista.parse({ ...vista, formato: 'cm-vista/1' });
  if (!v.titolo?.trim()) throw errore(400, 'Dai un titolo alla vista');
  const nome = slug(v.titolo).slice(0, 60) || 'vista';
  await fs.mkdir(cartellaViste(radice), { recursive: true });
  await scriviJson(dentro(cartellaViste(radice), `${nome}.json`), v);
  return { nome, vista: v };
}

/** Una vista eliminata finisce in viste/_eliminate/: niente si perde davvero. */
export async function eliminaVista(radice, nome) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(nome)) throw errore(400, 'Vista non valida');
  const da = dentro(cartellaViste(radice), `${nome}.json`);
  const cestino = path.join(cartellaViste(radice), '_eliminate');
  await fs.mkdir(cestino, { recursive: true });
  await fs.rename(da, path.join(cestino, `${nome}-${Date.now()}.json`)).catch(() => { throw errore(404, 'Vista non trovata'); });
  return { ok: true };
}
