// Tappa 6: due copie dello stesso oggetto con tag diversi si uniscono senza perdere nulla;
// i conflitti sui nativi chiedono all'utente. Zip con GPS tolto, doppioni per chiave di fonte.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import exifr from 'exifr';
import { unzipSync } from 'fflate';
import { creaApp } from '../server/app.js';
import { togliGps } from '../server/unione.js';

const radici = [];
async function archivio(nome) {
  const dir = mkdtempSync(path.join(tmpdir(), `cm-un-${nome}-`));
  radici.push(dir);
  const server = (await creaApp({ archivio: dir })).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  after(() => server.close());
  const chiama = async (m, p, corpo, tipo = 'application/json') => {
    const r = await fetch(base + p, { method: m, headers: corpo !== undefined ? { 'content-type': tipo } : {}, body: corpo === undefined ? undefined : tipo === 'application/json' ? JSON.stringify(corpo) : corpo });
    const ct = r.headers.get('content-type') ?? '';
    const dati = ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer());
    if (!r.ok) throw Object.assign(new Error(dati.errore), { status: r.status });
    return dati;
  };
  return { dir, chiama };
}
after(() => radici.forEach((d) => rmSync(d, { recursive: true, force: true })));

const png4 = (w, h) => sharp({ create: { width: w, height: h, channels: 4, background: { r: 15, g: 18, b: 21, alpha: 1 } } }).png().toBuffer();
const ricetta = JSON.parse(readFileSync(new URL('../docs/esempi/RO-F-CP-012_giornata-al-mare/tassonomie_img01_ricette.json', import.meta.url)));
const QUADRANTI = ['silhouette-piena', 'silhouette-contorno', 'mezzitoni', 'tratto'];
async function tassonomie(chiama, uid, img, r = ricetta) {
  for (const q of QUADRANTI) await chiama('PUT', `/api/oggetti/${uid}/tassonomie/${img}/file/${q}.png`, await png4(60, 40), 'application/octet-stream');
  return chiama('PUT', `/api/oggetti/${uid}/tassonomie/${img}`, { ...r, sfondo: { ...r.sfondo, attivo: false } });
}
const gpsExif = { IFD0: { Make: 'Prova' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '41/1 54/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '12/1 29/1 0/1' } };
const foto = (colore, exif) => {
  let s = sharp({ create: { width: 600, height: 400, channels: 3, background: colore } });
  if (exif) s = s.withExif(exif);
  return s.jpeg().toBuffer();
};

async function registra(a, nome, file, schedaCandidato) {
  await a.chiama('PUT', '/api/impostazioni', { archivista: nome === 'anna' ? 'Anna Rossi' : 'Marco Bianchi' });
  const { id } = await a.chiama('POST', '/api/candidati', { nome: 'ventaglio' });
  if (schedaCandidato) await a.chiama('PUT', `/api/candidati/file?id=${id}&percorso=candidato.json`, Buffer.from(JSON.stringify(schedaCandidato)), 'application/octet-stream');
  await a.chiama('PUT', `/api/candidati/file?id=${id}&percorso=ventaglio.jpg`, file, 'application/octet-stream');
  const { oggetto } = await a.chiama('POST', '/api/oggetti', { candidato: id });
  await a.chiama('PATCH', `/api/oggetti/${oggetto.uid}/nativi`, { tipo: 'ObjA', titolo: 'Ventaglio della nonna' });
  await tassonomie(a.chiama, oggetto.uid, 'img01');
  return oggetto.uid;
}
async function porta(da, uid, a) {
  const zip = await da.chiama('GET', `/api/oggetti/${uid}/zip`);
  return (await a.chiama('POST', '/api/candidati/zip?nome=ventaglio.zip', zip, 'application/zip')).id;
}

const anna = await archivio('anna'), marco = await archivio('marco');
const uid = await registra(anna, 'anna', await foto('#c0c0c0', gpsExif));
await anna.chiama('PUT', `/api/oggetti/${uid}/aggiunti`, { oggetto: { soggetto: ['ventaglio', 'nonna'] }, immagini: {} });
await anna.chiama('POST', `/api/oggetti/${uid}/concludi`);

test('lo zip toglie il GPS dagli originali senza toccare i pixel', async () => {
  const zip = unzipSync(new Uint8Array(await anna.chiama('GET', `/api/oggetti/${uid}/zip`)));
  const nome = Object.keys(zip).find((n) => n.includes('/originali/img01'));
  const prima = await exifr.gps(readFileSync(path.join(anna.dir, 'registrati', readdirSync(path.join(anna.dir, 'registrati'))[0], 'originali/img01.jpg')));
  assert.ok(prima?.latitude, 'il file di prova deve avere il GPS');
  assert.equal(await exifr.gps(Buffer.from(zip[nome])).catch(() => undefined), undefined);
  const [a, b] = await Promise.all([zip[nome], readFileSync(path.join(anna.dir, 'registrati', readdirSync(path.join(anna.dir, 'registrati'))[0], 'originali/img01.jpg'))]
    .map((x) => sharp(Buffer.from(x)).raw().toBuffer()));
  assert.ok(a.equals(b), 'pixel diversi');
  assert.ok(Object.keys(zip).some((n) => n.endsWith('/oggetto.json')));
  assert.equal(togliGps(Buffer.from('niente exif')).tolti, 0);
});

test('importazione in un altro archivio: oggetto nuovo', async () => {
  await marco.chiama('PUT', '/api/impostazioni', { archivista: 'Marco Bianchi' });
  const cand = await porta(anna, uid, marco);
  const a = await marco.chiama('POST', '/api/unisci', { candidato: cand });
  assert.equal(a.riconoscimento.esito, 'nuovo');
  const r = await marco.chiama('POST', '/api/unisci', { candidato: cand, applica: true });
  assert.equal(r.oggetto.uid, uid);
  const campi = await marco.chiama('GET', '/api/campi');
  assert.ok(campi.campi.soggetto.voci_usate.includes('ventaglio'));
});

test('due copie con tag diversi si uniscono senza perdere nulla; il titolo diverso chiede all\'utente', async () => {
  // Marco: un tag in più, un ritaglio con il suo tag, una ricetta diversa per i mezzitoni, un altro titolo
  await marco.chiama('PUT', `/api/oggetti/${uid}/aggiunti`, { oggetto: { soggetto: ['ventaglio', 'nonna'], evoca: ['estate'] }, immagini: {} });
  const rit = (await marco.chiama('POST', `/api/oggetti/${uid}/ritagli`, { da: 'img01', x: 100, y: 50, w: 200, h: 150 })).id;
  await tassonomie(marco.chiama, uid, rit);
  const r2 = structuredClone(ricetta); r2.quadranti.mezzitoni = { motore: 'sauvola', parametri: { w: 31, k: 0.3 } };
  await tassonomie(marco.chiama, uid, 'img01', r2);
  await marco.chiama('PUT', `/api/oggetti/${uid}/aggiunti`, { oggetto: { soggetto: ['ventaglio', 'nonna'], evoca: ['estate'] }, immagini: { [rit]: { soggetto: ['pizzo'] } } });
  await marco.chiama('PATCH', `/api/oggetti/${uid}/nativi`, { titolo: 'Ventaglio di pizzo' });
  // Anna, dopo: toglie "nonna" e aggiunge "regalo"
  await anna.chiama('PUT', `/api/oggetti/${uid}/aggiunti`, { oggetto: { soggetto: ['ventaglio', 'regalo'] }, immagini: {} });

  const cand = await porta(marco, uid, anna);
  const ant = await anna.chiama('POST', '/api/unisci', { candidato: cand });
  assert.equal(ant.riconoscimento.esito, 'stesso');
  assert.deepEqual(ant.conflitti.map((c) => [c.chiave, c.nostro, c.loro]), [['titolo', 'Ventaglio della nonna', 'Ventaglio di pizzo']]);
  assert.deepEqual(ant.riepilogo.ritagli_nuovi, ['img01-r01']);
  await assert.rejects(anna.chiama('POST', '/api/unisci', { candidato: cand, applica: true }), { status: 409 });

  const r = await anna.chiama('POST', '/api/unisci', { candidato: cand, applica: true, scelte: { titolo: 'loro' } });
  assert.equal(r.oggetto.titolo, 'Ventaglio di pizzo');
  assert.ok(r.nativi.descrizione.titoli_alternativi.some((t) => t.valore === 'Ventaglio della nonna'));
  // tag: unione, con la rimozione più recente di Anna che vince
  assert.deepEqual(r.aggiunti.oggetto.soggetto.sort(), ['regalo', 'ventaglio']);
  assert.deepEqual(r.aggiunti.oggetto.evoca, ['estate']);
  assert.deepEqual(r.aggiunti.immagini['img01-r01'], { soggetto: ['pizzo'] });
  // ritaglio con tassonomie, ricetta diversa conservata come alternativa
  assert.ok(r.tassonomie['img01-r01']);
  assert.deepEqual(r.tassonomie.img01.quadranti.mezzitoni.alternative.at(-1), { motore: 'sauvola', parametri: { w: 31, k: 0.3 } });
  assert.equal(r.oggetto.immagini.filter((i) => !i.derivata_da).length, 1, 'stessa immagine per sha256');
  assert.equal(r.controllo.senza_tassonomie.length, 0);
  const registro = readFileSync(path.join(anna.dir, 'registrati', r.cartella, 'registro.jsonl'), 'utf8');
  assert.match(registro, /"azione":"unisci"/);
  assert.match(registro, /"da":"Marco Bianchi"/);
  // una seconda unione della stessa copia non aggiunge nulla
  const di2 = await porta(marco, uid, anna);
  const ant2 = await anna.chiama('POST', '/api/unisci', { candidato: di2 });
  assert.equal(ant2.riepilogo.ritagli_nuovi.length + ant2.riepilogo.immagini_nuove.length, 0);
});

test('doppione per chiave di fonte: sopravvive il più vecchio, l\'altro va in uid_fusi', async () => {
  const scheda = { formato: 'cm-candidato/1', tipo_proposto: 'ObjA', nativi: { fonte: { tipo: 'catalogo', sigla: 'ICCD', nome: 'ICCD', id: '0900342189' } } };
  const a = await archivio('a2'), b = await archivio('b2');
  const uidA = await registra(a, 'anna', await foto('#a0a0a0'), scheda);
  const uidB = await registra(b, 'marco', await foto('#909090'), scheda);
  const cand = await porta(b, uidB, a);
  const ant = await a.chiama('POST', '/api/unisci', { candidato: cand });
  assert.equal(ant.riconoscimento.esito, 'doppione');
  const r = await a.chiama('POST', '/api/unisci', { candidato: cand, applica: true });
  assert.equal(r.oggetto.uid, uidA);
  assert.deepEqual(r.oggetto.uid_fusi, [uidB]);
  assert.equal(r.oggetto.immagini.length, 2, 'immagini diverse: si tengono entrambe');
  assert.equal(r.oggetto.codici_precedenti.length, 1);
});

test('npm run unisci: due archivi diventano uno, i conflitti non bloccano e finiscono in conflitti.md', async () => {
  const { unisciArchivi } = await import('../scripts/unisci-archivi.js');
  const dest = mkdtempSync(path.join(tmpdir(), 'cm-un-dest-')); radici.push(dest);
  const r = await unisciArchivi([anna.dir, marco.dir], dest);
  assert.equal(r.importati.length, 1);
  assert.equal(r.uniti.length, 1);
  const reg = readdirSync(path.join(dest, 'registrati'));
  assert.equal(reg.length, 1);
  const o = JSON.parse(readFileSync(path.join(dest, 'registrati', reg[0], 'oggetto.json')));
  assert.equal(o.uid, uid);
  assert.ok(o.immagini.some((i) => i.id === 'img01-r01'));
  const md = readFileSync(path.join(dest, 'conflitti.md'), 'utf8');
  assert.match(md, /Oggetti uniti: 1/);
  const campi = JSON.parse(readFileSync(path.join(dest, 'campi.json')));
  assert.ok(campi.campi.soggetto.voci_usate.includes('pizzo'));
});
