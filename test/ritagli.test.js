// Tappa 4: un ritaglio ha tassonomie e tag propri e compare nelle viste a livello immagini.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { creaApp } from '../server/app.js';
import { applicaVista } from '../shared/viste/viste.js';

const dir = mkdtempSync(path.join(tmpdir(), 'cm-rit-'));
const server = (await creaApp({ archivio: dir })).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

async function chiama(m, p, corpo, tipo = 'application/json') {
  const r = await fetch(base + p, { method: m, headers: corpo !== undefined ? { 'content-type': tipo } : {}, body: corpo === undefined ? undefined : tipo === 'application/json' ? JSON.stringify(corpo) : corpo });
  const dati = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(dati.errore), { status: r.status });
  return dati;
}
const png4 = (w, h) => sharp({ create: { width: w, height: h, channels: 4, background: { r: 15, g: 18, b: 21, alpha: 1 } } }).png().toBuffer();
const ricetta = JSON.parse(readFileSync(new URL('../docs/esempi/RO-F-CP-012_giornata-al-mare/tassonomie_img01_ricette.json', import.meta.url)));
const QUADRANTI = ['silhouette-piena', 'silhouette-contorno', 'mezzitoni', 'tratto'];
async function tassonomie(uid, img, w, h) {
  for (const q of QUADRANTI) await chiama('PUT', `/api/oggetti/${uid}/tassonomie/${img}/file/${q}.png`, await png4(w, h), 'application/octet-stream');
  return chiama('PUT', `/api/oggetti/${uid}/tassonomie/${img}`, { ...ricetta, sfondo: { ...ricetta.sfondo, attivo: false } });
}

await chiama('PUT', '/api/impostazioni', { archivista: 'Rocco' });
const { id: cand } = await chiama('POST', '/api/candidati', { nome: 'ventaglio' });
// immagine con orientamento EXIF 6 (ruotata): 600×400 sul disco, 400×600 orientata
const foto = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#d0d0d0' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
await chiama('PUT', `/api/candidati/file?id=${cand}&percorso=ventaglio.jpg`, foto, 'application/octet-stream');
const { oggetto } = await chiama('POST', '/api/oggetti', { candidato: cand });
const uid = oggetto.uid;
await chiama('PATCH', `/api/oggetti/${uid}/nativi`, { tipo: 'ObjA', titolo: 'Ventaglio della nonna' });
await tassonomie(uid, 'img01', 400, 600);
await chiama('POST', `/api/oggetti/${uid}/concludi`);

test('anteprima dell\'originale solo per il ritaglio, orientata', async () => {
  const r = await fetch(`${base}/api/oggetti/${uid}/originale?img=img01`);
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
  const m = await sharp(Buffer.from(await r.arrayBuffer())).metadata();
  assert.deepEqual([m.width, m.height], [400, 600]);
  // fuori da tassonomie/, web/ e master di lavoro il percorso dei file non serve nulla
  assert.equal((await fetch(`${base}/file/${uid}/nativi.json`)).status, 403);
});

let rit;
test('crea un ritaglio in pixel dell\'originale orientato', async () => {
  const r = await chiama('POST', `/api/oggetti/${uid}/ritagli`, { da: 'img01', x: 100, y: 200, w: 200, h: 300 });
  rit = r.id;
  assert.equal(rit, 'img01-r01');
  const voce = r.oggetto.immagini.find((i) => i.id === rit);
  assert.deepEqual(voce.ritaglio, { x: 100, y: 200, w: 200, h: 300 });
  assert.equal(voce.derivata_da, 'img01');
  const m = await sharp(path.join(dir, 'registrati', r.cartella, voce.master.file)).metadata();
  assert.deepEqual([m.width, m.height], [200, 300]);
  const n = r.nativi.immagini.find((i) => i.id === rit);
  assert.equal(n.derivata_da, 'img01');
  assert.equal(n.qualita, 'bassa');
  assert.deepEqual(r.controllo.senza_tassonomie, [rit]); // ora deve passare dal passo c
});

test('stesso rettangolo (con tolleranza), troppo piccolo, da un ritaglio: rifiutati', async () => {
  await assert.rejects(chiama('POST', `/api/oggetti/${uid}/ritagli`, { da: 'img01', x: 102, y: 199, w: 199, h: 302 }), { status: 409 });
  await assert.rejects(chiama('POST', `/api/oggetti/${uid}/ritagli`, { da: 'img01', x: 0, y: 0, w: 10, h: 10 }), { status: 400 });
  await assert.rejects(chiama('POST', `/api/oggetti/${uid}/ritagli`, { da: rit, x: 0, y: 0, w: 50, h: 50 }), { status: 400 });
});

test('il ritaglio ha tassonomie e tag propri e compare nelle viste a livello immagini', async () => {
  await tassonomie(uid, rit, 200, 300);
  const d = await chiama('PUT', `/api/oggetti/${uid}/aggiunti`, { oggetto: { soggetto: ['nonna'] }, immagini: { [rit]: { soggetto: ['ventaglio'] } } });
  assert.equal(d.controllo.senza_tassonomie.length, 0);
  assert.ok(existsSync(path.join(dir, 'registrati', d.cartella, 'web', rit, 'tratto.webp')));
  const indice = await chiama('GET', '/api/indice');
  const r = applicaVista(indice, { livello: 'immagini', filtro: { campo: 'aggiunti.soggetto', uguale: 'ventaglio' } });
  assert.deepEqual(r.gruppi[0].elementi.map((e) => e.chiave), [`${uid}/${rit}`]);
  assert.equal(r.gruppi[0].elementi[0].immagine.derivata_da, 'img01');
});
