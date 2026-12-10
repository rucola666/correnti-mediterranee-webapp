// Oggetti in archivio/registrati/: creazione dal candidato, salvataggio a ogni passo,
// tassonomie, tag, conclusione della registrazione (cap. 2, 3, 4, 5; C1).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { ulid } from 'ulid';
import { percorsiArchivio, leggiImpostazioni, RADICE_REPO, APP_ID } from './archivio.js';
import { completaLuoghi } from './luoghi.js';
import { dentro, errore, leggiJson, scriviJson } from './fs-sicuro.js';
import { analizzaCandidato, cartellaCandidato, archiviaCandidato } from './candidati.js';
import sharp from 'sharp';
import { rileva, preparaMaster, preparaMasterInquadrato, salvaTassonomia, ESTENSIONI, sha256File, qualita, stampaMaxCm, LATO_MASTER } from './rilevamento.js';
import { componiCodice, nomeCartella } from '../shared/schema/codice.js';
import { migraRicetta, QUADRANTI_DISMESSI, prossimoIdVariante, fileVariante } from '../shared/tassonomie/ricette.js';
import {
  oggetto as schemaOggetto, nativi as schemaNativi, aggiunti as schemaAggiunti, ricette as schemaRicette,
  campi as schemaCampi, mancantiPerRegistrare, mancantiPerPubblicare, titoloValido, QUADRANTI, TIPI,
} from '../shared/schema/schema.js';

const provenienze = (await leggiJson(path.join(RADICE_REPO, 'shared/schema/provenienze.json'))).provenienze;
const adesso = () => new Date().toISOString();

/** Sigla della provenienza dal dominio del link (es. catalogo.beniculturali.it → ICCD), o null. */
export function siglaDaLink(link) {
  let host;
  try { host = new URL(link).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; }
  for (const [k, v] of Object.entries(provenienze)) {
    if ((v.domini ?? []).some((d) => host === d || host.endsWith(`.${d}`))) return k;
  }
  return null;
}

// ---------- serializzazione delle scritture per oggetto ----------
const code = new Map();
export function inFila(chiave, fn) {
  const prima = code.get(chiave) ?? Promise.resolve();
  const ora = prima.then(fn);
  const coda = ora.catch(() => {}); // la coda non fallisce mai: l'errore va solo a chi ha chiamato
  code.set(chiave, coda);
  coda.then(() => { if (code.get(chiave) === coda) code.delete(chiave); });
  return ora;
}

// ---------- lettura ----------

/** Trova la cartella di un oggetto dal suo uid (gli archivi sono piccoli: si scorre registrati/). */
export async function trovaCartella(radice, uid) {
  const dir = percorsiArchivio(radice).registrati;
  for (const n of await fs.readdir(dir)) {
    if (n.startsWith('.')) continue;
    const o = await leggiJson(path.join(dir, n, 'oggetto.json'), null).catch(() => null);
    if (o?.uid === uid || o?.uid_fusi?.includes(uid)) return path.join(dir, n);
  }
  throw errore(404, 'Oggetto non trovato');
}

export async function leggiOggetto(radice, uid) {
  const dir = await trovaCartella(radice, uid);
  const [oggetto, nativi, aggiunti] = await Promise.all(['oggetto', 'nativi', 'aggiunti'].map((f) => leggiJson(path.join(dir, `${f}.json`))));
  const tassonomie = {};
  for (const img of oggetto.immagini) {
    tassonomie[img.id] = await leggiJson(path.join(dir, 'tassonomie', img.id, 'ricette.json'), null);
  }
  return { cartella: path.basename(dir), oggetto, nativi, aggiunti, tassonomie, controllo: controllo(oggetto, nativi, tassonomie) };
}

/** Stato dei vincoli (cap. 3 §4.1): obbligatori mancanti, pronto per il sito. */
function controllo(oggetto, nativi, tassonomie) {
  const mancanti = mancantiPerRegistrare({ immagini: oggetto.immagini, tipo: oggetto.tipo_confermato ? oggetto.tipo : null, titolo: oggetto.titolo, archivista: nativi.registrazione?.archivista });
  const senzaTassonomie = oggetto.immagini.filter((i) => !tassonomie[i.id]).map((i) => i.id);
  return {
    obbligatori: { fatti: 4 - mancanti.length, totale: 4, mancanti },
    senza_tassonomie: senzaTassonomie,
    pubblicabile: !senzaTassonomie.length && mancantiPerPubblicare({ ...oggetto, tipo: oggetto.tipo_confermato ? oggetto.tipo : null }, nativi).length === 0,
  };
}

/** Indice compatto per le viste e per la ripresa. */
export async function elencaOggetti(radice) {
  const dir = percorsiArchivio(radice).registrati;
  const out = [];
  for (const n of (await fs.readdir(dir)).sort()) {
    if (n.startsWith('.')) continue;
    const o = await leggiJson(path.join(dir, n, 'oggetto.json'), null).catch(() => null);
    if (!o) continue;
    const c = o.copertina;
    out.push({
      uid: o.uid, codice: o.codice, titolo: o.titolo, tipo: o.tipo, stato: o.stato, passo: o.passo,
      immagini: o.immagini.length, modificato_il: o.modificato_il,
      copertina: c ? `/file/${o.uid}/web/${c.immagine}/${c.quadrante}.webp` : null,
    });
  }
  return out;
}

// ---------- creazione (candidato → in-registrazione) ----------

/**
 * Avvia la registrazione: assegna uid e numero (mai riusato), copia gli originali byte per byte,
 * rileva i nativi, prepara i master. Il codice usa il tipo proposto finché l'utente non lo conferma.
 * @param {{candidato:string, immagini?:string[], principale?:string, modo?:string}} richiesta
 */
export async function registraCandidato(radice, richiesta) {
  return inFila('__contatore', async () => {
    const imp = await leggiImpostazioni(radice);
    if (!imp.archivista || !imp.sigla) throw errore(400, 'Prima inserisci il tuo nome');
    const cand = await analizzaCandidato(radice, richiesta.candidato);
    if (!cand?.immagini?.length) throw errore(400, 'Aggiungi almeno un\'immagine per continuare');
    const scelte = (richiesta.immagini ?? cand.immagini).filter((f) => cand.immagini.includes(f));
    if (!scelte.length) throw errore(400, 'Aggiungi almeno un\'immagine per continuare');
    const orig = cartellaCandidato(radice, richiesta.candidato);

    // prima di tutto si controlla che le immagini si aprano: niente oggetti a metà per un file rotto
    // un file rotto non blocca gli altri: si lascia fuori e lo si dice; se non se ne apre nessuno ci si ferma
    const rilevati = [], scartate = [];
    for (const f of [...scelte]) {
      try { rilevati.push(await rileva(path.join(orig, f))); }
      catch (e) { scartate.push({ file: f, motivo: e.message }); scelte.splice(scelte.indexOf(f), 1); }
    }
    if (!scelte.length) throw errore(422, `${scartate[0].file}: ${scartate[0].motivo}`);
    const principale = scelte.includes(richiesta.principale) ? richiesta.principale : scelte.includes(cand.principale) ? cand.principale : scelte[0];

    // numero progressivo: si salva subito, così non si riusa mai (D15)
    const numero = imp.contatore + 1;
    if (numero > 999) throw errore(400, 'Hai raggiunto 999 oggetti: il contatore è pieno');
    await scriviJson(percorsiArchivio(radice).impostazioni, { ...imp, contatore: numero });

    const p = cand.proposta, tipo = p.tipo ?? 'ObjA';
    const sigla = provenienze[p.provenienza] ? p.provenienza : 'NA';
    const codice = componiCodice({ sigla: imp.sigla, tipo, provenienza: sigla, numero });
    const titolo = p.titolo || 'Senza titolo';
    const dir = path.join(percorsiArchivio(radice).registrati, nomeCartella(codice, titolo));
    await fs.mkdir(path.join(dir, 'originali'), { recursive: true });

    const uid = ulid(), ora = adesso(), app = APP_ID;
    const immaginiOgg = [], immaginiNat = [];
    for (let i = 0; i < scelte.length; i++) {
      const id = `img${String(i + 1).padStart(2, '0')}`, r = rilevati[i];
      const rel = `originali/${id}${ESTENSIONI[r.nativi.formato]}`;
      await fs.copyFile(path.join(orig, scelte[i]), path.join(dir, rel)); // byte per byte, mai modificato
      const master = await preparaMaster(dir, rel, id, r.nativi);
      immaginiOgg.push({ id, file: rel, sha256: r.nativi.sha256, ...(scelte[i] === principale ? { ruolo: 'principale' } : {}), master });
      immaginiNat.push({ id, ...r.nativi });
    }
    for (const sotto of ['allegati', 'fonte']) {
      await fs.cp(path.join(orig, sotto), path.join(dir, sotto), { recursive: true }).catch(() => {});
    }

    const n = cand.scheda?.nativi ?? {};
    const fonte = n.fonte ?? { tipo: 'personale', sigla, nome: provenienze[sigla]?.nome ?? 'Collezione privata' };
    fonte.sigla = sigla;
    const nativi = {
      formato: 'cm-nativi/1',
      tipo,
      registrazione: { archivista: imp.archivista, data: ora, app, modo: richiesta.modo ?? 'cartella' },
      fonte,
      descrizione: { ...(n.descrizione ?? {}), titolo: { valore: titolo, origine: p.titolo_origine === 'catalogo' ? 'catalogo' : 'calcolato' } },
      ...(n.artefatto ? { artefatto: n.artefatto } : {}),
      ...(n.foto ? { foto: n.foto } : {}),
      immagini: immaginiNat,
    };
    await completaLuoghi(nativi, dir); // rinvenimento, conservazione, cultura: dai metadati del candidato
    const oggetto = {
      formato: 'cm-oggetto/1', uid, uid_fusi: [], codice, codici_precedenti: [], tipo,
      tipo_confermato: false, tipo_proposto: p.tipo ?? null, titolo, stato: 'in-registrazione', passo: 'a', chiavi_fonte: p.chiavi_fonte ?? [],
      revisione: 1, creato_il: ora, modificato_il: ora, modificato_da: imp.archivista, app,
      immagini: immaginiOgg, copertina: null,
    };
    schemaNativi.parse(nativi); schemaOggetto.parse(oggetto);
    await scriviJson(path.join(dir, 'nativi.json'), nativi);
    await scriviJson(path.join(dir, 'aggiunti.json'), { formato: 'cm-aggiunti/1', oggetto: {}, immagini: {}, rimossi: [] });
    await scriviJson(path.join(dir, 'oggetto.json'), oggetto);
    await registro(dir, { da: imp.archivista, azione: 'registra', rev: 1, candidato: richiesta.candidato });
    await archiviaCandidato(radice, richiesta.candidato).catch(() => {});
    return { ...(await leggiOggetto(radice, uid)), scartate };
  });
}

export async function registro(dir, riga) {
  await fs.appendFile(path.join(dir, 'registro.jsonl'), JSON.stringify({ il: adesso(), ...riga }) + '\n');
}

/** Salva oggetto.json con revisione e data aggiornate; rinomina la cartella se il codice o il titolo cambiano. */
export async function salvaOggetto(radice, dir, oggetto, chi) {
  oggetto.revisione += 1;
  oggetto.modificato_il = adesso();
  oggetto.modificato_da = chi;
  schemaOggetto.parse(oggetto);
  await scriviJson(path.join(dir, 'oggetto.json'), oggetto);
  const nuovo = path.join(path.dirname(dir), nomeCartella(oggetto.codice, oggetto.titolo));
  if (nuovo !== dir) {
    try { await fs.access(nuovo); return dir; } catch { /* libero */ }
    await fs.rename(dir, nuovo);
    return nuovo;
  }
  return dir;
}

// ---------- passo b: nativi ----------

const unisci = (a, b) => {
  if (b === undefined) return a;
  if (b === null || typeof b !== 'object' || Array.isArray(b) || typeof a !== 'object' || a === null || Array.isArray(a)) return b;
  const o = { ...a };
  for (const [k, v] of Object.entries(b)) { if (v === undefined) continue; o[k] = unisci(a[k], v); }
  return o;
};

/**
 * Aggiorna i nativi. Campi gestiti: tipo (conferma), titolo, provenienza, descrizione, artefatto, foto,
 * fonte (solo diritti e nome), gps [{id, attivo, precisione}], passo.
 */
export async function aggiornaNativi(radice, uid, patch) {
  return inFila(uid, async () => {
    let dir = await trovaCartella(radice, uid);
    const imp = await leggiImpostazioni(radice);
    const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
    const nativi = await leggiJson(path.join(dir, 'nativi.json'));
    const modifiche = [];

    if (patch.tipo !== undefined) {
      if (!TIPI.includes(patch.tipo)) throw errore(400, 'Scegli se è un artefatto o una foto');
      if (patch.tipo !== oggetto.tipo) modifiche.push('tipo');
      oggetto.tipo = nativi.tipo = patch.tipo;
      oggetto.tipo_confermato = true;
      // ObjF nativa digitale: la data dell'oggetto è la data di scatto (cap. 3 §3, §5)
      const prima = nativi.immagini[0];
      if (patch.tipo === 'ObjF' && prima?.data_ripresa && !nativi.descrizione?.datazione?.valore) {
        const anno = Number(prima.data_ripresa.slice(0, 4));
        nativi.descrizione = { ...nativi.descrizione, datazione: { valore: prima.data_ripresa.slice(0, 10), da: anno, a: anno, origine: 'exif' } };
      }
    }
    if (patch.titolo !== undefined) {
      const t = String(patch.titolo).trim().replace(/\s+/g, ' ');
      if (!titoloValido(t)) throw errore(400, 'Dai un titolo riconoscibile all\'oggetto');
      if (t !== oggetto.titolo) {
        const vecchio = nativi.descrizione?.titolo;
        nativi.descrizione = { ...nativi.descrizione, titolo: { valore: t, origine: 'utente' } };
        if (vecchio?.origine === 'catalogo' && vecchio.valore !== t) {
          const alt = nativi.descrizione.titoli_alternativi ?? [];
          if (!alt.some((a) => (a.valore ?? a) === vecchio.valore)) nativi.descrizione.titoli_alternativi = [...alt, vecchio];
        }
        oggetto.titolo = t; modifiche.push('titolo');
      }
    }
    if (patch.provenienza !== undefined) {
      if (!provenienze[patch.provenienza]) throw errore(400, 'Provenienza sconosciuta');
      nativi.fonte = { ...nativi.fonte, sigla: patch.provenienza };
      modifiche.push('provenienza');
    }
    // il link alla scheda originale è il dato che conta per pubblicare: riporta i lettori alla fonte.
    // Se il dominio è di una provenienza nota, la sigla del codice la segue.
    if (patch.link !== undefined) {
      const link = String(patch.link ?? '').trim() || null;
      if (link && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(link)) throw errore(400, 'Il link deve iniziare con http:// o https://');
      if (link !== (nativi.fonte?.url ?? null)) {
        nativi.fonte = { ...nativi.fonte, url: link };
        const sigla = link ? siglaDaLink(link) : null;
        if (sigla) nativi.fonte = { ...nativi.fonte, sigla, nome: nativi.fonte.nome && nativi.fonte.sigla === sigla ? nativi.fonte.nome : provenienze[sigla].nome };
        if (link && nativi.fonte.tipo === 'personale') nativi.fonte.tipo = 'altro';
        if (!link && nativi.fonte.tipo === 'altro') nativi.fonte.tipo = 'personale';
        modifiche.push('link');
      }
    }
    for (const blocco of ['descrizione', 'artefatto', 'foto']) {
      if (patch[blocco] !== undefined) { nativi[blocco] = unisci(nativi[blocco] ?? {}, patch[blocco]); modifiche.push(blocco); }
    }
    if (patch.descrizione) {
      const d = nativi.descrizione;
      // il ruolo detto dal catalogo non vale più per un luogo riscritto a mano
      for (const k of ['luogo_rinvenimento', 'luogo_conservazione']) if (d[k]?.origine === 'utente') delete d[k].ruolo;
      // il vecchio "luogo" senza ruolo si toglie quando è stato riportato in uno dei due campi nuovi
      const vecchio = d.luogo?.valore;
      if (vecchio && ['luogo_rinvenimento', 'luogo_conservazione'].some((k) => String(d[k]?.valore ?? '').includes(vecchio))) delete d.luogo;
    }
    if (patch.fonte) {
      const { diritti_immagini, nome } = patch.fonte;
      nativi.fonte = unisci(nativi.fonte, { diritti_immagini, nome });
      modifiche.push('fonte');
    }
    if (Array.isArray(patch.gps)) {
      const letti = await leggiGps(dir, oggetto);
      for (const g of patch.gps) {
        const img = nativi.immagini.find((i) => i.id === g.id);
        if (!img) continue;
        const l = letti[g.id];
        if (!g.attivo || !l) { img.gps = null; continue; }
        const esatta = g.precisione === 'esatta';
        const arrotonda = (v) => (esatta ? v : Math.round(v * 100) / 100); // "zona": ~1 km (D6)
        img.gps = { lat: arrotonda(l.lat), lon: arrotonda(l.lon), precisione: esatta ? 'esatta' : 'zona', origine: 'exif' };
      }
      modifiche.push('gps');
    }
    if (patch.passo && 'abcd'.indexOf(patch.passo) > 'abcd'.indexOf(oggetto.passo ?? 'a')) oggetto.passo = patch.passo;

    // il codice segue tipo e provenienza; sigla dell'archivista e numero non cambiano mai (D15)
    const [s, , , num] = oggetto.codice.split('-');
    const nuovoCodice = componiCodice({ sigla: s, tipo: oggetto.tipo, provenienza: nativi.fonte?.sigla ?? 'NA', numero: Number(num) });
    if (nuovoCodice !== oggetto.codice) {
      if (oggetto.stato === 'registrato') oggetto.codici_precedenti = [...(oggetto.codici_precedenti ?? []), oggetto.codice];
      oggetto.codice = nuovoCodice;
    }

    schemaNativi.parse(nativi);
    await scriviJson(path.join(dir, 'nativi.json'), nativi);
    dir = await salvaOggetto(radice, dir, oggetto, imp.archivista);
    if (modifiche.length) await registro(dir, { da: imp.archivista, azione: 'nativi', campi: modifiche, rev: oggetto.revisione });
    return leggiOggetto(radice, uid);
  });
}

/** GPS letto dagli originali, MAI salvato finché l'utente non lo sceglie (D6). */
export async function leggiGps(dir, oggetto) {
  const out = {};
  for (const img of oggetto.immagini) {
    if (!img.file?.startsWith('originali/')) continue;
    const r = await rileva(path.join(dir, img.file)).catch(() => null);
    if (r?.gps_letto) out[img.id] = r.gps_letto;
  }
  return out;
}

// ---------- passo c: tassonomie ----------

/** Riceve un PNG di un quadrante (o la maschera) dal browser: grigi + trasparenza, anteprima web. */
export async function riceviFileTassonomia(radice, uid, img, nome, buffer) {
  const ammessi = [...QUADRANTI.map((q) => `${q}.png`), 'maschera.png'];
  const variante = new RegExp(`^(${QUADRANTI.join('|')})--v\\d+\\.png$`);
  if (!ammessi.includes(nome) && !variante.test(nome)) throw errore(400, 'File di tassonomia non previsto');
  return inFila(uid, async () => {
    const dir = await trovaCartella(radice, uid);
    const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
    if (!oggetto.immagini.some((i) => i.id === img)) throw errore(404, 'Immagine non trovata');
    const q = nome.replace('.png', '');
    const tmp = dentro(dir, `tassonomie/${img}/.in-arrivo/${nome}`);
    const web = dentro(dir, `tassonomie/${img}/.in-arrivo/${q}.webp`);
    return salvaTassonomia(buffer, tmp, web);
  });
}

/**
 * Conclude il salvataggio delle tassonomie di un'immagine: controlla la ricetta, sposta i file
 * ricevuti al loro posto (tassonomie/imgNN/ e web/imgNN/), aggiorna copertina e registro.
 */
export async function salvaRicetta(radice, uid, img, ricetta) {
  return inFila(uid, async () => {
    let dir = await trovaCartella(radice, uid);
    const imp = await leggiImpostazioni(radice);
    const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
    const voce = oggetto.immagini.find((i) => i.id === img);
    if (!voce) throw errore(404, 'Immagine non trovata');
    const r = schemaRicette.parse({ ...migraRicetta(ricetta), immagine: img, sorgente_sha256: voce.sha256 ?? ricetta.sorgente_sha256 ?? null });
    const arrivo = path.join(dir, 'tassonomie', img, '.in-arrivo');
    for (const q of QUADRANTI) {
      try { await fs.access(path.join(arrivo, `${q}.png`)); }
      catch { throw errore(400, `Manca l'immagine del quadrante ${q}`); }
    }
    await fs.mkdir(path.join(dir, 'web', img), { recursive: true });
    const nomi = [...QUADRANTI, ...(r.sfondo.attivo ? ['maschera'] : [])];
    for (const q of nomi) {
      await fs.rename(path.join(arrivo, `${q}.png`), path.join(dir, 'tassonomie', img, `${q}.png`)).catch(() => {});
      if (q !== 'maschera') await fs.rename(path.join(arrivo, `${q}.webp`), path.join(dir, 'web', img, `${q}.webp`));
    }
    if (!r.sfondo.attivo) await fs.rm(path.join(dir, 'tassonomie', img, 'maschera.png'), { force: true });
    // varianti: i file arrivati vanno al loro posto, quelli di varianti non più in ricetta si tolgono
    const tenute = new Set();
    for (const q of QUADRANTI) {
      for (const a of r.quadranti[q].alternative ?? []) {
        const f = fileVariante(q, a.id);
        tenute.add(f);
        if (await esiste(path.join(arrivo, `${f}.png`))) {
          await fs.rename(path.join(arrivo, `${f}.png`), path.join(dir, 'tassonomie', img, `${f}.png`));
          await fs.rename(path.join(arrivo, `${f}.webp`), path.join(dir, 'web', img, `${f}.webp`));
        }
      }
    }
    await togliVariantiOrfane(dir, img, tenute);
    for (const q of QUADRANTI_DISMESSI) {
      await fs.rm(path.join(dir, 'tassonomie', img, `${q}.png`), { force: true });
      await fs.rm(path.join(dir, 'web', img, `${q}.webp`), { force: true });
    }
    if (QUADRANTI_DISMESSI.includes(oggetto.copertina?.quadrante)) oggetto.copertina.quadrante = 'tratto';
    await fs.rm(arrivo, { recursive: true, force: true });
    r.sfondo.maschera = r.sfondo.attivo ? 'maschera.png' : undefined;
    for (const q of QUADRANTI) r.quadranti[q].file = `${q}.png`;
    // immagine finale: pixel e stampa massima a 300 dpi, per ogni immagine dell'oggetto
    const meta = await sharp(path.join(dir, 'tassonomie', img, `${QUADRANTI[0]}.png`)).metadata();
    voce.uscita = { larghezza: meta.width, altezza: meta.height, stampa_max_cm: stampaMaxCm(Math.max(meta.width, meta.height)) };
    r.creato_da ??= imp.archivista;
    r.creato_il ??= adesso();
    await scriviJson(path.join(dir, 'tassonomie', img, 'ricette.json'), r);

    if (!oggetto.copertina) {
      const princ = oggetto.immagini.find((i) => i.ruolo === 'principale')?.id ?? oggetto.immagini[0].id;
      if (princ === img) oggetto.copertina = { immagine: img, quadrante: 'silhouette-piena' };
    }
    const tutte = await Promise.all(oggetto.immagini.map((i) => fs.access(path.join(dir, 'tassonomie', i.id, 'ricette.json')).then(() => true, () => false)));
    if (tutte.every(Boolean) && 'abcd'.indexOf(oggetto.passo) < 2) oggetto.passo = 'c';
    dir = await salvaOggetto(radice, dir, oggetto, imp.archivista);
    await registro(dir, { da: imp.archivista, azione: 'tassonomia', immagine: img, preset: r.preset ?? null, rev: oggetto.revisione });
    return leggiOggetto(radice, uid);
  });
}

const esiste = (p) => fs.access(p).then(() => true, () => false);

/** Toglie i file delle varianti (`<q>--vN`) che non sono in `tenute`. */
async function togliVariantiOrfane(dir, img, tenute) {
  for (const [sotto, est] of [['tassonomie', '.png'], ['web', '.webp']]) {
    const d = path.join(dir, sotto, img);
    for (const f of await fs.readdir(d).catch(() => [])) {
      if (f.includes('--') && f.endsWith(est) && !tenute.has(f.slice(0, -est.length))) await fs.rm(path.join(d, f), { force: true });
    }
  }
}

/**
 * Scheda dell'archivio: nuovo ordine delle varianti di un quadrante. `ordine` elenca 'principale' e
 * gli id delle varianti; la prima diventa la predefinita (i suoi file prendono il posto di quelli del
 * quadrante), quelle che mancano si tolgono. Non ricalcola nulla: sposta solo i file.
 */
export async function ordinaVarianti(radice, uid, img, q, ordine) {
  if (!QUADRANTI.includes(q)) throw errore(400, 'Quadrante sconosciuto');
  return inFila(uid, async () => {
    let dir = await trovaCartella(radice, uid);
    const imp = await leggiImpostazioni(radice);
    const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
    if (!oggetto.immagini.some((i) => i.id === img)) throw errore(404, 'Immagine non trovata');
    const fileRicetta = path.join(dir, 'tassonomie', img, 'ricette.json');
    const r = migraRicetta(await leggiJson(fileRicetta).catch(() => { throw errore(404, 'Questa immagine non ha ancora le tassonomie'); }));
    const qd = r.quadranti[q];
    const voci = [{ chiave: 'principale', motore: qd.motore, parametri: qd.parametri, ...(qd.inverti ? { inverti: true } : {}) },
      ...(qd.alternative ?? []).map((a) => ({ ...a, chiave: a.id }))];
    if (!Array.isArray(ordine) || !ordine.length || new Set(ordine).size !== ordine.length) throw errore(400, 'Ordine delle varianti non valido');
    const nuove = ordine.map((k) => voci.find((v) => v.chiave === k) ?? (() => { throw errore(400, `Variante sconosciuta: ${k}`); })());
    const tass = (f) => path.join(dir, 'tassonomie', img, `${f}.png`), web = (f) => path.join(dir, 'web', img, `${f}.webp`);

    const prima = nuove[0];
    if (prima.chiave !== 'principale') {
      const f = fileVariante(q, prima.chiave);
      if (!(await esiste(tass(f))) || !(await esiste(web(f)))) throw errore(409, 'Questa variante non ha ancora la sua immagine: apri l\'elaborazione grafica e salva, poi riprova');
      const tieniPrincipale = ordine.includes('principale');
      const vecchia = nuove.find((v) => v.chiave === 'principale');
      if (tieniPrincipale) {
        vecchia.id = prossimoIdVariante({ alternative: voci.filter((v) => v.chiave !== 'principale') });
        await fs.rename(tass(q), tass(fileVariante(q, vecchia.id)));
        await fs.rename(web(q), web(fileVariante(q, vecchia.id)));
      }
      await fs.rename(tass(f), tass(q));
      await fs.rename(web(f), web(q));
    }
    const pulita = ({ chiave, ...v }) => v;
    const p = pulita(prima);
    r.quadranti[q] = { ...qd, motore: p.motore, parametri: p.parametri, inverti: !!p.inverti };
    delete r.quadranti[q].alternative;
    const resto = nuove.slice(1).map(pulita);
    if (resto.length) r.quadranti[q].alternative = resto;
    const tenute = new Set();
    for (const x of QUADRANTI) for (const a of r.quadranti[x].alternative ?? []) tenute.add(fileVariante(x, a.id));
    await togliVariantiOrfane(dir, img, tenute);
    await scriviJson(fileRicetta, schemaRicette.parse(r));
    dir = await salvaOggetto(radice, dir, oggetto, imp.archivista);
    await registro(dir, { da: imp.archivista, azione: 'varianti', immagine: img, quadrante: q, ordine, rev: oggetto.revisione });
    return leggiOggetto(radice, uid);
  });
}

// ---------- passo d: tag ----------

/** Voci normalizzate (cap. 4): minuscole, spazi ripuliti, forma Unicode unica. */
export const normalizzaVoce = (v) => String(v).normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
const normalizzaCampo = (k) => normalizzaVoce(k).replace(/[^a-z0-9àèéìòù]+/g, '_').replace(/^_+|_+$/g, '');

/** Sostituisce i tag di oggetto e immagini, registrando le voci rimosse e aggiornando il vocabolario. */
export async function aggiornaAggiunti(radice, uid, nuovi) {
  return inFila(uid, async () => {
    let dir = await trovaCartella(radice, uid);
    const imp = await leggiImpostazioni(radice);
    const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
    const vecchi = await leggiJson(path.join(dir, 'aggiunti.json'));
    const ids = new Set(oggetto.immagini.map((i) => i.id));

    const pulisci = (blocco) => {
      const o = {};
      for (const [k, voci] of Object.entries(blocco ?? {})) {
        const c = normalizzaCampo(k);
        const v = [...new Set((voci ?? []).map(normalizzaVoce).filter(Boolean))];
        if (c && v.length) o[c] = v;
      }
      return o;
    };
    const agg = { formato: 'cm-aggiunti/1', oggetto: pulisci(nuovi.oggetto), immagini: {}, rimossi: [...(vecchi.rimossi ?? [])] };
    for (const [id, b] of Object.entries(nuovi.immagini ?? {})) { if (ids.has(id)) { const p = pulisci(b); if (Object.keys(p).length) agg.immagini[id] = p; } }

    // voci rimosse → "rimossi", così un'unione non le resuscita (cap. 6)
    const ora = adesso(), rimosse = [], aggiunte = [];
    const confronta = (dove, prima, dopo) => {
      for (const [c, voci] of Object.entries(prima ?? {})) for (const v of voci) if (!dopo?.[c]?.includes(v)) rimosse.push({ dove, campo: c, voce: v, il: ora, da: imp.archivista });
      for (const [c, voci] of Object.entries(dopo ?? {})) for (const v of voci) if (!prima?.[c]?.includes(v)) aggiunte.push({ dove, campo: c, voce: v });
    };
    confronta('oggetto', vecchi.oggetto, agg.oggetto);
    for (const id of ids) confronta(id, vecchi.immagini?.[id], agg.immagini[id]);
    // una voce riaggiunta esce da "rimossi"
    agg.rimossi = agg.rimossi.filter((r) => !aggiunte.some((a) => a.dove === r.dove && a.campo === r.campo && a.voce === r.voce));
    agg.rimossi.push(...rimosse);

    schemaAggiunti.parse(agg);
    await scriviJson(path.join(dir, 'aggiunti.json'), agg);
    await aggiornaVocabolario(radice, agg);
    if (nuovi.passo === 'd' && oggetto.passo !== 'd') oggetto.passo = 'd';
    dir = await salvaOggetto(radice, dir, oggetto, imp.archivista);
    for (const a of aggiunte) await registro(dir, { da: imp.archivista, azione: 'tag-aggiungi', ...a, rev: oggetto.revisione });
    for (const r of rimosse) await registro(dir, { da: imp.archivista, azione: 'tag-rimuovi', dove: r.dove, campo: r.campo, voce: r.voce, rev: oggetto.revisione });
    return leggiOggetto(radice, uid);
  });
}

/** campi.json: aggiunge i campi nuovi (segnati "nuovo") e le voci usate per l'autocompletamento (D13). */
export async function aggiornaVocabolario(radice, agg) {
  return inFila('__campi', async () => {
    const f = percorsiArchivio(radice).campi;
    const campi = await leggiJson(f);
    const usa = (c, livello, voci) => {
      const d = campi.campi[c] ??= { etichetta: c[0].toUpperCase() + c.slice(1).replace(/_/g, ' '), livelli: [], nuovo: true };
      // un campo cancellato e poi usato di nuovo torna a esistere
      if (campi.cancellati?.includes(c)) campi.cancellati = campi.cancellati.filter((x) => x !== c);
      if (!d.livelli.includes(livello)) d.livelli.push(livello);
      d.voci_usate = [...new Set([...(d.voci_usate ?? []), ...voci])].sort((a, b) => a.localeCompare(b, 'it'));
    };
    for (const [c, v] of Object.entries(agg.oggetto)) usa(c, 'oggetto', v);
    for (const b of Object.values(agg.immagini)) for (const [c, v] of Object.entries(b)) usa(c, 'immagine', v);
    schemaCampi.parse(campi);
    await scriviJson(f, campi);
  });
}

// ---------- campi di catalogazione: cancellazione globale ----------

/** Ogni oggetto registrato: [cartella, oggetto.json, aggiunti.json]. */
async function tuttiGliAggiunti(radice) {
  const base = percorsiArchivio(radice).registrati;
  const out = [];
  for (const nome of (await fs.readdir(base).catch(() => [])).sort()) {
    if (nome.startsWith('.')) continue;
    const dir = path.join(base, nome);
    const o = await leggiJson(path.join(dir, 'oggetto.json'), null).catch(() => null);
    if (!o?.uid) continue;
    out.push({ dir, uid: o.uid });
  }
  return out;
}
const usaCampo = (a, c) => !!a?.oggetto?.[c] || Object.values(a?.immagini ?? {}).some((b) => b?.[c]);

/** Quanti oggetti usano un campo (per avvisare prima di cancellarlo). */
export async function usoCampo(radice, campo) {
  let n = 0;
  for (const { dir } of await tuttiGliAggiunti(radice)) {
    if (usaCampo(await leggiJson(path.join(dir, 'aggiunti.json'), null).catch(() => null), campo)) n++;
  }
  return { campo, oggetti: n };
}

/**
 * Cancella un campo di catalogazione da tutto l'archivio: dal vocabolario (campi.json, dove resta
 * fra i "cancellati" così i campi iniziali non ricompaiono) e dai tag di ogni oggetto e immagine.
 * Le voci tolte vanno in "rimossi", così un'unione con un altro archivio non le resuscita.
 */
export async function cancellaCampo(radice, campo) {
  const f = percorsiArchivio(radice).campi;
  await inFila('__campi', async () => {
    const campi = await leggiJson(f);
    if (!campi.campi[campo]) throw errore(404, 'Campo di catalogazione non trovato');
    delete campi.campi[campo];
    campi.cancellati = [...new Set([...(campi.cancellati ?? []), campo])];
    schemaCampi.parse(campi);
    await scriviJson(f, campi);
  });
  const imp = await leggiImpostazioni(radice);
  let toccati = 0;
  for (const { uid } of await tuttiGliAggiunti(radice)) {
    await inFila(uid, async () => {
      let dir = await trovaCartella(radice, uid);
      const agg = await leggiJson(path.join(dir, 'aggiunti.json'), null).catch(() => null);
      if (!usaCampo(agg, campo)) return;
      const ora = adesso();
      const togli = (dove, blocco) => {
        for (const voce of blocco?.[campo] ?? []) agg.rimossi = [...(agg.rimossi ?? []), { dove, campo, voce, il: ora, da: imp.archivista }];
        if (blocco) delete blocco[campo];
      };
      togli('oggetto', agg.oggetto);
      for (const [id, b] of Object.entries(agg.immagini ?? {})) { togli(id, b); if (!Object.keys(b).length) delete agg.immagini[id]; }
      schemaAggiunti.parse(agg);
      await scriviJson(path.join(dir, 'aggiunti.json'), agg);
      const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
      dir = await salvaOggetto(radice, dir, oggetto, imp.archivista);
      await registro(dir, { da: imp.archivista, azione: 'campo-cancella', campo, rev: oggetto.revisione });
      toccati++;
    });
  }
  return { campo, oggetti: toccati };
}

// ---------- conclusione ----------

export async function concludi(radice, uid) {
  return inFila(uid, async () => {
    let dir = await trovaCartella(radice, uid);
    const imp = await leggiImpostazioni(radice);
    const { oggetto, nativi, tassonomie } = await leggiOggetto(radice, uid);
    const c = controllo(oggetto, nativi, tassonomie);
    if (c.obbligatori.mancanti.length) throw errore(400, `Mancano dati obbligatori: ${c.obbligatori.mancanti.join(', ')}`);
    if (c.senza_tassonomie.length) throw errore(400, `Mancano le tassonomie di: ${c.senza_tassonomie.join(', ')}`);
    const primaVolta = oggetto.stato !== 'registrato';
    oggetto.stato = 'registrato';
    oggetto.passo = 'd';
    dir = await salvaOggetto(radice, dir, oggetto, imp.archivista);
    if (primaVolta) await registro(dir, { da: imp.archivista, azione: 'concludi', rev: oggetto.revisione });
    return leggiOggetto(radice, uid);
  });
}

/** File serviti al browser per un oggetto: tassonomie, anteprime web e il master (per il worker). */
export async function percorsoFile(radice, uid, rel) {
  const dir = await trovaCartella(radice, uid);
  const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
  const masters = oggetto.immagini.map((i) => i.master?.file).filter(Boolean);
  const ok = rel.startsWith('tassonomie/') || rel.startsWith('web/') || masters.includes(rel);
  if (!ok) throw errore(403, 'File non disponibile');
  return dentro(dir, rel);
}

// ---------- ritagli (cap. 4, D9) ----------

/** Immagine sorgente di un ritaglio: sempre un'immagine intera, mai un altro ritaglio. */
function sorgenteRitaglio(oggetto, id) {
  const img = oggetto.immagini.find((i) => i.id === id);
  if (!img) throw errore(404, 'Immagine non trovata');
  if (img.derivata_da) throw errore(400, 'Si ritaglia dall\'immagine intera, non da un altro ritaglio');
  if (!img.file?.startsWith('originali/')) throw errore(400, 'Originale non disponibile');
  return img;
}

/**
 * L'originale per l'interfaccia di ritaglio (l'unico punto in cui si vede, D9): JPEG orientato,
 * lato lungo ≤ 2000 px. Le coordinate del ritaglio restano in pixel dell'originale orientato.
 */
export async function anteprimaOriginale(radice, uid, id) {
  const dir = await trovaCartella(radice, uid);
  const img = sorgenteRitaglio(await leggiJson(path.join(dir, 'oggetto.json')), id);
  return sharp(path.join(dir, img.file)).rotate()
    .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer();
}

/**
 * Crea un ritaglio dall'originale: lavoro/<id>.png (mai ingrandito, ridotto oltre 4961 px),
 * voce in oggetto.json con derivata_da e rettangolo, voce in nativi.json con le sue caratteristiche.
 * Poi il ritaglio passa dai passi c (tassonomie) e d (tag) come un'immagine qualsiasi.
 */
export async function creaRitaglio(radice, uid, { da, x, y, w, h }) {
  return inFila(uid, async () => {
    let dir = await trovaCartella(radice, uid);
    const imp = await leggiImpostazioni(radice);
    const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
    const nativi = await leggiJson(path.join(dir, 'nativi.json'));
    const src = sorgenteRitaglio(oggetto, da);
    const ns = nativi.immagini.find((i) => i.id === da);
    const r = Object.fromEntries(Object.entries({ x, y, w, h }).map(([k, v]) => [k, Math.round(Number(v))]));
    if (Object.values(r).some((v) => !Number.isFinite(v)) || r.x < 0 || r.y < 0 || r.w < 1 || r.h < 1) throw errore(400, 'Rettangolo non valido');
    r.w = Math.min(r.w, ns.larghezza - r.x); r.h = Math.min(r.h, ns.altezza - r.y);
    if (r.w < 16 || r.h < 16) throw errore(400, 'Il ritaglio è troppo piccolo (almeno 16 × 16 pixel dell\'originale)');

    // lo stesso rettangolo (con qualche pixel di tolleranza) è lo stesso ritaglio (cap. 4)
    const toll = Math.max(4, Math.round(Math.max(ns.larghezza, ns.altezza) * 0.005));
    const uguale = oggetto.immagini.find((i) => i.derivata_da === da && i.ritaglio
      && ['x', 'y', 'w', 'h'].every((k) => Math.abs(i.ritaglio[k] - r[k]) <= toll));
    if (uguale) throw errore(409, `Questo ritaglio esiste già: ${uguale.id}`);

    const usati = oggetto.immagini.filter((i) => i.id.startsWith(`${da}-r`)).map((i) => Number(i.id.split('-r')[1]));
    const id = `${da}-r${String(Math.max(0, ...usati) + 1).padStart(2, '0')}`;
    const rel = `lavoro/${id}.png`;
    await fs.mkdir(path.join(dir, 'lavoro'), { recursive: true });
    const lato = Math.max(r.w, r.h), ridotto = lato > LATO_MASTER;
    let p = sharp(path.join(dir, src.file)).rotate().extract({ left: r.x, top: r.y, width: r.w, height: r.h });
    if (ridotto) p = p.resize({ width: LATO_MASTER, height: LATO_MASTER, fit: 'inside', kernel: 'lanczos3', withoutEnlargement: true });
    const info = await p.toColourspace('srgb').png({ compressionLevel: 6 }).toFile(path.join(dir, rel));
    const sha256 = await sha256File(path.join(dir, rel));

    oggetto.immagini.push({ id, file: rel, sha256, derivata_da: da, ritaglio: r, master: { file: rel, lato_lungo: Math.max(info.width, info.height), ridotto } });
    nativi.immagini.push({
      id, file_originale: ns.file_originale, sha256, formato: 'png', larghezza: r.w, altezza: r.h,
      megapixel: Math.round((r.w * r.h) / 1e4) / 100, peso_byte: info.size, dpi_dichiarati: ns.dpi_dichiarati ?? null, canali: info.channels,
      data_ripresa: ns.data_ripresa ?? null, fotocamera: ns.fotocamera ?? null,
      qualita: qualita(lato), stampa_max_cm: stampaMaxCm(lato), derivata_da: da,
    });
    schemaNativi.parse(nativi);
    await scriviJson(path.join(dir, 'nativi.json'), nativi);
    dir = await salvaOggetto(radice, dir, oggetto, imp.archivista);
    await registro(dir, { da: imp.archivista, azione: 'ritaglio', immagine: id, derivata_da: da, ritaglio: r, rev: oggetto.revisione });
    return { id, ...(await leggiOggetto(radice, uid)) };
  });
}

// ---------- raccolta dati: immagini aggiunte, tolte, principale, inquadratura ----------

const prossimoId = (oggetto) => {
  const n = oggetto.immagini.filter((i) => !i.derivata_da).map((i) => Number(i.id.slice(3)));
  return `img${String(Math.max(0, ...n) + 1).padStart(2, '0')}`;
};

/** Le tassonomie salvate di un'immagine non valgono più (immagine tolta o inquadratura cambiata). */
async function togliTassonomie(dir, id) {
  await fs.rm(path.join(dir, 'tassonomie', id), { recursive: true, force: true });
  await fs.rm(path.join(dir, 'web', id), { recursive: true, force: true });
}

/** Copertina coerente: sulla principale se ha le tassonomie, altrimenti nessuna. */
async function sistemaCopertina(dir, oggetto) {
  const ids = new Set(oggetto.immagini.map((i) => i.id));
  if (oggetto.copertina && ids.has(oggetto.copertina.immagine)) {
    try { await fs.access(path.join(dir, 'tassonomie', oggetto.copertina.immagine, 'ricette.json')); return; } catch { /* da rifare */ }
  }
  const princ = oggetto.immagini.find((i) => i.ruolo === 'principale') ?? oggetto.immagini[0];
  const ha = await fs.access(path.join(dir, 'tassonomie', princ.id, 'ricette.json')).then(() => true, () => false);
  oggetto.copertina = ha ? { immagine: princ.id, quadrante: oggetto.copertina?.quadrante && QUADRANTI.includes(oggetto.copertina.quadrante) ? oggetto.copertina.quadrante : 'silhouette-piena' } : null;
}

/** Aggiunge un'immagine a un oggetto già registrato: originale copiato byte per byte, nativi rilevati, master. */
export async function aggiungiImmagine(radice, uid, nome, buffer) {
  if (!buffer?.length) throw errore(400, 'File vuoto');
  return inFila(uid, async () => {
    let dir = await trovaCartella(radice, uid);
    const imp = await leggiImpostazioni(radice);
    const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
    const nativi = await leggiJson(path.join(dir, 'nativi.json'));
    const tmp = path.join(dir, `.in-arrivo-${Date.now()}`);
    await fs.writeFile(tmp, buffer);
    try {
      const r = await rileva(tmp);
      if (oggetto.immagini.some((i) => i.sha256 === r.nativi.sha256)) throw errore(409, 'Questa immagine c\'è già');
      const id = prossimoId(oggetto);
      const rel = `originali/${id}${ESTENSIONI[r.nativi.formato]}`;
      await fs.mkdir(path.join(dir, 'originali'), { recursive: true });
      await fs.rename(tmp, path.join(dir, rel));
      const master = await preparaMaster(dir, rel, id, r.nativi);
      oggetto.immagini.push({ id, file: rel, sha256: r.nativi.sha256, ...(oggetto.immagini.length ? {} : { ruolo: 'principale' }), master });
      nativi.immagini.push({ id, ...r.nativi, file_originale: path.basename(String(nome || r.nativi.file_originale)) });
      schemaNativi.parse(nativi);
      await scriviJson(path.join(dir, 'nativi.json'), nativi);
      dir = await salvaOggetto(radice, dir, oggetto, imp.archivista);
      await registro(dir, { da: imp.archivista, azione: 'immagine-aggiungi', immagine: id, rev: oggetto.revisione });
      return { id, ...(await leggiOggetto(radice, uid)) };
    } finally { await fs.rm(tmp, { force: true }); }
  });
}

/**
 * Toglie un'immagine (e i ritagli fatti da lei): originale, master, tassonomie, anteprime e tag.
 * Resta sempre almeno un'immagine.
 */
export async function togliImmagine(radice, uid, id) {
  return inFila(uid, async () => {
    let dir = await trovaCartella(radice, uid);
    const imp = await leggiImpostazioni(radice);
    const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
    const nativi = await leggiJson(path.join(dir, 'nativi.json'));
    const aggiunti = await leggiJson(path.join(dir, 'aggiunti.json'));
    const voce = oggetto.immagini.find((i) => i.id === id);
    if (!voce) throw errore(404, 'Immagine non trovata');
    const via = new Set([id, ...oggetto.immagini.filter((i) => i.derivata_da === id).map((i) => i.id)]);
    if (oggetto.immagini.every((i) => via.has(i.id))) throw errore(400, 'Un oggetto ha almeno un\'immagine: aggiungine un\'altra prima di togliere questa');
    for (const i of oggetto.immagini.filter((x) => via.has(x.id))) {
      for (const f of new Set([i.file, i.master?.file].filter(Boolean))) await fs.rm(dentro(dir, f), { force: true });
      await togliTassonomie(dir, i.id);
      delete aggiunti.immagini?.[i.id];
    }
    const eraPrincipale = voce.ruolo === 'principale';
    oggetto.immagini = oggetto.immagini.filter((i) => !via.has(i.id));
    nativi.immagini = nativi.immagini.filter((i) => !via.has(i.id));
    if (eraPrincipale) (oggetto.immagini.find((i) => !i.derivata_da) ?? oggetto.immagini[0]).ruolo = 'principale';
    await sistemaCopertina(dir, oggetto);
    schemaNativi.parse(nativi); schemaAggiunti.parse(aggiunti);
    await scriviJson(path.join(dir, 'nativi.json'), nativi);
    await scriviJson(path.join(dir, 'aggiunti.json'), aggiunti);
    dir = await salvaOggetto(radice, dir, oggetto, imp.archivista);
    await registro(dir, { da: imp.archivista, azione: 'immagine-togli', immagini: [...via], rev: oggetto.revisione });
    return leggiOggetto(radice, uid);
  });
}

/** Sceglie l'immagine principale (quella della copertina). */
export async function impostaPrincipale(radice, uid, id) {
  return inFila(uid, async () => {
    let dir = await trovaCartella(radice, uid);
    const imp = await leggiImpostazioni(radice);
    const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
    const voce = oggetto.immagini.find((i) => i.id === id);
    if (!voce) throw errore(404, 'Immagine non trovata');
    if (voce.derivata_da) throw errore(400, 'La principale è un\'immagine intera, non un ritaglio');
    for (const i of oggetto.immagini) { if (i.id === id) i.ruolo = 'principale'; else if (i.ruolo === 'principale') delete i.ruolo; }
    if (oggetto.copertina?.immagine !== id) oggetto.copertina = null;
    await sistemaCopertina(dir, oggetto);
    dir = await salvaOggetto(radice, dir, oggetto, imp.archivista);
    await registro(dir, { da: imp.archivista, azione: 'principale', immagine: id, rev: oggetto.revisione });
    return leggiOggetto(radice, uid);
  });
}

/**
 * Inquadratura di un'immagine intera: il master di lavoro diventa il rettangolo scelto dell'originale
 * (pixel dell'originale orientato); null torna all'immagine intera. Le tassonomie salvate vanno rifatte.
 */
export async function impostaInquadratura(radice, uid, id, rett) {
  return inFila(uid, async () => {
    let dir = await trovaCartella(radice, uid);
    const imp = await leggiImpostazioni(radice);
    const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
    const nativi = await leggiJson(path.join(dir, 'nativi.json'));
    const src = sorgenteRitaglio(oggetto, id);
    const ns = nativi.immagini.find((i) => i.id === id);
    let r = null;
    if (rett) {
      r = Object.fromEntries(['x', 'y', 'w', 'h'].map((k) => [k, Math.round(Number(rett[k]))]));
      if (Object.values(r).some((v) => !Number.isFinite(v)) || r.x < 0 || r.y < 0 || r.w < 1 || r.h < 1) throw errore(400, 'Rettangolo non valido');
      r.w = Math.min(r.w, ns.larghezza - r.x); r.h = Math.min(r.h, ns.altezza - r.y);
      if (r.w < 16 || r.h < 16) throw errore(400, 'L\'inquadratura è troppo piccola (almeno 16 × 16 pixel dell\'originale)');
      if (r.x === 0 && r.y === 0 && r.w === ns.larghezza && r.h === ns.altezza) r = null;
    }
    const vecchioMaster = src.master?.file;
    if (r) {
      src.master = await preparaMasterInquadrato(dir, src.file, id, r);
      src.inquadratura = r;
    } else {
      if (vecchioMaster?.startsWith('lavoro/')) await fs.rm(dentro(dir, vecchioMaster), { force: true });
      src.master = await preparaMaster(dir, src.file, id, ns);
      delete src.inquadratura;
    }
    await togliTassonomie(dir, id);
    delete src.uscita;
    await sistemaCopertina(dir, oggetto);
    dir = await salvaOggetto(radice, dir, oggetto, imp.archivista);
    await registro(dir, { da: imp.archivista, azione: 'inquadratura', immagine: id, inquadratura: r, rev: oggetto.revisione });
    return leggiOggetto(radice, uid);
  });
}

/** Miniatura di un'immagine dell'oggetto per la raccolta dati (dal master, già inquadrato). */
export async function miniaturaImmagine(radice, uid, id) {
  const dir = await trovaCartella(radice, uid);
  const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
  const voce = oggetto.immagini.find((i) => i.id === id);
  if (!voce?.master?.file) throw errore(404, 'Immagine non trovata');
  return sharp(dentro(dir, voce.master.file)).rotate()
    .resize({ width: 400, height: 400, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' }).jpeg({ quality: 80 }).toBuffer();
}

// ---------- eliminazione di un record ----------

/**
 * Elimina un record (registrato o in registrazione): la sua cartella esce da registrati/ e va in
 * archivio/eliminati/, con la data nel nome. Dall'archivio, dalle viste e dal sito sparisce;
 * i file restano lì e, se serve, si recupera rimettendo la cartella in registrati/.
 */
export async function eliminaOggetto(radice, uid) {
  return inFila(uid, async () => {
    const dir = await trovaCartella(radice, uid);
    const imp = await leggiImpostazioni(radice);
    const oggetto = await leggiJson(path.join(dir, 'oggetto.json'));
    await registro(dir, { da: imp.archivista, azione: 'elimina', rev: oggetto.revisione });
    const cestino = path.join(radice, 'eliminati');
    await fs.mkdir(cestino, { recursive: true });
    const quando = adesso().replace(/[:.]/g, '-');
    await fs.rename(dir, path.join(cestino, `${path.basename(dir)}__${quando}`));
    return { ok: true, codice: oggetto.codice };
  });
}
