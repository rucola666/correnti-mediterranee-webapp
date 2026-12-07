// Laboratorio tassonomie (tappa 1): i quattro quadranti su un'immagine, con preset,
// regolazioni, rimozione dello sfondo e salvataggio a piena risoluzione.
// Diventerà il passo c della registrazione (tappa 2): la logica sta in shared/tassonomie/.

import { intestazione, t, $, $$, el } from '/comune.js';
import { QUADRANTI, ricettaDaPreset, applicaPreset, normalizzaParametri, stessaRicettaQuadrante } from '/shared/tassonomie/ricette.js';
import { ricette as schemaRicette } from '/shared/schema/schema.js';

const LATO_ANTEPRIMA = 1000;   // 900–1200 px (cap. 5 §2)
const LATO_MASTER = 4961;      // A3 a 300 dpi (D4)
const FORMATI = ['image/jpeg', 'image/png', 'image/tiff', 'image/webp'];

await intestazione();
$$('[data-t]').forEach((e) => (e.textContent = t(e.dataset.t)));

const [motori, preset] = await Promise.all([
  fetch('/shared/tassonomie/motori.json').then((r) => r.json()),
  fetch('/shared/tassonomie/preset.json').then((r) => r.json()),
]);

const worker = new Worker('/shared/tassonomie/worker.js', { type: 'module' });
let ricetta = ricettaDaPreset(motori, preset, preset.predefinito);
let info = null;          // { anteprima, master } dall'ultimo caricamento
let nomeFile = 'immagine';
let istogramma = null;
const soglie = {};        // quadrante → T calcolata
const ui = {};            // riferimenti agli elementi per quadrante

// ---------------------------------------------------------------- caricamento

const zona = $('#rilascio');
$('#file').addEventListener('change', (e) => e.target.files[0] && carica(e.target.files[0]));
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('trascina'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('trascina'); });
addEventListener('drop', (e) => {
  e.preventDefault(); document.body.classList.remove('trascina');
  const f = [...e.dataTransfer.files][0];
  if (f) carica(f);
});

function erroreFile(msg) {
  const p = $('#errore-file');
  p.hidden = !msg;
  p.textContent = msg ? `⚠ ${msg}` : '';
}

async function carica(file) {
  erroreFile(null);
  if (!FORMATI.includes(file.type)) return erroreFile(t('tassonomie.formato_non_valido'));
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return erroreFile(t('tassonomie.non_si_apre'));
  }
  nomeFile = file.name.replace(/\.\w+$/, '');
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  ricetta.sorgente_sha256 = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  worker.postMessage({ tipo: 'carica', bitmap, lato_anteprima: LATO_ANTEPRIMA, lato_master_max: LATO_MASTER }, [bitmap]);
}

// ---------------------------------------------------------------- worker

worker.onmessage = ({ data: m }) => {
  switch (m.tipo) {
    case 'caricata':
      info = m;
      ricetta.master = { lato_lungo: m.master.lato_lungo, ridotto: m.master.ridotto };
      $('#lavoro').hidden = false;
      zona.classList.add('compatta');
      mostraInfo();
      inviaContesto();
      break;
    case 'maschera':
      istogramma = m.istogramma;
      QUADRANTI.forEach(disegnaIstogramma);
      break;
    case 'calcolato':
      ui[m.quadrante].ms.textContent = `${m.ms < 1 ? '<1' : Math.round(m.ms)} ${t('tassonomie.ms')}`;
      soglie[m.quadrante] = m.T;
      disegnaIstogramma(m.quadrante);
      break;
    case 'avanzamento':
      $('#avanzamento').value = m.fatto / m.totale;
      break;
    case 'pieno':
      scriviFile(m.file);
      break;
    case 'errore':
      console.error(m);
      $('#stato-salva').textContent = `⚠ ${m.messaggio}`;
      break;
  }
};

function inviaContesto() {
  if (!info) return;
  worker.postMessage({ tipo: 'contesto', globali: ricetta.globali, sfondo: ricetta.sfondo });
  QUADRANTI.forEach(calcola);
}

function calcola(q) {
  aggiornaRicetta();
  if (!info) return;
  const r = ricetta.quadranti[q];
  worker.postMessage({
    tipo: 'calcola', quadrante: q, motore: r.motore, parametri: r.parametri, inverti: !!r.inverti,
    inchiostro: ricetta.globali.inchiostro, carta: ricetta.globali.carta,
  });
}

function aggiornaRicetta() {
  ricetta.creato_da = $('.archivista span.t-testo')?.textContent ?? undefined;
  const esito = schemaRicette.safeParse({ ...ricetta, creato_il: new Date().toISOString() });
  $('#ricetta').textContent = JSON.stringify(ricetta, null, 2) + (esito.success ? '' : `\n\n⚠ ${esito.error.issues.map((i) => i.message).join('; ')}`);
}

function mostraInfo() {
  const { anteprima: a, master: m } = info;
  const cm = (m.lato_lungo / 300 * 2.54).toFixed(1).replace('.', ',');
  const riga = (k, v) => [el('dt', { class: 't-didascalia' }, k), el('dd', { class: 't-dato' }, v)];
  $('#info').replaceChildren(
    ...riga(t('tassonomie.anteprima'), `${a.larghezza} × ${a.altezza} px`),
    ...riga(t('tassonomie.master'), `${m.larghezza} × ${m.altezza} px`),
    ...riga('', m.ridotto ? t('tassonomie.ridotto') : t('tassonomie.non_ridotto')),
    ...riga(t('tassonomie.stampa_max'), `${cm} cm`),
  );
}

// ---------------------------------------------------------------- controlli

function cursore(def, valore, onInput, { aiuto = true } = {}) {
  const id = `c-${Math.random().toString(36).slice(2)}`;
  const out = el('output', { class: 't-dato', for: id }, String(valore));
  const r = el('input', { type: 'range', id, min: def.min, max: def.max, step: def.passo, value: valore });
  r.addEventListener('input', () => { out.textContent = r.value; onInput(Number(r.value)); });
  return el('div', { class: 'cursore' },
    el('label', { for: id, class: 't-didascalia' }, def.nome), r, out,
    aiuto && def.aiuto ? el('p', { class: 't-didascalia aiuto' }, def.aiuto) : null);
}

function selezione(def, valore, onChange) {
  const s = el('select', {}, def.opzioni.map((o) => el('option', { value: String(o.valore), selected: String(o.valore) === String(valore) }, o.nome)));
  s.addEventListener('change', () => onChange(s.value));
  return el('label', { title: def.aiuto }, el('span', { class: 't-didascalia' }, def.nome), s);
}

function costruisciPreset() {
  const box = $('#preset');
  box.replaceChildren(...Object.entries(preset.preset).map(([k, p]) =>
    el('button', { type: 'button', 'aria-pressed': String(ricetta.preset === k), title: p.quando, onclick: () => {
      ricetta = applicaPreset(motori, preset, ricetta, k);
      costruisciPreset(); QUADRANTI.forEach(costruisciQuadrante); QUADRANTI.forEach(calcola);
    } }, p.nome)));
  $('#preset-quando').textContent = preset.preset[ricetta.preset]?.quando ?? '';
}

function costruisciGlobali() {
  const g = ricetta.globali, mg = motori.globali;
  const colore = (chiave, testo) => {
    const i = el('input', { type: 'color', value: g[chiave].toLowerCase() });
    i.addEventListener('input', () => { g[chiave] = i.value.toUpperCase(); QUADRANTI.forEach(calcola); });
    return el('label', {}, el('span', { class: 't-didascalia' }, testo), i);
  };
  $('#globali').replaceChildren(
    selezione(mg.canale, g.canale, (v) => { g.canale = v; inviaContesto(); }),
    selezione(mg.pre_sfocatura, g.pre_sfocatura, (v) => { g.pre_sfocatura = Number(v); inviaContesto(); }),
    colore('inchiostro', t('tassonomie.inchiostro')),
    colore('carta', t('tassonomie.carta')),
  );
}

function costruisciQuadrante(q) {
  const dq = motori.quadranti[q], r = ricetta.quadranti[q], dm = motori.motori[r.motore];
  let u = ui[q];
  if (!u) {
    // la tela si crea una volta sola e passa al worker (OffscreenCanvas)
    const tela = el('canvas', { class: 'tela scacchiera', 'aria-label': dq.nome });
    const off = tela.transferControlToOffscreen();
    worker.postMessage({ tipo: 'tele', tele: { [q]: off } }, [off]);
    u = ui[q] = {
      tela,
      ms: el('span', { class: 't-dato secondario' }),
      ist: el('canvas', { class: 'istogramma' }),
      corpo: el('div', { class: 'corpo' }),
      box: el('article', { class: 'quadrante pannello', id: `q-${q}` }),
    };
    u.box.append(el('header', {}, el('h2', { class: 't-sottotitolo' }, dq.nome), u.ms), u.tela, u.ist, u.corpo);
    $('#quadranti').append(u.box);
  }
  u.ist.hidden = !dm.istogramma;

  const principali = dm.parametri.filter((p) => p.principale), avanzati = dm.parametri.filter((p) => !p.principale);
  const sposta = (k) => (v) => { r.parametri[k] = v; ricetta.preset = null; costruisciPreset(); calcola(q); };
  const inv = el('input', { type: 'checkbox', checked: !!r.inverti });
  inv.addEventListener('change', () => { r.inverti = inv.checked; calcola(q); });

  let scelta = null;
  if (dq.motori.length > 1) {
    const s = el('select', { 'aria-label': t('tassonomie.motore') }, dq.motori.map((k) => el('option', { value: k, selected: k === r.motore }, motori.motori[k].nome)));
    s.addEventListener('change', () => {
      r.motore = s.value; r.parametri = normalizzaParametri(motori, s.value, {}); ricetta.preset = null;
      costruisciPreset(); costruisciQuadrante(q); calcola(q);
    });
    scelta = el('label', { class: 'riga-opzioni' }, el('span', { class: 't-didascalia' }, t('tassonomie.motore')), s);
  }

  u.corpo.replaceChildren(
    el('div', { class: 'cursori' },
      scelta,
      el('p', { class: 't-testo' }, dm.descrizione),
      el('p', { class: 't-didascalia' }, dm.quando),
      principali.map((p) => cursore(p, r.parametri[p.k], sposta(p.k))),
      avanzati.length ? el('details', {}, el('summary', { class: 't-didascalia' }, t('tassonomie.avanzate')),
        el('div', { class: 'cursori' }, avanzati.map((p) => cursore(p, r.parametri[p.k], sposta(p.k))))) : null,
      el('label', { class: 'riga-opzioni' }, el('span', { class: 't-didascalia' }, el('span', {}, inv, ' ', t('tassonomie.inverti')))),
      dq.guida ? el('details', {}, el('summary', { class: 't-didascalia' }, t('tassonomie.guida')),
        el('ul', { class: 't-didascalia' }, dq.guida.map((g) => el('li', {}, g)))) : null,
      q === 'mezzitoni' ? alternative(q) : null));
}

/** D10: il quadrante mezzitoni salva una variante principale; le altre restano come alternative nella ricetta. */
function alternative(q) {
  const r = ricetta.quadranti[q];
  const lista = r.alternative ?? [];
  const nome = (a) => `${motori.motori[a.motore].nome} · ${Object.entries(a.parametri).map(([k, v]) => `${k} ${v}`).join(', ')}`;
  const aggiorna = () => { if (!r.alternative?.length) delete r.alternative; costruisciQuadrante(q); calcola(q); };
  return el('div', { class: 'alternative' },
    el('button', { type: 'button', onclick: () => {
      const nuova = { motore: r.motore, parametri: { ...r.parametri } };
      if (!lista.some((a) => stessaRicettaQuadrante(a, nuova))) r.alternative = [...lista, nuova];
      aggiorna();
    } }, t('tassonomie.alternativa')),
    el('span', { class: 't-didascalia' }, `${t('tassonomie.alternative')}:`),
    lista.length
      ? el('ul', {}, lista.map((a, i) => el('li', {}, el('span', { class: 't-dato' }, nome(a)),
        el('span', {},
          el('button', { type: 'button', onclick: () => {
            const vecchia = { motore: r.motore, parametri: { ...r.parametri } };
            r.motore = a.motore; r.parametri = { ...a.parametri }; lista[i] = vecchia; r.alternative = lista; ricetta.preset = null;
            costruisciPreset(); aggiorna();
          } }, t('tassonomie.usa')), ' ',
          el('button', { type: 'button', onclick: () => { lista.splice(i, 1); r.alternative = lista; aggiorna(); } }, t('tassonomie.rimuovi'))))))
      : el('span', { class: 't-didascalia' }, t('tassonomie.nessuna_alternativa')));
}

function disegnaIstogramma(q) {
  const c = ui[q]?.ist;
  if (!c || c.hidden || !istogramma) return;
  const dpr = devicePixelRatio || 1, W = (c.width = Math.round(c.clientWidth * dpr) || 256), H = (c.height = Math.round(36 * dpr));
  const g = c.getContext('2d'), mx = Math.max(...istogramma) || 1;
  const coloreDi = (cls) => { const s = el('span', { class: cls }); document.body.append(s); const v = getComputedStyle(s).color; s.remove(); return v; };
  g.fillStyle = coloreDi('colore-istogramma');
  for (let i = 0; i < 256; i++) { const bh = Math.sqrt(istogramma[i] / mx) * H; g.fillRect(i * W / 256, H - bh, Math.ceil(W / 256), bh); }
  if (soglie[q] != null) { g.fillStyle = coloreDi('colore-soglia'); g.fillRect(soglie[q] * W / 256 - dpr, 0, 2 * dpr, H); }
}

// ---------------------------------------------------------------- sfondo e pennello

function costruisciSfondo() {
  const sf = ricetta.sfondo, d = motori.sfondo;
  const attivo = el('input', { type: 'checkbox', checked: sf.attivo });
  const tele = el('div', { class: `tela-maschera scacchiera${sf.attivo ? '' : ' spenta'}` });
  attivo.addEventListener('change', () => { sf.attivo = attivo.checked; tele.classList.toggle('spenta', !sf.attivo); inviaContesto(); });
  const trasp = el('input', { type: 'checkbox', checked: sf.trasparente !== false });
  trasp.addEventListener('change', () => { sf.trasparente = trasp.checked; QUADRANTI.forEach(calcola); });

  const telaMaschera = el('canvas', { 'aria-label': t('tassonomie.maschera') });
  const sopra = el('canvas', { class: 'sopra' });
  const off = telaMaschera.transferControlToOffscreen();
  worker.postMessage({ tipo: 'tele', tele: { maschera: off } }, [off]);
  tele.append(telaMaschera, sopra);

  let modo = null, dimensione = 24;
  const bottoni = [['pennello_nessuno', null], ['pennello_aggiungi', 'aggiungi'], ['pennello_togli', 'togli']].map(([k, m]) =>
    el('button', { type: 'button', 'aria-pressed': String(modo === m), onclick: (e) => {
      modo = m; bottoni.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
    } }, t(`tassonomie.${k}`)));

  // tratto in corso: coordinate in frazioni (0..1), indipendenti dalla risoluzione
  let tratto = null;
  const punto = (e) => { const r = sopra.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  sopra.addEventListener('pointerdown', (e) => {
    if (!modo || !sf.attivo || !info) return;
    sopra.setPointerCapture(e.pointerId);
    const L = Math.max(info.anteprima.larghezza, info.anteprima.altezza);
    tratto = { modo, r: Number((dimensione / 2 / L).toFixed(4)), punti: [punto(e)] };
    disegnaTratto();
  });
  sopra.addEventListener('pointermove', (e) => { if (tratto) { tratto.punti.push(punto(e).map((v) => Number(v.toFixed(4)))); disegnaTratto(); } });
  const fine = () => {
    if (!tratto) return;
    sf.correzioni = [...(sf.correzioni ?? []), tratto];
    tratto = null;
    sopra.getContext('2d').clearRect(0, 0, sopra.width, sopra.height);
    inviaContesto();
  };
  sopra.addEventListener('pointerup', fine);
  sopra.addEventListener('pointercancel', fine);
  function disegnaTratto() {
    const r = sopra.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    sopra.width = r.width * dpr; sopra.height = r.height * dpr;
    const g = sopra.getContext('2d'), s = el('span', { class: 'colore-pennello' });
    document.body.append(s); g.strokeStyle = getComputedStyle(s).color; s.remove();
    g.lineWidth = dimensione * (r.width / info.anteprima.larghezza) * dpr; g.lineCap = g.lineJoin = 'round'; g.globalAlpha = 0.7;
    g.beginPath();
    tratto.punti.forEach(([x, y], i) => (i ? g.lineTo(x * sopra.width, y * sopra.height) : g.moveTo(x * sopra.width, y * sopra.height)));
    if (tratto.punti.length === 1) g.lineTo(tratto.punti[0][0] * sopra.width + 0.1, tratto.punti[0][1] * sopra.height);
    g.stroke();
  }

  const sposta = (k) => (v) => { sf[k] = v; inviaContesto(); };
  $('#sfondo').replaceChildren(
    el('div', { class: 'controlli' },
      el('h2', { class: 't-sottotitolo' }, d.nome),
      el('p', { class: 't-didascalia' }, d.descrizione),
      el('label', {}, attivo, ' ', t('tassonomie.sfondo_attiva')),
      el('label', { title: t('tassonomie.sfondo_trasparente_aiuto') }, trasp, ' ', t('tassonomie.sfondo_trasparente')),
      el('p', { class: 't-didascalia' }, t('tassonomie.sfondo_trasparente_aiuto')),
      d.parametri.filter((p) => p.principale).map((p) => cursore(p, sf[p.k], sposta(p.k))),
      el('details', {}, el('summary', { class: 't-didascalia' }, t('tassonomie.avanzate')),
        el('div', { class: 'cursori' }, d.parametri.filter((p) => !p.principale).map((p) => cursore(p, sf[p.k], sposta(p.k))))),
      el('span', { class: 't-didascalia' }, t('tassonomie.pennello')),
      el('p', { class: 't-didascalia' }, t('tassonomie.pennello_aiuto')),
      el('div', { class: 'pennello' }, bottoni),
      cursore({ nome: t('tassonomie.pennello_dimensione'), min: 2, max: 120, passo: 1 }, dimensione, (v) => (dimensione = v), { aiuto: false }),
      el('div', { class: 'pennello' },
        el('button', { type: 'button', onclick: () => { sf.correzioni = (sf.correzioni ?? []).slice(0, -1); inviaContesto(); } }, t('tassonomie.annulla_tratto')),
        el('button', { type: 'button', onclick: () => { sf.correzioni = []; inviaContesto(); } }, t('tassonomie.cancella_tratti')))),
    tele);
}

// ---------------------------------------------------------------- salvataggio a piena risoluzione

$('#salva').addEventListener('click', async () => {
  if (!info) return;
  // la cartella va scelta subito, dentro il clic (requisito del browser)
  let cartella = null;
  if ('showDirectoryPicker' in window) {
    try { cartella = await showDirectoryPicker({ id: 'tassonomie', mode: 'readwrite', startIn: 'pictures' }); }
    catch { $('#stato-salva').textContent = t('tassonomie.annullato'); return; }
  }
  salvaIn = cartella;
  $('#salva').disabled = true;
  $('#avanzamento').hidden = false; $('#avanzamento').value = 0;
  $('#stato-salva').textContent = `${t('tassonomie.calcolo')}…`;
  ricetta.creato_il = new Date().toISOString();
  aggiornaRicetta();
  worker.postMessage({ tipo: 'pieno', ricetta: structuredClone(ricetta) });
});

let salvaIn = null;
async function scriviFile(file) {
  const tutti = { ...file, 'ricette.json': new Blob([JSON.stringify(ricetta, null, 2) + '\n'], { type: 'application/json' }) };
  try {
    if (salvaIn) {
      const sotto = await salvaIn.getDirectoryHandle(nomeFile, { create: true });
      for (const [nome, blob] of Object.entries(tutti)) {
        const w = await (await sotto.getFileHandle(nome, { create: true })).createWritable();
        await w.write(blob); await w.close();
      }
      $('#stato-salva').textContent = `${t('tassonomie.salvato')}: ${salvaIn.name}/${nomeFile}/ (${Object.keys(tutti).length} file)`;
    } else {
      for (const [nome, blob] of Object.entries(tutti)) {
        const a = el('a', { href: URL.createObjectURL(blob), download: `${nomeFile}_${nome}` });
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
      $('#stato-salva').textContent = t('tassonomie.salvato');
    }
  } catch (e) {
    $('#stato-salva').textContent = `⚠ ${e.message}`;
  } finally {
    $('#salva').disabled = false;
    $('#avanzamento').hidden = true;
  }
}

// ---------------------------------------------------------------- avvio

costruisciPreset();
costruisciGlobali();
QUADRANTI.forEach(costruisciQuadrante);
costruisciSfondo();
aggiornaRicetta();
addEventListener('resize', () => QUADRANTI.forEach(disegnaIstogramma));
