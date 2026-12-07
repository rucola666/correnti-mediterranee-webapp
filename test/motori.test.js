// Criterio della tappa 1: data un'immagine e una ricetta, il risultato è identico pixel per pixel
// a quello del playground con gli stessi parametri (anche alla scala piena, c.s ≠ 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { caricaPlayground } from './playground.js';
import { immagineCampione } from './immagine-campione.js';
import { creaContesto, esegui, dipingi, MOTORI } from '../shared/tassonomie/motori.js';

const motoriJson = JSON.parse(readFileSync(new URL('../shared/tassonomie/motori.json', import.meta.url)));
const pg = caricaPlayground();

const iniziali = (m) => Object.fromEntries(motoriJson.motori[m].parametri.map((p) => [p.k, p.iniziale]));
const varianti = {
  fixed: [{ t: 90 }, { t: 200 }],
  outline: [{ t: 120, d: 1 }, { t: -1, d: 5 }],
  amean: [{ w: 7, c: -4 }, { w: 151, c: 20 }],
  agauss: [{ w: 9, c: 0 }, { w: 201, c: 30 }],
  sauvola: [{ w: 15, k: 0.1, r: 64 }, { w: 101, k: 0.6, r: 180 }],
  atk: [{ br: 40, ct: 1.6 }, { br: -60, ct: 0.4 }],
  canny: [{ b: 0, lo: 5, hi: 20, d: 2 }, { b: 3, lo: 40, hi: 120, d: 1 }],
};

test('i motori sono esattamente i 7 del brief', () => {
  assert.deepEqual(Object.keys(MOTORI).sort(), ['agauss', 'amean', 'atk', 'canny', 'fixed', 'outline', 'sauvola']);
  assert.deepEqual(Object.keys(motoriJson.motori).sort(), Object.keys(MOTORI).sort());
});

for (const [canale, pre] of [['l', 0], ['r', 0.7], ['b', 1.5]]) {
  for (const s of [1, 2.37]) {
    test(`identico al playground (canale ${canale}, pre-sfocatura ${pre}, scala ${s})`, () => {
      const id = immagineCampione(Math.round(160 * s), Math.round(110 * s));
      pg.opz.canale = canale; pg.opz.preSfocatura = pre;
      const a = pg.makeCtx(id, s);
      const b = creaContesto(id, s, { canale, preSfocatura: pre });
      assert.deepEqual(b.src, a.src);
      for (const m of Object.keys(MOTORI)) {
        for (const p of [iniziali(m), ...varianti[m]]) {
          const ra = pg.E[m].run(a, { ...p }), rb = esegui(b, m, { ...p });
          assert.ok(Buffer.from(ra.out.buffer).equals(Buffer.from(rb.out.buffer)), `${m} ${JSON.stringify(p)} diverso`);
          assert.equal(rb.T, ra.T);
        }
      }
    });
  }
}

test('colorazione identica al playground (inchiostro, carta, inversione)', () => {
  const id = immagineCampione(120, 90);
  pg.opz.canale = 'l'; pg.opz.preSfocatura = 0; pg.opz.inchiostro = '#0f1215'; pg.opz.carta = '#eef1f4';
  const a = pg.makeCtx(id, 1), b = creaContesto(id, 1);
  for (const inv of [false, true]) {
    const ra = pg.E.agauss.run(a, iniziali('agauss')), rb = esegui(b, 'agauss', iniziali('agauss'));
    assert.deepEqual(dipingi(rb, inv, '#0f1215', '#eef1f4'), pg.paint(a, ra, inv).data);
  }
});
