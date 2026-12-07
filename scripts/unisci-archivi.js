#!/usr/bin/env node
// Unione degli archivi dei partecipanti a fine laboratorio (cap. 6 §6.5).
//
//   npm run unisci -- percorso/archivio-anna percorso/archivio-marco … --dest archivio-collettivo/
//
// Oggetto per oggetto applica le regole di riconoscimento e di unione (§6.2, §6.3). I conflitti non
// bloccano: vince la versione modificata più di recente e conflitti.md elenca le scelte da rivedere.
// Un oggetto con un'immagine identica ma registrato a parte viene importato come nuovo e segnalato.
// Il risultato ha la stessa struttura di un archivio personale: si apre con la webapp (CM_ARCHIVIO=… npm start).

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { preparaArchivio, percorsiArchivio } from '../server/archivio.js';
import { leggiJson, scriviJson, scriviAtomico } from '../server/fs-sicuro.js';
import { trovaCartella, salvaOggetto, registro, aggiornaVocabolario } from '../server/oggetti.js';
import { leggiCartella, riconosci, unisciCartelle, importaCartella } from '../server/unione.js';

const CHI = 'npm run unisci';

export async function unisciArchivi(sorgenti, dest, { log = () => {} } = {}) {
  await preparaArchivio(dest);
  const rapporto = { importati: [], uniti: [], probabili: [], automatiche: [], codici_doppi: [], candidati: [], campi_nuovi: [], illeggibili: [] };

  for (const sorgente of sorgenti) {
    const p = percorsiArchivio(sorgente);
    const nomeArchivio = path.basename(path.resolve(sorgente));
    const imp = await leggiJson(p.impostazioni, {});
    log(`· ${nomeArchivio}${imp.archivista ? ` (${imp.archivista})` : ''}`);

    for (const n of (await fs.readdir(p.registrati).catch(() => [])).sort()) {
      if (n.startsWith('.')) continue;
      const dir = path.join(p.registrati, n);
      let loro;
      try { loro = await leggiCartella(dir); } catch (e) { rapporto.illeggibili.push({ archivio: nomeArchivio, cartella: n, perche: e.message }); continue; }
      const r = await riconosci(dest, loro.oggetto);
      const voce = { archivio: nomeArchivio, codice: loro.oggetto.codice, titolo: loro.oggetto.titolo, uid: loro.oggetto.uid };
      if (r.esito === 'nuovo' || r.esito === 'probabile') {
        await importaCartella(dest, dir, loro, CHI);
        (r.esito === 'nuovo' ? rapporto.importati : rapporto.probabili).push({ ...voce, con: r.uid });
        continue;
      }
      let dirNoi = await trovaCartella(dest, r.uid);
      const e = await unisciCartelle(dirNoi, dir, { automatico: true, chi: CHI });
      dirNoi = await salvaOggetto(dest, dirNoi, e.oggetto, CHI);
      await registro(dirNoi, { da: CHI, azione: 'unisci', con_uid: loro.oggetto.uid, con_rev: loro.oggetto.revisione, conflitti: e.conflitti.length, rev: e.oggetto.revisione });
      await aggiornaVocabolario(dest, e.aggiunti);
      rapporto.uniti.push({ ...voce, in: e.oggetto.codice, perche: r.perche });
      for (const a of e.automatiche) rapporto.automatiche.push({ codice: e.oggetto.codice, titolo: e.oggetto.titolo, archivio: nomeArchivio, ...a });
    }

    // candidati non registrati: non si uniscono, si elencano
    for (const n of (await fs.readdir(p.inArrivo).catch(() => [])).sort()) if (!n.startsWith('.') && !n.startsWith('_')) rapporto.candidati.push({ archivio: nomeArchivio, cartella: n });

    // campi.json: definizioni dei campi creati dai partecipanti
    const loroCampi = await leggiJson(p.campi, { campi: {} });
    const fCampi = percorsiArchivio(dest).campi;
    const nostri = await leggiJson(fCampi);
    for (const [k, d] of Object.entries(loroCampi.campi ?? {})) {
      const c = nostri.campi[k];
      if (!c) { nostri.campi[k] = { ...d, nuovo: !d.iniziale }; if (!d.iniziale) rapporto.campi_nuovi.push({ campo: k, archivio: nomeArchivio }); continue; }
      c.livelli = [...new Set([...(c.livelli ?? []), ...(d.livelli ?? [])])];
      for (const l of ['voci_suggerite', 'voci_usate']) if (d[l]?.length) c[l] = [...new Set([...(c[l] ?? []), ...d[l]])].sort((a, b) => a.localeCompare(b, 'it'));
      if (!c.iniziale && !rapporto.campi_nuovi.some((x) => x.campo === k)) rapporto.campi_nuovi.push({ campo: k, archivio: nomeArchivio });
    }
    await scriviJson(fCampi, nostri);
  }

  // codici uguali per oggetti diversi (due partecipanti con la stessa sigla, cap. 3)
  const perCodice = new Map();
  for (const n of await fs.readdir(percorsiArchivio(dest).registrati)) {
    const o = await leggiJson(path.join(percorsiArchivio(dest).registrati, n, 'oggetto.json'), null).catch(() => null);
    if (o?.codice) (perCodice.get(o.codice) ?? perCodice.set(o.codice, []).get(o.codice)).push(o);
  }
  for (const [codice, os] of perCodice) if (os.length > 1) rapporto.codici_doppi.push({ codice, oggetti: os.map((o) => `${o.titolo} (${o.modificato_da ?? '—'})`) });

  await scriviAtomico(path.join(dest, 'conflitti.md'), conflittiMd(rapporto, sorgenti));
  return rapporto;
}

function conflittiMd(r, sorgenti) {
  const righe = [`# Unione degli archivi`, '', `${new Date().toISOString().slice(0, 16).replace('T', ' ')} · da: ${sorgenti.map((s) => path.basename(path.resolve(s))).join(', ')}`, '',
    `- Oggetti importati: ${r.importati.length}`, `- Oggetti uniti: ${r.uniti.length}`, `- Scelte automatiche da rivedere: ${r.automatiche.length}`,
    `- Possibili doppioni importati a parte: ${r.probabili.length}`, `- Codici doppi: ${r.codici_doppi.length}`, ''];
  const sezione = (titolo, aiuto, voci) => { if (voci.length) righe.push(`## ${titolo}`, '', aiuto, '', ...voci, ''); };
  sezione('Scelte automatiche da rivedere', 'Le due versioni avevano valori diversi: è stata tenuta quella modificata più di recente. Per cambiarla, apri l\'oggetto nella webapp.',
    r.automatiche.map((a) => `- **${a.codice}** ${a.titolo} · ${a.etichetta}: tenuto «${a.scelto === 'loro' ? a.loro : a.nostro}», scartato «${a.scelto === 'loro' ? a.nostro : a.loro}» (da ${a.archivio})`));
  sezione('Possibili doppioni', 'Hanno un\'immagine identica a un altro oggetto ma sono stati registrati a parte: sono stati importati come oggetti distinti. Se sono lo stesso oggetto, uniscili dalla webapp (scarica lo zip di uno e trascinalo in Registra).',
    r.probabili.map((p) => `- **${p.codice}** ${p.titolo} (da ${p.archivio}) · immagine identica a uid ${p.con}`));
  sezione('Codici doppi', 'Due partecipanti con la stessa sigla hanno prodotto lo stesso codice. Gli oggetti restano distinti (vale l\'uid), ma conviene cambiare la sigla di uno dei due.',
    r.codici_doppi.map((c) => `- **${c.codice}**: ${c.oggetti.join(' · ')}`));
  sezione('Campi nuovi', 'Campi dei tag creati dai partecipanti, non presenti fra quelli iniziali.', r.campi_nuovi.map((c) => `- \`${c.campo}\` (da ${c.archivio})`));
  sezione('Candidati non registrati', 'Cartelle rimaste in arrivo: non sono state unite.', r.candidati.map((c) => `- ${c.archivio}: ${c.cartella}`));
  sezione('Cartelle illeggibili', 'Non sono state unite.', r.illeggibili.map((c) => `- ${c.archivio}: ${c.cartella} (${c.perche})`));
  return righe.join('\n');
}

// ---------------------------------------------------------------- riga di comando

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('unisci-archivi.js')) {
  const arg = process.argv.slice(2);
  const i = arg.indexOf('--dest');
  const dest = i >= 0 ? arg[i + 1] : null;
  const sorgenti = arg.filter((_, k) => i < 0 || (k !== i && k !== i + 1));
  if (!dest || !sorgenti.length) {
    console.error('Uso: npm run unisci -- archivio-anna archivio-marco … --dest archivio-collettivo');
    process.exit(1);
  }
  for (const s of sorgenti) {
    try { await fs.access(percorsiArchivio(s).registrati); } catch { console.error(`Non è un archivio (manca registrati/): ${s}`); process.exit(1); }
  }
  const r = await unisciArchivi(sorgenti, dest, { log: (x) => console.log(x) });
  console.log(`\nImportati ${r.importati.length}, uniti ${r.uniti.length}, scelte automatiche ${r.automatiche.length}, possibili doppioni ${r.probabili.length}, codici doppi ${r.codici_doppi.length}.`);
  console.log(`Fatto: ${path.resolve(dest)}  (rivedi ${path.join(dest, 'conflitti.md')})`);
}
