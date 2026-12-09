// Cancellare un campo di catalogazione vale per tutto l'archivio: vocabolario e tag di ogni oggetto.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { creaApp } from '../server/app.js';

const dir = mkdtempSync(path.join(tmpdir(), 'cm-campi-'));
let server = (await creaApp({ archivio: dir })).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
let base = `http://127.0.0.1:${server.address().port}`;
after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

async function chiama(m, p, corpo, tipo = 'application/json') {
  const r = await fetch(`${base}/api${p}`, { method: m, headers: corpo !== undefined ? { 'content-type': tipo } : {}, body: corpo === undefined ? undefined : tipo === 'application/json' ? JSON.stringify(corpo) : corpo });
  const dati = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(dati.errore), { status: r.status });
  return dati;
}
const jpeg = (c) => sharp({ create: { width: 300, height: 200, channels: 3, background: c } }).jpeg().toBuffer();
async function nuovo(nome, colore) {
  const { id } = await chiama('POST', '/candidati', { nome });
  await chiama('PUT', `/candidati/file?id=${id}&percorso=a.jpg`, await jpeg(colore), 'application/octet-stream');
  return (await chiama('POST', '/oggetti', { candidato: id })).oggetto.uid;
}

await chiama('PUT', '/impostazioni', { archivista: 'Anna Rossi' });
const a = await nuovo('vaso', '#c0c0c0'), b = await nuovo('brocca', '#808080'), c = await nuovo('piatto', '#404040');
await chiama('PUT', `/oggetti/${a}/aggiunti`, { oggetto: { evoca: ['mare'], soggetto: ['vaso'] }, immagini: { img01: { evoca: ['onda'] } } });
await chiama('PUT', `/oggetti/${b}/aggiunti`, { oggetto: {}, immagini: { img01: { evoca: ['sale'] } } });
await chiama('PUT', `/oggetti/${c}/aggiunti`, { oggetto: { soggetto: ['piatto'] }, immagini: {} });

test('prima di cancellare si sa quanti oggetti usano il campo', async () => {
  assert.deepEqual(await chiama('GET', '/campi/evoca/uso'), { campo: 'evoca', oggetti: 2 });
});

test('cancellare un campo lo toglie dal vocabolario e da tutti gli oggetti', async () => {
  assert.deepEqual(await chiama('DELETE', '/campi/evoca'), { campo: 'evoca', oggetti: 2 });
  const campi = (await chiama('GET', '/campi'));
  assert.equal(campi.campi.evoca, undefined);
  assert.deepEqual(campi.cancellati, ['evoca']);
  const ra = await chiama('GET', `/oggetti/${a}`);
  assert.deepEqual(ra.aggiunti.oggetto, { soggetto: ['vaso'] });
  assert.deepEqual(ra.aggiunti.immagini, {});
  assert.deepEqual(ra.aggiunti.rimossi.map((r) => `${r.dove}:${r.voce}`).sort(), ['img01:onda', 'oggetto:mare']);
  const rc = await chiama('GET', `/oggetti/${c}`);
  assert.deepEqual(rc.aggiunti.oggetto, { soggetto: ['piatto'] });
  await assert.rejects(chiama('DELETE', '/campi/evoca'), /non trovato/);
});

test('un campo iniziale cancellato non ricompare al riavvio; se si riusa, torna', async () => {
  server.close();
  server = (await creaApp({ archivio: dir })).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await chiama('GET', '/campi')).campi.evoca, undefined);
  await chiama('PUT', `/oggetti/${c}/aggiunti`, { oggetto: { soggetto: ['piatto'], evoca: ['tavola'] }, immagini: {} });
  const campi = JSON.parse(readFileSync(path.join(dir, 'campi.json'), 'utf8'));
  assert.ok(campi.campi.evoca);
  assert.deepEqual(campi.cancellati, []);
});

test('archivio di prima: "soggetto" diventa "soggetti" ovunque, inquadratura usata resta come campo normale', async () => {
  const { migraCampiBase, percorsiArchivio } = await import('../server/archivio.js');
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const radice = mkdtempSync(path.join(tmpdir(), 'cm-migra-'));
  try {
    const p = percorsiArchivio(radice);
    mkdirSync(path.join(p.registrati, 'X'), { recursive: true });
    writeFileSync(path.join(p.registrati, 'X', 'aggiunti.json'), JSON.stringify({ formato: 'cm-aggiunti/1', oggetto: { soggetto: ['cane'], soggetti: ['gatto'] }, immagini: { img01: { soggetto: ['vaso'], inquadratura: ['retro'] } }, rimossi: [{ dove: 'oggetto', campo: 'soggetto', voce: 'topo', il: '2026-01-01', da: 'A' }] }));
    const campi = { formato: 'cm-campi/1', campi: {
      soggetto: { etichetta: 'Soggetto', livelli: ['oggetto', 'immagine'], iniziale: true, voci_usate: ['cane', 'vaso'] },
      inquadratura: { etichetta: 'Inquadratura', livelli: ['immagine'], iniziale: true },
      evoca: { etichetta: 'Evoca', livelli: ['oggetto'], iniziale: true },
    } };
    assert.equal(await migraCampiBase(p, campi), true);
    assert.deepEqual(Object.keys(campi.campi).sort(), ['evoca', 'inquadratura', 'soggetti']);
    assert.equal(campi.campi.inquadratura.iniziale, undefined);
    assert.deepEqual(campi.campi.soggetti.voci_usate, ['cane', 'vaso']);
    const a = JSON.parse(readFileSync(path.join(p.registrati, 'X', 'aggiunti.json'), 'utf8'));
    assert.deepEqual(a.oggetto, { soggetti: ['gatto', 'cane'] });
    assert.deepEqual(a.immagini.img01, { inquadratura: ['retro'], soggetti: ['vaso'] });
    assert.equal(a.rimossi[0].campo, 'soggetti');
    assert.equal(await migraCampiBase(p, campi), false); // una volta sola
  } finally { rmSync(radice, { recursive: true, force: true }); }
});
