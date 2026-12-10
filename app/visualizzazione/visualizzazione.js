// 03 Visualizzazione: la tavola.
// Dalla ricerca per tag si scelgono le immagini dei record e si impaginano su pagine A4 (fronte e retro alternati),
// forate per il faldone, come istantanea da stampare.
//   sinistra: ricerca, poi immagini, visualizzazioni aggiuntive (indice dei tag, testo) e tag
//   centro:   le pagine, fronte e retro affiancati, su una griglia di 6 colonne (4 mm fra le colonne)
//   destra:   i comandi dell'elemento scelto o, se non è scelto niente, quelli della tavola
// Le didascalie (APA 7) si generano dai dati e stanno in fondo a ogni pagina, richiamate dal numero [01].
// La tavola si conserva in questo browser (localStorage) finché non se ne comincia una nuova.
// Le immagini sono sempre elaborazioni grafiche: le fotografie non entrano mai nella pagina.

import { intestazione, t, el, $, api, conferma } from '/comune.js';
import { normalizza } from '/shared/viste/viste.js';
import { QUADRANTI, normalizzaParametri } from '/shared/tassonomie/ricette.js';
import { didascaliaApa, partiDidascalia } from './didascalie.js';
import { indiceTag } from './diagrammi.js';
import { elabora, ricettaDi } from './elabora.js';
import { creaCostellazione } from './costellazione.js';

const imp = await intestazione();
const [indice, { campi }, motori] = await Promise.all([
  api('GET', '/indice'), api('GET', '/campi'), fetch('/shared/tassonomie/motori.json').then((r) => r.json()),
]);
const tv = (k) => t(`visualizzazione.${k}`);
// interruttore del progetto: la costellazione si accende e si spegne in app/visualizzazione/impostazioni.json
const IMPOSTAZIONI = await fetch('/visualizzazione/impostazioni.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const CON_COSTELLAZIONE = IMPOSTAZIONI.costellazione !== false;

// ================================================================ geometria del foglio (mm)

const A4 = { w: 210, h: 297 };
const M = { rilegatura: 27, esterno: 12, alto: 12, basso: 12 }; // margine largo dalla parte dei fori
const COLONNE = 6, GAP = 4;
const LARGH = A4.w - M.rilegatura - M.esterno;           // 171 mm
const COL = (LARGH - GAP * (COLONNE - 1)) / COLONNE;    // ≈ 25,17 mm
const MODULO = COL + GAP;
const PX_MM = 96 / 25.4;
const latoDi = (p) => (p % 2 ? 'retro' : 'fronte');
// sul retro i fori cadono dall'altra parte: il margine largo passa a destra
const margineSx = (lato) => (lato === 'fronte' ? M.rilegatura : M.esterno);
const xCol = (lato, c) => margineSx(lato) + c * MODULO;
const largCol = (n) => n * COL + (n - 1) * GAP;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad = (n) => String(n).padStart(2, '0');
const mm = (v) => `${Math.round(v * 100) / 100}mm`;

// ================================================================ i record e i loro tag

const registrati = indice.filter((o) => o.stato !== 'in-registrazione');
const perUid = new Map(registrati.map((o) => [o.uid, o]));
const SEP = '␟';
function tagDi(o) {
  const m = new Map();
  const aggiungi = (blocco) => {
    for (const [c, voci] of Object.entries(blocco ?? {})) for (const v of voci ?? []) {
      const voce = String(v).trim();
      if (voce) m.set(`${c}${SEP}${voce.toLowerCase()}`, { campo: c, voce });
    }
  };
  aggiungi(o.aggiunti);
  for (const i of o.immagini ?? []) aggiungi(i.aggiunti);
  return m;
}
const records = registrati.map((o) => ({ o, tag: tagDi(o) }));

// Dove si può cercare: tutti i dati del record tranne le dimensioni. "Tutto" li unisce.
const testo = (...x) => x.flat(Infinity).filter((v) => v != null && v !== '').join(' ');
const CAMPI_RICERCA = {
  tag: (r) => [...r.tag.values()].map((x) => x.voce),
  titolo: (r) => [r.o.titolo, r.o.nativi?.titolo, r.o.codice],
  luogo_rinvenimento: (r) => r.o.nativi?.luogo_rinvenimento,
  luogo_conservazione: (r) => r.o.nativi?.luogo_conservazione,
  cultura: (r) => r.o.nativi?.cultura,
  materiali: (r) => [r.o.nativi?.materiali, r.o.nativi?.tecniche, r.o.nativi?.supporto, r.o.nativi?.tecnica_foto],
  autori: (r) => [r.o.nativi?.autori, r.o.nativi?.fotografo],
  anno: (r) => [r.o.nativi?.datazione?.valore, r.o.nativi?.periodo],
  tipologia: (r) => [r.o.nativi?.tipologia, r.o.nativi?.categoria],
  luogo: (r) => [r.o.nativi?.luogo, r.o.nativi?.luogo_ripresa],
  descrizione: (r) => r.o.nativi?.descrizione,
  fonte: (r) => [r.o.nativi?.fonte?.nome, r.o.nativi?.soggetti_fonte],
};
const testiRicerca = new Map(records.map((r) => {
  const per = Object.fromEntries(Object.entries(CAMPI_RICERCA).map(([k, f]) => [k, normalizza(testo(f(r)))]));
  per.tutto = Object.values(per).join(' ');
  return [r.o.uid, per];
}));
/** Un anno scritto in cifre trova anche i record la cui datazione lo comprende (es. 1958 in 1950–1960). */
function dentroAnni(r, q) {
  if (!/^-?\d{1,4}$/.test(q)) return false;
  const y = Number(q), d = r.o.nativi?.datazione;
  return Number.isFinite(d?.da) && Number.isFinite(d?.a) && d.da <= y && y <= d.a;
}

/** I record che rispondono a un filtro {tag, modo, cerca, campo}. */
function filtra(f) {
  const q = normalizza(f?.cerca ?? '');
  const campo = f?.campo && (f.campo === 'tutto' || CAMPI_RICERCA[f.campo]) ? f.campo : 'tutto';
  const tag = f?.tag ?? [];
  return records.filter((r) => {
    if (tag.length) {
      const ha = tag.map((k) => r.tag.has(k));
      if (f.modo === 'tutti' ? !ha.every(Boolean) : !ha.some(Boolean)) return false;
    }
    if (!q) return true;
    return testiRicerca.get(r.o.uid)[campo].includes(q) || ((campo === 'anno' || campo === 'tutto') && dentroAnni(r, q));
  });
}

const urlWeb = (o, img, q) => `/file/${o.uid}/web/${img.id}/${q}.webp?r=${o.revisione ?? 0}`;
const immaginiTrattate = (o) => (o.immagini ?? []).filter((i) => i.tassonomie);
function urlCopertina(o) {
  const tr = immaginiTrattate(o);
  const i = tr.find((x) => x.id === o.copertina?.immagine) ?? tr[0];
  return i ? urlWeb(o, i, 'mezzitoni') : null;
}

// ================================================================ la tavola (conservata nel browser)

const CHIAVE = 'cm-tavola/1';
const nuovaTavola = () => ({
  formato: CHIAVE, titolo: '', segni: true, colonne: true, pagine: 2, elementi: [], prossimo: 1,
  filtro: { tag: [], modo: 'uno', cerca: '', campo: 'tutto' }, creata_il: new Date().toISOString(),
});
function carica() {
  try {
    const v = JSON.parse(localStorage.getItem(CHIAVE));
    if (v?.formato === CHIAVE) {
      const t0 = { ...nuovaTavola(), ...v, filtro: { ...nuovaTavola().filtro, ...v.filtro } };
      if (v.fogli && !v.pagine) t0.pagine = v.fogli * 2; // tavole salvate prima: contavano i fogli
      t0.elementi = t0.elementi.filter((e) => !(e.tipo === 'diagramma' && e.variante === 'costellazione'));
      for (const e of t0.elementi) if (e.tipo === 'immagine') delete e.didascalia;
      delete t0.fogli; delete t0.didascalie;
      return t0;
    }
  } catch { /* niente di salvato */ }
  return nuovaTavola();
}
let st = carica();
function salva() { try { localStorage.setItem(CHIAVE, JSON.stringify(st)); } catch { /* spazio pieno o storage spento */ } }

let scelto = null;      // id dell'elemento scelto
let paginaAttiva = 0;   // dove vanno gli elementi aggiunti con il doppio clic

const token = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const COLORI = { inchiostro: token('--nero') || '#151515', carta: token('--bianco') || '#FFFFFF' };
const elemento = (id) => st.elementi.find((e) => e.id === id);

// ================================================================ impaginazione della pagina web

const pagina = $('#pagina');
const sinistra = el('aside', { class: 'v-colonna v-sinistra', 'aria-label': tv('materiali') });
const centro = el('section', { class: 'v-centro', 'aria-label': tv('tavola') });
const fogli = el('div', { class: 'v-fogli' });
const destra = el('aside', { class: 'v-colonna v-destra', 'aria-label': tv('comandi') });
const stato = el('p', { class: 't-didascalia v-stato', role: 'status' });
const editor = el('div', { class: 'v-editor' }, sinistra, centro, destra);
centro.append(fogli);
// la costellazione occupa il posto dei fogli e dei comandi; a destra ne mostra il nodo scelto
const costBox = el('section', { class: 'v-costellazione', 'aria-label': tv('costellazione') });
centro.after(costBox);
const azioniTavola = el('div', { class: 'v-azioni-tavola' }, stato,
  el('button', { type: 'button', onclick: nuova }, tv('nuova')),
  el('button', { type: 'button', class: 'primario', onclick: stampa, title: tv('salva_pdf_aiuto') }, tv('salva_pdf')));
let modo = CON_COSTELLAZIONE && st.modo === 'costellazione' ? 'costellazione' : 'tavola';
pagina.replaceChildren(
  el('div', { class: 'v-testa' },
    el('div', { class: 'intro' }, el('h1', { class: 't-titolo' }, tv('titolo')), el('p', { class: 't-didascalia' }, tv('intro'))),
    el('div', { class: 'v-azioni' },
      CON_COSTELLAZIONE ? segmenti([['tavola', tv('modo_tavola')], ['costellazione', tv('costellazione')]], modo, (v) => { modo = v; st.modo = v; salva(); applicaModo(); }, 'v-modi') : null,
      azioniTavola)),
  editor);

// ---------------------------------------------------------------- piccoli controlli

const gruppo = (titolo, ...figli) => el('section', { class: 'v-gruppo' }, el('h3', { class: 't-etichetta' }, titolo), ...figli);
const aiuto = (testo) => el('p', { class: 't-didascalia' }, testo);
function segmenti(opzioni, valore, cambia, classe = '') {
  const bottoni = opzioni.map(([v, testo, titolo]) => el('button', { type: 'button', title: titolo ?? null, 'aria-pressed': String(v === valore), onclick: () => {
    bottoni.forEach((b, i) => b.setAttribute('aria-pressed', String(opzioni[i][0] === v)));
    cambia(v);
  } }, testo));
  return el('div', { class: `segmenti ${classe}`.trim(), role: 'group' }, bottoni);
}
function interruttore(testo, acceso, cambia) {
  const c = el('input', { type: 'checkbox', checked: !!acceso });
  c.addEventListener('change', () => cambia(c.checked));
  return el('label', { class: 'interruttore v-interruttore' }, c, testo);
}
/** pillola: nera se scelta (dati), arancio se `arancio` (le elaborazioni) */
function pillola(testo, acceso, cambia, { arancio = false } = {}) {
  const b = el('button', { type: 'button', class: `pillola-scelta${arancio ? '' : ' pillola-nera'}`, 'aria-pressed': String(!!acceso) }, testo);
  b.addEventListener('click', () => { const v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(v)); cambia(v); });
  return b;
}
function cursore(def, valore, cambia) {
  const id = `c-${Math.random().toString(36).slice(2)}`;
  const out = el('output', { class: 't-dato', for: id }, String(valore));
  const r = el('input', { type: 'range', id, min: def.min, max: def.max, step: def.passo, value: valore });
  r.addEventListener('input', () => { out.textContent = r.value; cambia(Number(r.value)); });
  return el('div', { class: 'v-cursore', title: def.aiuto ?? null }, el('label', { for: id, class: 't-didascalia' }, def.nome), r, out);
}
/** modifica la tavola e ridisegna i fogli (il pannello di destra resta com'è, così non perde il fuoco) */
function cambia(f) { f(); salva(); disegnaTavola(); }
let attesa;
const cambiaPoi = (f, ms = 140) => { f(); clearTimeout(attesa); attesa = setTimeout(() => { salva(); disegnaTavola(); }, ms); };

// ================================================================ colonna di sinistra: ricerca, tag, materiali

const TIPO_DND = 'application/x-cm-tavola';
const cercaIn = el('input', { type: 'search', value: st.filtro.cerca, placeholder: tv('cerca_segnaposto'), 'aria-label': tv('cerca') });
let attesaCerca;
cercaIn.addEventListener('input', () => { clearTimeout(attesaCerca); attesaCerca = setTimeout(() => { st.filtro.cerca = cercaIn.value; salva(); disegnaSinistra(); }, 150); });
const campoIn = el('select', { 'aria-label': tv('cerca_in') }, ['tutto', ...Object.keys(CAMPI_RICERCA)].map((k) => el('option', { value: k, selected: k === (st.filtro.campo ?? 'tutto') }, tv(`in_${k}`))));
campoIn.addEventListener('change', () => { st.filtro.campo = campoIn.value; salva(); disegnaSinistra(); });
const boxTag = el('div', { class: 'v-tag' });
const boxViste = el('div', { class: 'v-viste' });
const boxImmagini = el('div', { class: 'v-immagini' });
const contaImmagini = el('span', { class: 'conta' });
const azzeraTag = el('button', { type: 'button', class: 'pillola v-azzera', onclick: () => { st.filtro.tag = []; salva(); disegnaSinistra(); } }, tv('azzera'));
// in ordine di importanza: le immagini, poi le visualizzazioni aggiuntive, poi i tag
sinistra.append(
  el('div', { class: 'v-blocco' }, el('span', { class: 't-etichetta' }, tv('cerca')), cercaIn,
    el('label', { class: 'v-riga v-cerca-in' }, el('span', { class: 't-didascalia' }, tv('cerca_in')), campoIn)),
  el('div', { class: 'v-blocco v-blocco-immagini' },
    el('div', { class: 'v-riga' }, el('span', { class: 't-etichetta' }, tv('immagini')), contaImmagini), boxImmagini),
  el('div', { class: 'v-blocco v-blocco-viste' }, el('span', { class: 't-etichetta' }, tv('visualizzazioni')), boxViste),
  el('div', { class: 'v-blocco' },
    el('div', { class: 'v-riga' }, el('span', { class: 't-etichetta' }, tv('tag')),
      segmenti([['uno', tv('almeno_uno')], ['tutti', tv('tutti')]], st.filtro.modo, (v) => { st.filtro.modo = v; salva(); disegnaSinistra(); }, 'v-modo')),
    boxTag, azzeraTag));

/** Un materiale trascinabile nella tavola; il doppio clic (o Invio) lo aggiunge in fondo alla pagina attiva. */
function trascina(nodo, dati) {
  nodo.draggable = true;
  nodo.addEventListener('dragstart', (ev) => {
    ev.dataTransfer.setData(TIPO_DND, JSON.stringify(dati));
    ev.dataTransfer.effectAllowed = 'copy';
    document.body.classList.add('v-trascina');
  });
  nodo.addEventListener('dragend', () => document.body.classList.remove('v-trascina'));
  nodo.addEventListener('dblclick', () => aggiungi(dati));
  nodo.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); aggiungi(dati); } });
  return nodo;
}

function disegnaSinistra() {
  // tag di tutto l'archivio, per campo; il numero dice in quanti oggetti ricorre
  const tutti = new Map();
  for (const r of records) for (const [k, v] of r.tag) { const x = tutti.get(k) ?? { ...v, chiave: k, n: 0 }; x.n++; tutti.set(k, x); }
  st.filtro.tag = st.filtro.tag.filter((k) => tutti.has(k));
  const perCampo = new Map();
  for (const x of [...tutti.values()].sort((a, b) => b.n - a.n || a.voce.localeCompare(b.voce, 'it'))) {
    if (!perCampo.has(x.campo)) perCampo.set(x.campo, []);
    perCampo.get(x.campo).push(x);
  }
  const ordine = Object.keys(campi);
  boxTag.replaceChildren(...(tutti.size ? [...perCampo.keys()].sort((a, b) => (ordine.indexOf(a) + 1 || 99) - (ordine.indexOf(b) + 1 || 99)).map((c) => el('div', { class: 'v-campo-tag' },
    el('p', { class: 't-didascalia' }, campi[c]?.etichetta ?? c),
    el('div', { class: 'v-pillole' }, perCampo.get(c).map((x) => el('button', {
      type: 'button', class: `pillola${x.n > 1 ? ' ricorrente' : ''}`, 'aria-pressed': String(st.filtro.tag.includes(x.chiave)),
      title: x.n > 1 ? tv('ricorre_in').replace('{n}', x.n) : tv('un_oggetto'),
      onclick: () => { const i = st.filtro.tag.indexOf(x.chiave); i < 0 ? st.filtro.tag.push(x.chiave) : st.filtro.tag.splice(i, 1); salva(); disegnaSinistra(); },
    }, x.voce, el('span', { class: 'v-n' }, String(x.n))))))) : [aiuto(tv('nessun_tag'))]));
  azzeraTag.hidden = !st.filtro.tag.length;

  const scelti = filtra(st.filtro);
  boxViste.replaceChildren(
    trascina(el('div', { class: 'v-vista', tabindex: 0, title: tv('trascina') }, el('p', { class: 't-didascalia t-evidenza' }, tv('indice'))), { tipo: 'diagramma', variante: 'indice' }),
    trascina(el('div', { class: 'v-vista', tabindex: 0, title: tv('trascina') }, el('p', { class: 't-didascalia t-evidenza' }, tv('testo'))), { tipo: 'testo' }));

  // immagini trattate degli oggetti trovati (le fotografie non ci sono)
  const usate = new Set(st.elementi.filter((e) => e.tipo === 'immagine').map((e) => `${e.uid}/${e.img}`));
  const voci = scelti.flatMap((r) => immaginiTrattate(r.o).map((i) => ({ o: r.o, i })));
  contaImmagini.textContent = String(voci.length);
  boxImmagini.replaceChildren(...(voci.length ? voci.map(({ o, i }) => trascina(el('button', {
    type: 'button', class: `v-miniatura${usate.has(`${o.uid}/${i.id}`) ? ' usata' : ''}`, title: `${o.titolo} · ${tv('trascina')}`,
  }, el('span', { class: 'v-miniatura-figura' }, el('img', { src: urlWeb(o, i, 'mezzitoni'), alt: o.titolo, loading: 'lazy', draggable: 'false' })),
  el('span', { class: 't-dato' }, o.immagini.length > 1 ? `${o.codice} · ${i.id}` : o.codice)), { tipo: 'immagine', uid: o.uid, img: i.id }))
    : [aiuto(registrati.length ? tv('nessun_risultato') : tv('archivio_vuoto'))]));
  if (modo === 'costellazione') disegnaCostellazione();
}

// ================================================================ aggiungere, spostare, togliere

/** Altezza in mm di un elemento già disegnato (dal suo riquadro sullo schermo, qualunque sia lo zoom). */
function altezzaMm(id) {
  const n = fogli.querySelector(`.tv-el[data-id="${id}"]`), pg = n?.closest('.tv-pagina');
  const hp = pg?.getBoundingClientRect().height;
  if (!n || !hp) return 30; // pagina non visibile (per esempio dalla costellazione): una stima
  return (n.getBoundingClientRect().height / hp) * A4.h;
}
const inizioPagina = (p) => (latoDi(p) === 'fronte' ? 44 : 22);
/** Dove finisce lo spazio libero di una pagina: sopra le didascalie raccolte, se ci sono. */
function fondoUtile(p) {
  const pg = fogli.querySelector(`.tv-pagina[data-pagina="${p}"]`), leg = pg?.querySelector('.tv-legenda');
  if (!pg || !leg || !pg.getBoundingClientRect().height) return A4.h - M.basso - (leg ? 40 : 8);
  return ((leg.getBoundingClientRect().top - pg.getBoundingClientRect().top) / pg.getBoundingClientRect().height) * A4.h - 4;
}
/** Altezza prevista (mm) di un elemento nuovo, per sapere se ci sta. */
function altezzaPrevista(e) {
  const w = largCol(e.span);
  if (e.tipo === 'immagine') { const { img } = voceDi(e); return w * ((img?.altezza ?? 1) / (img?.larghezza ?? 1)) + 10; }
  if (e.tipo === 'diagramma') return 50;
  return 20;
}

function aggiungi(d, dove = null) {
  const e = { id: `e${st.prossimo++}`, tipo: d.tipo, span: 2 };
  if (d.tipo === 'immagine') Object.assign(e, { uid: d.uid, img: d.img, q: 'mezzitoni', inverti: false, regola: null, info: { codice: true, titolo: false } });
  if (d.tipo === 'diagramma') Object.assign(e, { variante: 'indice', span: 3, filtro: structuredClone(st.filtro) });
  if (d.tipo === 'testo') Object.assign(e, { testo: tv('testo_iniziale') });
  if (dove) {
    const lato = latoDi(dove.pagina);
    e.pagina = dove.pagina;
    e.col = clamp(Math.floor((dove.x - margineSx(lato) + GAP / 2) / MODULO), 0, COLONNE - e.span);
    e.y = clamp(Math.round(dove.y / 2) * 2, 0, A4.h - 10);
  } else {
    // in fondo alla pagina attiva; se non c'è posto, sulla pagina dopo (aggiungendo un foglio se serve)
    let p = paginaAttiva;
    for (;;) {
      const sulla = st.elementi.filter((x) => x.pagina === p);
      const y = sulla.length ? Math.max(...sulla.map((x) => x.y + altezzaMm(x.id))) + 6 : inizioPagina(p);
      if (y + altezzaPrevista(e) < fondoUtile(p) || !sulla.length) { e.pagina = p; e.y = Math.round(y / 2) * 2; e.col = 0; break; }
      p++;
      if (p >= st.pagine) st.pagine++;
    }
  }
  paginaAttiva = e.pagina;
  st.elementi.push(e);
  salva();
  seleziona(e.id);
  disegnaSinistra();
}

function rimuovi(e) {
  st.elementi = st.elementi.filter((x) => x !== e);
  if (scelto === e.id) scelto = null;
  salva(); disegnaTavola(); disegnaDestra(); disegnaSinistra();
}

function seleziona(id) {
  scelto = id;
  const e = elemento(id);
  if (e) paginaAttiva = e.pagina;
  disegnaTavola(); disegnaDestra();
}

function aggiungiPagina() {
  st.pagine++; salva(); disegnaTavola(); if (!scelto) disegnaDestra();
  fogli.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
async function togliPagina(p) {
  const dentro = st.elementi.filter((e) => e.pagina === p);
  if (dentro.length && !await conferma({ titolo: tv('togli_pagina_titolo').replace('{n}', pad(p + 1)), testo: tv('togli_pagina_testo'), si: tv('togli_pagina') })) return;
  st.elementi = st.elementi.filter((e) => e.pagina !== p);
  for (const e of st.elementi) if (e.pagina > p) e.pagina--;
  st.pagine = Math.max(1, st.pagine - 1);
  paginaAttiva = Math.min(paginaAttiva, st.pagine - 1);
  if (scelto && !elemento(scelto)) scelto = null;
  salva(); disegnaTavola(); disegnaDestra(); disegnaSinistra();
}

async function nuova() {
  if (st.elementi.length && !await conferma({ titolo: tv('nuova_titolo'), testo: tv('nuova_testo'), si: tv('nuova') })) return;
  const filtro = st.filtro;
  st = { ...nuovaTavola(), filtro };
  scelto = null; paginaAttiva = 0;
  salva(); disegnaTavola(); disegnaDestra(); disegnaSinistra();
}

/** Punto del puntatore in mm dentro una pagina. */
function puntoMm(pg, ev) {
  const r = pg.getBoundingClientRect();
  return { x: ((ev.clientX - r.left) / r.width) * A4.w, y: ((ev.clientY - r.top) / r.height) * A4.h };
}

/** Spostamento con il puntatore: a scatti di una colonna in orizzontale e di 2 mm in verticale, anche da una pagina all'altra. */
function spostabile(nodo, e) {
  nodo.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault(); ev.stopPropagation();
    const pg0 = nodo.closest('.tv-pagina'), p0 = puntoMm(pg0, ev);
    const off = { x: p0.x - xCol(latoDi(e.pagina), e.col), y: p0.y - e.y };
    const x0 = ev.clientX, y0 = ev.clientY;
    let mosso = false, dest = { pagina: e.pagina, col: e.col, y: e.y };
    // ascolto sulla finestra: il nodo può cambiare pagina (e quindi genitore) durante il trascinamento
    const muovi = (mv) => {
      if (!mosso && Math.hypot(mv.clientX - x0, mv.clientY - y0) < 4) return;
      if (!mosso) { mosso = true; nodo.classList.add('trascinato'); }
      const sotto = document.elementsFromPoint(mv.clientX, mv.clientY).find((x) => !nodo.contains(x))?.closest('.tv-pagina');
      if (!sotto) return;
      const p = Number(sotto.dataset.pagina), lato = latoDi(p), m = puntoMm(sotto, mv);
      const col = clamp(Math.round((m.x - off.x - margineSx(lato)) / MODULO), 0, COLONNE - e.span);
      const y = clamp(Math.round((m.y - off.y) / 2) * 2, 0, A4.h - 4);
      dest = { pagina: p, col, y };
      if (sotto !== nodo.parentElement) sotto.append(nodo);
      nodo.style.left = mm(xCol(lato, col)); nodo.style.top = mm(y);
    };
    const fine = () => {
      window.removeEventListener('pointermove', muovi); window.removeEventListener('pointerup', fine); window.removeEventListener('pointercancel', fine);
      if (mosso) { Object.assign(e, dest); paginaAttiva = e.pagina; scelto = e.id; salva(); disegnaTavola(); disegnaDestra(); }
      else seleziona(e.id);
    };
    window.addEventListener('pointermove', muovi); window.addEventListener('pointerup', fine); window.addEventListener('pointercancel', fine);
  });
}

// ================================================================ i fogli

/** Numeri di rimando delle immagini, in ordine di lettura: pagina, poi dall'alto, poi da sinistra. */
function numerazione() {
  const imm = st.elementi.filter((e) => e.tipo === 'immagine').sort((a, b) => a.pagina - b.pagina || a.y - b.y || a.col - b.col);
  return new Map(imm.map((e, i) => [e.id, i + 1]));
}
const voceDi = (e) => { const o = perUid.get(e.uid); return { o, img: o?.immagini?.find((i) => i.id === e.img) }; };
const didascaliaDi = (e) => (voceDi(e).o ? didascaliaApa(voceDi(e).o) : '');
const testoDidascalia = (s) => el('span', { class: 'tv-did' }, partiDidascalia(s).map((p) => (p.corsivo ? el('em', {}, p.testo) : p.testo)));
const dataBreve = (iso) => new Date(iso).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });

const pronti = new Map(); // elaborazioni già calcolate: chiave → url, per non far lampeggiare l'immagine
function regolaCompleta(e) {
  return { uid: e.uid, img: e.img, motore: e.regola.motore, parametri: e.regola.parametri, canale: e.regola.canale, pre: e.regola.pre, inverti: e.inverti };
}
function figuraImmagine(e, o, img) {
  const fig = el('div', { class: 'tv-figura' });
  if (img.larghezza && img.altezza) fig.style.aspectRatio = `${img.larghezza} / ${img.altezza}`;
  const im = el('img', { alt: '', draggable: 'false', class: !e.regola && e.inverti ? 'tv-inverti' : null });
  im.addEventListener('load', () => { if (!img.larghezza) fig.style.aspectRatio = `${im.naturalWidth} / ${im.naturalHeight}`; });
  if (e.regola) {
    const r = regolaCompleta(e), k = JSON.stringify(r);
    if (pronti.has(k)) im.src = pronti.get(k);
    else {
      fig.classList.add('in-calcolo');
      elabora(r, COLORI).then((u) => { pronti.set(k, u); im.src = u; fig.classList.remove('in-calcolo'); })
        .catch((err) => { fig.classList.remove('in-calcolo'); fig.replaceChildren(el('p', { class: 'tv-errore' }, `⚠ ${err.message}`)); });
    }
  } else im.src = urlWeb(o, img, e.q);
  fig.append(im);
  return fig;
}

function nodoElemento(e, numeri) {
  const lato = latoDi(e.pagina);
  const nodo = el('div', { class: `tv-el tv-el-${e.tipo}${e.id === scelto ? ' scelto' : ''}`, dataset: { id: e.id }, tabindex: 0 });
  nodo.style.left = mm(xCol(lato, e.col)); nodo.style.top = mm(e.y); nodo.style.width = mm(largCol(e.span));
  if (e.tipo === 'immagine') {
    const { o, img } = voceDi(e);
    if (!o || !img) nodo.append(el('p', { class: 'tv-errore tv-vuoto' }, tv('oggetto_mancante')));
    else {
      const n = numeri.get(e.id);
      if (e.info.codice) nodo.append(el('p', { class: 'tv-codice' }, o.immagini.length > 1 ? `${o.codice} · ${img.id}` : o.codice));
      nodo.append(figuraImmagine(e, o, img));
      nodo.append(el('p', { class: 'tv-sotto' },
        el('span', { class: 'tv-numero' }, `[${pad(n)}]`),
        e.info.titolo ? el('span', { class: 'tv-nome' }, o.titolo) : null));
    }
  } else if (e.tipo === 'diagramma') {
    const recs = filtra(e.filtro);
    const ind = indiceTag(recs, campi);
    nodo.append(el('p', { class: 'tv-codice' }, tv('indice_etichetta').replace('{oggetti}', pad(recs.length))));
    nodo.append(ind ?? el('p', { class: 'tv-errore tv-vuoto' }, tv('nessun_tag')));
  } else if (e.tipo === 'testo') {
    nodo.append(el('p', { class: `tv-testo tv-testo-mono${e.testo.trim() ? '' : ' tv-vuoto'}` }, e.testo.trim() ? e.testo : tv('testo_vuoto')));
  }
  spostabile(nodo, e);
  return nodo;
}

function paginaNodo(p, numeri) {
  const lato = latoDi(p);
  const sx = margineSx(lato);
  const pg = el('div', { class: `tv-pagina tv-${lato}`, dataset: { pagina: p } });
  const pos = (n, { x = sx, y, w = LARGH }) => { n.style.left = mm(x); n.style.top = mm(y); n.style.width = mm(w); return n; };

  // guide delle colonne: solo a schermo
  if (st.colonne) pg.append(el('div', { class: 'tv-guide', 'aria-hidden': 'true' }, Array.from({ length: COLONNE }, (_, c) => {
    const g = el('i'); g.style.left = mm(xCol(lato, c)); g.style.width = mm(COL); return g;
  })));
  // segni di registro agli incroci della griglia (si stampano, se accesi)
  if (st.segni) {
    const segni = el('div', { class: 'tv-segni', 'aria-hidden': 'true' });
    const xs = [...Array.from({ length: COLONNE }, (_, c) => xCol(lato, c)), sx + LARGH];
    for (let y = M.alto; y <= A4.h - M.basso + 0.01; y += MODULO) {
      for (const x of xs) { const s = el('i'); s.style.left = mm(x); s.style.top = mm(y); segni.append(s); }
    }
    pg.append(segni);
  }
  // fori (ISO 838): due, a 80 mm, sempre dalla parte della rilegatura
  pg.append(el('div', { class: `tv-fori tv-fori-${lato}`, 'aria-hidden': 'true' }, el('i'), el('i')));

  // testata: sul fronte marchio, data, archivista e il titolo; sul retro solo la riga di servizio
  const meta = pos(el('p', { class: 'tv-meta tv-meta-testa' },
    el('span', {}, `${t('app.marchio_1')} ${t('app.marchio_2')}`),
    el('span', {}, `${tv('pagina')} ${pad(p + 1)}`),
    el('span', {}, [dataBreve(st.creata_il), imp.sigla].filter(Boolean).join(' · '))), { y: 8 });
  pg.append(meta);
  if (lato === 'fronte') {
    const tit = pos(el('h2', { class: `tv-titolo${st.titolo.trim() ? '' : ' tv-vuoto'}` }, st.titolo.trim() || tv('titolo_segnaposto')), { y: 14, w: largCol(5) });
    tit.addEventListener('click', (ev) => { ev.stopPropagation(); seleziona(null); destra.querySelector('.v-titolo-tavola')?.focus(); });
    pg.append(tit);
  } else if (st.titolo.trim()) {
    pg.append(pos(el('p', { class: 'tv-meta tv-titolo-retro' }, st.titolo.trim()), { y: 12 }));
  }

  // elementi (l'ordine della lista è l'ordine di sovrapposizione)
  for (const e of st.elementi) if (e.pagina === p) pg.append(nodoElemento(e, numeri));

  // didascalie in fondo alla pagina, richiamate dal numero accanto all'immagine
  const voci = st.elementi.filter((e) => e.pagina === p).filter((e) => e.tipo === 'immagine' && voceDi(e).o).sort((a, b) => numeri.get(a.id) - numeri.get(b.id));
  if (voci.length) {
    const ol = el('ol', { class: 'tv-legenda' }, voci.map((e) => el('li', {}, el('span', { class: 'tv-numero' }, `[${pad(numeri.get(e.id))}]`), testoDidascalia(didascaliaDi(e)))));
    ol.style.left = mm(sx); ol.style.width = mm(LARGH); ol.style.bottom = mm(M.basso + 2);
    pg.append(ol);
  }
  // piede: il numero del foglio sta sul lato esterno
  const piede = pos(el('p', { class: `tv-meta tv-piede tv-piede-${lato}` },
    el('span', {}, `${tv('visualizzazione_breve')}${st.titolo.trim() ? ` · ${st.titolo.trim()}` : ''}`),
    el('span', {}, pad(p + 1))), { y: A4.h - 8 });
  pg.append(piede);

  // rilascio dei materiali dalla colonna di sinistra; clic sul vuoto = nessuna scelta
  pg.addEventListener('dragover', (ev) => {
    if (!ev.dataTransfer.types.includes(TIPO_DND)) return;
    ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; pg.classList.add('sopra');
  });
  pg.addEventListener('dragleave', (ev) => { if (!pg.contains(ev.relatedTarget)) pg.classList.remove('sopra'); });
  pg.addEventListener('drop', (ev) => {
    ev.preventDefault(); pg.classList.remove('sopra'); document.body.classList.remove('v-trascina');
    try { const m = puntoMm(pg, ev); aggiungi(JSON.parse(ev.dataTransfer.getData(TIPO_DND)), { pagina: p, x: m.x, y: m.y }); } catch { /* trascinamento estraneo */ }
  });
  pg.addEventListener('pointerdown', (ev) => { if (ev.target.closest('.tv-el')) return; paginaAttiva = p; if (scelto) seleziona(null); });
  return pg;
}

function disegnaTavola() {
  const numeri = numerazione();
  // fronte e retro affiancati; le pagine si aggiungono una alla volta
  fogli.replaceChildren(
    ...Array.from({ length: Math.ceil(st.pagine / 2) }, (_, f) => el('div', { class: 'v-coppia' },
      [2 * f, 2 * f + 1].filter((p) => p < st.pagine).map((p) => el('div', { class: 'v-facciata' },
        el('div', { class: 'v-foglio-testa' },
          el('span', { class: 'v-etichetta-pagina' }, `${pad(p + 1)} · ${tv(latoDi(p))}`),
          st.pagine > 1 ? el('button', { type: 'button', class: 'v-togli-foglio', title: tv('togli_pagina'), onclick: () => togliPagina(p) }, '×') : null),
        paginaNodo(p, numeri))))),
    el('button', { type: 'button', class: 'v-aggiungi-foglio', onclick: aggiungiPagina }, `+ ${tv('aggiungi_pagina')}`));
  stato.textContent = tv('stato').replace('{pagine}', st.pagine).replace('{elementi}', st.elementi.length);
}

// ================================================================ colonna di destra

function disegnaDestra() {
  if (modo === 'costellazione') { destra.replaceChildren(...pannelloCostellazione()); return; }
  const e = elemento(scelto);
  const corpo = !e ? pannelloTavola() : e.tipo === 'immagine' ? pannelloImmagine(e) : e.tipo === 'diagramma' ? pannelloDiagramma(e) : pannelloTesto(e);
  destra.replaceChildren(...corpo.filter(Boolean));
}

function pannelloTavola() {
  const titolo = el('textarea', { class: 'v-titolo-tavola', rows: 2, placeholder: tv('titolo_segnaposto'), 'aria-label': tv('titolo_tavola') });
  titolo.value = st.titolo;
  titolo.addEventListener('input', () => cambiaPoi(() => { st.titolo = titolo.value; }, 200));
  return [
    el('header', { class: 'v-pannello-testa' }, el('h2', { class: 't-sottotitolo' }, tv('tavola_titolo'))),
    gruppo(tv('titolo_tavola'), titolo),
    gruppo(tv('griglia'),
      interruttore(tv('mostra_colonne'), st.colonne, (v) => cambia(() => { st.colonne = v; })),
      interruttore(tv('segni'), st.segni, (v) => cambia(() => { st.segni = v; }))),
    gruppo(tv('pagine'), el('button', { type: 'button', onclick: () => { aggiungiPagina(); disegnaDestra(); } }, `+ ${tv('aggiungi_pagina')}`)),
  ];
}

/** I comandi comuni: larghezza in colonne, pagina, sovrapposizione, rimuovi. */
function comandiPosizione(e, { conLarghezza = true } = {}) {
  const misura = el('span', { class: 't-dato secondario' }, `${Math.round(largCol(e.span))} mm`);
  const larghezza = conLarghezza ? gruppo(tv('larghezza'),
    segmenti(Array.from({ length: COLONNE }, (_, i) => [i + 1, String(i + 1), `${i + 1} ${i ? tv('colonne') : tv('colonna')}`]), e.span, (v) => {
      misura.textContent = `${Math.round(largCol(v))} mm`;
      cambia(() => { e.span = v; e.col = Math.min(e.col, COLONNE - v); });
    }, 'v-colonne'), misura) : null;
  const pagine = el('select', { 'aria-label': tv('pagina') }, Array.from({ length: st.pagine }, (_, p) =>
    el('option', { value: p, selected: p === e.pagina }, `${tv('pagina')} ${pad(p + 1)} · ${tv(latoDi(p))}`)));
  pagine.addEventListener('change', () => cambia(() => { e.pagina = Number(pagine.value); paginaAttiva = e.pagina; }));
  return [larghezza, gruppo(tv('posizione'), pagine,
    el('div', { class: 'v-pulsanti' }, el('button', { type: 'button', class: 'v-rimuovi', onclick: () => rimuovi(e) }, `× ${tv('rimuovi')}`)))];
}

function pannelloImmagine(e) {
  const { o, img } = voceDi(e);
  if (!o || !img) return [aiuto(tv('oggetto_mancante')), ...comandiPosizione(e, { conLarghezza: false })];
  // elaborazione: le tre tassonomie dell'archivio; "Regola" ricalcola dal master con gli stessi motori
  const regola = el('div', { class: 'v-regola' });
  const disegnaRegola = () => {
    if (!e.regola) {
      regola.replaceChildren(el('button', { type: 'button', onclick: async () => {
        const ric = await ricettaDi(e.uid, e.img).catch(() => null);
        const q = ric?.quadranti?.[e.q], def = motori.quadranti[e.q];
        const motore = q && def.motori.includes(q.motore) ? q.motore : def.predefinito;
        e.regola = {
          motore, parametri: normalizzaParametri(motori, motore, q?.motore === motore ? q.parametri : {}),
          canale: ric?.globali?.canale ?? motori.globali.canale.iniziale, pre: Number(ric?.globali?.pre_sfocatura ?? motori.globali.pre_sfocatura?.iniziale ?? 0),
        };
        if (q?.inverti && !e.inverti) e.inverti = true;
        salva(); disegnaTavola(); disegnaRegola();
      } }, tv('regola')));
      return;
    }
    const r = e.regola, defQ = motori.quadranti[e.q];
    const scelta = el('select', { 'aria-label': tv('motore') }, defQ.motori.map((m) => el('option', { value: m, selected: m === r.motore }, motori.motori[m].nome)));
    scelta.addEventListener('change', () => { r.motore = scelta.value; r.parametri = normalizzaParametri(motori, r.motore, {}); salva(); disegnaTavola(); disegnaRegola(); });
    const glob = motori.globali;
    regola.replaceChildren(
      el('div', { class: 'v-riga' }, el('span', { class: 't-didascalia' }, tv('motore')), scelta),
      ...motori.motori[r.motore].parametri.map((p) => cursore(p, r.parametri[p.k], (v) => cambiaPoi(() => { r.parametri[p.k] = v; }))),
      el('div', { class: 'v-riga' }, el('span', { class: 't-didascalia' }, glob.canale.nome),
        segmenti(glob.canale.opzioni.map((x) => [x.valore, x.valore.toUpperCase(), x.nome]), r.canale, (v) => cambia(() => { r.canale = v; }), 'v-canali')),
      glob.pre_sfocatura ? el('div', { class: 'v-riga', title: glob.pre_sfocatura.aiuto }, el('span', { class: 't-didascalia' }, glob.pre_sfocatura.nome),
        segmenti(glob.pre_sfocatura.opzioni.map((x) => [x.valore, x.nome]), r.pre, (v) => cambia(() => { r.pre = v; }), 'v-canali')) : null,
      el('button', { type: 'button', onclick: () => { e.regola = null; salva(); disegnaTavola(); disegnaRegola(); } }, tv('torna_archivio')));
  };
  disegnaRegola();
  const quadranti = el('div', { class: 'm-pillole' });
  const disegnaQuadranti = () => quadranti.replaceChildren(...QUADRANTI.map((q) => pillola(motori.quadranti[q]?.nome ?? q, q === e.q, () => {
    e.q = q; e.regola = null; salva(); disegnaTavola(); disegnaQuadranti(); disegnaRegola();
  }, { arancio: true })));
  disegnaQuadranti();

  const info = (k, testo) => pillola(testo, e.info[k], (v) => cambia(() => { e.info[k] = v; }));

  return [
    el('header', { class: 'v-pannello-testa' }, el('p', { class: 't-dato secondario' }, o.immagini.length > 1 ? `${o.codice} · ${img.id}` : o.codice), el('h2', { class: 't-sottotitolo' }, o.titolo)),
    comandiPosizione(e)[0],
    gruppo(tv('elaborazione'), quadranti,
      interruttore(tv('inverti'), e.inverti, (v) => cambia(() => { e.inverti = v; })), regola),
    gruppo(tv('informazioni'), el('div', { class: 'm-pillole' }, info('codice', tv('info_codice')), info('titolo', tv('info_titolo')))),
    comandiPosizione(e)[1],
  ];
}

function pannelloDiagramma(e) {
  return [
    el('header', { class: 'v-pannello-testa' }, el('h2', { class: 't-sottotitolo' }, tv('indice'))),
    ...comandiPosizione(e),
  ];
}

function pannelloTesto(e) {
  const area = el('textarea', { rows: 6, 'aria-label': tv('testo') });
  area.value = e.testo;
  area.addEventListener('input', () => cambiaPoi(() => { e.testo = area.value; }, 200));
  return [
    el('header', { class: 'v-pannello-testa' }, el('h2', { class: 't-sottotitolo' }, tv('testo'))),
    gruppo(tv('testo'), area),
    ...comandiPosizione(e),
  ];
}

// ================================================================ stampa / PDF

async function stampa() {
  const prima = scelto;
  scelto = null; disegnaTavola();
  const copia = el('div', { class: 'tv-stampa' }, [...fogli.querySelectorAll('.tv-pagina')].map((p) => p.cloneNode(true)));
  copia.querySelectorAll('.tv-guide, .tv-vuoto').forEach((x) => x.remove());
  document.body.append(copia);
  document.body.classList.add('stampa-tavola');
  await Promise.all([...copia.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  const titoloPrima = document.title;
  document.title = `${st.titolo.trim() || tv('tavola')} · ${dataBreve(st.creata_il).replaceAll('/', '-')}`;
  const fine = () => {
    document.body.classList.remove('stampa-tavola'); copia.remove(); document.title = titoloPrima;
    scelto = prima; disegnaTavola();
  };
  window.addEventListener('afterprint', fine, { once: true });
  window.print();
}

// ================================================================ costellazione (solo a schermo)

let cost = null, sceltaCs = null, avvisoCs = '';
const QUADRANTE_CS = () => (QUADRANTI.includes(st.cs_quadrante) ? st.cs_quadrante : 'mezzitoni');
function urlImmagineQ(o, q) {
  const tr = immaginiTrattate(o);
  const i = tr.find((x) => x.id === o.copertina?.immagine) ?? tr[0];
  return i ? urlWeb(o, i, q) : null;
}
function disegnaCostellazione() {
  cost?.ferma();
  sceltaCs = null;
  const scelti = filtra(st.filtro);
  cost = creaCostellazione({ records: scelti, urlImmagine: urlImmagineQ, quadrante: QUADRANTE_CS(), colore: token('--stato') || '#FF5A00',
    onScegli: (x) => { sceltaCs = x; disegnaDestra(); } });
  const titolo = el('input', { type: 'text', class: 'cs-titolo', value: st.titolo, placeholder: tv('senza_titolo'), 'aria-label': tv('titolo_tavola') });
  titolo.addEventListener('input', () => { st.titolo = titolo.value; salva(); });
  const nomi = st.filtro.tag.map((k) => k.split(SEP)[1]).filter(Boolean);
  const criterio = [tv('criterio_tag') + (nomi.length ? `: ${nomi.join(', ')}` : ''),
    st.filtro.cerca?.trim() ? `«${st.filtro.cerca.trim()}» ${tv('cerca_in')} ${tv(`in_${st.filtro.campo ?? 'tutto'}`).toLowerCase()}` : null].filter(Boolean).join(' · ');
  const riga = (k, v) => [el('dt', { class: 't-etichetta' }, k), el('dd', {}, v)];
  costBox.replaceChildren(el('div', { class: 'cs-cornice' },
    el('header', { class: 'cs-testa' },
      el('div', { class: 'cs-nome' }, el('p', { class: 't-etichetta' }, tv('costellazione')), titolo),
      el('dl', { class: 'cs-meta' },
        riga(tv('criterio'), criterio),
        riga(tv('record'), tv('record_gruppi').replace('{record}', cost.record).replace('{gruppi}', cost.tag)),
        riga(tv('trattamento'), el('span', { class: 'cs-trattamenti' }, QUADRANTI.map((q) => el('button', { type: 'button', class: 'cs-trattamento', 'aria-pressed': String(q === QUADRANTE_CS()),
          onclick: () => { st.cs_quadrante = q; salva(); disegnaCostellazione(); disegnaDestra(); } }, motori.quadranti[q]?.nome ?? q)))),
        riga(tv('data'), new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })))),
    cost.vuota ? el('p', { class: 'cs-vuota' }, tv('costellazione_nessuna')) : cost.nodo));
}
function pannelloCostellazione() {
  const testa = (sopra, titolo) => el('header', { class: 'v-pannello-testa' }, sopra ? el('p', { class: 't-dato secondario' }, sopra) : null, el('h2', { class: 't-sottotitolo' }, titolo));
  if (!sceltaCs) return [testa(null, tv('costellazione')), aiuto(tv('costellazione_aiuto'))];
  if (sceltaCs.tipo === 'tag') {
    return [testa(tv('criterio_tag'), sceltaCs.voce),
      gruppo(tv('record_legati').replace('{n}', sceltaCs.records.length), el('ul', { class: 'cs-elenco' }, sceltaCs.records.map((o) => el('li', {}, el('span', { class: 't-dato' }, o.codice), ' ', o.titolo))))];
  }
  const o = sceltaCs.o, url = urlImmagineQ(o, QUADRANTE_CS());
  const tr = immaginiTrattate(o), i = tr.find((x) => x.id === o.copertina?.immagine) ?? tr[0];
  const voci = [...tagDi(o).values()].map((x) => x.voce);
  const esito = el('p', { class: 't-didascalia', role: 'status' }, avvisoCs);
  avvisoCs = '';
  return [testa(o.codice, o.titolo),
    url ? el('div', { class: 'cs-anteprima' }, el('img', { src: url, alt: o.titolo, class: 'carta' })) : null,
    el('p', { class: 't-didascalia' }, el('span', { class: 'tv-did' }, partiDidascalia(didascaliaApa(o)).map((p) => (p.corsivo ? el('em', {}, p.testo) : p.testo)))),
    voci.length ? gruppo(tv('tag'), el('div', { class: 'v-pillole' }, voci.map((v) => el('span', { class: 'chip t-didascalia cs-chip' }, v)))) : null,
    i ? el('div', { class: 'v-pulsanti' }, el('button', { type: 'button', onclick: () => {
      // si aggiunge alla tavola senza ridisegnare (e quindi rimescolare) la costellazione
      modo = 'tavola'; aggiungi({ tipo: 'immagine', uid: o.uid, img: i.id }); modo = 'costellazione';
      avvisoCs = tv('aggiunta_tavola'); disegnaDestra();
    } }, tv('aggiungi_tavola'))) : null, esito];
}

/** Tavola o costellazione: cambia che cosa si vede al centro e a destra (la colonna di sinistra resta). */
function applicaModo() {
  editor.classList.toggle('modo-costellazione', modo === 'costellazione');
  azioniTavola.hidden = modo !== 'tavola';
  if (modo === 'tavola') { cost?.ferma(); cost = null; costBox.replaceChildren(); }
  disegnaSinistra();
  if (modo === 'tavola') { disegnaTavola(); adatta(); }
  disegnaDestra();
}

// ================================================================ avvio, misure, tastiera

/** Fronte e retro affiancati riempiono la colonna centrale; l'editor riempie l'altezza della finestra. */
function adatta() {
  const top = editor.getBoundingClientRect().top + window.scrollY;
  editor.style.height = `${Math.max(620, window.innerHeight - Math.min(top, 260) - 16)}px`;
  const k = (centro.clientWidth - 56) / ((A4.w * 2 + 6) * PX_MM);
  const z = clamp(k, 0.3, 1.4);
  fogli.style.zoom = String(z);
  fogli.style.setProperty('--zoom', String(z)); // le etichette dei fogli restano leggibili a ogni zoom
}
new ResizeObserver(adatta).observe(centro);
window.addEventListener('resize', adatta);

document.addEventListener('keydown', (ev) => {
  if (modo !== 'tavola' || !scelto || ev.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const e = elemento(scelto);
  if (!e) return;
  if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); rimuovi(e); }
  else if (ev.key === 'Escape') seleziona(null);
  else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') { ev.preventDefault(); cambia(() => { e.col = clamp(e.col + (ev.key === 'ArrowLeft' ? -1 : 1), 0, COLONNE - e.span); }); }
  else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); cambia(() => { e.y = clamp(e.y + (ev.key === 'ArrowUp' ? -1 : 1) * (ev.shiftKey ? 10 : 2), 0, A4.h - 4); }); }
});

applicaModo();
