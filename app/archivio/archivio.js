// Archivio (tappa 3, cap. 7 §1): cerca, filtra per tipo e per voci, livello oggetti/immagini,
// cambio di tassonomia, disposizioni. Si vedono solo gli oggetti registrati (quelli a metà si riprendono
// da Registra). La vista corrente sta anche nell'indirizzo (#…), così un ricaricamento o un link la riaprono identica.
// Lo stesso file gira nel sito statico in sola lettura (tappa 7): lì fonte.js legge archivio.json.

import { intestazione, t, $, el } from '/comune.js';
import { SITO, caricaDati, urlTassonomia } from './fonte.js';
import { applicaVista, faccette, VISTA_VUOTA } from '/shared/viste/viste.js';
import { QUADRANTI, quadranteValido } from '/shared/tassonomie/ricette.js';

await intestazione();
const pagina = $('#pagina');
const dati = await caricaDati();
const { campi, motori } = dati;
// nell'archivio solo ciò che è registrato
const indice = dati.indice.filter((o) => o.stato !== 'in-registrazione');
const nomeQuadrante = (q) => motori.quadranti?.[q]?.nome ?? motori[q]?.nome ?? q;

// ---------------------------------------------------------------- vista ⇄ controlli

const OVUNQUE = ['nativi.*', 'aggiunti.*'];
const ORDINI = { codice: 'codice', titolo: 'titolo', data: 'nativi.datazione.da', modificato: 'modificato_il' };
const uiVuota = () => ({ cerca: '', tipo: '', scelte: [], altre: [] });

function filtroDaUi(u) {
  const c = [];
  const q = u.cerca.trim();
  if (q) c.push({ qualsiasi: OVUNQUE.map((campo) => ({ campo, contiene: q })) });
  if (u.tipo) c.push({ campo: 'tipo', uguale: u.tipo });
  for (const s of u.scelte) c.push({ campo: s.campo, uguale: s.valore });
  c.push(...u.altre);
  return { tutti: c };
}

/** Riconosce le condizioni prodotte da questa pagina; le altre restano come "altre condizioni". */
function uiDaFiltro(f) {
  const u = uiVuota();
  for (const c of f?.tutti ?? (f ? [f] : [])) {
    const qs = c.qualsiasi;
    if (!u.cerca && qs?.length === 2 && qs.every((x) => 'contiene' in x) && qs[0].contiene === qs[1].contiene
      && qs[0].campo === 'nativi.*' && qs[1].campo === 'aggiunti.*') u.cerca = qs[0].contiene;
    else if (!u.cerca && 'contiene' in c && (c.campo === 'nativi.*' || c.campo === 'aggiunti.*')) u.cerca = c.contiene;
    else if (!u.tipo && c.campo === 'tipo' && 'uguale' in c) u.tipo = c.uguale;
    else if ('uguale' in c && (c.campo?.startsWith('aggiunti.') || c.campo === 'nativi.soggetti_fonte')) u.scelte.push({ campo: c.campo, valore: c.uguale });
    else u.altre.push(c);
  }
  return u;
}

function leggiIndirizzo() {
  try {
    const v = JSON.parse(decodeURIComponent(location.hash.slice(1)));
    if (v?.formato === 'cm-vista/1') return { ...structuredClone(VISTA_VUOTA), ...v, quadrante: quadranteValido(v.quadrante ?? VISTA_VUOTA.quadrante) };
  } catch { /* indirizzo senza vista */ }
  return structuredClone(VISTA_VUOTA);
}

let vista = leggiIndirizzo();
let ui = uiDaFiltro(vista.filtro);

// ---------------------------------------------------------------- pagina

const risultati = el('section', { class: 'risultati', 'aria-live': 'polite' });
const conteggio = el('p', { class: 't-didascalia', role: 'status' });
const linkPdf = el('a', { class: 'pulsante' }, t('archivio.pdf'));
const faccetteBox = el('div', { class: 'faccette' });
const altreBox = el('div', { class: 'altre' });
const scheda = el('dialog', { class: 'scheda-oggetto' });
document.body.append(scheda);
const controlli = el('aside', { class: 'controlli' });

function aggiorna() {
  vista.filtro = filtroDaUi(ui);
  history.replaceState(null, '', `#${encodeURIComponent(JSON.stringify(vista))}`);
  if (!SITO) linkPdf.href = `/stampa/${location.hash}`;
  disegnaFaccette();
  disegnaRisultati();
}

// --- piccoli costruttori di controlli
const etichetta = (testo, controllo, classe = '') => el('label', { class: `campo ${classe}`.trim() }, el('span', { class: 't-etichetta' }, testo), controllo);
function scelta(opzioni, valore, cambia) {
  const s = el('select', {}, opzioni.map(([v, testo]) => el('option', { value: v, selected: v === valore }, testo)));
  s.addEventListener('change', () => cambia(s.value));
  return s;
}
function pulsanti(opzioni, valore, cambia, attr = {}) {
  const box = el('div', { role: 'group', ...attr, class: `segmenti ${attr.class ?? ''}`.trim() });
  const bottoni = opzioni.map(([v, testo]) => el('button', { type: 'button', 'aria-pressed': String(v === valore), onclick: () => {
    bottoni.forEach((b) => b.setAttribute('aria-pressed', String(b === bottoni[opzioni.findIndex((o) => o[0] === v)])));
    cambia(v);
  } }, testo));
  box.append(...bottoni);
  return box;
}

function disegnaControlli() {
  const cerca = el('input', { type: 'search', value: ui.cerca, placeholder: t('archivio.cerca_segnaposto'), 'aria-label': t('archivio.cerca') });
  let attesa;
  cerca.addEventListener('input', () => { clearTimeout(attesa); attesa = setTimeout(() => { ui.cerca = cerca.value; aggiorna(); }, 150); });
  const ordineAttuale = Object.entries(ORDINI).find(([, c]) => c === vista.ordina?.[0]?.campo)?.[0] ?? 'codice';
  const colonne = el('input', { type: 'range', min: 2, max: 10, step: 1, value: vista.layout.colonne ?? 6, 'aria-label': t('archivio.colonne') });
  colonne.addEventListener('input', () => { vista.layout = { ...vista.layout, colonne: Number(colonne.value) }; aggiorna(); });
  const tagCampi = Object.keys(campi).filter((c) => indice.some((o) => o.aggiunti?.[c] || o.immagini?.some((i) => i.aggiunti?.[c])));

  // impaginazione della bozza grafica: due barre orizzontali, l'indice delle voci, i filtri attivi
  controlli.replaceChildren(
    el('section', { class: 'barra barra-filtri', 'aria-label': t('archivio.filtri') },
      el('div', { class: 'campo cerca' }, el('span', { class: 't-etichetta' }, t('archivio.cerca')), cerca),
      etichetta(t('archivio.tipo'), scelta([['', t('archivio.tutti')], ['ObjA', t('archivio.tipo_ObjA')], ['ObjF', t('archivio.tipo_ObjF')]], ui.tipo, (v) => { ui.tipo = v; aggiorna(); }))),
    el('section', { class: 'barra barra-vista', 'aria-label': t('archivio.come') },
      etichetta(t('archivio.livello'), pulsanti([['oggetti', t('archivio.livello_oggetti')], ['immagini', t('archivio.livello_immagini')]], vista.livello, (v) => { vista.livello = v; aggiorna(); })),
      etichetta(t('archivio.quadrante'), pulsanti(QUADRANTI.map((q) => [q, nomeQuadrante(q)]), vista.quadrante, (v) => { vista.quadrante = v; aggiorna(); }, { class: 'quadranti' })),
      etichetta(t('archivio.layout'), pulsanti(['griglia', 'tavola', 'sequenza'].map((l) => [l, t(`archivio.layout_${l}`)]), vista.layout.tipo, (v) => { vista.layout = { ...vista.layout, tipo: v }; aggiorna(); })),
      etichetta(t('archivio.colonne'), colonne, 'stretto'),
      etichetta(t('archivio.ordina'), scelta(Object.keys(ORDINI).map((k) => [k, t(`archivio.ordina_${k}`)]), ordineAttuale, (v) => { vista.ordina = [{ campo: ORDINI[v], verso: vista.ordina?.[0]?.verso ?? 'crescente' }]; aggiorna(); })),
      etichetta(' ', scelta([['crescente', t('archivio.crescente')], ['decrescente', t('archivio.decrescente')]], vista.ordina?.[0]?.verso ?? 'crescente', (v) => { vista.ordina = [{ campo: vista.ordina?.[0]?.campo ?? 'codice', verso: v }]; aggiorna(); })),
      etichetta(t('archivio.raggruppa'), scelta([
        ['', t('archivio.nessuno')], ['tipo', t('archivio.per_tipo')], ['nativi.fonte.sigla', t('archivio.per_provenienza')], ['decennio', t('archivio.per_decennio')],
        ...tagCampi.map((c) => [`aggiunti.${c}`, campi[c].etichetta]),
      ], vista.raggruppa ?? '', (v) => { vista.raggruppa = v || null; aggiorna(); }))),
    faccetteBox,
    el('div', { class: 'filtri-attivi' }, altreBox,
      el('button', { type: 'button', onclick: () => { ui = uiVuota(); disegnaControlli(); aggiorna(); } }, t('archivio.azzera'))));
}

/** Faccette: le voci dei tag e i soggetti del catalogo, da attivare con un clic. */
function disegnaFaccette() {
  const attiva = (campo, valore) => ui.scelte.some((s) => s.campo === campo && s.valore === valore);
  const gruppo = (campo, titolo, voci) => (voci.length ? el('div', { class: 'faccetta' },
    el('span', { class: 't-etichetta' }, titolo),
    el('div', { class: 'voci' }, voci.slice(0, 30).map(({ valore, n }) => el('button', {
      type: 'button', class: 'voce-faccetta pillola', 'aria-pressed': String(attiva(campo, valore)),
      onclick: () => {
        ui.scelte = attiva(campo, valore) ? ui.scelte.filter((s) => !(s.campo === campo && s.valore === valore)) : [...ui.scelte, { campo, valore }];
        aggiorna();
      },
    }, `${valore} `, el('sup', { class: 't-dato' }, String(n)))))) : null);
  const tag = Object.keys(campi).map((c) => gruppo(`aggiunti.${c}`, campi[c].etichetta, faccette(indice, `aggiunti.${c}`, vista.livello)));
  faccetteBox.replaceChildren(...[...tag, gruppo('nativi.soggetti_fonte', t('archivio.soggetti_fonte'), faccette(indice, 'nativi.soggetti_fonte', vista.livello))].filter(Boolean));
  altreBox.replaceChildren(...(ui.altre.length ? [el('span', { class: 't-didascalia' }, t('archivio.altre_condizioni')),
    ...ui.altre.map((c, i) => el('span', { class: 'chip t-dato' }, JSON.stringify(c),
      el('button', { type: 'button', 'aria-label': t('archivio.togli'), onclick: () => { ui.altre.splice(i, 1); aggiorna(); } }, '×')))] : []));
}

// ---------------------------------------------------------------- risultati

function figura(o, img, q, attr = {}) {
  if (img?.tassonomie) return el('img', { src: urlTassonomia(o, img, q), alt: o.titolo, loading: 'lazy', class: 'carta', ...attr });
  return el('div', { class: 'segnaposto t-didascalia', ...attr }, t('archivio.senza_tassonomie'));
}

/** Cartellino: solo l'immagine e il codice. */
function cartellino(e) {
  const o = e.oggetto, img = e.immagine;
  const scheda = el('button', { type: 'button', class: 'elemento', title: o.titolo, onclick: () => apriScheda(o, img?.id) },
    figura(o, img, vista.quadrante),
    el('span', { class: 't-dato didascalia' }, vista.livello === 'immagini' ? `${o.codice} · ${img.id}` : o.codice));
  if (img?.larghezza && img?.altezza) scheda.style.setProperty('--ar', `${img.larghezza} / ${img.altezza}`);
  return scheda;
}

/**
 * Griglia "a cascata": colonne di pari larghezza in cui le immagini, ciascuna con la sua altezza,
 * scorrono una sotto l'altra senza righe allineate. Ogni elemento va nella colonna più corta,
 * così l'ordine resta quello di lettura (da sinistra a destra, poi in giù).
 */
function cascata(elementi) {
  const box = el('div', { class: 'elementi cascata' });
  const larg = risultati.clientWidth || window.innerWidth;
  const n = Math.max(1, Math.min(vista.layout.colonne ?? 6, Math.floor(larg / 140)));
  const colonne = Array.from({ length: n }, () => el('div', { class: 'colonna' }));
  const altezze = new Array(n).fill(0);
  for (const e of elementi) {
    const img = e.immagine, ar = img?.larghezza && img?.altezza ? img.altezza / img.larghezza : 1;
    const i = altezze.indexOf(Math.min(...altezze));
    colonne[i].append(cartellino(e));
    altezze[i] += ar + 0.15; // + il codice sotto l'immagine
  }
  box.style.setProperty('--colonne', n);
  box.append(...colonne);
  return box;
}

function disegnaRisultati() {
  risultati.style.setProperty('--colonne', vista.layout.colonne ?? 6);
  risultati.dataset.layout = vista.layout.tipo;
  if (!indice.length) {
    conteggio.textContent = '';
    risultati.replaceChildren(SITO ? el('p', { class: 't-testo' }, t('sito.vuoto'))
      : el('p', { class: 't-testo' }, t('archivio.archivio_vuoto'), ' ', el('a', { href: '/registra/' }, t('archivio.registra'))));
    return;
  }
  // la sequenza nel tempo raggruppa sempre per decennio, in ordine di data
  const v = vista.layout.tipo === 'sequenza'
    ? { ...vista, raggruppa: 'decennio', ordina: [{ campo: 'nativi.datazione.da', verso: 'crescente' }] }
    : vista;
  const r = applicaVista(indice, v);
  conteggio.textContent = `${r.totale} ${t(r.totale === 1 ? 'archivio.risultati_1' : 'archivio.risultati_n')}`;
  if (!r.totale) { risultati.replaceChildren(el('p', { class: 't-testo' }, t('archivio.nessun_risultato'))); return; }
  const titoloGruppo = (g) => {
    if (g.titolo == null) return v.raggruppa === 'decennio' ? t('archivio.senza_data') : t('archivio.senza_valore');
    if (v.raggruppa === 'decennio') return `${g.titolo}–${Number(g.titolo) + 9}`;
    if (v.raggruppa === 'tipo') return t(`archivio.tipo_${g.titolo}`);
    return g.titolo;
  };
  risultati.replaceChildren(...r.gruppi.map((g) => el('section', { class: 'gruppo-risultati' },
    v.raggruppa ? el('h3', { class: vista.layout.tipo === 'sequenza' ? 't-dato etichetta-tempo' : 't-sottotitolo' }, titoloGruppo(g), ' ', el('span', { class: 't-didascalia' }, `(${g.elementi.length})`)) : null,
    vista.layout.tipo === 'griglia' ? cascata(g.elementi) : el('div', { class: 'elementi' }, g.elementi.map(cartellino)))));
}

// ---------------------------------------------------------------- scheda dell'oggetto

function apriScheda(o, idImmagine) {
  let img = o.immagini.find((i) => i.id === idImmagine) ?? o.immagini[0];
  let q = vista.quadrante;
  const grande = el('div', { class: 'grande' });
  const ritaglia = el('a', { class: 'pulsante' }, t('archivio.ritaglia'));
  const disegnaGrande = () => {
    grande.replaceChildren(figura(o, img, q));
    // si ritaglia sempre dall'immagine intera: da un ritaglio si riparte dalla sua sorgente
    ritaglia.href = `/ritaglia/?uid=${o.uid}&img=${img.derivata_da ?? img.id}`;
  };
  const quadranti = pulsanti(QUADRANTI.map((x) => [x, nomeQuadrante(x)]), q, (v) => { q = v; disegnaGrande(); }, { class: 'pulsanti quadranti' });
  const miniature = el('div', { class: 'miniature' }, o.immagini.map((i) => el('button', {
    type: 'button', 'aria-pressed': String(i.id === img.id), 'aria-label': i.id,
    onclick: (ev) => { img = i; miniature.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === ev.currentTarget))); disegnaGrande(); },
  }, figura(o, i, q), el('span', { class: 't-dato' }, i.id))));

  const righe = Object.entries(t('archivio.campi_nativi')).map(([campo, nome]) => {
    const v = campo.split('.').reduce((x, k) => x?.[k], o.nativi);
    if (v == null || (Array.isArray(v) && !v.length)) return null;
    return [el('dt', { class: 't-etichetta' }, nome), el('dd', { class: 't-testo' }, Array.isArray(v) ? v.join(', ') : String(v))];
  }).filter(Boolean).flat();
  const tag = (blocco) => Object.entries(blocco ?? {}).map(([c, voci]) => [el('dt', { class: 't-etichetta' }, campi[c]?.etichetta ?? c),
    el('dd', {}, voci.map((v) => el('span', { class: 'marca marca-noi t-didascalia' }, v)))]).flat();
  const tagImmagini = o.immagini.filter((i) => i.aggiunti && Object.keys(i.aggiunti).length)
    .flatMap((i) => [el('p', { class: 't-dato' }, i.id), el('dl', {}, tag(i.aggiunti))]);
  const riprendi = o.stato === 'in-registrazione';
  const f = o.nativi?.fonte;
  const attribuzione = f && (f.nome || f.diritti_immagini) ? el('section', { class: 'attribuzione' },
    el('h3', { class: 't-sottotitolo' }, t('archivio.fonte')),
    el('p', { class: 't-testo' }, f.url ? el('a', { href: f.url, target: '_blank', rel: 'noopener' }, f.nome ?? f.url) : f.nome, f.id ? el('span', { class: 't-dato secondario' }, ` · ${f.id}`) : null),
    f.attribuzione ? el('p', { class: 't-didascalia' }, f.attribuzione) : null,
    f.diritti_immagini ? el('p', { class: 't-didascalia' }, `${t('archivio.diritti')}: ${f.diritti_immagini}`) : null,
    SITO ? el('p', { class: 't-didascalia' }, t('sito.solo_tassonomie')) : null) : null;
  const azioni = SITO ? null : el('div', { class: 'riga' },
    el('a', { class: 'pulsante', href: `/registra/?uid=${o.uid}&passo=b` }, riprendi ? t('registra.riprendi') : t('archivio.modifica_dati')),
    riprendi ? null : el('a', { class: 'pulsante', href: `/registra/?uid=${o.uid}&passo=d` }, t('archivio.modifica_tag')),
    riprendi ? null : el('a', { class: 'pulsante', href: `/registra/?uid=${o.uid}&passo=c` }, t('archivio.tassonomie')),
    riprendi ? null : ritaglia,
    el('a', { class: 'pulsante', href: `/api/oggetti/${o.uid}/zip`, download: '', title: t('archivio.scarica_zip_aiuto') }, t('archivio.scarica_zip')));

  scheda.replaceChildren(el('div', { class: 'contenuto' },
    el('header', { class: 'testata-scheda' },
      el('div', {}, el('p', { class: 't-dato secondario' }, o.codice), el('h2', { class: 't-titolo' }, o.titolo)),
      el('button', { type: 'button', onclick: () => scheda.close(), 'aria-label': t('archivio.chiudi') }, '×')),
    el('div', { class: 'corpo-scheda' },
      el('div', { class: 'immagini-scheda' }, grande, quadranti, o.immagini.length > 1 ? miniature : null),
      el('div', { class: 'dati-scheda' },
        el('section', {}, el('h3', { class: 't-sottotitolo' }, t('archivio.scheda_catalogo')), el('dl', {}, righe)),
        el('section', {}, el('h3', { class: 't-sottotitolo' }, t('archivio.scheda_noi')),
          Object.keys(o.aggiunti ?? {}).length ? el('p', { class: 't-didascalia' }, t('archivio.livello_oggetto')) : null,
          el('dl', {}, tag(o.aggiunti)), ...tagImmagini),
        attribuzione, azioni))));
  disegnaGrande();
  scheda.showModal();
}
scheda.addEventListener('click', (e) => { if (e.target === scheda) scheda.close(); });

// ---------------------------------------------------------------- avvio

// su un telefono i controlli stanno chiusi sopra i risultati
const apriControlli = el('button', { type: 'button', class: 'apri-controlli', 'aria-expanded': 'false', onclick: () => {
  const aperti = controlli.classList.toggle('aperti');
  apriControlli.setAttribute('aria-expanded', String(aperti));
} }, t('archivio.filtri_e_vista'));
pagina.replaceChildren(
  el('div', { class: 'intro' }, el('h1', { class: 't-titolo' }, t(SITO ? 'sito.titolo' : 'archivio.titolo')), el('p', { class: 't-didascalia' }, t(SITO ? 'sito.intro' : 'archivio.intro'))),
  el('div', { class: 'archivio' }, el('div', { class: 'colonna-controlli' }, apriControlli, controlli),
    el('div', { class: 'colonna-risultati' }, el('div', { class: 'barra-risultati' }, conteggio, SITO ? null : linkPdf), risultati)));
disegnaControlli();
aggiorna();
// la cascata ricalcola le colonne quando cambia la larghezza
let larghezzaPrima = risultati.clientWidth;
new ResizeObserver(() => {
  if (vista.layout.tipo !== 'griglia' || Math.abs(risultati.clientWidth - larghezzaPrima) < 40) return;
  larghezzaPrima = risultati.clientWidth; disegnaRisultati();
}).observe(risultati);
