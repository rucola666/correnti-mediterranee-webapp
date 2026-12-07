// Tappa 2: flusso completo di registrazione via API, su un archivio temporaneo.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { creaApp } from '../server/app.js';

const dir = mkdtempSync(path.join(tmpdir(), 'cm-reg-'));
const app = await creaApp({ archivio: dir });
const server = app.listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

async function chiama(m, p, corpo, tipo = 'application/json') {
  const r = await fetch(base + p, {
    method: m, headers: corpo !== undefined ? { 'content-type': tipo } : {},
    body: corpo === undefined ? undefined : tipo === 'application/json' ? JSON.stringify(corpo) : corpo,
  });
  const dati = await r.json();
  if (!r.ok) throw Object.assign(new Error(dati.errore), { status: r.status });
  return dati;
}
const immagine = (w, h, formato = 'jpeg', exif) => {
  let s = sharp({ create: { width: w, height: h, channels: 3, background: '#e0e0e0' } })
    .composite([{ input: { create: { width: Math.round(w / 2), height: Math.round(h / 2), channels: 3, background: '#202020' } }, gravity: 'center' }]);
  if (exif) s = s.withExif(exif);
  return s.toFormat(formato).toBuffer();
};
const png4 = (w, h) => sharp({ create: { width: w, height: h, channels: 4, background: { r: 15, g: 18, b: 21, alpha: 1 } } }).png().toBuffer();
const ricettaStandard = JSON.parse(readFileSync(new URL('../docs/esempi/RO-F-CP-012_giornata-al-mare/tassonomie_img01_ricette.json', import.meta.url)));

await chiama('PUT', '/api/impostazioni', { archivista: 'Rocco' });

let uidIccd;
test('candidato ICCD precompilato: riconosciuto, titolo e tipo proposti', async () => {
  const { id } = await chiama('POST', '/api/candidati', { nome: 'iccd_120073710_ritratto-bambino-con-cane' });
  const scheda = readFileSync(new URL('../docs/esempi/candidato_iccd_120073710_ritratto-bambino-con-cane/candidato.json', import.meta.url));
  await chiama('PUT', `/api/candidati/file?id=${id}&percorso=candidato.json`, scheda, 'application/json; charset=utf-8'); // come lo invia il browser per un .json trascinato
  await chiama('PUT', `/api/candidati/file?id=${id}&percorso=120073710_0.jpg`, await immagine(820, 1280), 'application/octet-stream');
  await chiama('PUT', `/api/candidati/file?id=${id}&percorso=allegati/scheda-iccd.pdf`, Buffer.from('%PDF-1.4'), 'application/octet-stream');
  await assert.rejects(chiama('PUT', `/api/candidati/file?id=${id}&percorso=../fuori.jpg`, Buffer.from('x'), 'application/octet-stream'));
  const a = await chiama('GET', `/api/candidati/analisi?id=${id}`);
  assert.equal(a.tipo_cartella, 'candidato-precompilato');
  assert.equal(a.proposta.tipo, 'ObjF');
  assert.equal(a.proposta.provenienza, 'ICCD');
  assert.equal(a.proposta.titolo, 'Ritratto di un bambino con cappello, bastone e cane');
  assert.deepEqual(a.proposta.chiavi_fonte, ['iccd:120073710']);

  const r = await chiama('POST', '/api/oggetti', { candidato: id });
  uidIccd = r.oggetto.uid;
  assert.equal(r.oggetto.codice, 'RO-F-ICCD-001');
  assert.equal(r.oggetto.stato, 'in-registrazione');
  assert.equal(r.oggetto.tipo_confermato, false);
  assert.equal(r.controllo.obbligatori.fatti, 3); // il tipo va comunque confermato con un clic
  assert.equal(r.nativi.immagini[0].qualita, 'media');
  assert.equal(r.nativi.immagini[0].file_originale, '120073710_0.jpg');
  assert.equal(r.nativi.fonte.sigla, 'ICCD');
  assert.ok(existsSync(path.join(dir, 'registrati', r.cartella, 'allegati/scheda-iccd.pdf')));
  assert.ok(!existsSync(path.join(dir, 'in-arrivo', id)), 'il candidato esce da in-arrivo');
});

test('passo b: conferma del tipo e titolo, il codice segue il tipo', async () => {
  await assert.rejects(chiama('PATCH', `/api/oggetti/${uidIccd}/nativi`, { titolo: 'IMG_4821' }), /titolo riconoscibile/);
  const r = await chiama('PATCH', `/api/oggetti/${uidIccd}/nativi`, { tipo: 'ObjA', titolo: 'Ritratto di bambino con cane', passo: 'b' });
  assert.equal(r.oggetto.codice, 'RO-A-ICCD-001');
  assert.equal(r.controllo.obbligatori.fatti, 4);
  assert.equal(r.nativi.descrizione.titolo.origine, 'utente');
  assert.equal(r.nativi.descrizione.titoli_alternativi[0].valore, 'Ritratto di un bambino con cappello, bastone e cane');
  assert.equal(r.cartella, 'RO-A-ICCD-001_ritratto-di-bambino-con-cane');
  assert.deepEqual(r.oggetto.codici_precedenti, []); // non ancora registrato: niente storia
});

test('passo c: le tassonomie diventano PNG grigi, con anteprime web', async () => {
  for (const q of ['silhouette-piena', 'silhouette-contorno', 'mezzitoni']) {
    await chiama('PUT', `/api/oggetti/${uidIccd}/tassonomie/img01/file/${q}.png`, await png4(820, 1280), 'image/png');
  }
  await assert.rejects(chiama('PUT', `/api/oggetti/${uidIccd}/tassonomie/img01`, ricettaStandard), /tratto/);
  await chiama('PUT', `/api/oggetti/${uidIccd}/tassonomie/img01/file/tratto.png`, await png4(820, 1280), 'image/png');
  const r = await chiama('PUT', `/api/oggetti/${uidIccd}/tassonomie/img01`, ricettaStandard);
  const d = path.join(dir, 'registrati', r.cartella);
  const meta = await sharp(path.join(d, 'tassonomie/img01/silhouette-piena.png')).metadata();
  assert.equal(meta.channels, 1);
  assert.equal(meta.width, 820);
  assert.ok(existsSync(path.join(d, 'web/img01/tratto.webp')));
  assert.equal(r.tassonomie.img01.sorgente_sha256, r.oggetto.immagini[0].sha256);
  assert.deepEqual(r.oggetto.copertina, { immagine: 'img01', quadrante: 'silhouette-piena' });
  assert.equal(r.oggetto.passo, 'c');
  assert.equal((await fetch(`${base}/file/${uidIccd}/web/img01/mezzitoni.webp`)).status, 200);
  assert.equal((await fetch(`${base}/file/${uidIccd}/nativi.json`)).status, 403);
});

test('passo d: tag normalizzati, voci rimosse registrate, vocabolario aggiornato', async () => {
  await chiama('PUT', `/api/oggetti/${uidIccd}/aggiunti`, { oggetto: { soggetto: ['Cane', ' bambino ', 'cane', 'gatto'] }, immagini: { img01: { inquadratura: ['figura intera'] } } });
  const r = await chiama('PUT', `/api/oggetti/${uidIccd}/aggiunti`, { oggetto: { soggetto: ['cane', 'bambino'], 'Gesto ': ['indicare'] }, immagini: { img01: { inquadratura: ['figura intera'] } }, passo: 'd' });
  assert.deepEqual(r.aggiunti.oggetto, { soggetto: ['cane', 'bambino'], gesto: ['indicare'] });
  assert.equal(r.aggiunti.rimossi.length, 1);
  assert.equal(r.aggiunti.rimossi[0].voce, 'gatto');
  const campi = JSON.parse(readFileSync(path.join(dir, 'campi.json'), 'utf8'));
  assert.equal(campi.campi.gesto.nuovo, true);
  assert.ok(campi.campi.soggetto.voci_usate.includes('cane'));
});

test('conclusione: registrato, poi il cambio di tipo conserva il codice precedente', async () => {
  const r = await chiama('POST', `/api/oggetti/${uidIccd}/concludi`);
  assert.equal(r.oggetto.stato, 'registrato');
  const r2 = await chiama('PATCH', `/api/oggetti/${uidIccd}/nativi`, { tipo: 'ObjF' });
  assert.equal(r2.oggetto.codice, 'RO-F-ICCD-001');
  assert.deepEqual(r2.oggetto.codici_precedenti, ['RO-A-ICCD-001']);
  const righe = readFileSync(path.join(dir, 'registrati', r2.cartella, 'registro.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual([...new Set(righe.map((x) => x.azione))], ['registra', 'nativi', 'tassonomia', 'tag-aggiungi', 'tag-rimuovi', 'concludi']);
});

test('foto personale: grande (master ridotto), TIFF (master PNG), EXIF e GPS non salvato', async () => {
  const { id } = await chiama('POST', '/api/candidati', { nome: 'nonna' });
  const exif = { IFD0: { Make: 'Apple', Model: 'iPhone 11' }, IFD2: { DateTimeOriginal: '2019:08:14 17:32:05' } };
  await chiama('PUT', `/api/candidati/file?id=${id}&percorso=IMG_4821.jpg`, await immagine(6000, 4000, 'jpeg', exif), 'application/octet-stream');
  await chiama('PUT', `/api/candidati/file?id=${id}&percorso=retro.tif`, await immagine(800, 600, 'tiff'), 'application/octet-stream');
  await chiama('PUT', `/api/candidati/file?id=${id}&percorso=note.txt`, Buffer.from('ciao'), 'application/octet-stream');
  const a = await chiama('GET', `/api/candidati/analisi?id=${id}`);
  assert.deepEqual(a.immagini, ['IMG_4821.jpg', 'retro.tif']);
  assert.equal(a.proposta.provenienza, 'CP');
  const r = await chiama('POST', '/api/oggetti', { candidato: id, modo: 'manuale' });
  assert.equal(r.oggetto.codice, 'RO-A-CP-002');
  const [i1, i2] = r.oggetto.immagini;
  assert.deepEqual(i1.master, { file: 'lavoro/img01.png', lato_lungo: 4961, ridotto: true });
  assert.deepEqual(i2.master, { file: 'lavoro/img02.png', lato_lungo: 800, ridotto: false });
  assert.equal(i2.file, 'originali/img02.tif');
  const n1 = r.nativi.immagini[0];
  assert.equal(n1.qualita, 'stampa');
  assert.equal(n1.fotocamera, 'Apple iPhone 11');
  assert.equal(n1.data_ripresa, '2019-08-14T17:32:05');
  assert.equal(n1.gps, undefined);
  const r2 = await chiama('PATCH', `/api/oggetti/${r.oggetto.uid}/nativi`, { tipo: 'ObjF', titolo: 'Giornata al mare' });
  assert.equal(r2.oggetto.codice, 'RO-F-CP-002');
  assert.deepEqual(r2.nativi.descrizione.datazione, { valore: '2019-08-14', da: 2019, a: 2019, origine: 'exif' });
  assert.equal((await fetch(`${base}/file/${r.oggetto.uid}/lavoro/img01.png`)).status, 200);
  assert.equal((await fetch(`${base}/file/${r.oggetto.uid}/originali/img01.jpg`)).status, 403);
  // l'originale è identico byte per byte
  const orig = readFileSync(path.join(dir, 'registrati', r2.cartella, 'originali/img01.jpg'));
  const crypto = await import('node:crypto');
  assert.equal(crypto.createHash('sha256').update(orig).digest('hex'), r2.oggetto.immagini[0].sha256);
});

test('una cartella senza immagini valide non diventa un oggetto, e il numero non si consuma', async () => {
  const { id } = await chiama('POST', '/api/candidati', { nome: 'rotto' });
  await chiama('PUT', `/api/candidati/file?id=${id}&percorso=finta.jpg`, Buffer.from('non sono un jpeg'), 'application/octet-stream');
  await assert.rejects(chiama('POST', '/api/oggetti', { candidato: id }), /non si apre/);
  const imp = await chiama('GET', '/api/impostazioni');
  assert.equal(imp.contatore, 2);
  assert.equal(readdirSync(path.join(dir, 'registrati')).length, 2);
});
