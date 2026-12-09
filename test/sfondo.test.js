import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcolaMaschera } from '../shared/tassonomie/sfondo.js';
import { creaContesto, esegui } from '../shared/tassonomie/motori.js';

// fondo grigio chiaro leggermente rumoroso, disco scuro al centro
function disco(w = 200, h = 150) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = 4 * (y * w + x), dentro = Math.hypot(x - w / 2, y - h / 2) < 40, v = dentro ? 70 : 225 + ((x * 7 + y * 13) % 9) - 4;
    data[k] = data[k + 1] = data[k + 2] = v; data[k + 3] = 255;
  }
  return { width: w, height: h, data };
}

test('lo sfondo uniforme collegato ai bordi viene tolto, il soggetto resta', () => {
  const id = disco(), m = calcolaMaschera(id, 1, { tolleranza: 18, pulizia: 1, sfumatura: 0 });
  assert.equal(m[0], 0);
  assert.equal(m[id.width * id.height - 1], 0);
  assert.equal(m[75 * 200 + 100], 1);
});

test('il pennello aggiunge e toglie, in coordinate indipendenti dalla risoluzione', () => {
  const id = disco();
  const m = calcolaMaschera(id, 1, { sfumatura: 0, correzioni: [
    { modo: 'togli', r: 0.05, punti: [[0.5, 0.5]] },
    { modo: 'aggiungi', r: 0.03, punti: [[0.1, 0.1], [0.2, 0.1]] },
  ] });
  assert.equal(m[75 * 200 + 100], 0);
  assert.equal(m[15 * 200 + 30], 1);
});

test('con la maschera lo sfondo diventa carta prima dei motori', () => {
  const id = disco(), m = calcolaMaschera(id, 1, { sfumatura: 0 });
  const ctx = creaContesto(id, 1, { maschera: m });
  const r = esegui(ctx, 'agauss', { w: 25, c: 8 });
  assert.equal(r.out[0], 1);
  assert.ok(ctx.src[0] === 255);
});

test('con lo sfondo tolto il PNG ha tre valori: trasparente, inchiostro, carta', async () => {
  const { dipingi } = await import('../shared/tassonomie/motori.js');
  const id = disco(), m = calcolaMaschera(id, 1, { sfumatura: 0 });
  const ctx = creaContesto(id, 1, { maschera: m });
  const px = dipingi(esegui(ctx, 'fixed', { t: 128 }), false, '#0F1215', '#FFFFFF', null, m);
  assert.equal(px[3], 0);                       // angolo: sfondo trasparente
  const c = 4 * (75 * 200 + 100);
  assert.deepEqual([...px.slice(c, c + 4)], [15, 18, 21, 255]); // centro: inchiostro opaco
});

// anello scuro (come il manico di un vaso): dentro c'è sfondo chiuso, che dai bordi non si raggiunge
function anello(w = 200, h = 150) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = 4 * (y * w + x), r = Math.hypot(x - w / 2, y - h / 2), v = r >= 25 && r < 45 ? 70 : 225 + ((x * 7 + y * 13) % 9) - 4;
    data[k] = data[k + 1] = data[k + 2] = v; data[k + 3] = 255;
  }
  return { width: w, height: h, data };
}

test('un punto di sfondo cliccato riempie lo spazio chiuso fino ai contorni', () => {
  const id = anello(), centro = 75 * 200 + 100, manico = 75 * 200 + 135;
  const senza = calcolaMaschera(id, 1, { sfumatura: 0 });
  assert.equal(senza[centro], 1);                 // dai bordi il centro non si raggiunge
  const con = calcolaMaschera(id, 1, { sfumatura: 0, correzioni: [{ modo: 'riempi', r: 0, punti: [[0.5, 0.5]] }] });
  assert.equal(con[centro], 0);                   // il clic lo toglie
  assert.equal(con[manico], 1);                   // il manico resta
  assert.equal(con[0], 0);
  // un punto fuori dall'immagine (es. dopo un ritaglio) si ignora
  const fuori = calcolaMaschera(id, 1, { sfumatura: 0, correzioni: [{ modo: 'riempi', r: 0, punti: [[1.4, 0.5]] }] });
  assert.equal(fuori[centro], 1);
});
