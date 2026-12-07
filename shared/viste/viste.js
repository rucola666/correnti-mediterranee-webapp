// Motore delle viste (cap. 7 §1): filtro, ordinamento, raggruppamento su un indice dell'archivio.
// Funzioni pure, senza DOM: le usano la webapp, il sito statico e i test.
//
// Un "elemento" è un oggetto (livello oggetti) o una singola immagine (livello immagini):
//   { chiave, uid, immagine, dati }  dove dati = { uid, codice, titolo, tipo, stato, nativi, aggiunti, immagine? }
// I campi si indicano con un percorso: "tipo", "nativi.datazione.da", "aggiunti.soggetto".
// "nativi.*" e "aggiunti.*" indicano tutti i valori del blocco: servono per cercare "cane" ovunque.

export const VISTA_VUOTA = Object.freeze({
  formato: 'cm-vista/1',
  titolo: '',
  filtro: { tutti: [] },
  ordina: [{ campo: 'codice', verso: 'crescente' }],
  raggruppa: null,
  quadrante: 'silhouette-piena',
  livello: 'oggetti',
  layout: { tipo: 'griglia', colonne: 6 },
});

/** "Città" → "citta": confronto senza maiuscole né accenti. */
export const normalizza = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Da dove viene un valore: il catalogo (nativi) o noi (aggiunti). */
export const origineCampo = (campo) => (campo.startsWith('nativi') ? 'catalogo' : campo.startsWith('aggiunti') ? 'noi' : 'oggetto');

// ---------------------------------------------------------------- elementi

/** Trasforma l'indice (array di oggetti, vedi server/indice.js) negli elementi del livello scelto. */
export function elementi(indice, livello = 'oggetti') {
  const out = [];
  for (const o of indice) {
    const base = {
      uid: o.uid, codice: o.codice, titolo: o.titolo, tipo: o.tipo, stato: o.stato, modificato_il: o.modificato_il, pubblicabile: o.pubblicabile,
      decennio: decennio(o.nativi?.datazione?.da), nativi: o.nativi ?? {},
    };
    if (livello === 'immagini') {
      for (const i of o.immagini ?? []) {
        // un tag dell'oggetto vale per tutte le sue immagini; quelli dell'immagine solo per lei
        out.push({ chiave: `${o.uid}/${i.id}`, uid: o.uid, immagine: i, oggetto: o, dati: { ...base, immagine: i, aggiunti: unisciTag(o.aggiunti, i.aggiunti) } });
      }
    } else {
      const id = o.copertina?.immagine ?? o.immagini?.find((i) => i.ruolo === 'principale')?.id ?? o.immagini?.[0]?.id;
      const immagine = o.immagini?.find((i) => i.id === id) ?? null;
      // a livello oggetti contano anche i tag messi sulle singole immagini
      const tutti = (o.immagini ?? []).reduce((acc, i) => unisciTag(acc, i.aggiunti), o.aggiunti ?? {});
      out.push({ chiave: o.uid, uid: o.uid, immagine, oggetto: o, dati: { ...base, aggiunti: tutti } });
    }
  }
  return out;
}

function unisciTag(a = {}, b = {}) {
  const o = { ...a };
  for (const [k, v] of Object.entries(b ?? {})) o[k] = [...new Set([...(o[k] ?? []), ...v])];
  return o;
}

// ---------------------------------------------------------------- valori di un campo

/** Tutti i valori (stringhe o numeri) di un campo, con il percorso preciso da cui vengono. */
export function valori(dati, campo) {
  if (campo.endsWith('.*')) {
    const radice = campo.slice(0, -2);
    const out = [];
    foglie(prendi(dati, radice), radice, out);
    return out;
  }
  const v = prendi(dati, campo);
  if (v == null) return [];
  return (Array.isArray(v) ? v : [v]).filter((x) => x != null && typeof x !== 'object').map((valore) => ({ campo, valore }));
}

function prendi(o, percorso) {
  return percorso.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);
}

function foglie(v, percorso, out) {
  if (v == null) return;
  if (Array.isArray(v)) { for (const x of v) foglie(x, percorso, out); return; }
  if (typeof v === 'object') { for (const [k, x] of Object.entries(v)) foglie(x, `${percorso}.${k}`, out); return; }
  if (typeof v === 'string' || typeof v === 'number') out.push({ campo: percorso, valore: v });
}

// ---------------------------------------------------------------- confronti

/** "cane" trova "cane", "il cane nero", "Cane lupo", non "americane": confronto a inizio parola. */
export function contiene(valore, cercato) {
  const v = normalizza(valore), c = normalizza(cercato);
  if (!c) return true;
  let i = v.indexOf(c);
  while (i !== -1) {
    if (i === 0 || !/[a-z0-9]/.test(v[i - 1])) return true;
    i = v.indexOf(c, i + 1);
  }
  return false;
}

function verificaFoglia(cond, v) {
  if ('uguale' in cond) return normalizza(v) === normalizza(cond.uguale);
  if ('contiene' in cond) return contiene(v, cond.contiene);
  const n = typeof v === 'number' ? v : Number.parseFloat(v);
  if ('da' in cond || 'a' in cond) {
    if (!Number.isFinite(n)) return false;
    if ('da' in cond && n < cond.da) return false;
    if ('a' in cond && n > cond.a) return false;
    return true;
  }
  return true; // { campo } da solo: il campo esiste
}

/**
 * Verifica una condizione e raccoglie le corrispondenze (per mostrare "secondo il catalogo" / "secondo noi").
 * @returns {boolean}
 */
export function verifica(cond, dati, trovate = null) {
  if (!cond) return true;
  if (cond.tutti) {
    // tutte devono valere: le corrispondenze si tengono solo se l'insieme vale
    const locali = [];
    for (const c of cond.tutti) if (!verifica(c, dati, locali)) return false;
    trovate?.push(...locali);
    return true;
  }
  if (cond.qualsiasi) {
    if (!cond.qualsiasi.length) return true;
    let ok = false;
    for (const c of cond.qualsiasi) if (verifica(c, dati, trovate)) ok = true; // si continua: servono tutte le corrispondenze
    return ok;
  }
  if (cond.non) return !verifica(cond.non, dati);
  if (!cond.campo) return true;
  let ok = false;
  for (const x of valori(dati, cond.campo)) {
    if (verificaFoglia(cond, x.valore)) {
      ok = true;
      if (trovate && ('uguale' in cond || 'contiene' in cond)) trovate.push({ ...x, origine: origineCampo(x.campo) });
    }
  }
  return ok;
}

// ---------------------------------------------------------------- ordinamento e gruppi

function chiaveOrdine(dati, campo) {
  const v = valori(dati, campo)[0]?.valore;
  return v == null || v === '' ? null : v;
}

export function confronta(a, b) {
  if (a === b) return 0;
  if (a == null) return 1; // i valori mancanti in fondo
  if (b == null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'it', { numeric: true, sensitivity: 'base' });
}

/**
 * Applica una vista: filtra, ordina, raggruppa.
 * @returns {{ totale:number, gruppi: {titolo:string|null, elementi: object[]}[] }}
 *   Ogni elemento porta "corrispondenze": i valori che hanno fatto passare il filtro.
 */
export function applicaVista(indice, vista) {
  const v = { ...VISTA_VUOTA, ...vista };
  const scelti = [];
  for (const e of elementi(indice, v.livello)) {
    const trovate = [];
    if (!verifica(v.filtro, e.dati, trovate)) continue;
    scelti.push({ ...e, corrispondenze: dedup(trovate) });
  }
  const ordina = v.ordina?.length ? v.ordina : VISTA_VUOTA.ordina;
  scelti.sort((a, b) => {
    for (const { campo, verso } of ordina) {
      const ka = chiaveOrdine(a.dati, campo), kb = chiaveOrdine(b.dati, campo);
      // i mancanti restano in fondo anche in ordine decrescente
      let c = ka == null || kb == null ? confronta(ka, kb) : confronta(ka, kb) * (verso === 'decrescente' ? -1 : 1);
      if (c) return c;
    }
    return confronta(a.chiave, b.chiave);
  });
  return { totale: scelti.length, gruppi: raggruppa(scelti, v.raggruppa) };
}

function dedup(trovate) {
  const visti = new Set();
  return trovate.filter((x) => { const k = `${x.campo}|${x.valore}`; if (visti.has(k)) return false; visti.add(k); return true; });
}

/** Raggruppa per il valore di un campo. Con più valori (es. tag) un elemento compare in ogni gruppo. */
export function raggruppa(lista, campo) {
  if (!campo) return [{ titolo: null, elementi: lista }];
  const gruppi = new Map();
  const senza = [];
  for (const e of lista) {
    const vs = [...new Set(valori(e.dati, campo).map((x) => String(x.valore)))];
    if (!vs.length) senza.push(e);
    for (const x of vs) (gruppi.get(x) ?? gruppi.set(x, []).get(x)).push(e);
  }
  const out = [...gruppi.entries()].sort(([a], [b]) => confronta(isNaN(a) ? a : Number(a), isNaN(b) ? b : Number(b)))
    .map(([titolo, elementi]) => ({ titolo, elementi }));
  if (senza.length) out.push({ titolo: null, elementi: senza });
  return out;
}

/** Valori presenti di un campo con il loro numero, per i filtri a scelta (faccette). */
export function faccette(indice, campo, livello = 'oggetti') {
  const conta = new Map();
  for (const e of elementi(indice, livello)) {
    for (const v of new Set(valori(e.dati, campo).map((x) => String(x.valore)))) conta.set(v, (conta.get(v) ?? 0) + 1);
  }
  return [...conta.entries()].sort((a, b) => b[1] - a[1] || confronta(a[0], b[0])).map(([valore, n]) => ({ valore, n }));
}

/** Decennio di un anno (per la sequenza nel tempo). */
export const decennio = (anno) => (Number.isFinite(anno) ? Math.floor(anno / 10) * 10 : null);
