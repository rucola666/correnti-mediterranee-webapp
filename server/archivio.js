// Inizializzazione e impostazioni dell'archivio dell'utente (archivio/).
import { promises as fs, readFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { leggiJson, scriviJson, errore } from './fs-sicuro.js';
import { impostazioni as schemaImpostazioni, campi as schemaCampi, SIGLA_RE } from '../shared/schema/schema.js';
import { migraLuoghi } from './luoghi.js';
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
  if (await migraCampiBase(p, attuali)) cambiato = true;
  if (await migraLuoghi(p, attuali)) cambiato = true;
  for (const [k, v] of Object.entries(iniziali.campi)) {
    // un campo iniziale cancellato dai partecipanti non si rimette
    if (!attuali.campi[k] && !attuali.cancellati?.includes(k)) { attuali.campi[k] = v; cambiato = true; }
  }
  schemaCampi.parse(attuali);
  if (cambiato) await scriviJson(p.campi, attuali);
  return p;
}

/**
 * Campi di base di dicembre 2026 (scelta di Rocco): Soggetti, Tema, Evoca.
 * - "soggetto" diventa "soggetti" anche nei tag di ogni oggetto e immagine (voci unite);
 * - "inquadratura" non è più di base: se qualcuno l'ha usata resta come campo normale, altrimenti sparisce.
 * Si fa una volta sola per archivio (segno in campi.migrazioni).
 */
const MIGRAZIONE_CAMPI = 'campi-base-2026-12';
export async function migraCampiBase(p, campi) {
  if (campi.migrazioni?.includes(MIGRAZIONE_CAMPI)) return false;
  const oggetti = [];
  for (const nome of await fs.readdir(p.registrati).catch(() => [])) {
    const f = path.join(p.registrati, nome, 'aggiunti.json');
    const a = await leggiJson(f, null).catch(() => null);
    if (a) oggetti.push({ f, a });
  }
  const blocchi = (a) => [a.oggetto, ...Object.values(a.immagini ?? {})].filter(Boolean);
  const unisci = (x, y) => [...new Set([...(x ?? []), ...(y ?? [])])];

  if (campi.campi.soggetto?.iniziale) {
    const vecchio = campi.campi.soggetto;
    delete campi.campi.soggetto;
    const nuovo = campi.campi.soggetti ?? { etichetta: 'Soggetti', livelli: [], iniziale: true };
    nuovo.livelli = unisci(nuovo.livelli, vecchio.livelli);
    nuovo.iniziale = true;
    if (vecchio.voci_usate || nuovo.voci_usate) nuovo.voci_usate = unisci(nuovo.voci_usate, vecchio.voci_usate).sort((a, b) => a.localeCompare(b, 'it'));
    campi.campi.soggetti = nuovo;
    for (const { f, a } of oggetti) {
      let tocca = false;
      for (const b of blocchi(a)) if (b.soggetto) { b.soggetti = unisci(b.soggetti, b.soggetto); delete b.soggetto; tocca = true; }
      for (const r of a.rimossi ?? []) if (r.campo === 'soggetto') { r.campo = 'soggetti'; tocca = true; }
      if (tocca) await scriviJson(f, a);
    }
  }
  if (campi.campi.inquadratura?.iniziale) {
    const usata = oggetti.some(({ a }) => blocchi(a).some((b) => b.inquadratura?.length));
    if (usata) delete campi.campi.inquadratura.iniziale;
    else delete campi.campi.inquadratura;
  }
  campi.migrazioni = [...(campi.migrazioni ?? []), MIGRAZIONE_CAMPI];
  return true;
}

async function esiste(f) {
  try { await fs.access(f); return true; } catch { return false; }
}

/**
 * Il computer su cui gira l'app (utente + cartella home, in impronta). Il nome dell'archivista vale
 * solo sul computer dove è stato inserito: se la cartella viene copiata a un'altra persona, al primo
 * avvio l'app chiede di nuovo il nome, così nessuno registra oggetti con il nome di un altro.
 */
export function idComputer() {
  let utente = '';
  try { utente = os.userInfo().username; } catch { /* alcuni sistemi non lo danno */ }
  return createHash('sha256').update(`${utente}\n${os.homedir()}`).digest('hex').slice(0, 16);
}

export async function leggiImpostazioni(radice) {
  const imp = schemaImpostazioni.parse(await leggiJson(percorsiArchivio(radice).impostazioni, IMPOSTAZIONI_VUOTE));
  // nome inserito su un altro computer (o prima di questo controllo): va chiesto di nuovo
  if (imp.archivista && imp.computer !== idComputer()) return { ...imp, archivista: null, sigla: null, archivista_precedente: imp.archivista };
  return imp;
}

/** Aggiorna nome e sigla dell'archivista. Il contatore non si tocca mai da qui. */
export async function aggiornaImpostazioni(radice, { archivista, sigla }) {
  const nome = (archivista ?? '').trim().replace(/\s+/g, ' ');
  if (nome.length < 2) throw errore(400, 'Il nome deve avere almeno 2 caratteri');
  const s = (sigla ?? siglaArchivista(nome) ?? '').toUpperCase();
  if (!SIGLA_RE.test(s)) throw errore(400, 'La sigla deve essere di due lettere');
  const { archivista_precedente, ...imp } = await leggiImpostazioni(radice);
  const nuove = { ...imp, archivista: nome, sigla: s, computer: idComputer() };
  schemaImpostazioni.parse(nuove);
  await scriviJson(percorsiArchivio(radice).impostazioni, nuove);
  return nuove;
}
