// Luogo di rinvenimento, luogo di conservazione e cultura di origine al posto di "luogo".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { dividiLuogo, daSchedaIccd, daMuseo, migraLuoghi } from '../server/luoghi.js';
import { percorsiArchivio } from '../server/archivio.js';
import { trovaConflitti } from '../server/unione.js';

test('il vecchio luogo va in conservazione solo se il catalogo lo dice', () => {
  const a = { luogo: { valore: 'Matera (MT)', ruolo: 'conservazione', origine: 'catalogo' } };
  assert.equal(dividiLuogo(a), true);
  assert.deepEqual(a, { luogo_conservazione: { valore: 'Matera (MT)', origine: 'catalogo' } });
  const b = { luogo: { valore: 'Trento', origine: 'utente' } };
  assert.equal(dividiLuogo(b), false); // scritto a mano: lo assegna l'archivista
  assert.equal(b.luogo.valore, 'Trento');
});

const blocco = (tipo, extra = '') => `LA - ALTRE LOCALIZZAZIONI GEOGRAFICO-AMMINISTRATIVE
TCL - Tipo di localizzazione ${tipo}
PRV - LOCALIZZAZIONE GEOGRAFICO-AMMINISTRATIVA
PRVR - Regione Puglia
PRVP - Provincia BA
PRVC - Comune Bari
PRC - COLLOCAZIONE SPECIFICA
${extra}DT - CRONOLOGIA
`;

test('scheda ICCD: provenienza e ambito culturale; depositi e collezioni private non sono rinvenimenti', () => {
  const r = daSchedaIccd(`${blocco('luogo di provenienza')}ATBD - Denominazione ambito\nPagina 2 di 3\npugliese\n`);
  assert.deepEqual(r.luogo_rinvenimento, { valore: 'Bari (BA)', ruolo: 'provenienza', origine: 'catalogo' });
  assert.equal(r.cultura.valore, 'ambito pugliese');
  assert.equal(daSchedaIccd(blocco('luogo di reperimento')).luogo_rinvenimento.ruolo, undefined);
  assert.deepEqual(daSchedaIccd(blocco('luogo di deposito')), {});
  assert.deepEqual(daSchedaIccd(blocco('luogo di provenienza', 'PRCM - Denominazione\nraccolta Collezione privata Quintavalle\n')), {});
  assert.deepEqual(daSchedaIccd('ATBD - Denominazione NR (recupero pregresso)'), {});
});

test('musei: luogo di scavo pulito, museo, oggetto in deposito altrove', () => {
  const fonte = (sigla) => ({ fonte: { tipo: 'catalogo', sigla } });
  const bm = daMuseo({ ...fonte('BM'), artefatto: { provenienza: { place: 'Excavated/Findspot: North Palace (Nineveh), Room C Panel 20Asia: Middle East: Iraq' } } }, null);
  assert.equal(bm.luogo_rinvenimento.valore, 'North Palace (Nineveh), Room C Panel 20');
  assert.equal(bm.luogo_conservazione.valore, 'British Museum, Londra');
  assert.equal(daMuseo({ ...fonte('BM'), artefatto: { provenienza: { place: 'Made in: AtticaEurope: Greece' } } }, null).luogo_rinvenimento, undefined);
  const l = daMuseo(fonte('MdL'), { raw_source_data: { longTermLoanTo: 'Muzeum Narodowe', currentLocation: 'Varsovie (Pologne)', placeOfDiscovery: 'Saqqara' } });
  assert.equal(l.luogo_conservazione.valore, 'Varsovie (Pologne)');
  assert.equal(l.luogo_rinvenimento.valore, 'Saqqara');
});

test('archivio di prima: i dati passano una volta sola e un campo svuotato a mano resta vuoto', async () => {
  const radice = mkdtempSync(path.join(tmpdir(), 'cm-luoghi-'));
  try {
    const p = percorsiArchivio(radice), f = path.join(p.registrati, 'X', 'nativi.json');
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, JSON.stringify({ fonte: { tipo: 'catalogo', sigla: 'BM' }, descrizione: { luogo_conservazione: null } }));
    const campi = {};
    assert.equal(await migraLuoghi(p, campi), true);
    assert.equal(JSON.parse(readFileSync(f, 'utf8')).descrizione.luogo_conservazione, null);
    assert.equal(await migraLuoghi(p, campi), false);
  } finally { rmSync(radice, { recursive: true, force: true }); }
});

test('unione di archivi: i tre campi entrano nei conflitti', () => {
  const v = (x) => ({ oggetto: { tipo: 'ObjA', titolo: 'a' }, nativi: { descrizione: { luogo_rinvenimento: { valore: x, origine: 'utente' }, cultura: { valore: x, origine: 'utente' } } } });
  assert.deepEqual(trovaConflitti(v('Bari'), v('Taranto')).map((c) => c.chiave), ['descrizione.luogo_rinvenimento', 'descrizione.cultura']);
});
