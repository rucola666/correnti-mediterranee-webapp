// Varianti delle tassonomie: si salvano con i loro file e dalla scheda dell'archivio si riordinano
// (la prima è la predefinita) o si tolgono, spostando solo i file.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { creaApp } from '../server/app.js';

const dir = mkdtempSync(path.join(tmpdir(), 'cm-var-'));
const server = (await creaApp({ archivio: dir })).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

async function chiama(m, p, corpo, tipo = 'application/json') {
  const r = await fetch(`${base}/api${p}`, { method: m, headers: corpo !== undefined ? { 'content-type': tipo } : {}, body: corpo === undefined ? undefined : tipo === 'application/json' ? JSON.stringify(corpo) : corpo });
  const dati = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(dati.errore), { status: r.status });
  return dati;
}
const jpeg = (w, h, c) => sharp({ create: { width: w, height: h, channels: 3, background: c } }).jpeg().toBuffer();
// colori diversi per riconoscere i file dopo gli spostamenti
const png = (w, grigio) => sharp({ create: { width: w, height: 40, channels: 4, background: { r: grigio, g: grigio, b: grigio, alpha: 1 } } }).png().toBuffer();
const ricetta = JSON.parse(readFileSync(new URL('../docs/esempi/RO-F-CP-012_giornata-al-mare/tassonomie_img01_ricette.json', import.meta.url)));
const cartella = (r) => path.join(dir, 'registrati', r.cartella);
const larghezza = async (f) => (await sharp(f).metadata()).width;

await chiama('PUT', '/impostazioni', { archivista: 'Anna Rossi' });
const { id } = await chiama('POST', '/candidati', { nome: 'vaso' });
await chiama('PUT', `/candidati/file?id=${id}&percorso=a.jpg`, await jpeg(600, 400, '#c0c0c0'), 'application/octet-stream');
const uid = (await chiama('POST', '/oggetti', { candidato: id })).oggetto.uid;

const r0 = structuredClone({ ...ricetta, sfondo: { ...ricetta.sfondo, attivo: false } });
r0.quadranti.tratto.alternative = [{ id: 'v1', motore: r0.quadranti.tratto.motore, parametri: r0.quadranti.tratto.parametri, inverti: true }];
for (const q of ['mezzitoni', 'tratto', 'silhouette-piena']) await chiama('PUT', `/oggetti/${uid}/tassonomie/img01/file/${q}.png`, await png(60, 0), 'application/octet-stream');
await chiama('PUT', `/oggetti/${uid}/tassonomie/img01/file/tratto--v1.png`, await png(61, 200), 'application/octet-stream');
let r = await chiama('PUT', `/oggetti/${uid}/tassonomie/img01`, r0);
const c = cartella(r);

test('una variante salvata ha i suoi file accanto a quelli del quadrante', () => {
  assert.ok(existsSync(path.join(c, 'tassonomie/img01/tratto--v1.png')));
  assert.ok(existsSync(path.join(c, 'web/img01/tratto--v1.webp')));
  assert.equal(r.tassonomie.img01.quadranti.tratto.alternative[0].id, 'v1');
});

test('portare una variante in cima la rende predefinita, senza ricalcolare', async () => {
  r = await chiama('PUT', `/oggetti/${uid}/tassonomie/img01/varianti/tratto`, { ordine: ['v1', 'principale'] });
  const tr = r.tassonomie.img01.quadranti.tratto;
  assert.equal(tr.inverti, true);
  assert.equal(tr.alternative.length, 1);
  const vecchia = tr.alternative[0];
  assert.equal(!!vecchia.inverti, false);
  assert.equal(await larghezza(path.join(c, 'tassonomie/img01/tratto.png')), 61);
  assert.equal(await larghezza(path.join(c, `tassonomie/img01/tratto--${vecchia.id}.png`)), 60);
  assert.ok(existsSync(path.join(c, `web/img01/tratto--${vecchia.id}.webp`)));
  assert.ok(!existsSync(path.join(c, 'tassonomie/img01/tratto--v1.png')) || vecchia.id === 'v1');
});

test('togliere una variante cancella i suoi file; ordini sbagliati si rifiutano', async () => {
  const idv = r.tassonomie.img01.quadranti.tratto.alternative[0].id;
  await assert.rejects(chiama('PUT', `/oggetti/${uid}/tassonomie/img01/varianti/tratto`, { ordine: [] }), /non valido/);
  await assert.rejects(chiama('PUT', `/oggetti/${uid}/tassonomie/img01/varianti/tratto`, { ordine: ['v9'] }), /sconosciuta/);
  r = await chiama('PUT', `/oggetti/${uid}/tassonomie/img01/varianti/tratto`, { ordine: ['principale'] });
  assert.equal(r.tassonomie.img01.quadranti.tratto.alternative, undefined);
  assert.ok(!existsSync(path.join(c, `tassonomie/img01/tratto--${idv}.png`)));
  assert.ok(!existsSync(path.join(c, `web/img01/tratto--${idv}.webp`)));
});

test('una variante senza immagine (ricetta vecchia) non può diventare predefinita', async () => {
  const r1 = structuredClone(r.tassonomie.img01);
  r1.quadranti.mezzitoni.alternative = [{ motore: r1.quadranti.mezzitoni.motore, parametri: r1.quadranti.mezzitoni.parametri, inverti: true }];
  for (const q of ['mezzitoni', 'tratto', 'silhouette-piena']) await chiama('PUT', `/oggetti/${uid}/tassonomie/img01/file/${q}.png`, await png(60, 0), 'application/octet-stream');
  r = await chiama('PUT', `/oggetti/${uid}/tassonomie/img01`, r1);
  assert.equal(r.tassonomie.img01.quadranti.mezzitoni.alternative[0].id, 'v1');
  await assert.rejects(chiama('PUT', `/oggetti/${uid}/tassonomie/img01/varianti/mezzitoni`, { ordine: ['v1', 'principale'] }), /non ha ancora/);
});
