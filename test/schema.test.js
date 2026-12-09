// Criterio della tappa 0: gli esempi dell'appendice passano la validazione.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { valida, titoloValido, mancantiPerRegistrare, mancantiPerPubblicare } from '../shared/schema/schema.js';
import { siglaArchivista, componiCodice, nomeCartella } from '../shared/schema/codice.js';
import { ricettaDaPreset, applicaPreset, normalizzaParametri } from '../shared/tassonomie/ricette.js';

const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const json = (p) => JSON.parse(readFileSync(path.join(RADICE, p), 'utf8'));
const ESEMPI = path.join(RADICE, 'docs/esempi');

for (const cartella of readdirSync(ESEMPI, { withFileTypes: true }).filter((d) => d.isDirectory())) {
  for (const f of readdirSync(path.join(ESEMPI, cartella.name)).filter((n) => n.endsWith('.json'))) {
    test(`esempio valido: ${cartella.name}/${f}`, () => {
      const r = valida(json(`docs/esempi/${cartella.name}/${f}`));
      assert.ok(r.ok, r.errori.join('\n'));
    });
  }
}

test('campi iniziali, preset e motori sono validi e coerenti', () => {
  assert.ok(valida(json('shared/schema/campi-iniziali.json')).ok);
  const motori = json('shared/tassonomie/motori.json'), preset = json('shared/tassonomie/preset.json');
  for (const k of Object.keys(preset.preset)) {
    const r = ricettaDaPreset(motori, preset, k);
    const esito = valida(r);
    assert.ok(esito.ok, esito.errori.join('\n'));
    for (const [q, v] of Object.entries(r.quadranti)) assert.ok(motori.quadranti[q].motori.includes(v.motore), `${k}/${q}`);
  }
});

test('preset Standard = default del documento (cap. 5 §4)', () => {
  const r = ricettaDaPreset(json('shared/tassonomie/motori.json'), json('shared/tassonomie/preset.json'));
  assert.equal(r.quadranti['silhouette-piena'].motore, 'fixed');
  assert.equal(r.quadranti['silhouette-piena'].parametri.t, 128);
  assert.deepEqual(Object.keys(r.quadranti), ['mezzitoni', 'tratto', 'silhouette-piena']);
  assert.equal(r.quadranti.mezzitoni.motore, 'agauss');
  assert.deepEqual(r.quadranti.tratto.parametri, { b: 1.4, lo: 15, hi: 40, d: 0 });
  assert.equal(r.globali.inchiostro, '#0F1215');
  assert.equal(r.globali.carta, '#FFFFFF');
});

test('applicare un preset conserva sfondo, globali e alternative', () => {
  const motori = json('shared/tassonomie/motori.json'), preset = json('shared/tassonomie/preset.json');
  const r = ricettaDaPreset(motori, preset);
  r.sfondo.attivo = true; r.globali.canale = 'r';
  r.quadranti.mezzitoni.alternative = [{ motore: 'atk', parametri: { br: 0, ct: 1 } }];
  const n = applicaPreset(motori, preset, r, 'stampa-sbiadita');
  assert.equal(n.quadranti.mezzitoni.motore, 'sauvola');
  assert.equal(n.sfondo.attivo, true);
  assert.equal(n.globali.canale, 'r');
  assert.equal(n.quadranti.mezzitoni.alternative.length, 1);
});

test('parametri riportati negli intervalli, finestre dispari', () => {
  const motori = json('shared/tassonomie/motori.json');
  assert.deepEqual(normalizzaParametri(motori, 'agauss', { w: 500, c: -99 }), { w: 201, c: -30 });
  assert.deepEqual(normalizzaParametri(motori, 'amean', { w: 24 }), { w: 25, c: 8 });
  assert.deepEqual(normalizzaParametri(motori, 'sauvola', { k: 0.333 }), { w: 31, k: 0.33, r: 128 });
});

test('sigla dell\'archivista (D15)', () => {
  assert.equal(siglaArchivista('Mario Rossi'), 'MR');
  assert.equal(siglaArchivista('Rocco'), 'RO');
  assert.equal(siglaArchivista("Niccolò D'Amico"), 'ND');
  assert.equal(siglaArchivista('  émile  '), 'EM');
  assert.equal(siglaArchivista(''), null);
});

test('codice e nome cartella (D15)', () => {
  const c = componiCodice({ sigla: 'RO', tipo: 'ObjA', provenienza: 'ICCD', numero: 7 });
  assert.equal(c, 'RO-A-ICCD-007');
  assert.equal(componiCodice({ sigla: 'RO', tipo: 'ObjF', provenienza: 'CP', numero: 12 }), 'RO-F-CP-012');
  assert.equal(nomeCartella(c, 'Incontro per le scale'), 'RO-A-ICCD-007_incontro-per-le-scale');
});

test('titolo: vincoli del cap. 3 §4.1', () => {
  assert.ok(titoloValido('Giornata al mare'));
  for (const no of ['', '  ', '12', '2019 08', 'IMG_4821', 'DSC-0042', 'x'.repeat(121)]) assert.ok(!titoloValido(no), no);
});

test('registrabile e pubblicabile (D3)', () => {
  assert.deepEqual(mancantiPerRegistrare({ immagini: [], tipo: null, titolo: 'IMG_1', archivista: '' }), ['immagine', 'tipo', 'titolo', 'archivista']);
  const ogg = json('docs/esempi/RO-F-CP-012_giornata-al-mare/oggetto.json');
  const nat = json('docs/esempi/RO-F-CP-012_giornata-al-mare/nativi.json');
  assert.deepEqual(mancantiPerPubblicare(ogg, nat), []);
  delete nat.fonte.diritti_immagini; // i diritti non contano più: conta il link alla fonte
  assert.deepEqual(mancantiPerPubblicare(ogg, nat), []);
  nat.fonte = { tipo: 'catalogo', sigla: 'ICCD' };
  assert.deepEqual(mancantiPerPubblicare(ogg, nat), ['link']);
  nat.fonte.url = 'https://catalogo.beniculturali.it/detail/ArchaeologicalProperty/1';
  assert.deepEqual(mancantiPerPubblicare(ogg, nat), []);
});

test('ricette di prima: il contorno silhouette diventa una variante del tratto', async () => {
  const { migraRicetta, quadranteValido } = await import('../shared/tassonomie/ricette.js');
  const vecchia = json('docs/esempi/RO-F-CP-012_giornata-al-mare/tassonomie_img01_ricette.json');
  const r = migraRicetta(vecchia);
  assert.equal(r.quadranti['silhouette-contorno'], undefined);
  assert.deepEqual(r.quadranti.tratto.alternative.at(-1), { id: 'v1', motore: 'outline', parametri: vecchia.quadranti['silhouette-contorno'].parametri });
  assert.ok(vecchia.quadranti['silhouette-contorno'], 'la ricetta originale non si tocca');
  assert.equal(quadranteValido('silhouette-contorno'), 'tratto');
  assert.equal(quadranteValido('mezzitoni'), 'mezzitoni');
});
