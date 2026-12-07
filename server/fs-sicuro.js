// Scritture atomiche e percorsi confinati in archivio/ (requisiti A4 e C1).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** Scrive un file in modo atomico: file temporaneo nella stessa cartella + rinomina. */
export async function scriviAtomico(file, dati) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const h = await fs.open(tmp, 'w');
  try {
    await h.writeFile(dati);
    await h.sync();
  } finally {
    await h.close();
  }
  await fs.rename(tmp, file);
}

/** JSON indentato (leggibile da una persona, requisito "Trasparenza"). */
export const scriviJson = (file, oggetto) => scriviAtomico(file, JSON.stringify(oggetto, null, 2) + '\n');

export async function leggiJson(file, seManca = undefined) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT' && seManca !== undefined) return seManca;
    throw e;
  }
}

/**
 * Risolve un percorso relativo dentro `radice`, rifiutando qualsiasi uscita
 * (.., percorsi assoluti, byte nulli). Lancia un errore con status 400.
 */
export function dentro(radice, relativo) {
  const r = path.resolve(radice);
  if (typeof relativo !== 'string' || relativo.includes('\0')) throw errore(400, 'Percorso non valido');
  const p = path.resolve(r, relativo.replace(/^[/\\]+/, ''));
  if (p !== r && !p.startsWith(r + path.sep)) throw errore(400, 'Percorso fuori dall\'archivio');
  return p;
}

export function errore(status, messaggio) {
  const e = new Error(messaggio);
  e.status = status;
  return e;
}
