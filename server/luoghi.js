// Luogo di rinvenimento, luogo di conservazione, cultura di origine: i tre campi che da dicembre 2026
// sostituiscono "luogo". Qui si leggono dai metadati del candidato, dove ci sono:
// - ICCD: il record porta solo il luogo di conservazione; provenienza e ambito culturale stanno, per
//   alcune schede, solo nel PDF (allegati/scheda-iccd.pdf);
// - musei: luogo di scavo, museo e cultura arrivano nei nativi o nel record grezzo (fonte/raw.json).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { leggiJson, scriviJson } from './fs-sicuro.js';

const testo = (v) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s && !/^n\.?r\.?(\s|$)/i.test(s) ? s : null; };
const catalogo = (valore, ruolo) => ({ valore, ...(ruolo ? { ruolo } : {}), origine: 'catalogo' });
const MUSEI = {
  MdL: 'Musée du Louvre, Parigi', BM: 'British Museum, Londra',
  NAM: 'Museo Archeologico Nazionale, Atene', GEM: 'Grand Egyptian Museum, Giza',
};

/**
 * Il vecchio "luogo" passa al campo giusto quando il suo ruolo è noto (conservazione). Quello scritto a
 * mano, senza ruolo, resta dov'è: lo assegna l'archivista. Modifica `d`; true se è cambiato qualcosa.
 */
export function dividiLuogo(d) {
  if (d?.luogo?.ruolo !== 'conservazione') return false;
  const { ruolo, ...l } = d.luogo;
  if (l.valore && d.luogo_conservazione === undefined) d.luogo_conservazione = l;
  delete d.luogo;
  return true;
}

/** Testo di una scheda ICCD in PDF → provenienza e ambito culturale, dove compilati. */
export function daSchedaIccd(pagine) {
  const voci = [];
  for (const riga of pagine.split('\n').map((r) => r.trim())) {
    if (!riga || /^Pagina \d+ di \d+$/.test(riga)) continue;
    const m = riga.match(/^([A-Z]{2,5}) - (.*)$/);
    if (m) voci.push([m[1], m[2]]); else if (voci.length) voci.at(-1)[1] += ` ${riga}`;
  }
  const senza = (v, etichetta) => testo(v.replace(etichetta, ''));
  // ogni blocco TCL è un'altra localizzazione: contano rinvenimento e provenienza, non i depositi
  const luoghi = [];
  let l = null;
  for (const [k, v] of voci) {
    if (k === 'TCL') luoghi.push(l = { tipo: v.replace(/^Tipo di localizzazione/i, '').toLowerCase() });
    else if (!/^PR/.test(k)) { if (k !== 'LA') l = null; }
    else if (!l) continue;
    else if (k === 'PRVS') l.stato = senza(v, /^Stato/);
    else if (k === 'PRVP') l.provincia = senza(v, /^Provincia/);
    else if (k === 'PRVC') l.comune = senza(v.replace(/PRVE.*$/, ''), /^Comune/);
    else if (k === 'PRVL') l.localita = senza(v, /^Località/);
    else if (k === 'PRCM') l.raccolta = senza(v, /^Denominazione( raccolta)?/);
  }
  const nome = (x) => {
    const loc = x.localita && x.localita.toLowerCase() !== x.comune?.toLowerCase() ? x.localita : null;
    const comune = x.comune ? `${x.comune}${x.provincia ? ` (${x.provincia})` : ''}` : null;
    return [loc, comune].filter(Boolean).join(', ') || null;
  };
  const trovato = luoghi.find((x) => /rinvenimento|reperimento|ritrovamento/.test(x.tipo) && nome(x));
  // una raccolta da cui l'oggetto è passato è storia collezionistica, non un luogo di rinvenimento
  const provenienza = luoghi.find((x) => /provenienza/.test(x.tipo) && !x.raccolta && nome(x));
  const ambiti = [...new Set(voci.filter(([k]) => k === 'ATBD').map(([, v]) => senza(v, /^Denominazione/)).filter(Boolean))];
  return {
    ...(trovato ? { luogo_rinvenimento: catalogo(nome(trovato)) } : provenienza ? { luogo_rinvenimento: catalogo(nome(provenienza), 'provenienza') } : {}),
    ...(ambiti.length ? { cultura: catalogo(ambiti.join(', ')) } : {}),
  };
}

async function testoPdf(file) {
  const dati = await fs.readFile(file).catch(() => null);
  if (!dati) return '';
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const lettura = pdfjs.getDocument({ data: new Uint8Array(dati), verbosity: 0 });
  try {
    const pdf = await lettura.promise;
    let out = '';
    for (let p = 1; p <= pdf.numPages; p++) {
      const c = await (await pdf.getPage(p)).getTextContent();
      out += `${c.items.map((x) => x.str + (x.hasEOL ? '\n' : '')).join('')}\n`;
    }
    return out;
  } finally { await lettura.destroy(); }
}

/** Dai nativi e dal record grezzo di un museo. */
export function daMuseo(nativi, grezzo) {
  const out = {}, p = nativi.artefatto?.provenienza ?? {}, r = grezzo?.raw_source_data ?? {};
  const scoperta = testo(p.place_of_discovery ?? r.placeOfDiscovery);
  // British Museum: "Excavated/Findspot: North Palace, Room C Panel 20Asia: Middle East: …" (il sito
  // attacca al luogo la sua gerarchia geografica); "Made in" e simili non sono luoghi di rinvenimento
  const bm = testo(p.place)?.match(/^(Excavated\/Findspot|Found\/Acquired):\s*(.+)$/i);
  if (scoperta) out.luogo_rinvenimento = catalogo(scoperta);
  else if (bm) {
    const luogo = testo(bm[2].split(/(?<=\S)(?=(?:Asia|Africa|Europe|Americas|Oceania): )/)[0]);
    if (luogo) out.luogo_rinvenimento = catalogo(luogo, /^Found/i.test(bm[1]) ? 'provenienza' : null);
  }
  // un oggetto in deposito altrove sta dove dice la posizione attuale, non nel museo che lo possiede
  const dove = testo(r.longTermLoanTo) ? testo(r.currentLocation) : null;
  const museo = dove ?? MUSEI[nativi.fonte?.sigla];
  if (museo && nativi.fonte?.tipo === 'catalogo') out.luogo_conservazione = catalogo(museo);
  return out;
}

/**
 * Completa nei nativi i tre campi con quello che dicono i metadati nella cartella `dir` (del candidato
 * o dell'oggetto). Non tocca mai un campo già presente, neanche se svuotato a mano (null).
 */
export async function completaLuoghi(nativi, dir) {
  const d = (nativi.descrizione ??= {});
  let cambiato = dividiLuogo(d);
  let trovati = {};
  try {
    trovati = nativi.fonte?.sigla === 'ICCD'
      ? daSchedaIccd(await testoPdf(path.join(dir, 'allegati', 'scheda-iccd.pdf')))
      : daMuseo(nativi, await leggiJson(path.join(dir, 'fonte', 'raw.json'), null));
  } catch (e) { console.warn(`Metadati non letti in ${path.basename(dir)}: ${e.message}`); }
  for (const [k, v] of Object.entries(trovati)) if (d[k] === undefined) { d[k] = v; cambiato = true; }
  return cambiato;
}

/** Una volta sola per archivio: gli oggetti già registrati passano ai tre campi. */
const MIGRAZIONE_LUOGHI = 'luoghi-2026-12';
export async function migraLuoghi(p, campi) {
  if (campi.migrazioni?.includes(MIGRAZIONE_LUOGHI)) return false;
  for (const nome of await fs.readdir(p.registrati).catch(() => [])) {
    const dir = path.join(p.registrati, nome), f = path.join(dir, 'nativi.json');
    const n = await leggiJson(f, null).catch(() => null);
    if (n && await completaLuoghi(n, dir)) await scriviJson(f, n);
  }
  campi.migrazioni = [...(campi.migrazioni ?? []), MIGRAZIONE_LUOGHI];
  return true;
}
