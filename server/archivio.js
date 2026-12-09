// Inizializzazione e impostazioni dell'archivio dell'utente (archivio/).
import { promises as fs, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leggiJson, scriviJson, errore } from './fs-sicuro.js';
import { impostazioni as schemaImpostazioni, campi as schemaCampi, SIGLA_RE } from '../shared/schema/schema.js';
import { siglaArchivista } from '../shared/schema/codice.js';

export const RADICE_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const APP_ID = `correnti-archivio@${JSON.parse(readFileSync(path.join(RADICE_REPO, 'package.json'), 'utf8')).version}`;

export function percorsiArchivio(radice) {
  return {
    radice,
    inArrivo: path.join(radice, 'in-arrivo'),
    registrati: path.join(radice, 'registrati'),
    impostazioni: path.join(radice, 'impostazioni.json'),
    campi: path.join(radice, 'campi.json'),
  };
}

const IMPOSTAZIONI_VUOTE = { formato: 'cm-impostazioni/1', archivista: null, sigla: null, contatore: 0 };

/**
 * Crea le cartelle e i file di base se mancano. Aggiunge a campi.json i campi
 * iniziali nuovi della repo senza toccare quelli creati dai partecipanti (cap. 4).
 */
export async function preparaArchivio(radice) {
  const p = percorsiArchivio(radice);
  await fs.mkdir(p.inArrivo, { recursive: true });
  await fs.mkdir(p.registrati, { recursive: true });

  const imp = await leggiJson(p.impostazioni, null);
  if (!imp) await scriviJson(p.impostazioni, IMPOSTAZIONI_VUOTE);

  const iniziali = await leggiJson(path.join(RADICE_REPO, 'shared/schema/campi-iniziali.json'));
  const attuali = await leggiJson(p.campi, { formato: 'cm-campi/1', campi: {} });
  let cambiato = !(await esiste(p.campi));
  for (const [k, v] of Object.entries(iniziali.campi)) {
    // un campo iniziale cancellato dai partecipanti non si rimette
    if (!attuali.campi[k] && !attuali.cancellati?.includes(k)) { attuali.campi[k] = v; cambiato = true; }
  }
  schemaCampi.parse(attuali);
  if (cambiato) await scriviJson(p.campi, attuali);
  return p;
}

async function esiste(f) {
  try { await fs.access(f); return true; } catch { return false; }
}

export async function leggiImpostazioni(radice) {
  return schemaImpostazioni.parse(await leggiJson(percorsiArchivio(radice).impostazioni, IMPOSTAZIONI_VUOTE));
}

/** Aggiorna nome e sigla dell'archivista. Il contatore non si tocca mai da qui. */
export async function aggiornaImpostazioni(radice, { archivista, sigla }) {
  const nome = (archivista ?? '').trim().replace(/\s+/g, ' ');
  if (nome.length < 2) throw errore(400, 'Il nome deve avere almeno 2 caratteri');
  const s = (sigla ?? siglaArchivista(nome) ?? '').toUpperCase();
  if (!SIGLA_RE.test(s)) throw errore(400, 'La sigla deve essere di due lettere');
  const imp = await leggiImpostazioni(radice);
  const nuove = { ...imp, archivista: nome, sigla: s };
  schemaImpostazioni.parse(nuove);
  await scriviJson(percorsiArchivio(radice).impostazioni, nuove);
  return nuove;
}
