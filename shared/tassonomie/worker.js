// Web Worker delle tassonomie (A3): tutta l'elaborazione fuori dal thread principale,
// disegno diretto su OffscreenCanvas trasferiti dall'interfaccia.
//
// Messaggi in entrata:
//   { tipo: 'tele', tele: { [quadrante|'maschera']: OffscreenCanvas } }
//   { tipo: 'carica', bitmap: ImageBitmap, lato_anteprima, lato_master_max }
//   { tipo: 'contesto', globali, sfondo }           → ricostruisce maschera e contesto
//   { tipo: 'calcola', quadrante, motore, parametri, inverti, inchiostro, carta }
//   { tipo: 'pieno', ricetta }                        → calcolo a piena risoluzione (PNG)
// Messaggi in uscita: 'caricata', 'calcolato', 'maschera', 'avanzamento', 'pieno', 'errore'.

import { creaContesto, esegui, dipingi } from './motori.js';
import { calcolaMaschera, mascheraInRgba } from './sfondo.js';

const QUADRANTI = ['silhouette-piena', 'silhouette-contorno', 'mezzitoni', 'tratto'];

/** Sfondo tolto → trasparente nei PNG (predefinito), oppure carta se l'utente lo sceglie. */
const trasparente = (sf) => !!sf?.attivo && sf.trasparente !== false;

let tele = {};
let sorgente = null;            // ImageBitmap già orientata (EXIF applicato da createImageBitmap)
let anteprima = null;           // ImageData dell'anteprima
let master = null;              // { larghezza, altezza, lato_lungo, ridotto }
let ctx = null;                 // contesto dei motori sull'anteprima
let maschera = null;            // Float32Array dell'anteprima, o null
let contestoAttuale = null;
const daCalcolare = new Map();  // quadrante → ultima richiesta (le richieste vecchie si scartano)
let programmato = false;

const disegna = (canvas, w, h, rgba) => {
  if (!canvas) return;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  canvas.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
};

function pixel(bitmap, w, h) {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(bitmap, 0, 0, w, h);
  return g.getImageData(0, 0, w, h);
}

/** Dimensioni ridotte al lato lungo `max`, MAI ingrandite (D7). */
function riduci(W, H, max) {
  const k = Math.min(1, max / Math.max(W, H));
  return [Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k))];
}

function costruisciContesto() {
  if (!anteprima || !contestoAttuale) return;
  const { globali, sfondo } = contestoAttuale;
  maschera = sfondo?.attivo ? calcolaMaschera(anteprima, 1, sfondo) : null;
  ctx = creaContesto(anteprima, 1, { canale: globali.canale, preSfocatura: globali.pre_sfocatura, maschera });
  const w = anteprima.width, h = anteprima.height;
  if (maschera) disegna(tele.maschera, w, h, mascheraInRgba(maschera));
  postMessage({ tipo: 'maschera', attiva: !!maschera, istogramma: Array.from(ctx.hist) });
  programma();
}

function programma() {
  if (programmato) return;
  programmato = true;
  setTimeout(elabora, 0);
}

function elabora() {
  programmato = false;
  if (!ctx) return;
  for (const [q, r] of daCalcolare) {
    daCalcolare.delete(q);
    const t0 = performance.now();
    const res = esegui(ctx, r.motore, r.parametri);
    const rgba = dipingi(res, r.inverti, r.inchiostro, r.carta, null, trasparente(contestoAttuale?.sfondo) ? maschera : null);
    disegna(tele[q], ctx.w, ctx.h, rgba);
    postMessage({ tipo: 'calcolato', quadrante: q, ms: performance.now() - t0, T: res.T ?? null, seq: r.seq });
  }
}

async function pienaRisoluzione(ricetta) {
  const [w, h] = [master.larghezza, master.altezza];
  const s = w / anteprima.width;
  const passi = QUADRANTI.length + (ricetta.sfondo?.attivo ? 2 : 1);
  let fatto = 0;
  const avanza = (cosa) => postMessage({ tipo: 'avanzamento', fatto: ++fatto, totale: passi, cosa });

  let id = pixel(sorgente, w, h);
  avanza('master');
  const file = {};
  let m = null;
  if (ricetta.sfondo?.attivo) {
    m = calcolaMaschera(id, s, ricetta.sfondo);
    file['maschera.png'] = await png(w, h, mascheraInRgba(m));
    avanza('maschera');
  }
  const g = ricetta.globali;
  let c = creaContesto(id, s, { canale: g.canale, preSfocatura: g.pre_sfocatura, maschera: m });
  id = null; // libera la memoria: da qui servono solo il grigio e la maschera
  const alfa = trasparente(ricetta.sfondo) ? m : null;
  for (const q of QUADRANTI) {
    const r = ricetta.quadranti[q];
    const res = esegui(c, r.motore, r.parametri);
    file[r.file ?? `${q}.png`] = await png(w, h, dipingi(res, r.inverti, g.inchiostro, g.carta, null, alfa));
    c.libera();
    avanza(q);
  }
  c = null; m = null;
  return file;
}

async function png(w, h, rgba) {
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
  return c.convertToBlob({ type: 'image/png' });
}

onmessage = async ({ data: msg }) => {
  try {
    switch (msg.tipo) {
      case 'tele':
        tele = { ...tele, ...msg.tele };
        break;
      case 'carica': {
        sorgente?.close?.();
        sorgente = msg.bitmap;
        const W = sorgente.width, H = sorgente.height;
        const [mw, mh] = riduci(W, H, msg.lato_master_max ?? 4961);
        master = { larghezza: mw, altezza: mh, lato_lungo: Math.max(mw, mh), ridotto: Math.max(mw, mh) < Math.max(W, H), originale: { larghezza: W, altezza: H } };
        const [pw, ph] = riduci(mw, mh, msg.lato_anteprima ?? 1000);
        anteprima = pixel(sorgente, pw, ph);
        costruisciContesto();
        postMessage({ tipo: 'caricata', anteprima: { larghezza: pw, altezza: ph }, master });
        break;
      }
      case 'contesto':
        contestoAttuale = { globali: msg.globali, sfondo: msg.sfondo };
        costruisciContesto();
        break;
      case 'calcola':
        daCalcolare.set(msg.quadrante, msg);
        programma();
        break;
      case 'pieno': {
        const t0 = performance.now();
        const file = await pienaRisoluzione(msg.ricetta);
        postMessage({ tipo: 'pieno', file, master, ms: performance.now() - t0 });
        break;
      }
    }
  } catch (e) {
    postMessage({ tipo: 'errore', messaggio: e?.message ?? String(e), per: msg.tipo });
  }
};
