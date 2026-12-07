#!/usr/bin/env node
// Sito statico da un archivio (cap. 7 §3).
//
//   npm run sito                                  archivio/ della repo → archivio/sito/
//   npm run sito -- archivio-collettivo           un altro archivio (es. dopo npm run unisci)
//   npm run sito -- archivio-collettivo --dest sito --conferma-termini
//
// Gli oggetti senza i requisiti di pubblicazione sono esclusi ed elencati. Le fonti con termini propri
// (avviso_termini) si pubblicano solo con --conferma-termini.

import path from 'node:path';
import { RADICE_REPO, preparaArchivio } from '../server/archivio.js';
import { costruisciSito } from '../server/sito.js';

const arg = process.argv.slice(2);
const opzione = (n) => { const i = arg.indexOf(n); if (i < 0) return null; const v = arg[i + 1]; arg.splice(i, 2); return v; };
const dest = opzione('--dest');
const termini = arg.includes('--conferma-termini');
const radice = path.resolve(arg.filter((a) => !a.startsWith('--'))[0] ?? path.join(RADICE_REPO, 'archivio'));

await preparaArchivio(radice);
const r = await costruisciSito(radice, { ...(dest ? { dest: path.resolve(dest) } : {}), confermaTermini: termini ? true : [] });
console.log(`Sito: ${r.dest}`);
console.log(`Pubblicati: ${r.pubblicati.length}`);
if (r.esclusi.length) {
  console.log(`Esclusi: ${r.esclusi.length}`);
  for (const o of r.esclusi) console.log(`  - ${o.codice} ${o.titolo}: ${o.motivi.join(', ')}`);
}
console.log('Per provarlo: avvia la webapp su questo archivio (CM_ARCHIVIO=<archivio> npm start) e apri /sito-anteprima/, oppure pubblica la cartella su GitHub Pages.');
