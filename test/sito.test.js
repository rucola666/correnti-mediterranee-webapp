// Tappa 7: il sito non contiene originali né GPS non autorizzati, esclude (ed elenca) chi non ha i
// requisiti, ha solo percorsi relativi e tutti i moduli che importa.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, readdirSync, statSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { creaApp } from '../server/app.js';
import { costruisciSito } from '../server/sito.js';

const radice = mkdtempSync(path.join(tmpdir(), 'cm-sito-'));
after(() => rmSync(radice, { recursive: true, force: true }));
const server = (await creaApp({ archivio: radice })).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
after(() => server.close());
const base = `http://127.0.0.1:${server.address().port}`;
async function chiama(m, p, corpo, tipo = 'application/json') {
  const r = await fetch(`${base}/api${p}`, { method: m, headers: corpo !== undefined ? { 'content-type': tipo } : {}, body: corpo === undefined ? undefined : tipo === 'application/json' ? JSON.stringify(corpo) : corpo });
  const dati = await r.json();
  if (!r.ok) throw Object.assign(new Error(dati.errore), { status: r.status });
  return dati;
}

const png4 = () => sharp({ create: { width: 60, height: 40, channels: 4, background: { r: 15, g: 18, b: 21, alpha: 1 } } }).png().toBuffer();
const ricetta = JSON.parse(readFileSync(new URL('../docs/esempi/RO-F-CP-012_giornata-al-mare/tassonomie_img01_ricette.json', import.meta.url)));
const gpsExif = { IFD0: { Make: 'Prova' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '41/1 54/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '12/1 29/1 0/1' } };
const foto = (c) => sharp({ create: { width: 600, height: 400, channels: 3, background: c } }).withExif(gpsExif).jpeg().toBuffer();

async function oggetto(nome, colore, { diritti, termini, tag } = {}) {
  const { id } = await chiama('POST', '/candidati', { nome });
  if (termini) await chiama('PUT', `/candidati/file?id=${id}&percorso=candidato.json`, Buffer.from(JSON.stringify({ formato: 'cm-candidato/1', nativi: { fonte: { tipo: 'catalogo', sigla: 'GEM', nome: 'Grand Egyptian Museum', id: nome, avviso_termini: true } } })), 'application/octet-stream');
  await chiama('PUT', `/candidati/file?id=${id}&percorso=${nome}.jpg`, await foto(colore), 'application/octet-stream');
  const { oggetto: o } = await chiama('POST', '/oggetti', { candidato: id });
  await chiama('PATCH', `/oggetti/${o.uid}/nativi`, { tipo: 'ObjA', titolo: nome, ...(diritti ? { fonte: { diritti_immagini: diritti } } : {}) });
  for (const q of ['silhouette-piena', 'silhouette-contorno', 'mezzitoni', 'tratto']) await chiama('PUT', `/oggetti/${o.uid}/tassonomie/img01/file/${q}.png`, await png4(), 'application/octet-stream');
  await chiama('PUT', `/oggetti/${o.uid}/tassonomie/img01`, { ...ricetta, sfondo: { ...ricetta.sfondo, attivo: false } });
  if (tag) await chiama('PUT', `/oggetti/${o.uid}/aggiunti`, { oggetto: { soggetto: tag }, immagini: {} });
  await chiama('POST', `/oggetti/${o.uid}/concludi`);
  return o.uid;
}

await chiama('PUT', '/impostazioni', { archivista: 'Anna Rossi' });
const pronto = await oggetto('Ventaglio di pizzo', '#c0c0c0', { diritti: 'Proprietà del partecipante, uso consentito per il laboratorio e il sito', tag: ['ventaglio'] });
const senzaDiritti = await oggetto('Cartolina di Bari', '#a0a0a0');
const gem = await oggetto('Statuetta di gatto', '#808080', { diritti: 'GEM terms', termini: true });
await chiama('POST', '/viste', { formato: 'cm-vista/1', titolo: 'Ventagli', filtro: { tutti: [{ campo: 'aggiunti.soggetto', uguale: 'ventaglio' }] }, ordina: [], raggruppa: null, quadrante: 'tratto', livello: 'oggetti', layout: { tipo: 'griglia', colonne: 4 } });

const tutti = (dir) => readdirSync(dir).flatMap((n) => { const p = path.join(dir, n); return statSync(p).isDirectory() ? tutti(p) : [p]; });

test('controllo: pronto, escluso con motivo, termini da confermare', async () => {
  const c = await chiama('GET', '/esporta-sito');
  assert.deepEqual(c.pronti.map((o) => o.uid), [pronto]);
  assert.deepEqual(c.esclusi.map((o) => [o.uid, o.motivi]), [[senzaDiritti, ['diritti']]]);
  assert.deepEqual(c.termini.map((o) => o.uid), [gem]);
});

test('export: niente originali, GPS, registro o percorsi locali; esclusi elencati', async () => {
  const r = await chiama('POST', '/esporta-sito', {});
  const sito = path.join(radice, 'sito');
  assert.equal(r.pubblicati.length, 1);
  assert.deepEqual(r.esclusi.map((o) => [o.uid, o.motivi[0]]).sort(), [[gem, 'termini'], [senzaDiritti, 'diritti']].sort());
  const file = tutti(sito).map((f) => path.relative(sito, f));
  assert.ok(!file.some((f) => /(^|\/)(originali|lavoro|allegati|fonte)\/|^oggetti\/[^/]+\/tassonomie\/|registro\.jsonl|\.jpe?g$|\.png$/.test(f)), file.join('\n'));
  const oggetti = readdirSync(path.join(sito, 'oggetti'));
  assert.equal(oggetti.length, 1);
  const o = JSON.parse(readFileSync(path.join(sito, 'oggetti', oggetti[0], 'oggetto.json')));
  assert.ok(o.immagini.every((i) => !('file' in i)));
  const n = readFileSync(path.join(sito, 'oggetti', oggetti[0], 'nativi.json'), 'utf8');
  assert.doesNotMatch(n, /file_originale|"gps"|fotocamera|"lat"/);
  assert.ok(existsSync(path.join(sito, 'oggetti', oggetti[0], 'web/img01/tratto.webp')));
  // indice unico, con viste e campi
  const a = JSON.parse(readFileSync(path.join(sito, 'archivio.json')));
  assert.deepEqual(a.oggetti.map((x) => x.uid), [pronto]);
  assert.equal(a.viste[0].vista.titolo, 'Ventagli');
  assert.ok(a.campi.soggetto.etichetta);
  assert.ok(existsSync(path.join(sito, 'viste', `${a.viste[0].nome}.json`)));
  // l'anteprima servita dalla webapp
  const h = await fetch(`${base}/sito-anteprima/archivio.json`);
  assert.equal(h.status, 200);
});

test('confermando i termini, la fonte con avviso viene pubblicata', async () => {
  const r = await chiama('POST', '/esporta-sito', { conferma_termini: [gem] });
  assert.deepEqual(r.pubblicati.map((o) => o.uid).sort(), [pronto, gem].sort());
});

test('percorsi relativi e moduli tutti presenti (il sito funziona da una sottocartella)', () => {
  const sito = path.join(radice, 'sito');
  const html = readFileSync(path.join(sito, 'index.html'), 'utf8');
  assert.doesNotMatch(html.replace(/<script type="importmap">[\s\S]*?<\/script>/, ''), /(src|href)="\//);
  const mappa = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  const risolvi = (da, spec) => {
    for (const [k, v] of Object.entries(mappa)) {
      if (spec === k) return path.join(sito, v);
      if (k.endsWith('/') && spec.startsWith(k)) return path.join(sito, v, spec.slice(k.length));
    }
    if (spec.startsWith('.')) return path.resolve(path.dirname(da), spec);
    throw new Error(`modulo non risolto: ${spec} in ${da}`);
  };
  const visti = new Set();
  const visita = (f) => {
    if (visti.has(f)) return;
    visti.add(f);
    assert.ok(existsSync(f), `manca ${path.relative(sito, f)}`);
    const js = readFileSync(f, 'utf8');
    for (const m of js.matchAll(/^\s*import\s[^'"]*['"]([^'"]+)['"]/gm)) visita(risolvi(f, m[1]));
  };
  visita(path.join(sito, 'assets/archivio/archivio.js'));
  assert.ok(visti.has(path.join(sito, 'assets/comune.js')));
  // le font di stile.css
  const css = readFileSync(path.join(sito, 'assets/shared/stile/stile.css'), 'utf8');
  for (const m of css.matchAll(/url\("([^"]+)"\)/g)) assert.ok(existsSync(path.join(sito, 'assets/shared/stile', m[1])), m[1]);
});

test('una cartella che non è un sito esportato non viene sovrascritta', async () => {
  const altra = path.join(radice, 'mia');
  mkdirSync(altra); writeFileSync(path.join(altra, 'appunti.txt'), 'non cancellarmi');
  await assert.rejects(costruisciSito(radice, { dest: altra }), { status: 409 });
  assert.ok(existsSync(path.join(altra, 'appunti.txt')));
});
