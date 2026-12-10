// Export del sito statico (cap. 7 §3, tappa 7): viste in sola lettura, solo tassonomie in risoluzione web.
//
// Per ogni oggetto registrato e pubblicabile copia oggetto.json, nativi.json filtrato, aggiunti.json e web/.
// Esclude originali, master, allegati, dati grezzi della fonte, registro e percorsi locali; il GPS resta
// solo dove l'utente lo ha aggiunto ai metadati (D6). Gli oggetti che non soddisfano i requisiti (D3)
// vengono esclusi ed elencati nel rapporto, mai pubblicati in silenzio.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { RADICE_REPO, percorsiArchivio } from './archivio.js';
import { leggiJson, scriviJson, errore } from './fs-sicuro.js';
import { indiceCartelle, elencaViste } from './indice.js';
import { mancantiPerPubblicare, QUADRANTI } from '../shared/schema/schema.js';
import { Zip, ZipDeflate, ZipPassThrough } from 'fflate';

const MARCA = '.cm-sito';

/** File dell'app copiati nel sito: [origine nella repo, destinazione nel sito]. */
const ASSETS = [
  ['app/sito-statico/index.html', 'index.html'],
  ['app/sito-statico/comune.js', 'assets/comune.js'],
  ['app/sito-statico/fonte.js', 'assets/archivio/fonte.js'],
  ['app/archivio/archivio.js', 'assets/archivio/archivio.js'],
  ['app/archivio/archivio.css', 'assets/archivio/archivio.css'],
  ['app/base.css', 'assets/base.css'],
  ['app/testi/it.json', 'assets/testi/it.json'],
  ['shared/viste/viste.js', 'assets/shared/viste/viste.js'],
  ['shared/tassonomie/ricette.js', 'assets/shared/tassonomie/ricette.js'],
  ['shared/tassonomie/motori.js', 'assets/shared/tassonomie/motori.js'],
  ['shared/tassonomie/motori.json', 'assets/shared/tassonomie/motori.json'],
  ['shared/stile/stile.css', 'assets/shared/stile/stile.css'],
];

async function esiste(f) { try { await fs.access(f); return true; } catch { return false; } }
const sommario = (o, cartella) => ({ uid: o.uid, codice: o.codice, titolo: o.titolo, cartella });

/** Chi è pronto, chi è escluso e perché, chi ha termini della fonte da confermare. Non scrive nulla. */
export async function controlloSito(radice) {
  const dir = percorsiArchivio(radice).registrati;
  const out = { pronti: [], esclusi: [], termini: [] };
  for (const nome of (await fs.readdir(dir)).sort()) {
    if (nome.startsWith('.')) continue;
    const cartella = path.join(dir, nome);
    const [o, n] = await Promise.all(['oggetto', 'nativi'].map((f) => leggiJson(path.join(cartella, `${f}.json`), null).catch(() => null)));
    if (!o?.uid) continue;
    const motivi = [];
    if (o.stato !== 'registrato') motivi.push('in-registrazione');
    motivi.push(...mancantiPerPubblicare({ ...o, tipo: o.tipo_confermato ? o.tipo : null }, n));
    for (const i of o.immagini ?? []) {
      const tutte = await Promise.all(QUADRANTI.map((q) => esiste(path.join(cartella, 'web', i.id, `${q}.webp`))));
      if (!tutte.every(Boolean)) { motivi.push('tassonomie'); break; }
    }
    const s = { ...sommario(o, nome), fonte: n?.fonte?.nome ?? null };
    if (motivi.length) out.esclusi.push({ ...s, motivi: [...new Set(motivi)] });
    else if (n?.fonte?.avviso_termini) out.termini.push(s);
    else out.pronti.push(s);
  }
  return out;
}

/** oggetto.json senza percorsi verso originali e lavoro. */
function oggettoPubblico(o) {
  const p = structuredClone(o);
  p.immagini = (p.immagini ?? []).map(({ file, sha256, ...resto }) => resto);
  return p;
}

/** nativi.json filtrato: niente percorsi locali né dati del file; GPS solo se aggiunto dall'utente (D6). */
function nativiPubblici(n) {
  const p = structuredClone(n);
  for (const k of Object.keys(p)) if (/^raw|grezz/i.test(k)) delete p[k];
  if (p.fonte) for (const k of Object.keys(p.fonte)) if (/^raw|grezz/i.test(k)) delete p.fonte[k];
  p.immagini = (p.immagini ?? []).map(({ file_originale, sha256, peso_byte, fotocamera, ...resto }) => resto);
  return p;
}

/**
 * Costruisce il sito in dest (predefinita: <archivio>/sito). Scrive prima in una cartella temporanea e
 * la sostituisce alla fine, così un errore a metà non lascia un sito rotto.
 * @param {{dest?:string, confermaTermini?:string[]|true}} opz uid delle fonti con termini confermati (true = tutte)
 */
export async function costruisciSito(radice, { dest = path.join(radice, 'sito'), confermaTermini = [] } = {}) {
  const c = await controlloSito(radice);
  const confermati = confermaTermini === true ? c.termini : c.termini.filter((x) => confermaTermini.includes(x.uid));
  const nonConfermati = c.termini.filter((x) => !confermati.includes(x));
  const pubblicati = [...c.pronti, ...confermati].sort((a, b) => a.cartella.localeCompare(b.cartella));

  if (await esiste(dest)) {
    const dentro = await fs.readdir(dest);
    if (dentro.length && !dentro.includes(MARCA)) throw errore(409, `La cartella ${dest} esiste e non è un sito esportato: scegline un'altra`);
  }
  const tmp = `${dest}.tmp-${Date.now()}`;
  await fs.mkdir(tmp, { recursive: true });
  try {
    const reg = percorsiArchivio(radice).registrati;
    for (const s of pubblicati) {
      const da = path.join(reg, s.cartella), a = path.join(tmp, 'oggetti', s.cartella);
      await fs.mkdir(a, { recursive: true });
      const [o, n, ag] = await Promise.all(['oggetto', 'nativi', 'aggiunti'].map((f) => leggiJson(path.join(da, `${f}.json`), null)));
      await scriviJson(path.join(a, 'oggetto.json'), oggettoPubblico(o));
      await scriviJson(path.join(a, 'nativi.json'), nativiPubblici(n));
      const { rimossi, ...aggiunti } = ag ?? { formato: 'cm-aggiunti/1', oggetto: {}, immagini: {} };
      await scriviJson(path.join(a, 'aggiunti.json'), aggiunti);
      for (const i of o.immagini) {
        await fs.mkdir(path.join(a, 'web', i.id), { recursive: true });
        for (const q of QUADRANTI) await fs.copyFile(path.join(da, 'web', i.id, `${q}.webp`), path.join(a, 'web', i.id, `${q}.webp`));
      }
    }

    // viste predefinite e indice unico (una sola richiesta all'avvio del sito)
    const viste = await elencaViste(radice);
    await fs.mkdir(path.join(tmp, 'viste'), { recursive: true });
    for (const v of viste) await scriviJson(path.join(tmp, 'viste', `${v.nome}.json`), v.vista);
    const campi = (await leggiJson(percorsiArchivio(radice).campi, { campi: {} })).campi;
    const oggetti = (await fs.readdir(path.join(tmp, 'oggetti')).catch(() => [])).length ? await indiceCartelle(path.join(tmp, 'oggetti')) : [];
    for (const o of oggetti) { delete o.pubblicabile; delete o.passo; }
    await scriviJson(path.join(tmp, 'archivio.json'), {
      formato: 'cm-sito/1', generato_il: new Date().toISOString(),
      oggetti,
      campi: Object.fromEntries(Object.entries(campi).map(([k, d]) => [k, { etichetta: d.etichetta, livelli: d.livelli }])),
      viste,
    });

    // l'app in sola lettura
    for (const [da, a] of ASSETS) {
      await fs.mkdir(path.dirname(path.join(tmp, a)), { recursive: true });
      await fs.copyFile(path.join(RADICE_REPO, da), path.join(tmp, a));
    }
    const font = path.join(RADICE_REPO, 'shared/stile/font');
    await fs.mkdir(path.join(tmp, 'assets/shared/stile/font'), { recursive: true });
    for (const f of await fs.readdir(font)) if (/\.(woff2|txt)$/.test(f)) await fs.copyFile(path.join(font, f), path.join(tmp, 'assets/shared/stile/font', f));
    await fs.writeFile(path.join(tmp, '.nojekyll'), '');
    await fs.writeFile(path.join(tmp, MARCA), `${new Date().toISOString()}\n`);

    await fs.rm(dest, { recursive: true, force: true });
    await fs.rename(tmp, dest);
  } catch (e) {
    await fs.rm(tmp, { recursive: true, force: true });
    throw e;
  }
  return {
    dest, pubblicati,
    esclusi: [...c.esclusi, ...nonConfermati.map((x) => ({ ...x, motivi: ['termini'] }))],
  };
}

/**
 * Il sito già costruito (archivio/sito) in uno zip, pronto per GitHub Pages: index.html e .nojekyll alla radice,
 * percorsi relativi, nessun server necessario. Le immagini (già compresse) si copiano senza ricomprimerle.
 */
export async function zipSito(radice, scrivi, { dest = path.join(radice, 'sito') } = {}) {
  if (!(await esiste(path.join(dest, MARCA)))) throw errore(404, 'Il sito non è ancora stato esportato');
  let fine, sbaglio;
  const finito = new Promise((ok, no) => { fine = ok; sbaglio = no; });
  const zip = new Zip((err, dati, ultimo) => { if (err) return sbaglio(err); scrivi(dati); if (ultimo) fine(); });
  try {
    const giro = async (dir, rel) => {
      for (const n of (await fs.readdir(dir)).sort()) {
        if (n === MARCA) continue;
        const p = path.join(dir, n), r = rel ? `${rel}/${n}` : n;
        if ((await fs.stat(p)).isDirectory()) { await giro(p, r); continue; }
        const voce = /\.(webp|png|jpe?g|woff2|zip)$/i.test(n) ? new ZipPassThrough(r) : new ZipDeflate(r, { level: 6 });
        zip.add(voce);
        voce.push(new Uint8Array(await fs.readFile(p)), true);
      }
    };
    await giro(dest, '');
    zip.end();
  } catch (e) { zip.terminate(); throw e; }
  await finito;
}
