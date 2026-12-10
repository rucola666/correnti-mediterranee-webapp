// Disambiguazione e unione delle versioni (cap. 6): riconoscimento (uid, chiave di fonte, sha256),
// regole di unione per blocco, conflitti sui nativi, importazione di oggetti nuovi, zip di un oggetto.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { zipSync, unzipSync, Zip, ZipDeflate, ZipPassThrough } from 'fflate';
import { percorsiArchivio, leggiImpostazioni } from './archivio.js';
import { dividiLuogo } from './luoghi.js';
import { leggiJson, scriviJson, errore, dentro } from './fs-sicuro.js';
import { inFila, trovaCartella, leggiOggetto, salvaOggetto, registro, aggiornaVocabolario } from './oggetti.js';
import { cartellaCandidato, archiviaCandidato } from './candidati.js';
import { nomeCartella } from '../shared/schema/codice.js';
import { oggetto as schemaOggetto, nativi as schemaNativi, aggiunti as schemaAggiunti, ricette as schemaRicette, QUADRANTI } from '../shared/schema/schema.js';

const adesso = () => new Date().toISOString();
const uguali = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
async function esiste(f) { try { await fs.access(f); return true; } catch { return false; } }

/** Legge una cartella oggetto completa (anche fuori dall'archivio). */
export async function leggiCartella(dir) {
  const [oggetto, nativi, aggiunti] = await Promise.all(['oggetto', 'nativi', 'aggiunti'].map((f) => leggiJson(path.join(dir, `${f}.json`), null)));
  if (!oggetto?.uid) throw errore(400, 'Nella cartella manca oggetto.json');
  schemaOggetto.parse(oggetto);
  dividiLuogo(nativi?.descrizione); // cartelle fatte prima dei campi rinvenimento/conservazione
  const ricette = {};
  for (const i of oggetto.immagini) ricette[i.id] = await leggiJson(path.join(dir, 'tassonomie', i.id, 'ricette.json'), null).catch(() => null);
  const righe = (await fs.readFile(path.join(dir, 'registro.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean);
  return {
    dir, oggetto, ricette, righe,
    nativi: nativi ?? { formato: 'cm-nativi/1', tipo: oggetto.tipo, registrazione: { archivista: oggetto.modificato_da, data: oggetto.creato_il, app: oggetto.app, modo: 'cartella' }, immagini: [] },
    aggiunti: aggiunti ?? { formato: 'cm-aggiunti/1', oggetto: {}, immagini: {}, rimossi: [] },
  };
}

// ---------------------------------------------------------------- riconoscimento (§6.1, §6.2)

/**
 * Confronta un oggetto con quelli dell'archivio.
 * @returns {{esito:'stesso'|'doppione'|'probabile'|'nuovo', uid?:string, perche?:string}}
 */
export async function riconosci(radice, oggetto) {
  const dir = percorsiArchivio(radice).registrati;
  const sha = new Set(oggetto.immagini.filter((i) => !i.derivata_da && i.sha256).map((i) => i.sha256));
  const uidLoro = new Set([oggetto.uid, ...(oggetto.uid_fusi ?? [])]);
  let doppione = null, probabile = null;
  for (const n of (await fs.readdir(dir)).sort()) {
    if (n.startsWith('.')) continue;
    const o = await leggiJson(path.join(dir, n, 'oggetto.json'), null).catch(() => null);
    if (!o?.uid) continue;
    if ([o.uid, ...(o.uid_fusi ?? [])].some((u) => uidLoro.has(u))) return { esito: 'stesso', uid: o.uid, perche: 'uid' };
    if (!doppione && (o.chiavi_fonte ?? []).some((k) => (oggetto.chiavi_fonte ?? []).includes(k))) doppione = { esito: 'doppione', uid: o.uid, perche: 'chiave di fonte' };
    if (!probabile && o.immagini.some((i) => !i.derivata_da && sha.has(i.sha256))) probabile = { esito: 'probabile', uid: o.uid, perche: 'immagine identica' };
  }
  return doppione ?? probabile ?? { esito: 'nuovo' };
}

// ---------------------------------------------------------------- conflitti sui nativi (§6.3)

const CAMPI_TESTO = [
  ['descrizione.tipologia', 'Tipologia'], ['descrizione.descrizione', 'Descrizione'], ['descrizione.datazione', 'Datazione'], 
  ['descrizione.luogo_rinvenimento', 'Luogo di rinvenimento'], ['descrizione.luogo_conservazione', 'Luogo di conservazione'], ['descrizione.cultura', 'Cultura di origine'], ['descrizione.luogo', 'Luogo'],
  ['foto.fotografo', 'Fotografo'], ['foto.supporto', 'Supporto'], ['foto.tecnica', 'Tecnica fotografica'], ['foto.luogo_ripresa', 'Luogo di ripresa'],
  ['artefatto.dimensioni.testo', 'Dimensioni'], ['fonte.diritti_immagini', 'Diritti delle immagini'],
];
const prendi = (o, p) => p.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);
function metti(o, p, v) {
  const k = p.split('.');
  let x = o;
  for (const c of k.slice(0, -1)) x = (x[c] ??= {});
  x[k.at(-1)] = v;
}
const testoDi = (v) => (v && typeof v === 'object' && 'valore' in v ? v.valore : v);
const daCatalogo = (v) => v && typeof v === 'object' && v.origine === 'catalogo';

/** Elenco dei conflitti fra due versioni. Ogni conflitto: { chiave, etichetta, nostro, loro, ... }. */
export function trovaConflitti(noi, loro) {
  const out = [];
  const firma = (v) => ({ da: v.oggetto.modificato_da, il: v.oggetto.modificato_il });
  const aggiungi = (chiave, etichetta, a, b) => out.push({ chiave, etichetta, nostro: a, loro: b, nostro_firma: firma(noi), loro_firma: firma(loro) });
  if (noi.oggetto.tipo !== loro.oggetto.tipo && noi.oggetto.tipo_confermato !== false && loro.oggetto.tipo_confermato !== false) aggiungi('tipo', 'Tipo', noi.oggetto.tipo, loro.oggetto.tipo);
  if (norm(noi.oggetto.titolo) !== norm(loro.oggetto.titolo)) aggiungi('titolo', 'Titolo', noi.oggetto.titolo, loro.oggetto.titolo);
  for (const [chiave, etichetta] of CAMPI_TESTO) {
    const a = prendi(noi.nativi, chiave), b = prendi(loro.nativi, chiave);
    if (a == null || b == null || a === '' || b === '') continue; // chi manca prende il valore dell'altro
    if (daCatalogo(a) && daCatalogo(b)) continue; // i valori di catalogo seguono la fonte più recente
    if (norm(testoDi(a)) !== norm(testoDi(b))) aggiungi(chiave, etichetta, testoDi(a), testoDi(b));
  }
  return out;
}

// ---------------------------------------------------------------- unione dei nativi

function unisciNativi(noi, loro, scelte) {
  const n = structuredClone(noi.nativi), l = loro.nativi;
  // nativi da catalogo: vince l'estrazione più recente
  if (l.fonte?.estratto_il && (!n.fonte?.estratto_il || l.fonte.estratto_il > n.fonte.estratto_il)) {
    const diritti = n.fonte?.diritti_immagini;
    n.fonte = { ...structuredClone(l.fonte), ...(diritti && !l.fonte.diritti_immagini ? { diritti_immagini: diritti } : {}) };
    for (const [k, v] of Object.entries(l.descrizione ?? {})) if (daCatalogo(v)) (n.descrizione ??= {})[k] = structuredClone(v);
    for (const k of ['soggetti_fonte', 'iconclass', 'bibliografia', 'notizie_storiche', 'inventario', 'collezione']) if (l.descrizione?.[k] != null) (n.descrizione ??= {})[k] = structuredClone(l.descrizione[k]);
  }
  // campi semplici: chi manca prende il valore dell'altro; se diversi decide la scelta
  for (const [chiave] of CAMPI_TESTO) {
    const a = prendi(n, chiave), b = prendi(l, chiave);
    if ((a == null || a === '') && b != null && b !== '') metti(n, chiave, structuredClone(b));
    const s = scelte[chiave];
    if (s === 'loro') metti(n, chiave, structuredClone(b));
    else if (s && typeof s === 'object') metti(n, chiave, typeof a === 'object' && a ? { ...a, valore: s.valore, origine: 'utente' } : s.valore);
  }
  // elenchi: unione
  const unisciLista = (p, chiaveVoce = (x) => JSON.stringify(x)) => {
    const a = prendi(n, p) ?? [], b = prendi(l, p) ?? [];
    if (!a.length && !b.length) return;
    const visti = new Set(a.map(chiaveVoce));
    metti(n, p, [...a, ...b.filter((x) => !visti.has(chiaveVoce(x)))]);
  };
  unisciLista('descrizione.autori', (x) => norm(x.nome).toLowerCase());
  if (n.artefatto || l.artefatto) { n.artefatto ??= {}; unisciLista('artefatto.materiali'); unisciLista('artefatto.tecniche'); }
  return n;
}

// ---------------------------------------------------------------- unione completa (§6.3)

const RIT_TOLL = 0.02; // ±2% del lato
const prossimoId = (usati) => {
  const n = Math.max(0, ...[...usati].filter((x) => /^img\d+$/.test(x)).map((x) => Number(x.slice(3))));
  return `img${String(n + 1).padStart(2, '0')}`;
};

async function copia(da, a) {
  if (!(await esiste(da))) return false;
  await fs.mkdir(path.dirname(a), { recursive: true });
  await fs.cp(da, a, { recursive: true });
  return true;
}

/**
 * Unisce la versione "loro" (cartella esterna) dentro "noi" (cartella dell'archivio).
 * Con anteprima=true non scrive nulla e restituisce riepilogo e conflitti.
 * @param {{scelte?:object, automatico?:boolean, anteprima?:boolean, chi:string}} opz
 */
export async function unisciCartelle(dirNoi, dirLoro, { scelte = {}, automatico = false, anteprima = false, chi }) {
  const noi = await leggiCartella(dirNoi), loro = await leggiCartella(dirLoro);
  const conflitti = trovaConflitti(noi, loro);
  const scelteEffettive = { ...scelte };
  const automatiche = [];
  for (const c of conflitti) {
    if (scelteEffettive[c.chiave]) continue;
    if (!automatico && !anteprima) throw errore(409, `Scegli un valore per: ${c.etichetta}`);
    // in lotto vince la versione modificata più di recente; la scelta finisce in conflitti.md
    const s = (loro.oggetto.modificato_il ?? '') > (noi.oggetto.modificato_il ?? '') ? 'loro' : 'nostro';
    scelteEffettive[c.chiave] = s;
    automatiche.push({ ...c, scelto: s });
  }

  const o = structuredClone(noi.oggetto);
  const mappa = {}; // id loro → id noi
  const riepilogo = { immagini_nuove: [], ritagli_nuovi: [], tag_aggiunti: 0, alternative: 0, tassonomie_nuove: [] };
  const operazioni = []; // copie di file da fare (solo se non è un'anteprima)
  const usati = new Set(o.immagini.map((i) => i.id));
  const nat = unisciNativi(noi, loro, scelteEffettive);

  // immagini intere: per sha256
  for (const i of loro.oggetto.immagini.filter((x) => !x.derivata_da)) {
    const uguale = o.immagini.find((x) => !x.derivata_da && x.sha256 && x.sha256 === i.sha256);
    if (uguale) { mappa[i.id] = uguale.id; continue; }
    const id = prossimoId(usati); usati.add(id);
    mappa[i.id] = id;
    const ext = path.extname(i.file ?? '.jpg');
    const voce = { ...structuredClone(i), id, file: `originali/${id}${ext}` };
    delete voce.ruolo;
    operazioni.push([i.file, voce.file]);
    if (i.master?.file && i.master.file !== i.file) { voce.master = { ...i.master, file: `lavoro/${id}${path.extname(i.master.file)}` }; operazioni.push([i.master.file, voce.master.file]); }
    else if (i.master) voce.master = { ...i.master, file: voce.file };
    o.immagini.push(voce);
    const ni = loro.nativi.immagini.find((x) => x.id === i.id);
    if (ni) nat.immagini.push({ ...structuredClone(ni), id });
    riepilogo.immagini_nuove.push(id);
  }
  // ritagli: stessa sorgente + stesso rettangolo (±2% del lato) = stesso ritaglio
  for (const r of loro.oggetto.immagini.filter((x) => x.derivata_da)) {
    const da = mappa[r.derivata_da];
    if (!da) continue;
    const ns = nat.immagini.find((x) => x.id === da) ?? {};
    const toll = Math.max(2, RIT_TOLL * Math.max(ns.larghezza ?? 0, ns.altezza ?? 0));
    const uguale = o.immagini.find((x) => x.derivata_da === da && x.ritaglio && r.ritaglio && ['x', 'y', 'w', 'h'].every((k) => Math.abs(x.ritaglio[k] - r.ritaglio[k]) <= toll));
    if (uguale) { mappa[r.id] = uguale.id; continue; }
    const n = Math.max(0, ...o.immagini.filter((x) => x.id.startsWith(`${da}-r`)).map((x) => Number(x.id.split('-r')[1])));
    const id = `${da}-r${String(n + 1).padStart(2, '0')}`;
    mappa[r.id] = id;
    const voce = { ...structuredClone(r), id, derivata_da: da, file: `lavoro/${id}.png` };
    voce.master = { ...(r.master ?? {}), file: voce.file };
    operazioni.push([r.file ?? r.master?.file, voce.file]);
    o.immagini.push(voce);
    const ni = loro.nativi.immagini.find((x) => x.id === r.id);
    if (ni) nat.immagini.push({ ...structuredClone(ni), id, derivata_da: da });
    riepilogo.ritagli_nuovi.push(id);
  }

  // tassonomie: ricette identiche → una; diverse → la loro diventa alternativa (D11)
  const ricette = {};
  for (const [idLoro, idNoi] of Object.entries(mappa)) {
    const rl = loro.ricette[idLoro];
    if (!rl) continue;
    const rn = noi.ricette[idNoi];
    if (!rn) {
      ricette[idNoi] = { ...structuredClone(rl), immagine: idNoi };
      operazioni.push([`tassonomie/${idLoro}`, `tassonomie/${idNoi}`, 'cartella'], [`web/${idLoro}`, `web/${idNoi}`, 'cartella']);
      riepilogo.tassonomie_nuove.push(idNoi);
      continue;
    }
    const r = structuredClone(rn);
    let cambiata = false;
    for (const q of QUADRANTI) {
      const a = r.quadranti?.[q], b = rl.quadranti?.[q];
      if (!a || !b) continue;
      const stessa = (x) => x.motore === b.motore && uguali(x.parametri, b.parametri) && !!x.inverti === !!b.inverti;
      if (stessa(a) || (a.alternative ?? []).some(stessa)) continue;
      a.alternative = [...(a.alternative ?? []), { motore: b.motore, parametri: structuredClone(b.parametri), ...(b.inverti ? { inverti: true } : {}) }];
      riepilogo.alternative++; cambiata = true;
    }
    if (cambiata) ricette[idNoi] = r;
  }

  // tag: unione campo per campo, livello per livello; le rimozioni più recenti vincono
  const agg = unisciTag(noi, loro, mappa, riepilogo);

  // identità: stesso oggetto o doppione (sopravvive il più vecchio)
  const fusi = new Set([...(o.uid_fusi ?? []), ...(loro.oggetto.uid_fusi ?? [])]);
  const codici = new Set([...(o.codici_precedenti ?? []), ...(loro.oggetto.codici_precedenti ?? [])]);
  if (loro.oggetto.uid !== o.uid) {
    if ((loro.oggetto.creato_il ?? '') < (o.creato_il ?? '')) {
      fusi.add(o.uid); codici.add(o.codice);
      o.uid = loro.oggetto.uid; o.codice = loro.oggetto.codice; o.creato_il = loro.oggetto.creato_il;
    } else { fusi.add(loro.oggetto.uid); codici.add(loro.oggetto.codice); }
  }
  fusi.delete(o.uid); codici.delete(o.codice);
  o.uid_fusi = [...fusi]; o.codici_precedenti = [...codici];
  o.chiavi_fonte = [...new Set([...(o.chiavi_fonte ?? []), ...(loro.oggetto.chiavi_fonte ?? [])])];
  if (scelteEffettive.tipo === 'loro') o.tipo = loro.oggetto.tipo;
  o.tipo_confermato = o.tipo_confermato !== false || loro.oggetto.tipo_confermato !== false;
  nat.tipo = o.tipo;
  const st = scelteEffettive.titolo;
  const titoloScelto = st === 'loro' ? loro.oggetto.titolo : st && typeof st === 'object' ? norm(st.valore) : o.titolo;
  for (const scartato of [o.titolo, loro.oggetto.titolo]) {
    if (norm(scartato) === norm(titoloScelto)) continue;
    const alt = (nat.descrizione ??= {}).titoli_alternativi ??= [];
    if (!alt.some((x) => norm(testoDi(x)) === norm(scartato))) alt.push({ valore: scartato, origine: 'utente' });
  }
  o.titolo = titoloScelto;
  if (nat.descrizione?.titolo) nat.descrizione.titolo = { ...nat.descrizione.titolo, valore: titoloScelto };
  if (loro.oggetto.stato === 'registrato') o.stato = 'registrato';
  o.copertina ??= loro.oggetto.copertina && mappa[loro.oggetto.copertina.immagine] ? { ...loro.oggetto.copertina, immagine: mappa[loro.oggetto.copertina.immagine] } : null;
  o.revisione = Math.max(o.revisione, loro.oggetto.revisione);

  const esito = { conflitti, automatiche, riepilogo, mappa };
  if (anteprima) return esito;

  // --- scrittura
  for (const [da, a, tipo] of operazioni) {
    if (!da) continue;
    const ok = await copia(dentro(dirLoro, da), dentro(dirNoi, a));
    if (!ok && tipo !== 'cartella') throw errore(400, `Nella cartella da unire manca ${da}`);
  }
  for (const [id, r] of Object.entries(ricette)) {
    schemaRicette.parse(r);
    await scriviJson(path.join(dirNoi, 'tassonomie', id, 'ricette.json'), r);
  }
  schemaNativi.parse(nat); schemaAggiunti.parse(agg);
  await scriviJson(path.join(dirNoi, 'nativi.json'), nat);
  await scriviJson(path.join(dirNoi, 'aggiunti.json'), agg);
  // registro: le due storie insieme, in ordine di tempo, più la riga dell'unione
  const righe = [...new Set([...noi.righe, ...loro.righe])].map((r) => { try { return JSON.parse(r); } catch { return null; } }).filter(Boolean)
    .sort((a, b) => String(a.il).localeCompare(String(b.il)));
  await fs.writeFile(path.join(dirNoi, 'registro.jsonl'), righe.map((r) => JSON.stringify(r)).join('\n') + (righe.length ? '\n' : ''));
  for (const sotto of ['allegati', 'fonte']) {
    if (await esiste(path.join(dirLoro, sotto))) await fs.cp(path.join(dirLoro, sotto), path.join(dirNoi, sotto), { recursive: true, force: false, errorOnExist: false });
  }
  return { ...esito, oggetto: o, aggiunti: agg };
}

function unisciTag(noi, loro, mappa, riepilogo) {
  const a = noi.aggiunti, b = loro.aggiunti;
  const doveLoro = (d) => (d === 'oggetto' ? 'oggetto' : mappa[d] ?? null);
  // quando è stata aggiunta una voce: dal registro di chi la ha (se manca, alla creazione dell'oggetto)
  const aggiunta = (v, dove, campo, voce) => {
    let il = v.oggetto.creato_il ?? '';
    for (const r of v.righe) {
      if (!r.includes('tag-aggiungi')) continue;
      try { const x = JSON.parse(r); if (x.azione === 'tag-aggiungi' && x.dove === dove && x.campo === campo && x.voce === voce && x.il > il) il = x.il; } catch { /* riga illeggibile */ }
    }
    return il;
  };
  const out = { formato: 'cm-aggiunti/1', oggetto: structuredClone(a.oggetto ?? {}), immagini: structuredClone(a.immagini ?? {}), rimossi: [] };
  const blocco = (dove) => (dove === 'oggetto' ? out.oggetto : (out.immagini[dove] ??= {}));
  const metti = (dove, campo, voci) => {
    const bl = blocco(dove);
    for (const v of voci) if (!(bl[campo] ??= []).includes(v)) bl[campo].push(v);
  };
  for (const [c, voci] of Object.entries(b.oggetto ?? {})) metti('oggetto', c, voci);
  for (const [id, bl] of Object.entries(b.immagini ?? {})) { const d = doveLoro(id); if (d) for (const [c, voci] of Object.entries(bl)) metti(d, c, voci); }

  // rimozioni: una voce rimossa da una parte dopo che l'altra l'aveva aggiunta resta rimossa
  const rimossi = [
    ...(a.rimossi ?? []).map((r) => ({ r, chi: noi, altro: loro, dove: r.dove, doveAltro: Object.keys(mappa).find((k) => mappa[k] === r.dove) ?? (r.dove === 'oggetto' ? 'oggetto' : null) })),
    ...(b.rimossi ?? []).map((r) => ({ r: { ...r, dove: doveLoro(r.dove) ?? r.dove }, chi: loro, altro: noi, dove: doveLoro(r.dove), doveAltro: doveLoro(r.dove) })),
  ];
  for (const { r, altro, dove, doveAltro } of rimossi) {
    if (!dove) continue;
    const bl = dove === 'oggetto' ? out.oggetto : out.immagini[dove];
    if (!bl?.[r.campo]?.includes(r.voce)) { out.rimossi.push(r); continue; }
    if (aggiunta(altro, doveAltro ?? dove, r.campo, r.voce) < r.il) {
      bl[r.campo] = bl[r.campo].filter((v) => v !== r.voce);
      if (!bl[r.campo].length) delete bl[r.campo];
      out.rimossi.push(r);
    }
  }
  const visti = new Set();
  out.rimossi = out.rimossi.filter((r) => { const k = `${r.dove}|${r.campo}|${r.voce}|${r.il}`; if (visti.has(k)) return false; visti.add(k); return true; });
  for (const [id, bl] of Object.entries(out.immagini)) if (!Object.keys(bl).length) delete out.immagini[id];
  // tag in più: quelli che restano dopo le rimozioni e che noi non avevamo
  const conta = (nuovo, vecchio) => Object.entries(nuovo ?? {}).reduce((n, [c, voci]) => n + voci.filter((v) => !(vecchio?.[c] ?? []).includes(v)).length, 0);
  riepilogo.tag_aggiunti = conta(out.oggetto, a.oggetto) + Object.entries(out.immagini).reduce((n, [id, bl]) => n + conta(bl, a.immagini?.[id]), 0);
  return out;
}

// ---------------------------------------------------------------- importazione e unione da in-arrivo

/** Anteprima o applicazione di un candidato "registrato altrove" (cap. 2 §4, cap. 6). */
export async function unisciCandidato(radice, { candidato, scelte = {}, applica = false, modo = null }) {
  const dirLoro = cartellaCandidato(radice, candidato);
  const loro = await leggiCartella(dirLoro);
  const r = await riconosci(radice, loro.oggetto);
  const imp = await leggiImpostazioni(radice);
  const locale = r.uid ? (await leggiOggetto(radice, r.uid)).oggetto : null;
  const scelta = modo ?? (r.esito === 'nuovo' ? 'importa' : r.esito === 'probabile' ? null : 'unisci');
  const base = { riconoscimento: r, loro: sommario(loro.oggetto), locale: locale && sommario(locale) };
  if (!applica) {
    const anteprima = r.uid ? await unisciCartelle(await trovaCartella(radice, r.uid), dirLoro, { anteprima: true, chi: imp.archivista }) : null;
    return { ...base, modo: scelta, conflitti: anteprima?.conflitti ?? [], riepilogo: anteprima?.riepilogo ?? null };
  }
  if (!scelta) throw errore(400, 'Decidi se è lo stesso oggetto (unisci) o un oggetto nuovo (importa)');
  let uid;
  if (scelta === 'importa') uid = await importaCartella(radice, dirLoro, loro, imp.archivista);
  else {
    if (!r.uid) throw errore(400, 'Non c\'è un oggetto con cui unire');
    uid = await inFila(r.uid, async () => {
      let dir = await trovaCartella(radice, r.uid);
      const e = await unisciCartelle(dir, dirLoro, { scelte, chi: imp.archivista });
      dir = await salvaOggetto(radice, dir, e.oggetto, imp.archivista);
      await registro(dir, { da: imp.archivista, azione: 'unisci', con_uid: loro.oggetto.uid, con_rev: loro.oggetto.revisione, conflitti: e.conflitti.length, rev: e.oggetto.revisione });
      await aggiornaVocabolario(radice, e.aggiunti);
      return e.oggetto.uid;
    });
  }
  await archiviaCandidato(radice, candidato);
  return { ...base, modo: scelta, ...(await leggiOggetto(radice, uid)) };
}

const sommario = (o) => ({ uid: o.uid, codice: o.codice, titolo: o.titolo, revisione: o.revisione, modificato_il: o.modificato_il, modificato_da: o.modificato_da, immagini: o.immagini.length, stato: o.stato });

/** Importa un oggetto nuovo così com'è (copia della cartella). */
export async function importaCartella(radice, dirLoro, loro, chi) {
  const reg = percorsiArchivio(radice).registrati;
  let nome = nomeCartella(loro.oggetto.codice, loro.oggetto.titolo);
  if (await esiste(path.join(reg, nome))) nome = `${nome}-${loro.oggetto.uid.slice(-4).toLowerCase()}`;
  const dest = path.join(reg, nome);
  await fs.cp(dirLoro, dest, { recursive: true, filter: (f) => !path.basename(f).startsWith('.') || f === dirLoro });
  await scriviJson(path.join(dest, 'nativi.json'), loro.nativi);
  await registro(dest, { da: chi, azione: 'importa', rev: loro.oggetto.revisione });
  await aggiornaVocabolario(radice, loro.aggiunti);
  return loro.oggetto.uid;
}

// ---------------------------------------------------------------- zip di un oggetto (C1, D6)

/**
 * Toglie il GPS dai metadati EXIF di un file senza ricodificarlo (i pixel restano identici):
 * azzera la sezione GPS e i suoi dati. Funziona per JPEG, TIFF, PNG e WebP con EXIF.
 */
export function togliGps(buf) {
  const b = Buffer.from(buf);
  const inizi = [];
  if ((b[0] === 0x49 && b[1] === 0x49) || (b[0] === 0x4d && b[1] === 0x4d)) inizi.push(0); // TIFF
  for (let i = b.indexOf('Exif\0\0'); i !== -1; i = b.indexOf('Exif\0\0', i + 6)) inizi.push(i + 6);
  const pngExif = b.indexOf('eXIf'); if (pngExif !== -1) inizi.push(pngExif + 4);
  let tolti = 0;
  for (const t of inizi) {
    if (t + 8 > b.length) continue;
    const le = b.toString('latin1', t, t + 2) === 'II';
    if (!le && b.toString('latin1', t, t + 2) !== 'MM') continue;
    const u16 = (o) => (le ? b.readUInt16LE(t + o) : b.readUInt16BE(t + o));
    const u32 = (o) => (le ? b.readUInt32LE(t + o) : b.readUInt32BE(t + o));
    if (u16(2) !== 42) continue;
    const ifd0 = u32(4), n0 = u16(ifd0);
    for (let k = 0; k < n0; k++) {
      const e = ifd0 + 2 + k * 12;
      if (u16(e) !== 0x8825) continue;
      const gpsIfd = u32(e + 8);
      if (t + gpsIfd + 2 > b.length) break;
      const ng = u16(gpsIfd);
      const DIM = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8, 11: 4, 12: 8 };
      for (let g = 0; g < ng; g++) {
        const ge = gpsIfd + 2 + g * 12;
        const byte = (DIM[u16(ge + 2)] ?? 1) * u32(ge + 4);
        if (byte > 4) { const off = u32(ge + 8); if (t + off + byte <= b.length) b.fill(0, t + off, t + off + byte); }
        b.fill(0, t + ge, t + ge + 12);
      }
      b.fill(0, t + gpsIfd, t + gpsIfd + 2); // nessuna voce GPS
      tolti++;
    }
  }
  return { buffer: b, tolti };
}

/** Zip della cartella oggetto, pronto da far circolare. GPS tolto dagli originali salvo scelta (D6). */
/** File di una cartella oggetto, pronti per lo zip: { 'cartella/percorso': [byte, opzioni] }. GPS tolto se non voluto. */
async function fileOggetto(dir, prefisso = path.basename(dir)) {
  const nativi = await leggiJson(path.join(dir, 'nativi.json'), { immagini: [] });
  const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
  const conGps = new Set(nativi.immagini.filter((i) => i.gps).map((i) => oggetto.immagini.find((x) => x.id === i.id)?.file).filter(Boolean));
  const file = {};
  async function aggiungi(rel) {
    for (const v of await fs.readdir(path.join(dir, rel), { withFileTypes: true })) {
      if (v.name.startsWith('.')) continue;
      const r = rel ? `${rel}/${v.name}` : v.name;
      if (v.isDirectory()) { await aggiungi(r); continue; }
      let dati = await fs.readFile(path.join(dir, r));
      if (r.startsWith('originali/') && !conGps.has(r)) dati = togliGps(dati).buffer;
      file[`${prefisso}/${r}`] = [new Uint8Array(dati), { level: /\.(json|jsonl|txt|md)$/.test(r) ? 6 : 0 }];
    }
  }
  await aggiungi('');
  return { oggetto, file };
}

export async function zipOggetto(radice, uid) {
  const dir = await trovaCartella(radice, uid);
  const { file } = await fileOggetto(dir);
  return { nome: `${path.basename(dir)}.zip`, dati: zipSync(file) };
}

/**
 * Zip di tutto l'archivio: una cartella per ogni oggetto registrato (quelli a metà registrazione no).
 * Si scrive a pezzi con `scrivi`, oggetto per oggetto, senza tenere tutto in memoria.
 * @returns {Promise<number>} quanti oggetti
 */
export async function zipArchivio(radice, scrivi) {
  const reg = percorsiArchivio(radice).registrati;
  const radiceZip = `archivio-${new Date().toISOString().slice(0, 10)}`;
  let fine, sbaglio;
  const finito = new Promise((ok, no) => { fine = ok; sbaglio = no; });
  const zip = new Zip((err, dati, ultimo) => {
    if (err) return sbaglio(err);
    scrivi(dati);
    if (ultimo) fine();
  });
  let n = 0;
  try {
    for (const nome of (await fs.readdir(reg)).sort()) {
      if (nome.startsWith('.')) continue;
      const dir = path.join(reg, nome);
      const o = await leggiJson(path.join(dir, 'oggetto.json'), null).catch(() => null);
      if (!o || o.stato === 'in-registrazione') continue;
      const { file } = await fileOggetto(dir, `${radiceZip}/${nome}`);
      for (const [percorso, [dati, { level }]] of Object.entries(file)) {
        const voce = level ? new ZipDeflate(percorso, { level }) : new ZipPassThrough(percorso);
        zip.add(voce);
        voce.push(dati, true);
      }
      n++;
    }
    zip.end();
  } catch (e) { zip.terminate(); throw e; }
  await finito;
  return n;
}

/** Riceve uno zip (cartella oggetto o candidato) e lo scompatta in in-arrivo/. */
export async function riceviZip(radice, nome, buffer, creaCandidato) {
  let voci;
  try { voci = unzipSync(new Uint8Array(buffer)); } catch { throw errore(400, 'Lo zip non si apre'); }
  const nomi = Object.keys(voci).filter((n) => !n.endsWith('/') && !n.split('/').some((p) => p.startsWith('.') || p === '__MACOSX'));
  if (!nomi.length) throw errore(400, 'Lo zip è vuoto');
  // se tutto sta in una sola cartella, quella è l'oggetto
  const primi = new Set(nomi.map((n) => n.split('/')[0]));
  const radiceZip = primi.size === 1 && nomi.every((n) => n.includes('/')) ? [...primi][0] : null;
  const id = await creaCandidato(radice, radiceZip ?? nome.replace(/\.zip$/i, ''));
  const dir = cartellaCandidato(radice, id);
  for (const n of nomi) {
    const rel = radiceZip ? n.slice(radiceZip.length + 1) : n;
    const f = dentro(dir, rel);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, voci[n]);
  }
  return { id };
}
