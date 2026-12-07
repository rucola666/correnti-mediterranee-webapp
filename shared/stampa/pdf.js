// Generazione del PDF A3 con pdf-lib (D14). Riceve l'impaginazione già calcolata (impagina.js)
// e due fonti esterne: i byte dei font e una funzione che fornisce il PNG di ogni immagine.
// Gira nel browser (webapp) e in Node (test), senza DOM.

import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

const colore = (hex) => {
  const n = Number.parseInt(String(hex).trim().replace('#', ''), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/**
 * @param {object} imp          risultato di impagina()
 * @param {object} p
 * @param {{regolare:Uint8Array, evidenza:Uint8Array, dato:Uint8Array}} p.font
 * @param {(pezzo:object) => Promise<Uint8Array>} p.immagine  PNG da inserire (mai più grande del necessario)
 * @param {{testo:string, secondario:string}} p.colori       dai token di stile.css
 * @param {object} p.corpi        corpi in punti dei cinque stili
 * @param {{titolo?:string, autore?:string}} [p.metadati]
 * @param {(fatti:number, totale:number) => void} [p.avanza]
 */
export async function creaPdf(imp, { font, immagine, colori, corpi, metadati = {}, avanza }) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [regolare, evidenza, dato] = await Promise.all([font.regolare, font.evidenza, font.dato].map((b) => doc.embedFont(b, { subset: false })));
  // niente sottoinsieme: con questi font il sottoinsieme di fontkit perde dei glifi (verificato); costa ~400 KB
  const stili = {
    titolo: { font: evidenza, corpo: corpi.titolo, colore: colore(colori.testo) },
    sottotitolo: { font: evidenza, corpo: corpi.sottotitolo, colore: colore(colori.testo) },
    testo: { font: regolare, corpo: corpi.testo, colore: colore(colori.testo) },
    didascalia: { font: regolare, corpo: corpi.didascalia, colore: colore(colori.secondario) },
    dato: { font: dato, corpo: corpi.dato, colore: colore(colori.testo) },
  };
  doc.setTitle(metadati.titolo ?? 'Correnti Mediterranee');
  if (metadati.autore) doc.setAuthor(metadati.autore);
  doc.setCreator('Correnti Mediterranee · archivio visivo');
  doc.setProducer('pdf-lib');

  /** Tronca con "…" alla larghezza disponibile. */
  const adattaTesto = (testo, s, max) => {
    let t = String(testo ?? '').replace(/\s+/g, ' ').trim();
    if (!max || s.font.widthOfTextAtSize(t, s.corpo) <= max) return t;
    while (t.length > 1 && s.font.widthOfTextAtSize(`${t}…`, s.corpo) > max) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  };

  const totale = imp.pagine.reduce((n, p) => n + p.pezzi.filter((x) => x.tipo === 'immagine').length, 0);
  let fatti = 0;
  const giaInserite = new Map();
  for (const p of imp.pagine) {
    const pagina = doc.addPage([imp.larghezza, imp.altezza]);
    for (const z of p.pezzi) {
      if (z.tipo === 'immagine') {
        const chiave = z.chiave ?? `${z.elemento.chiave}|${z.w.toFixed(1)}`;
        let png = giaInserite.get(chiave);
        if (!png) {
          const byte = await immagine(z);
          png = byte ? await doc.embedPng(byte) : null;
          giaInserite.set(chiave, png);
        }
        const yPdf = imp.altezza - z.y - z.h;
        if (png) pagina.drawImage(png, { x: z.x, y: yPdf, width: z.w, height: z.h });
        else pagina.drawRectangle({ x: z.x, y: yPdf, width: z.w, height: z.h, borderColor: colore(colori.secondario), borderWidth: 0.5, borderDashArray: [2, 2] });
        avanza?.(++fatti, totale);
      } else {
        const s = stili[z.stile] ?? stili.testo;
        const testo = adattaTesto(z.testo, s, z.larghezzaMax);
        if (!testo) continue;
        const x = z.allinea === 'destra' ? z.x - s.font.widthOfTextAtSize(testo, s.corpo) : z.x;
        pagina.drawText(testo, { x, y: imp.altezza - z.y, size: s.corpo, font: s.font, color: s.colore });
      }
    }
  }
  return doc.save();
}
