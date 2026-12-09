import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { creaApp } from '../server/app.js';
import { dentro } from '../server/fs-sicuro.js';

const dir = mkdtempSync(path.join(tmpdir(), 'cm-archivio-'));
const app = await creaApp({ archivio: dir });
const server = app.listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

const chiama = async (m, p, b) => {
  const r = await fetch(base + p, { method: m, headers: b ? { 'content-type': 'application/json' } : {}, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, dati: await r.json() };
};

test('prepara l\'archivio con cartelle, impostazioni e campi iniziali', () => {
  const campi = JSON.parse(readFileSync(path.join(dir, 'campi.json'), 'utf8'));
  assert.deepEqual(Object.keys(campi.campi), ['soggetti', 'tema', 'evoca']);
  const imp = JSON.parse(readFileSync(path.join(dir, 'impostazioni.json'), 'utf8'));
  assert.equal(imp.archivista, null);
});

test('nome dell\'archivista: sigla calcolata, errori in italiano', async () => {
  assert.equal((await chiama('PUT', '/api/impostazioni', { archivista: 'R' })).status, 400);
  const { dati } = await chiama('PUT', '/api/impostazioni', { archivista: "Niccolò D'Amico" });
  assert.equal(dati.sigla, 'ND');
  assert.equal(dati.contatore, 0);
  assert.equal((await chiama('GET', '/api/impostazioni')).dati.archivista, "Niccolò D'Amico");
  assert.equal((await chiama('PUT', '/api/impostazioni', { archivista: 'Rocco', sigla: 'R1' })).status, 400);
});

test('serve la webapp, i moduli condivisi e zod in locale', async () => {
  for (const p of ['/', '/tassonomie/', '/stile/', '/shared/tassonomie/worker.js', '/vendor/zod/index.js', '/shared/stile/font/InterVariable.woff2']) {
    assert.equal((await fetch(base + p)).status, 200, p);
  }
});

test('i percorsi non escono dall\'archivio', () => {
  assert.throws(() => dentro(dir, '../segreti.txt'), /fuori/);
  assert.throws(() => dentro(dir, 'a/../../b'), /fuori/);
  assert.equal(dentro(dir, '/registrati/x'), path.join(dir, 'registrati/x'));
});

test('il nome dell\'archivista vale solo sul computer dove è stato inserito', async () => {
  const { leggiImpostazioni, aggiornaImpostazioni, percorsiArchivio } = await import('../server/archivio.js');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const radice = mkdtempSync(path.join(tmpdir(), 'cm-nome-'));
  try {
    // copia arrivata da un altro computer (o di prima del controllo): il nome va richiesto
    writeFileSync(percorsiArchivio(radice).impostazioni, JSON.stringify({ formato: 'cm-impostazioni/1', archivista: 'Rocco', sigla: 'RO', contatore: 7, computer: 'altro' }));
    const altrove = await leggiImpostazioni(radice);
    assert.equal(altrove.archivista, null);
    assert.equal(altrove.archivista_precedente, 'Rocco');
    assert.equal(altrove.contatore, 7);
    await aggiornaImpostazioni(radice, { archivista: 'Giulia Bianchi', sigla: 'GB' });
    const qui = await leggiImpostazioni(radice);
    assert.equal(qui.archivista, 'Giulia Bianchi');
    assert.equal(qui.archivista_precedente, undefined);
    assert.equal(qui.contatore, 7);
  } finally { rmSync(radice, { recursive: true, force: true }); }
});
