// Registrazione di un oggetto: caricamento → a. raccolta dati (immagini + nativi) → b. elaborazione grafica
// (ritaglio, sfondo, quadranti) → c. catalogazione (tag). Ogni passo scrive subito su disco; un oggetto
// interrotto si riprende dal primo dato mancante. Le immagini si aggiungono e si tolgono in ogni momento.
//
// Indirizzi:  /registra/                    elenco (in arrivo + da completare) e caricamento
//             /registra/?candidato=<id>     crea l'oggetto dal candidato e apre la raccolta dati
//             /registra/?uid=<uid>&passo=b  passi b (raccolta), c (elaborazione), d (catalogazione)
//             /registra/?unisci=<id>        cartella registrata altrove: confronta, importa o unisci (tappa 6)

import { intestazione, t, $, el, api, conferma } from '/comune.js';
import { titoloValido } from '/shared/schema/schema.js';
import { bloccoTag as creaBloccoTag, cancellaCampoGlobale } from '/tag.js';
import { CAMPI_LUOGO, origineLuogo } from '/luoghi.js';
import { creaEditor } from '/tassonomie/editor.js';
import { caricaMaster, salvaTassonomie } from '/tassonomie/salva.js';
import { creaSelettore } from '/ritaglia/selettore.js';
import { QUADRANTI, quadranteValido } from '/shared/tassonomie/ricette.js';

const imp = await intestazione();
const pagina = $('#pagina');
const parametri = new URLSearchParams(location.search);
const vai = (q) => { history.pushState(null, '', q ? `?${new URLSearchParams(q)}` : location.pathname); avvia(); };
addEventListener('popstate', () => avvia());

const ESTENSIONI = /\.(jpe?g|png|tiff?|webp)$/i;
const msg = (testo) => el('p', { class: 'avviso t-testo', role: 'alert' }, `⚠ ${testo}`);
const erroreCampo = () => el('p', { class: 't-didascalia messaggio-campo', role: 'alert' });

let editorAttivo = null;
async function avvia() {
  editorAttivo?.distruggi(); editorAttivo = null;
  const p = new URLSearchParams(location.search);
  try {
    if (p.get('uid')) await mostraOggetto(p.get('uid'), p.get('passo'));
    else if (p.get('unisci')) await unisci(p.get('unisci'));
    else if (p.get('candidato')) await passoA(p.get('candidato'));
    else await elenco();
  } catch (e) {
    pagina.replaceChildren(msg(e.message), el('a', { href: '/registra/' }, t('app.torna')));
  }
}

// ======================================================================== elenco e caricamento

async function elenco() {
  const [candidati, oggetti] = await Promise.all([api('GET', '/candidati'), api('GET', '/oggetti')]);
  const sospesi = oggetti.filter((o) => o.stato === 'in-registrazione');
  const input = (attr) => {
    const i = el('input', { type: 'file', hidden: true, multiple: true, ...attr });
    i.addEventListener('change', () => caricaDaInput(i.files));
    return i;
  };
  const inCartella = input({ webkitdirectory: true }), inImmagini = input({ accept: 'image/jpeg,image/png,image/tiff,image/webp,.zip,application/zip' });
  const stato = el('p', { class: 't-didascalia', role: 'status' });
  const zona = el('div', { class: 'zona-rilascio t-testo' },
    el('span', {}, t('registra.trascina')),
    el('div', { class: 'azioni' },
      el('button', { type: 'button', onclick: () => inCartella.click() }, t('registra.scegli_cartella')),
      el('button', { type: 'button', onclick: () => inImmagini.click() }, t('registra.scegli_immagini'))),
    inCartella, inImmagini, stato);

  // Scheda dell'elenco: figura 4:3 (o segnaposto), codice e titolo, avanzamento, azione.
  // Tutta la scheda è cliccabile: il pulsante si allarga sull'intera scheda (registra.css).
  const figura = (src) => src
    ? el('div', { class: 'scheda-figura' }, el('img', { src, alt: '', loading: 'lazy' }))
    : el('div', { class: 'scheda-figura vuota' }, el('span', { class: 't-didascalia' }, t('registra.nessuna_immagine')));
  const avanzamento = (passo) => {
    const n = PASSI.indexOf(passoMostrato(passo)) + 1;
    return el('div', { class: 'avanzamento', 'aria-hidden': 'true' }, PASSI.map((_, i) => el('i', { class: i < n ? 'fatto' : null })));
  };
  const schedaOggetto = ({ src, codice, titolo, nota, passo, azione, onclick }) => el('article', { class: 'scheda scheda-elenco' },
    figura(src),
    el('div', { class: 'scheda-testo' },
      codice ? el('span', { class: 't-dato' }, codice) : null,
      el('span', { class: 't-testo t-evidenza scheda-titolo' }, titolo)),
    el('div', { class: 'scheda-stato' }, passo ? avanzamento(passo) : null, el('span', { class: 't-didascalia' }, nota)),
    el('button', { type: 'button', class: 'vai', onclick }, `→ ${azione}`));

  const scheda = (c) => c.tipo_cartella === 'registrata' ? schedaOggetto({
    src: c.copertina ? `/api/candidati/miniatura?id=${encodeURIComponent(c.id)}&file=${encodeURIComponent(c.copertina)}` : null,
    codice: c.oggetto.codice, titolo: c.oggetto.titolo,
    nota: `${t('registra.registrata_altrove')} · ${c.oggetto.modificato_da ?? ''}`,
    azione: t('registra.confronta'), onclick: () => vai({ unisci: c.id }),
  }) : schedaOggetto({
    src: `/api/candidati/miniatura?id=${encodeURIComponent(c.id)}&file=${encodeURIComponent(c.principale)}`,
    titolo: c.proposta.titolo || c.id,
    nota: `${c.immagini.length} ${t(c.immagini.length === 1 ? 'registra.immagini_1' : 'registra.immagini_n')} · ${c.proposta.provenienza}`,
    azione: t('registra.registra'), onclick: () => vai({ candidato: c.id }),
  });
  const sospeso = (o) => schedaOggetto({
    src: o.copertina, codice: o.codice, titolo: o.titolo, passo: o.passo,
    nota: t(`registra.passi.${passoMostrato(o.passo)}`),
    azione: t('registra.riprendi'), onclick: () => vai({ uid: o.uid }),
  });
  const titoloSezione = (chiave, n) => el('h2', { class: 't-sottotitolo' }, t(chiave), n ? el('sup', { class: 'conta' }, String(n)) : null);

  // "In arrivo" prima: sono gli oggetti nuovi, il primo passo del percorso
  pagina.replaceChildren(
    el('div', { class: 'intro' }, el('h1', { class: 't-titolo' }, t('registra.titolo')), el('p', { class: 't-didascalia' }, t('registra.intro'))),
    zona,
    el('section', { class: 'sezione' }, titoloSezione('registra.in_arrivo', candidati.length),
      candidati.length ? el('div', { class: 'elenco' }, candidati.map(scheda)) : el('p', { class: 't-didascalia' }, t('registra.nessun_candidato'))),
    el('section', { class: 'sezione' }, titoloSezione('registra.da_completare', sospesi.length),
      sospesi.length ? el('div', { class: 'elenco' }, sospesi.map(sospeso)) : el('p', { class: 't-didascalia' }, t('registra.nessuna_da_completare'))));

  zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('sopra'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('sopra'));
  zona.addEventListener('drop', async (e) => {
    e.preventDefault(); zona.classList.remove('sopra');
    const voci = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry()).filter(Boolean);
    const file = [];
    for (const v of voci) await leggiVoce(v, '', file);
    await carica(file, stato);
  });
  async function caricaDaInput(lista) {
    await carica([...lista].map((f) => ({ percorso: f.webkitRelativePath || f.name, file: f })), stato);
  }
}

/** Legge ricorsivamente una cartella trascinata (Chromium: webkitGetAsEntry). */
async function leggiVoce(voce, base, out) {
  if (voce.isFile) {
    out.push({ percorso: base + voce.name, file: await new Promise((ok, ko) => voce.file(ok, ko)) });
  } else if (voce.isDirectory) {
    const r = voce.createReader();
    let blocco;
    do {
      blocco = await new Promise((ok, ko) => r.readEntries(ok, ko));
      for (const v of blocco) await leggiVoce(v, `${base}${voce.name}/`, out);
    } while (blocco.length);
  }
}

/**
 * Raggruppa i file in candidati (cap. 2 §4): immagini sciolte → un candidato; una cartella con immagini →
 * un candidato; una cartella con sottocartelle → lotto, un candidato per sottocartella.
 */
function raggruppa(file) {
  const nascosto = (p) => p.split('/').some((x) => x.startsWith('.') || x === '__MACOSX');
  file = file.filter((f) => !nascosto(f.percorso));
  const gruppi = new Map();
  const aggiungi = (nome, rel, f) => { if (!gruppi.has(nome)) gruppi.set(nome, []); gruppi.get(nome).push({ rel, file: f }); };
  const cartelle = new Map();
  for (const f of file) {
    const parti = f.percorso.split('/');
    if (parti.length === 1) { aggiungi(f.percorso.replace(/\.\w+$/, ''), parti[0], f.file); continue; }
    (cartelle.get(parti[0]) ?? cartelle.set(parti[0], []).get(parti[0])).push({ parti: parti.slice(1), file: f.file });
  }
  // immagini sciolte: un solo candidato
  const sciolte = [...gruppi.values()].flat();
  gruppi.clear();
  if (sciolte.length) gruppi.set(sciolte[0].rel.replace(/\.\w+$/, ''), sciolte);
  const registrate = new Set();
  const aggiungiRegistrata = (nome, voci) => { registrate.add(nome); for (const v of voci) aggiungi(nome, v.parti.join('/'), v.file); };
  for (let [nome, voci] of cartelle) {
    // cartella già registrata (con oggetto.json): si porta tutta, così com'è
    if (voci.some((v) => v.parti.length === 1 && v.parti[0] === 'oggetto.json')) { aggiungiRegistrata(nome, voci); continue; }
    const sotto = new Set(voci.filter((v) => v.parti.length === 2 && v.parti[1] === 'oggetto.json').map((v) => v.parti[0]));
    if (sotto.size) {
      for (const s of sotto) aggiungiRegistrata(`${nome}/${s}`, voci.filter((v) => v.parti[0] === s).map((v) => ({ ...v, parti: v.parti.slice(1) })));
      voci = voci.filter((v) => !sotto.has(v.parti[0]));
    }
    const haImmaginiInRadice = voci.some((v) => v.parti.length === 1 && ESTENSIONI.test(v.parti[0]));
    if (haImmaginiInRadice) { for (const v of voci) aggiungi(nome, v.parti.join('/'), v.file); continue; }
    for (const v of voci) if (v.parti.length > 1) aggiungi(`${nome}/${v.parti[0]}`, v.parti.slice(1).join('/'), v.file);
  }
  // solo file utili: immagini e candidato.json in radice, allegati/ e fonte/
  for (const [k, v] of gruppi) {
    if (registrate.has(k)) continue;
    const utili = v.filter(({ rel }) => (!rel.includes('/') && (ESTENSIONI.test(rel) || rel === 'candidato.json')) || /^(allegati|fonte)\//.test(rel));
    if (utili.some(({ rel }) => !rel.includes('/') && ESTENSIONI.test(rel))) gruppi.set(k, utili); else gruppi.delete(k);
  }
  return gruppi;
}

async function carica(file, stato) {
  // gli zip (cartelle scambiate fra archivi) si aprono sul server
  const zip = file.filter((f) => /\.zip$/i.test(f.percorso));
  file = file.filter((f) => !/\.zip$/i.test(f.percorso));
  const gruppi = raggruppa(file);
  if (!gruppi.size && !zip.length) {
    const soloScheda = file.some((f) => f.percorso.endsWith('candidato.json'));
    stato.replaceChildren(msg(t(soloScheda ? 'registra.scheda_senza_immagini' : 'registra.manca_immagine')));
    return;
  }
  const totale = [...gruppi.values()].reduce((n, g) => n + g.length, 0) + zip.length;
  let fatti = 0;
  const barra = el('progress', { max: totale, value: 0 });
  stato.replaceChildren(el('span', {}, `${t('registra.caricamento')}… `), barra);
  const ids = [];
  try {
    for (const z of zip) {
      const r = await fetch(`/api/candidati/zip?nome=${encodeURIComponent(z.percorso.split('/').pop())}`, { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: z.file });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.errore ?? `Errore ${r.status}`);
      ids.push(d.id); barra.value = ++fatti;
    }
    for (const [nome, voci] of gruppi) {
      const { id } = await api('POST', '/candidati', { nome: nome.split('/').pop() });
      for (const v of voci) {
        const r = await fetch(`/api/candidati/file?id=${encodeURIComponent(id)}&percorso=${encodeURIComponent(v.rel)}`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: v.file });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).errore ?? `Errore ${r.status}`);
        barra.value = ++fatti;
      }
      ids.push(id);
    }
  } catch (e) { stato.replaceChildren(msg(e.message)); return; }
  if (ids.length === 1) {
    const c = await api('GET', `/candidati/analisi?id=${encodeURIComponent(ids[0])}`);
    vai(c.tipo_cartella === 'registrata' ? { unisci: ids[0] } : { candidato: ids[0] });
  }
  else { stato.textContent = `${ids.length} ${t('registra.lotto_caricato')}`; setTimeout(() => avvia(), 600); }
}

// ======================================================================== intestazione dell'oggetto

// Passi interni (salvati in oggetto.json come "passo"): b raccolta dati, c elaborazione grafica, d catalogazione.
const PASSI = ['b', 'c', 'd'];
const passoMostrato = (p) => (PASSI.includes(p) ? p : 'b');

function testataOggetto({ codice, titolo, passo, controllo, uid }) {
  // stesso aspetto del menu a schede della testata
  const passi = PASSI.map((p) => el('a', {
    href: uid ? `?uid=${uid}&passo=${p}` : null, 'aria-current': p === passo ? 'page' : null,
    onclick: (e) => { e.preventDefault(); if (uid && p !== passo) vai({ uid, passo: p }); },
  }, t(`registra.passi.${p}`)));
  const ob = controllo?.obbligatori ?? { fatti: 0, totale: 4 };
  return el('header', { class: 'testata-oggetto' },
    el('div', {}, el('p', { class: 't-dato secondario' }, codice ?? '—'), el('h1', { class: 't-titolo' }, titolo ?? t('registra.titolo'))),
    el('div', { class: 'completezza' },
      el('span', { class: 't-didascalia' }, `${t('registra.obbligatori')}: `, el('span', { class: 't-dato' }, `${ob.fatti} ${t('registra.di')} ${ob.totale}`)),
      controllo ? el('span', { class: 't-didascalia' }, `${t('registra.pronto_sito')}: ${controllo.pubblicabile ? t('registra.si') : t('registra.no')}`) : null),
    el('nav', { class: 'schede-nav passi', 'aria-label': t('registra.passo') }, passi));
}

// ======================================================================== da candidato a oggetto

/**
 * Un candidato diventa subito un oggetto con tutte le sue immagini: si sceglie, si aggiunge e si toglie
 * nella raccolta dati, quando si vuole. I file che non si aprono restano fuori e lo si dice.
 */
async function passoA(id) {
  const c = await api('GET', `/candidati/analisi?id=${encodeURIComponent(id)}`);
  if (c.tipo_cartella === 'registrata') { history.replaceState(null, '', `?unisci=${encodeURIComponent(id)}`); return unisci(id); }
  pagina.replaceChildren(testataOggetto({ titolo: c.proposta.titolo, passo: 'b' }), el('p', { class: 't-didascalia', role: 'status' }, `${t('registra.creazione')}…`));
  const r = await api('POST', '/oggetti', { candidato: id, principale: c.principale, modo: c.tipo_cartella === 'candidato-minimo' ? 'manuale' : 'cartella' });
  const avvisi = [...c.avvisi, ...(r.scartate ?? []).map((s) => `${s.file}: ${s.motivo}`)];
  if (avvisi.length) sessionStorage.setItem(`cm-avvisi-${r.oggetto.uid}`, JSON.stringify(avvisi));
  history.replaceState(null, '', `?uid=${r.oggetto.uid}&passo=b`);
  return mostraOggetto(r.oggetto.uid, 'b');
}

// ======================================================================== cartella registrata altrove (tappa 6)

/**
 * Una cartella che arriva da un altro archivio: se è un oggetto nuovo si importa così com'è; se è lo stesso
 * oggetto (o un doppione per chiave di fonte) si unisce senza perdere nulla e i conflitti sui nativi si
 * scelgono qui, uno per uno. Con un'immagine identica ma uid diverso decide l'utente.
 */
async function unisci(id, modo = null) {
  const a = await api('POST', '/unisci', { candidato: id, ...(modo ? { modo } : {}) });
  const r = a.riconoscimento;
  const fmtData = (d) => (d ? new Date(d).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
  const versione = (titolo, v) => el('div', { class: 'pannello versione' },
    el('h3', { class: 't-didascalia' }, titolo),
    el('p', { class: 't-dato' }, v.codice),
    el('p', { class: 't-testo t-evidenza' }, v.titolo),
    el('p', { class: 't-didascalia' }, `${t('registra.revisione')} ${v.revisione} · ${v.modificato_da ?? '—'} · ${fmtData(v.modificato_il)}`),
    el('p', { class: 't-didascalia' }, `${v.immagini} ${t(v.immagini === 1 ? 'registra.immagini_1' : 'registra.immagini_n')}`));
  const errore = erroreCampo();
  const scelte = {};
  const corpo = [];
  const esegui = async (btn, extra) => {
    btn.disabled = true; errore.textContent = '';
    try {
      const fatto = await api('POST', '/unisci', { candidato: id, applica: true, scelte, ...extra });
      history.replaceState(null, '', '/registra/');
      vai({ uid: fatto.oggetto.uid, passo: 'd' });
    } catch (e) { errore.textContent = `⚠ ${e.message}`; btn.disabled = false; }
  };

  corpo.push(el('p', { class: 't-testo' }, t(`registra.esito.${r.esito}`)));
  if (r.esito === 'nuovo' || a.modo === 'importa') {
    const b = el('button', { type: 'button', class: 'primario' }, t('registra.importa'));
    b.addEventListener('click', () => esegui(b, { modo: 'importa' }));
    corpo.push(el('div', { class: 'confronto' }, versione(t('registra.la_loro'), a.loro)),
      el('p', { class: 't-didascalia' }, t('registra.importa_aiuto')), errore,
      el('div', { class: 'navigazione' }, el('a', { href: '/registra/', class: 'pulsante' }, t('registra.indietro')),
        r.esito === 'probabile' ? el('button', { type: 'button', onclick: () => unisci(id) }, t('registra.ripensaci')) : null, b));
  } else if (!a.modo) {
    // immagine identica, uid diverso: lo decide l'utente
    corpo.push(el('div', { class: 'confronto' }, versione(t('registra.la_nostra'), a.locale), versione(t('registra.la_loro'), a.loro)),
      el('div', { class: 'navigazione' }, el('a', { href: '/registra/', class: 'pulsante' }, t('registra.indietro')),
        el('button', { type: 'button', onclick: () => unisci(id, 'importa') }, t('registra.e_un_altro')),
        el('button', { type: 'button', class: 'primario', onclick: () => unisci(id, 'unisci') }, t('registra.e_lo_stesso'))));
  } else {
    const rp = a.riepilogo;
    const voci = [
      [rp.immagini_nuove.length, 'registra.riep_immagini'], [rp.ritagli_nuovi.length, 'registra.riep_ritagli'],
      [rp.tassonomie_nuove.length, 'registra.riep_tassonomie'], [rp.alternative, 'registra.riep_alternative'], [rp.tag_aggiunti, 'registra.riep_tag'],
    ].filter(([n]) => n);
    const conflitti = a.conflitti.map((c) => {
      const nome = `c-${c.chiave}`;
      const mostra = (v) => (c.chiave === 'tipo' && v ? t(`registra.tipo_${v.slice(-1)}`) : v);
      const altro = el('input', { type: 'text', class: 't-testo', disabled: true, value: c.nostro ?? '' });
      const opzione = (valore, etichetta, testo, firma) => {
        const i = el('input', { type: 'radio', name: nome, value: valore });
        i.addEventListener('change', () => {
          altro.disabled = valore !== 'altro';
          scelte[c.chiave] = valore === 'altro' ? { valore: altro.value } : valore;
        });
        return el('label', { class: 'opzione-conflitto' }, i,
          el('span', {}, el('span', { class: 't-didascalia' }, etichetta, firma ? ` · ${firma.da ?? '—'}, ${fmtData(firma.il)}` : ''), testo != null ? el('span', { class: 't-testo' }, String(testo)) : null));
      };
      altro.addEventListener('input', () => { scelte[c.chiave] = { valore: altro.value }; });
      return el('fieldset', { class: 'conflitto pannello' }, el('legend', { class: 't-testo t-evidenza' }, c.etichetta),
        opzione('nostro', t('registra.nostro'), mostra(c.nostro), c.nostro_firma),
        opzione('loro', t('registra.loro'), mostra(c.loro), c.loro_firma),
        c.chiave === 'tipo' ? null : el('div', { class: 'opzione-altro' }, opzione('altro', t('registra.altro_valore')), altro));
    });
    const b = el('button', { type: 'button', class: 'primario' }, t('registra.unisci'));
    b.addEventListener('click', () => {
      const mancano = a.conflitti.filter((c) => !scelte[c.chiave]).map((c) => c.etichetta);
      if (mancano.length) { errore.textContent = `⚠ ${t('registra.scegli_per')}: ${mancano.join(', ')}`; return; }
      esegui(b, { modo: 'unisci' });
    });
    corpo.push(el('div', { class: 'confronto' }, versione(t('registra.la_nostra'), a.locale), versione(t('registra.la_loro'), a.loro)),
      el('h2', { class: 't-sottotitolo' }, t('registra.cosa_arriva')),
      voci.length ? el('ul', { class: 't-testo' }, voci.map(([n, k]) => el('li', {}, `${n} ${t(k)}`))) : el('p', { class: 't-didascalia' }, t('registra.niente_di_nuovo')),
      el('p', { class: 't-didascalia' }, t('registra.unisci_aiuto')),
      conflitti.length ? el('h2', { class: 't-sottotitolo' }, t('registra.conflitti')) : null,
      conflitti.length ? el('p', { class: 't-didascalia' }, t('registra.conflitti_aiuto')) : null,
      ...conflitti, errore,
      el('div', { class: 'navigazione' }, el('a', { href: '/registra/', class: 'pulsante' }, t('registra.indietro')),
        r.esito === 'probabile' ? el('button', { type: 'button', onclick: () => unisci(id) }, t('registra.ripensaci')) : null, b));
  }
  pagina.replaceChildren(
    el('div', { class: 'intro' }, el('h1', { class: 't-titolo' }, t('registra.unisci_titolo'))),
    ...corpo);
}

// ======================================================================== oggetto: scelta del passo

async function mostraOggetto(uid, passo) {
  const dati = await api('GET', `/oggetti/${uid}`);
  if (!passo) {
    // ripresa: dal primo dato obbligatorio mancante (cap. 3 §4.1)
    const c = dati.controllo;
    passo = c.obbligatori.mancanti.length ? 'b' : c.senza_tassonomie.length ? 'c' : 'd';
    history.replaceState(null, '', `?uid=${uid}&passo=${passo}`);
  }
  passo = passoMostrato(passo);
  if (passo === 'b') return passoB(dati);
  if (passo === 'c') return passoC(dati);
  return passoD(dati);
}

const intestazioneOggetto = (dati, passo) => testataOggetto({
  uid: dati.oggetto.uid, codice: dati.oggetto.codice, titolo: dati.oggetto.titolo, passo, controllo: dati.controllo,
});
const miniatura = (o, id) => `/api/oggetti/${o.uid}/immagini/${encodeURIComponent(id)}/miniatura?r=${o.revisione}`;
const aggiorna = (dati, nuovi) => { const { id: _id, scartate: _s, ...resto } = nuovi; Object.assign(dati, resto); };

/** Carica uno o più file sul server, uno alla volta, con una barra. */
async function inviaImmagini(uid, file, stato, dati) {
  file = [...file].filter((f) => ESTENSIONI.test(f.name));
  if (!file.length) { stato.replaceChildren(msg(t('registra.formato_immagine'))); return false; }
  const barra = el('progress', { max: file.length, value: 0 });
  stato.replaceChildren(el('span', {}, `${t('registra.caricamento')}… `), barra);
  const errori = [];
  for (const f of file) {
    const r = await fetch(`/api/oggetti/${uid}/immagini/file?nome=${encodeURIComponent(f.name)}`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: f });
    const d = await r.json().catch(() => ({}));
    if (r.ok) aggiorna(dati, d); else errori.push(`${f.name}: ${d.errore ?? `Errore ${r.status}`}`);
    barra.value += 1;
  }
  stato.replaceChildren(...errori.map(msg));
  return true;
}

// ======================================================================== a. raccolta dati: immagini e metadati nativi

async function passoB(dati) {
  const { oggetto: o0 } = dati;
  const uid = o0.uid;
  const provenienze = (await api('GET', '/provenienze')).provenienze;
  const avvisi = JSON.parse(sessionStorage.getItem(`cm-avvisi-${uid}`) ?? '[]');
  sessionStorage.removeItem(`cm-avvisi-${uid}`);
  let testata = intestazioneOggetto(dati, 'b');
  const ricostruisciTestata = () => { const nuova = intestazioneOggetto(dati, 'b'); testata.replaceWith(nuova); testata = nuova; };

  // ------------------------------------------------------------ immagini: sempre modificabili
  const statoImmagini = el('div', { class: 't-didascalia', role: 'status' });
  const griglia = el('div', { class: 'griglia-immagini' });
  const scegli = el('input', { type: 'file', hidden: true, multiple: true, accept: 'image/jpeg,image/png,image/tiff,image/webp' });
  const fai = async (fn) => {
    statoImmagini.textContent = `${t('registra.salvataggio_breve')}…`;
    try { aggiorna(dati, await fn()); statoImmagini.textContent = ''; } catch (e) { statoImmagini.replaceChildren(msg(e.message)); }
    disegnaImmagini(); ricostruisciTestata(); costruisciGps();
  };
  scegli.addEventListener('change', async () => { await inviaImmagini(uid, scegli.files, statoImmagini, dati); scegli.value = ''; disegnaImmagini(); ricostruisciTestata(); costruisciGps(); });

  function disegnaImmagini() {
    const o = dati.oggetto;
    const intere = o.immagini.filter((i) => !i.derivata_da);
    griglia.replaceChildren(...o.immagini.map((i) => {
      const nat = dati.nativi.immagini.find((x) => x.id === i.id) ?? {};
      const ritagli = o.immagini.filter((x) => x.derivata_da === i.id);
      const princ = el('input', { type: 'radio', name: 'principale', checked: i.ruolo === 'principale', disabled: !!i.derivata_da });
      princ.addEventListener('change', () => fai(() => api('PUT', `/oggetti/${uid}/immagini/${i.id}/principale`)));
      const togli = el('button', { type: 'button', class: 'piccolo', disabled: !i.derivata_da && intere.length === 1, title: !i.derivata_da && intere.length === 1 ? t('registra.togli_ultima') : null }, t('registra.togli'));
      togli.addEventListener('click', async () => {
        const ok = await conferma({
          titolo: `${t('registra.togli_titolo')} ${i.id}?`,
          testo: ritagli.length ? `${t('registra.togli_testo')} ${t('registra.togli_ritagli')}: ${ritagli.map((r) => r.id).join(', ')}.` : t('registra.togli_testo'),
          si: t('registra.togli'),
        });
        if (ok) fai(() => api('DELETE', `/oggetti/${uid}/immagini/${i.id}`));
      });
      const dettagli = [
        nat.larghezza ? `${nat.larghezza} × ${nat.altezza} px` : null,
        nat.qualita ? `${t('registra.qualita')} ${nat.qualita}` : null,
        nat.stampa_max_cm ? `${t('registra.stampa_max')} ${String(nat.stampa_max_cm).replace('.', ',')} cm` : null,
        nat.data_ripresa ? `${t('registra.data_ripresa')} ${nat.data_ripresa.replace('T', ' ').slice(0, 16)}` : null,
        nat.fotocamera,
        i.master?.ridotto ? t('registra.master_ridotto') : null,
      ].filter(Boolean).join(' · ');
      return el('figure', { class: 'immagine-candidata pannello' },
        el('img', { src: miniatura(o, i.id), alt: i.id, loading: 'lazy' }),
        el('figcaption', { class: 't-dato' }, i.id, i.derivata_da ? ` · ${t('registra.ritaglio_di')} ${i.derivata_da}` : '', i.inquadratura ? ` · ${t('registra.inquadrata')}` : ''),
        nat.file_originale ? el('p', { class: 't-didascalia nome-file' }, nat.file_originale) : null,
        el('p', { class: 't-didascalia' }, dettagli),
        el('div', { class: 'riga-immagine' },
          i.derivata_da ? el('span') : el('label', { class: 't-didascalia' }, princ, t('registra.principale')),
          togli));
    }), el('button', { type: 'button', class: 'aggiungi-immagine pannello', onclick: () => scegli.click() },
      el('span', { class: 't-sottotitolo' }, '+'), el('span', { class: 't-didascalia' }, t('registra.aggiungi_immagini'))));
  }
  const sezImmagini = el('section', { class: 'sezione raccolta-immagini' },
    ...avvisi.map(msg), griglia, scegli, statoImmagini);
  sezImmagini.addEventListener('dragover', (e) => { e.preventDefault(); sezImmagini.classList.add('sopra'); });
  sezImmagini.addEventListener('dragleave', (e) => { if (!sezImmagini.contains(e.relatedTarget)) sezImmagini.classList.remove('sopra'); });
  sezImmagini.addEventListener('drop', async (e) => {
    e.preventDefault(); sezImmagini.classList.remove('sopra');
    await inviaImmagini(uid, e.dataTransfer.files, statoImmagini, dati);
    disegnaImmagini(); ricostruisciTestata(); costruisciGps();
  });
  disegnaImmagini();

  // ------------------------------------------------------------ metadati nativi
  const { oggetto: o, nativi: n } = dati;
  let tipo = o.tipo_confermato ? o.tipo : null;
  const proposto = o.tipo_confermato ? null : (o.tipo_proposto ?? null);
  // pillola che dice da dove viene un valore (dal nome del file, dalla fonte…)
  const etichettaOrigine = (orig) => (orig ? el('span', { class: 'pillola-info t-didascalia' }, t(`registra.origine.${orig}`)) : null);
  // una riga della scheda compilativa: etichetta a sinistra, valore a destra
  const riga = (etichetta, ...valore) => el('div', { class: 'riga-campo' }, etichetta, el('div', { class: 'valore-campo' }, ...valore));
  // riga obbligatoria: pallino che si riempie quando il dato c'è
  const rigaObbligatoria = (id, nome, ...valore) => el('div', { class: 'riga-campo', 'data-obbligatorio': id },
    el('label', { for: id === 'tipo' ? null : id, class: 't-etichetta etichetta-obbligatoria' }, el('span', { class: 'segno', 'aria-hidden': 'true' }), nome),
    el('div', { class: 'valore-campo' }, ...valore));
  const contoObbligatori = el('span', { class: 't-etichetta conto-obbligatori' });
  const aggiornaObbligatori = () => {
    const fatti = { tipo: !!tipo, titolo: titoloValido($('#titolo')?.value ?? o.titolo ?? '') };
    for (const [k, v] of Object.entries(fatti)) $(`[data-obbligatorio="${k}"]`)?.classList.toggle('compilata', v);
    const n = Object.values(fatti).filter(Boolean).length;
    contoObbligatori.textContent = `${n} ${t('registra.di')} 2`;
    contoObbligatori.classList.toggle('completi', n === 2);
  };
  const etichetta = (id, testo) => el('label', { for: id, class: 't-etichetta' }, testo);

  // --- tipo: due pulsanti grandi, mai accettato in silenzio
  const errTipo = erroreCampo();
  const bottoniTipo = ['ObjA', 'ObjF'].map((k) => el('button', {
    type: 'button', 'aria-pressed': String(tipo === k), class: `pillola-scelta${k === proposto ? ' proposto' : ''}`,
    title: `${t(`registra.tipo_${k.slice(-1)}_esempio`)}${k === proposto ? ` (${t('registra.tipo_proposto')})` : ''}`,
    onclick: async () => {
      tipo = k; bottoniTipo.forEach((b, i) => b.setAttribute('aria-pressed', String(['ObjA', 'ObjF'][i] === k)));
      errTipo.textContent = ''; aggiornaObbligatori();
      aggiornaBlocchi();
      try {
        aggiorna(dati, await api('PATCH', `/oggetti/${uid}/nativi`, { tipo: k }));
        ricostruisciTestata();
        // per una foto la data di ripresa (EXIF) diventa la datazione proposta
        const dz = dati.nativi.descrizione?.datazione;
        if (dz && !$('#datazione').value) { $('#datazione').value = dz.valore; Object.assign(d, { datazione: dz }); origineDatazione.replaceChildren(t(`registra.origine.${dz.origine}`)); origineDatazione.hidden = false; }
      } catch (e) { errTipo.textContent = `⚠ ${e.message}`; }
    },
  }, t(`registra.tipo_${k.slice(-1)}`)));

  // --- titolo
  const errTitolo = erroreCampo();
  const titolo = el('input', { type: 'text', id: 'titolo', value: o.titolo, required: true, maxlength: 120 });
  titolo.addEventListener('input', () => { errTitolo.textContent = titoloValido(titolo.value) ? '' : `⚠ ${t('registra.manca_titolo')}`; aggiornaObbligatori(); });

  // --- link alla scheda originale: se la cartella lo porta si mostra (e si può correggere), altrimenti si chiede
  const errLink = erroreCampo();
  const url = n.fonte?.url ?? '';
  const link = el('input', { type: 'url', id: 'link', value: url, placeholder: 'https://…', hidden: !!url });
  const mostraLink = url ? el('div', { class: 'link-fonte' },
    el('a', { href: url, target: '_blank', rel: 'noopener', class: 't-testo' }, url),
    el('button', { type: 'button', class: 'piccolo', onclick: (e) => { e.currentTarget.parentNode.hidden = true; link.hidden = false; link.focus(); } }, t('registra.modifica'))) : null;
  const sigla = n.fonte?.sigla;
  const provenienzaCodice = sigla ? el('span', { class: 'pillola-info t-didascalia', title: t('registra.provenienza_codice') }, el('span', { class: 't-dato' }, sigla), ` · ${provenienze[sigla]?.nome ?? n.fonte?.nome ?? ''}`) : null;

  // --- altri dati (facoltativi), divisi per tipo
  const d = n.descrizione ?? {};
  // "Materiali (separati da virgola)": l'etichetta resta corta, l'indicazione tra parentesi va nel campo
  const dividi = (nome) => { const m = nome.match(/^(.*?)\s*\((.*)\)\s*$/); return m ? [m[1], m[2]] : [nome, null]; };
  const testo = (id, nome, valore, attr = {}) => { const [e, aiuto] = dividi(nome); return riga(etichetta(id, e), el('input', { type: 'text', id, value: valore ?? '', placeholder: aiuto, ...attr })); };
  const area = (id, nome, valore) => { const [e, aiuto] = dividi(nome); return riga(etichetta(id, e), el('textarea', { id, rows: 2, placeholder: aiuto }, valore ?? '')); };
  const bloccoA = el('div', { class: 'gruppo-righe' },
    testo('materiali', t('registra.materiali'), (n.artefatto?.materiali ?? []).join(', ')),
    testo('tecniche', t('registra.tecniche'), (n.artefatto?.tecniche ?? []).join(', ')),
    testo('dimensioni', t('registra.dimensioni'), n.artefatto?.dimensioni?.testo));
  const bloccoF = el('div', { class: 'gruppo-righe' },
    testo('fotografo', t('registra.fotografo'), n.foto?.fotografo),
    testo('supporto', t('registra.supporto'), n.foto?.supporto),
    testo('tecnica_foto', t('registra.tecnica_foto'), n.foto?.tecnica),
    testo('luogo_ripresa', t('registra.luogo_ripresa'), n.foto?.luogo_ripresa));
  const aggiornaBlocchi = () => { bloccoA.hidden = tipo !== 'ObjA'; bloccoF.hidden = tipo !== 'ObjF'; };
  const origineDatazione = el('span', { class: 'pillola-info t-didascalia', hidden: !d.datazione?.origine }, d.datazione?.origine ? t(`registra.origine.${d.datazione.origine}`) : '');
  // luoghi e cultura: l'origine si mostra come per la datazione, perché "provenienza: da verificare" è un'informazione
  const rigaLuogo = (k) => {
    const origine = origineLuogo(d[k]);
    return riga(etichetta(k, t(`registra.${k}`)), el('input', { type: 'text', id: k, value: d[k]?.valore ?? '' }),
      el('span', { class: 'pillola-info t-didascalia', hidden: !origine }, origine));
  };
  const altri = el('details', { class: 'altri-dati' },
    el('summary', { class: 't-testo t-evidenza' }, t('registra.altri_dati_breve')),
    riga(etichetta('datazione', t('registra.datazione')), el('input', { type: 'text', id: 'datazione', value: d.datazione?.valore ?? '' })),
    ...CAMPI_LUOGO.map(rigaLuogo),
    d.luogo?.valore ? el('p', { class: 't-didascalia' }, t('registra.luogo_da_assegnare').replace('{luogo}', d.luogo.valore)) : null,
    area('descrizione', t('registra.descrizione'), d.descrizione?.valore),
    area('autori', t('registra.autori'), (d.autori ?? []).map((a) => a.nome).join('\n')),
    bloccoA, bloccoF);

  // --- GPS (D6): compare solo se almeno un'immagine lo contiene; spento di default. Si ricostruisce
  //     quando cambiano le immagini.
  const sceltaGps = {};
  const bloccoGps = el('section', { class: 'pannello gps', hidden: true });
  async function costruisciGps() {
    const gpsLetti = await api('GET', `/oggetti/${uid}/gps`).catch(() => ({}));
    for (const i of dati.oggetto.immagini) {
      const salvato = dati.nativi.immagini.find((x) => x.id === i.id)?.gps;
      sceltaGps[i.id] ??= { attivo: !!salvato, precisione: salvato?.precisione ?? 'zona' };
    }
    for (const id of Object.keys(sceltaGps)) if (!dati.oggetto.immagini.some((i) => i.id === id)) delete sceltaGps[id];
    const righe = Object.keys(gpsLetti).filter((id) => sceltaGps[id]).map((id) => {
      const g = gpsLetti[id], s = sceltaGps[id];
      const on = el('input', { type: 'checkbox', checked: s.attivo });
      const prec = el('select', {}, el('option', { value: 'zona', selected: s.precisione === 'zona' }, t('registra.gps_zona')), el('option', { value: 'esatta', selected: s.precisione === 'esatta' }, t('registra.gps_esatta')));
      on.addEventListener('change', () => (s.attivo = on.checked));
      prec.addEventListener('change', () => (s.precisione = prec.value));
      return { id, on, prec, el: el('div', { class: 'gps-riga' }, el('label', {}, on, ' ', el('span', { class: 't-dato' }, id)), prec, el('span', { class: 't-dato secondario' }, `${g.lat.toFixed(5)}, ${g.lon.toFixed(5)}`)) };
    });
    bloccoGps.hidden = !righe.length;
    bloccoGps.replaceChildren(
      el('h3', { class: 't-sottotitolo' }, t('registra.gps_titolo')),
      el('p', { class: 't-testo' }, t('registra.gps_domanda')),
      ...righe.map((r) => r.el),
      righe.length > 1 ? el('button', { type: 'button', onclick: () => { const v = righe[0]; for (const r of righe) { r.on.checked = v.on.checked; r.prec.value = v.prec.value; sceltaGps[r.id] = { attivo: v.on.checked, precisione: v.prec.value }; } } }, t('registra.gps_tutte')) : null);
  }
  costruisciGps();

  const errGenerale = erroreCampo();
  const avanti = el('button', { type: 'button', class: 'primario' }, t('registra.avanti'));
  const val = (id) => $(`#${id}`)?.value?.trim() ?? '';
  const lista = (s, sep = ',') => s.split(sep).map((x) => x.trim()).filter(Boolean);

  async function salva() {
    errGenerale.textContent = ''; errLink.textContent = '';
    if (!tipo) { errTipo.textContent = `⚠ ${t('registra.manca_tipo')}`; bottoniTipo[0].focus(); return false; }
    if (!titoloValido(titolo.value)) { errTitolo.textContent = `⚠ ${t('registra.manca_titolo')}`; titolo.focus(); return false; }
    if (link.value.trim() && !/^https?:\/\/\S+\.\S+$/i.test(link.value.trim())) { errLink.textContent = `⚠ ${t('registra.link_non_valido')}`; link.hidden = false; link.focus(); return false; }
    const nd = dati.nativi.descrizione ?? {};
    const datazione = val('datazione'), anni = datazione.match(/\d{3,4}/g)?.map(Number) ?? [];
    const patch = {
      tipo, titolo: titolo.value, link: link.value.trim(), passo: 'b',
      descrizione: {
        ...(datazione !== (nd.datazione?.valore ?? '') ? { datazione: datazione ? { valore: datazione, da: anni[0] ?? null, a: anni.at(-1) ?? null, origine: 'utente' } : null } : {}),
        ...Object.fromEntries(CAMPI_LUOGO.filter((k) => val(k) !== (nd[k]?.valore ?? '')).map((k) => [k, val(k) ? { valore: val(k), origine: 'utente' } : null])),
        ...(val('descrizione') !== (nd.descrizione?.valore ?? '') ? { descrizione: val('descrizione') ? { valore: val('descrizione'), origine: 'utente' } : null } : {}),
        ...(val('autori') !== (nd.autori ?? []).map((a) => a.nome).join('\n') ? { autori: lista(val('autori'), '\n').map((nome) => ({ nome })) } : {}),
      },
      gps: Object.entries(sceltaGps).map(([id, s]) => ({ id, ...s })),
    };
    if (tipo === 'ObjA') patch.artefatto = { materiali: lista(val('materiali')), tecniche: lista(val('tecniche')), dimensioni: { ...(n.artefatto?.dimensioni ?? {}), testo: val('dimensioni') || null } };
    if (tipo === 'ObjF') patch.foto = { fotografo: val('fotografo') || null, supporto: val('supporto') || null, tecnica: val('tecnica_foto') || null, luogo_ripresa: val('luogo_ripresa') || null };
    try {
      aggiorna(dati, await api('PATCH', `/oggetti/${uid}/nativi`, patch));
      return true;
    } catch (e) { errGenerale.textContent = `⚠ ${e.message}`; return false; }
  }
  avanti.addEventListener('click', async () => { avanti.disabled = true; if (await salva()) vai({ uid, passo: 'c' }); avanti.disabled = false; });

  // Due colonne: a sinistra le immagini (colonne da 5 schede), a destra la scheda compilativa
  pagina.replaceChildren(testata,
    el('div', { class: 'area-registrazione' },
      sezImmagini,
      el('div', { class: 'colonna-compilativa' },
        el('section', { class: 'scheda-compilativa' },
          el('h2', { class: 't-sottotitolo testa-scheda' }, t('registra.metadati_nativi')),
          el('div', { class: 'obbligatori' },
            el('p', { class: 'titolo-gruppo' }, el('span', { class: 't-etichetta' }, t('registra.obbligatori')), contoObbligatori),
            rigaObbligatoria('tipo', t('registra.campo_tipo'), el('div', { class: 'scelte', title: t('registra.tipo_domanda') }, bottoniTipo), errTipo),
            rigaObbligatoria('titolo', t('registra.campo_titolo'), titolo, errTitolo)),
          el('div', { class: 'facoltativi' },
            el('p', { class: 'titolo-gruppo' }, el('span', { class: 't-etichetta' }, t('registra.facoltativi'))),
            riga(el('label', { for: 'link', class: 't-etichetta', title: t('registra.link_aiuto') }, t('registra.campo_link_breve')), mostraLink, link, errLink),
            altri),
          errGenerale,
          el('div', { class: 'navigazione' }, el('a', { href: '/registra/', class: 'pulsante' }, t('registra.indietro')), avanti)),
        bloccoGps)));
  aggiornaBlocchi();
  aggiornaObbligatori();
  (tipo ? titolo : bottoniTipo[0]).focus();
}

// ======================================================================== b. elaborazione grafica

/** Correzioni a pennello (frazioni dell'inquadratura vecchia) riportate sull'inquadratura nuova. */
function rimappaCorrezioni(correzioni, da, a) {
  const Lda = Math.max(da.w, da.h), La = Math.max(a.w, a.h);
  return (correzioni ?? []).map((c) => ({
    ...c, r: Number((c.r * Lda / La).toFixed(4)),
    punti: c.punti.map(([x, y]) => [Number(((da.x + x * da.w - a.x) / a.w).toFixed(4)), Number(((da.y + y * da.h - a.y) / a.h).toFixed(4))]),
  }));
}

/** Ritaglio nella card "Immagine": l'inquadratura dell'immagine di partenza (il master), scelta in una finestra. */
function contenutoRitaglio(dati, voce, { ricettaCorrente, riapri }) {
  const o = dati.oggetto;
  const nat = dati.nativi.immagini.find((i) => i.id === voce.id);
  const scheda = el('div', { class: 'ritaglio' });
  const intera = { x: 0, y: 0, w: nat.larghezza, h: nat.altezza };
  const attuale = voce.inquadratura ?? intera;
  const stato = erroreCampo();
  if (voce.derivata_da) {
    scheda.append(el('p', { class: 't-didascalia' }, `${t('registra.ritaglio_di')} ${voce.derivata_da}: ${t('registra.ritaglio_dettaglio')}`));
    return scheda;
  }
  async function applica(rett) {
    stato.textContent = `${t('registra.salvataggio_breve')}…`;
    try {
      const nuovi = await api('PUT', `/oggetti/${o.uid}/immagini/${voce.id}/inquadratura`, { rettangolo: rett });
      const r = structuredClone(ricettaCorrente());
      r.sfondo.correzioni = rimappaCorrezioni(r.sfondo.correzioni, attuale, rett ?? intera);
      aggiorna(dati, nuovi);
      riapri(r);
    } catch (e) { stato.textContent = `⚠ ${e.message}`; }
  }

  const apri = el('button', { type: 'button', class: 'primario' }, t('registra.ritaglia_apri'));
  apri.addEventListener('click', async () => {
    const info = el('p', { class: 't-dato', role: 'status' });
    const applicaBtn = el('button', { type: 'button', class: 'primario' }, t('registra.ritaglio_applica'));
    const sel = creaSelettore({
      src: `/api/oggetti/${o.uid}/originale?img=${voce.id}`, W: nat.larghezza, H: nat.altezza, alt: o.titolo, iniziale: attuale,
      onCambio: (r) => {
        applicaBtn.disabled = !r || r.w < 16 || r.h < 16;
        info.textContent = r ? `${r.w} × ${r.h} ${t('ritaglia.px_originale')}` : t('ritaglia.nessuna_selezione');
      },
    });
    const finestra = el('dialog', { class: 'finestra-pennello finestra-ritaglio' },
      el('header', {}, el('h2', { class: 't-sottotitolo' }, t('registra.ritaglio_titolo')),
        el('div', { class: 'azioni-scheda' }, el('button', { type: 'button', onclick: () => finestra.close() }, t('app.annulla')), applicaBtn)),
      el('div', { class: 'corpo-pennello' },
        el('div', { class: 'posto-maschera' }, sel.nodo),
        el('div', { class: 'strumenti' },
          el('p', { class: 't-didascalia' }, t('registra.ritaglio_aiuto')),
          info,
          el('button', { type: 'button', onclick: () => sel.imposta(intera) }, t('ritaglia.tutta')),
          dati.tassonomie[voce.id] ? el('p', { class: 'avviso t-didascalia' }, `⚠ ${t('registra.ritaglio_risalva')}`) : null)));
    finestra.addEventListener('close', () => finestra.remove());
    applicaBtn.addEventListener('click', () => {
      const r = sel.valore();
      finestra.close();
      const tutta = r.x === 0 && r.y === 0 && r.w === intera.w && r.h === intera.h;
      if (['x', 'y', 'w', 'h'].every((k) => r[k] === attuale[k])) return;
      applica(tutta ? null : r);
    });
    document.body.append(finestra);
    finestra.showModal();
  });

  scheda.append(
    el('div', { class: 'azioni-scheda' }, apri,
      voce.inquadratura ? el('button', { type: 'button', onclick: () => applica(null) }, t('registra.immagine_intera_usa')) : null,
      el('span', { class: 't-didascalia' }, `${voce.inquadratura ? t('registra.inquadrata') : t('registra.immagine_intera')} · `, el('span', { class: 't-dato' }, `${attuale.w} × ${attuale.h} ${t('ritaglia.px_originale')}`))),
    stato);
  return scheda;
}

/** Ricette in lavorazione, non ancora salvate: restano mentre si passa da un'immagine all'altra. */
const bozze = new Map(); // `${uid}/${id}` → ricetta
const sostanza = (r) => r && JSON.stringify([r.sfondo?.attivo && r.sfondo, r.globali, r.quadranti]);

async function passoC(dati, attiva, ricettaInCorso) {
  const { oggetto: o } = dati;
  const corrente = (o.immagini.some((i) => i.id === attiva) && attiva) || o.immagini.find((i) => !dati.tassonomie[i.id])?.id || o.immagini[0].id;
  const voceCorrente = o.immagini.find((i) => i.id === corrente);
  const chiave = (id) => `${o.uid}/${id}`;
  const stato = el('p', { class: 't-didascalia', role: 'status' });
  const barra = el('progress', { max: 1, value: 0, hidden: true });
  const contenitore = el('div', { class: 'editor' });
  const avanti = el('button', { type: 'button', class: 'primario' }, t('registra.avanti'));

  // stesso aspetto del menu a schede
  const schede = el('nav', { class: 'schede-nav schede-immagini', 'aria-label': t('registra.immagini') }, o.immagini.map((i) => el('a', {
    href: `?uid=${o.uid}&passo=c`, 'aria-current': i.id === corrente ? 'page' : null, onclick: (e) => { e.preventDefault(); if (i.id !== corrente) cambia(i.id); },
  }, el('span', { class: 't-dato' }, i.id), ' ', el('span', { class: 't-didascalia' },
    bozze.has(chiave(i.id)) ? t('registra.modificata') : dati.tassonomie[i.id] ? t('registra.salvata') : t('registra.da_fare')))));

  pagina.replaceChildren(intestazioneOggetto(dati, 'c'),
    schede, contenitore,
    el('div', { class: 'navigazione' }, el('button', { type: 'button', onclick: () => vai({ uid: o.uid, passo: 'b' }) }, t('registra.indietro')),
      el('span', { class: 'azioni-c' }, barra, stato, avanti)));

  const caricaImmagine = (id) => caricaMaster(o, o.immagini.find((i) => i.id === id)).catch(() => { throw new Error(t('registra.non_si_apre')); });

  // un ritaglio parte dalla ricetta della sua immagine intera (senza le correzioni a pennello, che valgono solo lì)
  const senzaPennello = (base) => {
    const r = structuredClone(base);
    if (r.sfondo) r.sfondo.correzioni = [];
    delete r.creato_da; delete r.creato_il;
    return r;
  };
  const daSorgente = (id) => {
    const v = o.immagini.find((i) => i.id === id), base = v?.derivata_da && (bozze.get(chiave(v.derivata_da)) ?? dati.tassonomie[v.derivata_da]);
    return base ? senzaPennello(base) : undefined;
  };
  let editor = null;
  const ritaglio = contenutoRitaglio(dati, voceCorrente, {
    ricettaCorrente: () => editor.ricetta(),
    riapri: (r) => { bozze.delete(chiave(corrente)); editor.distruggi(); editorAttivo = null; passoC(dati, corrente, r); },
  });
  editorAttivo = editor = await creaEditor(contenitore, { ricetta: ricettaInCorso ?? bozze.get(chiave(corrente)) ?? dati.tassonomie[corrente] ?? daSorgente(corrente), immagine: ritaglio });
  await editor.carica(await caricaImmagine(corrente));

  const salvaCon = (ed, id) => salvaTassonomie(o, o.immagini.find((i) => i.id === id), ed, (x) => (barra.value = x));

  /** Un'immagine che non è sullo schermo si calcola con un editor nascosto. */
  async function salvaNascosta(id, ricetta) {
    const nascosto = el('div', { hidden: true });
    document.body.append(nascosto);
    const ed = await creaEditor(nascosto, { ricetta });
    try { await ed.carica(await caricaImmagine(id)); return await salvaCon(ed, id); }
    finally { ed.distruggi(); nascosto.remove(); }
  }

  /**
   * Avanti salva tutto: l'immagine sullo schermo con le regolazioni attuali (se cambiate), le altre
   * immagini lasciate a metà, e quelle mai salvate con la stessa ricetta (senza pennello).
   */
  avanti.addEventListener('click', async () => {
    avanti.disabled = true; barra.hidden = false; barra.value = 0;
    try {
      const attuale = editor.ricetta();
      if (sostanza(attuale) !== sostanza(dati.tassonomie[corrente]) || !dati.tassonomie[corrente]) {
        stato.textContent = `${t('registra.salvataggio')}: ${corrente}…`;
        aggiorna(dati, await salvaCon(editor, corrente));
      }
      bozze.delete(chiave(corrente));
      for (const i of o.immagini) {
        if (i.id === corrente) continue;
        const bozza = bozze.get(chiave(i.id));
        if (!bozza && dati.tassonomie[i.id]) continue;
        stato.textContent = `${t('registra.salvataggio')}: ${i.id}…`;
        barra.value = 0;
        aggiorna(dati, await salvaNascosta(i.id, bozza ?? daSorgente(i.id) ?? senzaPennello(attuale)));
        bozze.delete(chiave(i.id));
      }
      editor.distruggi(); editorAttivo = null;
      vai({ uid: o.uid, passo: 'd' });
    } catch (e) {
      stato.replaceChildren(msg(e.message)); barra.hidden = true; avanti.disabled = false;
    }
  });

  function cambia(id) {
    const r = editor.ricetta();
    if (sostanza(r) !== sostanza(dati.tassonomie[corrente])) bozze.set(chiave(corrente), structuredClone(r));
    editor.distruggi(); editorAttivo = null; passoC(dati, id);
  }
}

// ======================================================================== c. catalogazione

/** Scheda riassuntiva: i dati raccolti fin qui e le immagini create, in piccolo. */
function riepilogo(dati) {
  const { oggetto: o, nativi: n } = dati;
  const d = n.descrizione ?? {};
  const voci = [
    [t('registra.riep_codice'), el('span', { class: 't-dato' }, o.codice)],
    [t('registra.campo_titolo'), o.titolo],
    [t('registra.riep_tipo'), o.tipo_confermato ? t(`registra.tipo_${o.tipo.slice(-1)}`) : null],
    [t('registra.riep_fonte'), n.fonte?.url ? el('a', { href: n.fonte.url, target: '_blank', rel: 'noopener' }, n.fonte.nome ?? n.fonte.url) : n.fonte?.nome],
    [t('registra.datazione'), d.datazione?.valore],
    ...CAMPI_LUOGO.map((k) => [t(`registra.${k}`), d[k]?.valore]),
    [t('registra.riep_autori'), (d.autori ?? []).map((a) => a.nome).join(', ')],
    [t('registra.riep_materiali'), [...(n.artefatto?.materiali ?? []), ...(n.artefatto?.tecniche ?? [])].join(', ')],
    [t('registra.dimensioni'), n.artefatto?.dimensioni?.testo],
    [t('registra.fotografo'), n.foto?.fotografo],
    [t('registra.descrizione'), d.descrizione?.valore ? el('span', { class: 'descrizione-breve' }, d.descrizione.valore) : null],
  ].filter(([, v]) => v);
  return el('aside', { class: 'riepilogo' },
    el('h3', { class: 't-sottotitolo' }, t('registra.riepilogo')),
    el('dl', { class: 'dati-riepilogo' }, voci.flatMap(([k, v]) => [el('dt', { class: 't-etichetta' }, k), el('dd', { class: 't-testo' }, v)])),
    el('h4', { class: 't-etichetta titolo-immagini' }, t('registra.immagini_create')),
    el('div', { class: 'immagini-riepilogo' }, o.immagini.map((i) => el('div', { class: 'riga-riepilogo' },
      el('span', { class: 't-dato' }, i.id, i.uscita ? el('span', { class: 't-didascalia uscita' }, `${i.uscita.larghezza} × ${i.uscita.altezza} px`, el('br'), `${t('registra.stampa_max')} ${String(i.uscita.stampa_max_cm).replace('.', ',')} cm`) : null),
      el('div', { class: 'tris' }, QUADRANTI.map((q) => dati.tassonomie[i.id]
        ? el('img', { src: `/file/${o.uid}/web/${i.id}/${q}.webp?r=${o.revisione}`, alt: `${i.id} ${q}`, title: q, class: 'carta', loading: 'lazy' })
        : el('span', { class: 'vuota t-didascalia' }, '—')))))),
    el('button', { type: 'button', class: 'piccolo', onclick: () => vai({ uid: o.uid, passo: 'b' }) }, t('registra.modifica_dati')));
}

async function passoD(dati) {
  const { oggetto: o } = dati;
  const campi = (await api('GET', '/campi')).campi;
  const agg = structuredClone(dati.aggiunti);
  const stato = el('span', { class: 't-didascalia', role: 'status' });
  let timer = null;
  const salvaPresto = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        aggiorna(dati, await api('PUT', `/oggetti/${o.uid}/aggiunti`, { oggetto: agg.oggetto, immagini: agg.immagini, passo: 'd' }));
        // i campi nuovi salvati ora sono nel catalogo: la loro × passa alla cancellazione globale
        const salvati = (await api('GET', '/campi')).campi;
        for (const k of Object.keys(campi)) if (campi[k].solo_qui && salvati[k]) delete campi[k].solo_qui;
        stato.textContent = t('registra.salvato_auto');
      }
      catch (e) { stato.textContent = `⚠ ${e.message}`; }
    }, 500);
  };

  // × su un campo del catalogo: prima si salvano i tag in sospeso, poi la cancellazione globale (con avviso)
  const cancellaCampo = async (c) => {
    clearTimeout(timer);
    try {
      await api('PUT', `/oggetti/${o.uid}/aggiunti`, { oggetto: agg.oggetto, immagini: agg.immagini, passo: 'd' });
      if (await cancellaCampoGlobale(campi, c)) mostraOggetto(o.uid, 'd');
    } catch (e) { stato.textContent = `⚠ ${e.message}`; }
  };
  const bloccoTag = (blocco, livello) => creaBloccoTag(campi, blocco, livello, salvaPresto, cancellaCampo);

  const copertina = (id) => `/file/${o.uid}/web/${id}/${quadranteValido(o.copertina?.quadrante ?? 'silhouette-piena')}.webp?r=${o.revisione}`;

  const concludi = el('button', { type: 'button', class: 'primario' }, t('registra.concludi'));
  const errore = erroreCampo();
  concludi.addEventListener('click', async () => {
    concludi.disabled = true;
    clearTimeout(timer);
    try {
      await api('PUT', `/oggetti/${o.uid}/aggiunti`, { oggetto: agg.oggetto, immagini: agg.immagini, passo: 'd' });
      const r = await api('POST', `/oggetti/${o.uid}/concludi`);
      fatto(r);
    } catch (e) { errore.textContent = `⚠ ${e.message}`; concludi.disabled = false; }
  });

  // A sinistra i dati raccolti (solo lettura); a destra i tag, un blocco per tutto l'oggetto e uno per immagine
  pagina.replaceChildren(intestazioneOggetto(dati, 'd'),
    el('div', { class: 'catalogazione' },
      riepilogo(dati),
      el('div', { class: 'colonna-tag' },
        el('p', { class: 't-didascalia' }, t('registra.d_intro')),
        el('section', { class: 'tag-blocco scheda-tag' },
          el('h3', { class: 't-sottotitolo' }, t('registra.livello_oggetto')),
          bloccoTag(agg.oggetto, 'oggetto')),
        ...o.immagini.map((i) => {
          agg.immagini[i.id] ??= {};
          return el('section', { class: 'tag-blocco scheda-tag' },
            el('header', { class: 'testa-tag-immagine' },
              dati.tassonomie[i.id] ? el('img', { src: copertina(i.id), alt: i.id, class: 'carta miniatura-tag' }) : el('span', { class: 'miniatura-tag vuota', 'aria-hidden': 'true' }),
              el('div', {}, el('h3', { class: 't-sottotitolo' }, i.id),
                i.derivata_da ? null : el('a', { href: `/ritaglia/?uid=${o.uid}&img=${i.id}`, class: 't-didascalia' }, t('registra.ritaglia')))),
            bloccoTag(agg.immagini[i.id], 'immagine'));
        }))),
    errore,
    el('div', { class: 'navigazione' }, el('button', { type: 'button', onclick: () => vai({ uid: o.uid, passo: 'c' }) }, t('registra.indietro')), el('span', {}, stato, ' ', concludi)));
}

function fatto(dati) {
  const { oggetto: o } = dati;
  const c = o.copertina;
  pagina.replaceChildren(el('section', { class: 'fatto' },
    el('p', { class: 't-dato' }, o.codice),
    el('h1', { class: 't-titolo' }, t('registra.fatto_titolo')),
    el('p', { class: 't-sottotitolo' }, o.titolo),
    c ? el('img', { src: `/file/${o.uid}/web/${c.immagine}/${c.quadrante}.webp?r=${o.revisione}`, alt: o.titolo, class: 'carta' }) : null,
    el('p', { class: 't-testo' }, t('registra.fatto_testo')),
    el('p', { class: 't-dato secondario' }, `archivio/registrati/${dati.cartella}/`),
    el('div', { class: 'azioni' },
      el('a', { href: '/registra/', class: 'pulsante primario' }, t('registra.un_altro')),
      el('a', { href: '/', class: 'pulsante' }, t('registra.home')))));
}

void imp;
avvia();
