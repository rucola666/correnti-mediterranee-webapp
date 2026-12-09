// Raccolta dati: immagini aggiunte e tolte durante la registrazione, principale, inquadratura,
// link alla fonte (che decide la sigla della provenienza). File rotti non bloccano la registrazione.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { creaApp } from '../server/app.js';

const dir = mkdtempSync(path.join(tmpdir(), 'cm-racc-'));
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
const png4 = (w, h) => sharp({ create: { width: w, height: h, channels: 4, background: { r: 15, g: 18, b: 21, alpha: 1 } } }).png().toBuffer();
const ricetta = JSON.parse(readFileSync(new URL('../docs/esempi/RO-F-CP-012_giornata-al-mare/tassonomie_img01_ricette.json', import.meta.url)));
const cartella = (r) => path.join(dir, 'registrati', r.cartella);
async function tassonomie(uid, img) {
  for (const q of ['mezzitoni', 'tratto', 'silhouette-piena']) await chiama('PUT', `/oggetti/${uid}/tassonomie/${img}/file/${q}.png`, await png4(60, 40), 'application/octet-stream');
  return chiama('PUT', `/oggetti/${uid}/tassonomie/${img}`, { ...ricetta, sfondo: { ...ricetta.sfondo, attivo: false } });
}

await chiama('PUT', '/impostazioni', { archivista: 'Anna Rossi' });
const { id } = await chiama('POST', '/candidati', { nome: 'vaso' });
await chiama('PUT', `/candidati/file?id=${id}&percorso=a.jpg`, await jpeg(600, 400, '#c0c0c0'), 'application/octet-stream');
await chiama('PUT', `/candidati/file?id=${id}&percorso=rotta.jpg`, Buffer.from('non è un jpeg'), 'application/octet-stream');
const creato = await chiama('POST', '/oggetti', { candidato: id });
const uid = creato.oggetto.uid;

test('un file rotto resta fuori e si dice, gli altri si registrano', () => {
  assert.deepEqual(creato.oggetto.immagini.map((i) => i.id), ['img01']);
  assert.deepEqual(creato.scartate.map((s) => s.file), ['rotta.jpg']);
});

test('aggiungere un\'immagine, sceglierla come principale, rifiutare un doppione', async () => {
  const r = await chiama('PUT', `/oggetti/${uid}/immagini/file?nome=retro.jpg`, await jpeg(500, 500, '#808080'), 'application/octet-stream');
  assert.equal(r.id, 'img02');
  assert.equal(r.nativi.immagini[1].file_originale, 'retro.jpg');
  assert.ok(existsSync(path.join(cartella(r), 'originali/img02.jpg')));
  await assert.rejects(chiama('PUT', `/oggetti/${uid}/immagini/file?nome=doppia.jpg`, await jpeg(500, 500, '#808080'), 'application/octet-stream'), /c'è già/);
  const p = await chiama('PUT', `/oggetti/${uid}/immagini/img02/principale`);
  assert.deepEqual(p.oggetto.immagini.map((i) => i.ruolo ?? null), [null, 'principale']);
  const m = await fetch(`${base}/api/oggetti/${uid}/immagini/img02/miniatura`);
  assert.equal(m.headers.get('content-type'), 'image/jpeg');
});

test('inquadratura: il master diventa il rettangolo, le tassonomie salvate vanno rifatte', async () => {
  let r = await tassonomie(uid, 'img01');
  assert.ok(r.tassonomie.img01);
  assert.deepEqual(r.oggetto.immagini[0].uscita, { larghezza: 60, altezza: 40, stampa_max_cm: 0.5 });
  r = await chiama('PUT', `/oggetti/${uid}/immagini/img01/inquadratura`, { rettangolo: { x: 100, y: 50, w: 300, h: 200 } });
  const v = r.oggetto.immagini[0];
  assert.deepEqual(v.inquadratura, { x: 100, y: 50, w: 300, h: 200 });
  assert.equal(v.master.file, 'lavoro/img01.png');
  const meta = await sharp(path.join(cartella(r), v.master.file)).metadata();
  assert.deepEqual([meta.width, meta.height], [300, 200]);
  assert.equal(r.tassonomie.img01, null);
  assert.equal(v.uscita, undefined);
  assert.ok(!existsSync(path.join(cartella(r), 'web/img01')));
  assert.ok(existsSync(path.join(cartella(r), 'originali/img01.jpg')), 'l\'originale non si tocca');
  r = await chiama('PUT', `/oggetti/${uid}/immagini/img01/inquadratura`, { rettangolo: null });
  assert.equal(r.oggetto.immagini[0].inquadratura, undefined);
  assert.equal(r.oggetto.immagini[0].master.file, 'originali/img01.jpg');
  assert.ok(!existsSync(path.join(cartella(r), 'lavoro/img01.png')));
});

test('togliere un\'immagine porta via i suoi ritagli, tag e tassonomie; l\'ultima resta', async () => {
  await tassonomie(uid, 'img01');
  await chiama('POST', `/oggetti/${uid}/ritagli`, { da: 'img01', x: 10, y: 10, w: 100, h: 100 });
  await chiama('PUT', `/oggetti/${uid}/aggiunti`, { oggetto: {}, immagini: { img01: { soggetto: ['vaso'] }, 'img01-r01': { soggetto: ['ansa'] } } });
  const r = await chiama('DELETE', `/oggetti/${uid}/immagini/img01`);
  assert.deepEqual(r.oggetto.immagini.map((i) => i.id), ['img02']);
  assert.deepEqual(r.nativi.immagini.map((i) => i.id), ['img02']);
  assert.deepEqual(r.aggiunti.immagini, {});
  assert.ok(!existsSync(path.join(cartella(r), 'originali/img01.jpg')));
  assert.ok(!existsSync(path.join(cartella(r), 'lavoro/img01-r01.png')));
  assert.ok(!existsSync(path.join(cartella(r), 'tassonomie/img01')));
  await assert.rejects(chiama('DELETE', `/oggetti/${uid}/immagini/img02`), /almeno un'immagine/);
  const nuova = await chiama('PUT', `/oggetti/${uid}/immagini/file?nome=c.jpg`, await jpeg(300, 300, '#404040'), 'application/octet-stream');
  assert.equal(nuova.id, 'img03', 'i numeri delle immagini non si riusano finché c\'è una più alta');
});

test('link alla fonte: decide la sigla del codice e la pubblicabilità', async () => {
  let r = await chiama('PATCH', `/oggetti/${uid}/nativi`, { tipo: 'ObjA', titolo: 'Vaso a figure rosse', link: 'https://catalogo.beniculturali.it/detail/ArchaeologicalProperty/1700216483' });
  assert.equal(r.nativi.fonte.url, 'https://catalogo.beniculturali.it/detail/ArchaeologicalProperty/1700216483');
  assert.equal(r.nativi.fonte.sigla, 'ICCD');
  assert.equal(r.nativi.fonte.tipo, 'altro');
  assert.match(r.oggetto.codice, /^AR-A-ICCD-\d{3}$/);
  await assert.rejects(chiama('PATCH', `/oggetti/${uid}/nativi`, { link: 'catalogo senza protocollo' }), /http/);
  r = await chiama('PATCH', `/oggetti/${uid}/nativi`, { link: '' });
  assert.equal(r.nativi.fonte.url, null);
  assert.equal(r.nativi.fonte.tipo, 'personale');
});
