// Tappa 5: il PDF è A3 esatto e le immagini non sono mai ingrandite oltre la risoluzione reale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { impagina, A3, pixelTassonomia, massimoPt } from '../shared/stampa/impagina.js';
import { creaPdf } from '../shared/stampa/pdf.js';
import { applicaVista } from '../shared/viste/viste.js';

// archivio finto: immagini grandi, medie e una piccola (400 px, come NAM Atene)
const lati = [[6000, 4000], [763, 999], [400, 300], [2400, 3200], [4961, 4961], [1200, 900], [500, 800]];
const indice = Array.from({ length: 30 }, (_, i) => {
  const [w, h] = lati[i % lati.length];
  return {
    uid: `U${i}`, codice: `RO-A-CP-${String(i + 1).padStart(3, '0')}`, titolo: `Oggetto numero ${i + 1} con un titolo piuttosto lungo da troncare`,
    tipo: i % 2 ? 'ObjA' : 'ObjF', stato: 'registrato', revisione: 1,
    nativi: { fonte: { sigla: i % 3 ? 'CP' : 'ICCD' }, datazione: i % 4 ? { da: 1880 + i * 4, a: 1880 + i * 4 } : undefined },
    aggiunti: {}, immagini: [{ id: 'img01', ruolo: 'principale', larghezza: w, altezza: h, tassonomie: true }],
  };
});

const vicino = (a, b, eps = 0.01) => Math.abs(a - b) < eps;
function controlla(imp, orizzontale = false) {
  assert.ok(vicino(imp.larghezza, orizzontale ? A3.altezza : A3.larghezza));
  assert.ok(vicino(imp.altezza, orizzontale ? A3.larghezza : A3.altezza));
  let immagini = 0;
  for (const p of imp.pagine) for (const z of p.pezzi) {
    if (z.tipo !== 'immagine') continue;
    immagini++;
    const max = massimoPt(z.px);
    assert.ok(z.w <= max.w + 0.01 && z.h <= max.h + 0.01, `${z.elemento.chiave} ingrandita: ${z.w}×${z.h} > ${max.w}×${max.h}`);
    assert.ok(z.x >= 39.9 && z.y >= 39.9 && z.x + z.w <= imp.larghezza - 39.9 && z.y + z.h <= imp.altezza - 39.9, `${z.elemento.chiave} fuori dai margini`);
    assert.ok(vicino(z.w / z.h, z.px.w / z.px.h, 0.02), 'proporzioni alterate');
  }
  return immagini;
}

test('griglia, tavola, sequenza: A3 esatto, mai oltre 300 dpi, dentro i margini', () => {
  for (const tipo of ['griglia', 'tavola', 'sequenza']) {
    for (const orientamento of ['verticale', 'orizzontale']) {
      const vista = { layout: { tipo, colonne: tipo === 'griglia' ? 5 : 4 }, raggruppa: tipo === 'sequenza' ? 'decennio' : 'nativi.fonte.sigla' };
      const r = applicaVista(indice, vista);
      const imp = impagina(r.gruppi, vista, { orientamento, titolo: 'Prova', sottotitolo: '30 oggetti' });
      assert.equal(controlla(imp, orientamento === 'orizzontale'), 30, `${tipo} ${orientamento}`);
      assert.ok(imp.pagine.length >= 1);
    }
  }
});

test('un\'immagine di 400 px non supera 96 pt (400 px a 300 dpi)', () => {
  const r = applicaVista(indice.slice(2, 3), {});
  const imp = impagina(r.gruppi, { layout: { tipo: 'griglia', colonne: 1 } });
  const z = imp.pagine[0].pezzi.find((x) => x.tipo === 'immagine');
  assert.ok(vicino(z.w, 96) && vicino(z.h, 72));
  assert.deepEqual(pixelTassonomia({ larghezza: 6000, altezza: 4000 }), { w: 4961, h: 3307 });
});

test('PDF completo con pdf-lib: pagine A3, font incorporati, immagini inserite', async () => {
  const vista = { layout: { tipo: 'griglia', colonne: 6 } };
  const r = applicaVista(indice.slice(0, 8), vista);
  const imp = impagina(r.gruppi, vista, { titolo: 'Città e Ἀθῆναι', sottotitolo: 'àèìòù', piede: 'Correnti Mediterranee' });
  const font = (f) => readFileSync(new URL(`../shared/stile/font/pdf/${f}.ttf`, import.meta.url));
  let chiamate = 0;
  const byte = await creaPdf(imp, {
    font: { regolare: font('Inter-Regular'), evidenza: font('Inter-SemiBold'), dato: font('JetBrainsMono-Regular') },
    colori: { testo: '#0F1215', secondario: '#444B54' },
    corpi: { titolo: 24, sottotitolo: 14, testo: 10, didascalia: 8, dato: 8 },
    immagine: async (z) => { chiamate++; return sharp({ create: { width: 40, height: 30, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0.5 } } }).toColourspace('b-w').png().toBuffer(); },
  });
  assert.equal(chiamate, 8);
  const pdf = await PDFDocument.load(byte);
  for (const p of pdf.getPages()) {
    const { width, height } = p.getSize();
    assert.ok(vicino(width, A3.larghezza) && vicino(height, A3.altezza));
  }
});
