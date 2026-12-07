// Tappa 3: motore delle viste (filtri su nativi e aggiunti, livelli, ordinamento, gruppi).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applicaVista, verifica, contiene, faccette, elementi } from '../shared/viste/viste.js';
import { vista as schemaVista } from '../shared/schema/schema.js';

const indice = [
  {
    uid: 'A', codice: 'RO-A-ICCD-007', titolo: 'Incontro per le scale', tipo: 'ObjA', stato: 'registrato',
    nativi: { fonte: { sigla: 'ICCD', nome: 'ICCD' }, soggetti_fonte: ['bambino con cane'], datazione: { valore: '1884-1886', da: 1884, a: 1886 } },
    aggiunti: { evoca: ['gioco'] },
    immagini: [{ id: 'img01', ruolo: 'principale', tassonomie: true }, { id: 'img02', tassonomie: true }],
  },
  {
    uid: 'F', codice: 'RO-F-CP-012', titolo: 'Giornata al mare', tipo: 'ObjF', stato: 'registrato',
    nativi: { fonte: { sigla: 'CP' }, datazione: { valore: '1962', da: 1962, a: 1962 } },
    aggiunti: { soggetto: ['mare'] },
    immagini: [{ id: 'img01', ruolo: 'principale', tassonomie: true }, { id: 'img03', tassonomie: true, aggiunti: { soggetto: ['cane'] } }],
  },
  {
    uid: 'V', codice: 'RO-A-CP-013', titolo: 'Vaso americane', tipo: 'ObjA', stato: 'in-registrazione',
    nativi: { fonte: { sigla: 'CP' } }, aggiunti: {}, immagini: [{ id: 'img01' }],
  },
];

const cerca = (q) => ({ qualsiasi: [{ campo: 'nativi.*', contiene: q }, { campo: 'aggiunti.*', contiene: q }] });

test('"cane" trova il soggetto del catalogo e il tag, distinguendoli', () => {
  const r = applicaVista(indice, { filtro: cerca('cane') });
  assert.equal(r.totale, 2);
  const [a, f] = r.gruppi[0].elementi;
  assert.equal(a.uid, 'A');
  assert.deepEqual(a.corrispondenze.map((c) => [c.origine, c.campo, c.valore]), [['catalogo', 'nativi.soggetti_fonte', 'bambino con cane']]);
  assert.equal(f.uid, 'F');
  assert.deepEqual(f.corrispondenze.map((c) => [c.origine, c.campo]), [['noi', 'aggiunti.soggetto']]);
});

test('"cane secondo noi" esclude il catalogo', () => {
  const r = applicaVista(indice, { filtro: { campo: 'aggiunti.*', contiene: 'cane' } });
  assert.deepEqual(r.gruppi[0].elementi.map((e) => e.uid), ['F']);
});

test('livello immagini: il tag di una sola immagine seleziona solo quella', () => {
  const r = applicaVista(indice, { livello: 'immagini', filtro: { campo: 'aggiunti.soggetto', uguale: 'cane' } });
  assert.deepEqual(r.gruppi[0].elementi.map((e) => e.chiave), ['F/img03']);
  // un tag dell'oggetto vale per tutte le sue immagini
  const m = applicaVista(indice, { livello: 'immagini', filtro: { campo: 'aggiunti.soggetto', uguale: 'mare' } });
  assert.deepEqual(m.gruppi[0].elementi.map((e) => e.chiave), ['F/img01', 'F/img03']);
});

test('confronto a inizio parola, senza accenti né maiuscole', () => {
  assert.ok(contiene('Bambino con Cane', 'cane'));
  assert.ok(contiene('Città', 'citta'));
  assert.ok(!contiene('Vaso americane', 'cane'));
});

test('intervalli di date, tutti/qualsiasi/non', () => {
  const dal1900 = { campo: 'nativi.datazione.a', da: 1900 };
  assert.deepEqual(applicaVista(indice, { filtro: dal1900 }).gruppi[0].elementi.map((e) => e.uid), ['F']);
  const f = { tutti: [{ campo: 'tipo', uguale: 'ObjA' }, { non: { campo: 'stato', uguale: 'in-registrazione' } }] };
  assert.deepEqual(applicaVista(indice, { filtro: f }).gruppi[0].elementi.map((e) => e.uid), ['A']);
  assert.ok(verifica({ qualsiasi: [] }, indice[0]));
});

test('ordinamento con i mancanti in fondo, gruppi per valore', () => {
  const r = applicaVista(indice, { ordina: [{ campo: 'nativi.datazione.da', verso: 'decrescente' }] });
  assert.deepEqual(r.gruppi[0].elementi.map((e) => e.uid), ['F', 'A', 'V']);
  const g = applicaVista(indice, { raggruppa: 'nativi.fonte.sigla' });
  assert.deepEqual(g.gruppi.map((x) => [x.titolo, x.elementi.length]), [['CP', 2], ['ICCD', 1]]);
});

test('faccette e schema della vista', () => {
  assert.deepEqual(faccette(indice, 'nativi.fonte.sigla'), [{ valore: 'CP', n: 2 }, { valore: 'ICCD', n: 1 }]);
  assert.equal(elementi(indice, 'immagini').length, 5);
  assert.ok(schemaVista.safeParse({
    formato: 'cm-vista/1', titolo: 'Cani', filtro: { tutti: [cerca('cane')] }, quadrante: 'tratto', livello: 'immagini', layout: { tipo: 'tavola' },
  }).success);
});

test('API: indice e viste salvate (salva, elenca, elimina in _eliminate/)', async () => {
  const { mkdtempSync, rmSync, readdirSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = (await import('node:path')).default;
  const { creaApp } = await import('../server/app.js');
  const dir = mkdtempSync(path.join(tmpdir(), 'cm-viste-'));
  const server = (await creaApp({ archivio: dir })).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const json = (m, p, b) => fetch(base + p, { method: m, headers: { 'content-type': 'application/json' }, body: b && JSON.stringify(b) }).then(async (r) => ({ status: r.status, dati: await r.json() }));
  try {
    assert.deepEqual((await json('GET', '/indice')).dati, []);
    const v = { formato: 'cm-vista/1', titolo: 'Cani, al tratto', filtro: { tutti: [] }, quadrante: 'tratto', livello: 'immagini', layout: { tipo: 'tavola', colonne: 4 } };
    assert.equal((await json('POST', '/viste', v)).dati.nome, 'cani-al-tratto');
    assert.equal((await json('POST', '/viste', { ...v, titolo: '' })).status, 400);
    assert.equal((await json('POST', '/viste', { ...v, quadrante: 'acquerello' })).status, 400);
    assert.deepEqual((await json('GET', '/viste')).dati.map((x) => x.nome), ['cani-al-tratto']);
    assert.equal((await json('DELETE', '/viste/cani-al-tratto')).status, 200);
    assert.deepEqual((await json('GET', '/viste')).dati, []);
    assert.equal(readdirSync(path.join(dir, 'viste', '_eliminate')).length, 1);
  } finally { server.close(); rmSync(dir, { recursive: true, force: true }); }
});
