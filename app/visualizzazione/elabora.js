// Elaborazione grafica dal vivo per la tavola: gli stessi motori delle tassonomie (shared/tassonomie/motori.js),
// applicati al master dell'immagine ridotto. Il risultato è sempre un'immagine trattata, mai la fotografia:
// il master serve solo come materia prima e non compare mai nella pagina.

import { api } from '/comune.js';
import { creaContesto, esegui, dipingi } from '/shared/tassonomie/motori.js';

const LATO = 1400;               // lato lungo del calcolo: basta per stampare a tutta pagina
const datiOggetto = new Map();   // uid → Promise<dati dell'oggetto>
const sorgenti = new Map();      // uid/img → Promise<{ id: ImageData, s, maschera }>
const contesti = new Map();      // uid/img/canale/pre → contesto dei motori
const risultati = new Map();     // chiave completa → Promise<url del blob>

export const leggiOggetto = (uid) => {
  if (!datiOggetto.has(uid)) datiOggetto.set(uid, api('GET', `/oggetti/${uid}`).catch((e) => { datiOggetto.delete(uid); throw e; }));
  return datiOggetto.get(uid);
};

/** La ricetta salvata nell'archivio per un'immagine (o null). */
export async function ricettaDi(uid, img) {
  return (await leggiOggetto(uid)).tassonomie?.[img] ?? null;
}

async function bitmap(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Immagine non disponibile (${r.status})`);
  return createImageBitmap(await r.blob());
}

function pixel(bmp, w, h) {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, w, h);
  return g.getImageData(0, 0, w, h);
}

async function sorgente(uid, img) {
  const k = `${uid}/${img}`;
  if (!sorgenti.has(k)) {
    sorgenti.set(k, (async () => {
      const d = await leggiOggetto(uid);
      const voce = d.oggetto.immagini.find((i) => i.id === img);
      const url = voce?.master?.file ? `/file/${uid}/${voce.master.file}` : `/api/oggetti/${uid}/originale?img=${img}`;
      const bmp = await bitmap(url);
      const k2 = Math.min(1, LATO / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * k2)), h = Math.max(1, Math.round(bmp.height * k2));
      const id = pixel(bmp, w, h);
      // sfondo tolto nell'archivio: la sua maschera (1 = soggetto) porta lo sfondo a carta anche qui
      let maschera = null;
      if (d.tassonomie?.[img]?.sfondo?.attivo) {
        try {
          const m = pixel(await bitmap(`/file/${uid}/web/${img}/maschera.webp?r=${d.oggetto.revisione ?? 0}`), w, h).data;
          maschera = new Float32Array(w * h);
          for (let i = 0; i < maschera.length; i++) maschera[i] = m[4 * i] / 255;
        } catch { maschera = null; }
      }
      // i parametri dei motori sono alla scala dell'anteprima (lato 1000): s li riporta a questa misura
      return { id, s: Math.max(w, h) / 1000, maschera };
    })().catch((e) => { sorgenti.delete(k); throw e; }));
  }
  return sorgenti.get(k);
}

/**
 * Calcola un'elaborazione e restituisce l'URL di un PNG (in memoria).
 * @param {{uid:string, img:string, motore:string, parametri:object, canale?:string, pre?:number, inverti?:boolean}} r
 * @param {{inchiostro:string, carta:string}} colori
 */
export function elabora(r, colori) {
  const chiave = JSON.stringify([r.uid, r.img, r.motore, r.parametri, r.canale, r.pre, !!r.inverti, colori]);
  if (!risultati.has(chiave)) {
    if (risultati.size > 60) { for (const [k, p] of [...risultati].slice(0, 20)) { risultati.delete(k); p.then((u) => URL.revokeObjectURL(u)).catch(() => {}); } }
    risultati.set(chiave, (async () => {
      const src = await sorgente(r.uid, r.img);
      const kc = `${r.uid}/${r.img}/${r.canale ?? 'l'}/${r.pre ?? 0}`;
      if (!contesti.has(kc)) {
        if (contesti.size > 6) contesti.clear();
        contesti.set(kc, creaContesto(src.id, src.s, { canale: r.canale ?? 'l', preSfocatura: r.pre ?? 0, maschera: src.maschera }));
      }
      const ctx = contesti.get(kc);
      const ris = esegui(ctx, r.motore, r.parametri);
      const rgba = dipingi(ris, !!r.inverti, colori.inchiostro, colori.carta);
      const c = new OffscreenCanvas(src.id.width, src.id.height);
      c.getContext('2d').putImageData(new ImageData(rgba, src.id.width, src.id.height), 0, 0);
      return URL.createObjectURL(await c.convertToBlob({ type: 'image/png' }));
    })().catch((e) => { risultati.delete(chiave); throw e; }));
  }
  return risultati.get(chiave);
}
