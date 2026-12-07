// Registrazione di un oggetto (tappa 2): caricamento → a. immagini → b. nativi → c. tassonomie → d. tag.
// Ogni passo scrive subito su disco; un oggetto interrotto si riprende dal primo dato mancante.
//
// Indirizzi:  /registra/                    elenco (in arrivo + da completare) e caricamento
//             /registra/?candidato=<id>     passo a, prima che l'oggetto esista
//             /registra/?uid=<uid>&passo=b  passi b, c, d
//             /registra/?unisci=<id>        cartella registrata altrove: confronta, importa o unisci (tappa 6)

import { intestazione, t, $, el, api } from '/comune.js';
import { titoloValido } from '/shared/schema/schema.js';
import { creaEditor } from '/tassonomie/editor.js';
import { QUADRANTI } from '/shared/tassonomie/ricette.js';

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

  const scheda = (c) => c.tipo_cartella === 'registrata' ? el('article', { class: 'scheda pannello' },
    c.copertina ? el('img', { src: `/api/candidati/miniatura?id=${encodeURIComponent(c.id)}&file=${encodeURIComponent(c.copertina)}`, alt: '', loading: 'lazy' }) : null,
    el('span', { class: 't-dato' }, c.oggetto.codice),
    el('span', { class: 't-testo t-evidenza' }, c.oggetto.titolo),
    el('span', { class: 't-didascalia' }, `${t('registra.registrata_altrove')} · ${c.oggetto.modificato_da ?? ''}`),
    el('button', { type: 'button', class: 'primario', onclick: () => vai({ unisci: c.id }) }, t('registra.confronta'))) : el('article', { class: 'scheda pannello' },
    el('img', { src: `/api/candidati/miniatura?id=${encodeURIComponent(c.id)}&file=${encodeURIComponent(c.principale)}`, alt: '', loading: 'lazy' }),
    el('span', { class: 't-testo t-evidenza' }, c.proposta.titolo || c.id),
    el('span', { class: 't-didascalia' }, `${c.immagini.length} ${t(c.immagini.length === 1 ? 'registra.immagini_1' : 'registra.immagini_n')} · ${c.proposta.provenienza}`),
    el('button', { type: 'button', class: 'primario', onclick: () => vai({ candidato: c.id }) }, t('registra.registra')));
  const sospeso = (o) => el('article', { class: 'scheda pannello' },
    o.copertina ? el('img', { src: o.copertina, alt: '', loading: 'lazy' }) : null,
    el('span', { class: 't-dato' }, o.codice),
    el('span', { class: 't-testo t-evidenza' }, o.titolo),
    el('span', { class: 't-didascalia' }, `${t('registra.passo')} ${o.passo ?? 'a'}`),
    el('button', { type: 'button', onclick: () => vai({ uid: o.uid }) }, t('registra.riprendi')));

  pagina.replaceChildren(
    el('div', { class: 'intro' }, el('h1', { class: 't-titolo' }, t('registra.titolo')), el('p', { class: 't-didascalia' }, t('registra.intro'))),
    zona,
    el('section', { class: 'sezione' }, el('h2', { class: 't-sottotitolo' }, t('registra.da_completare')),
      sospesi.length ? el('div', { class: 'elenco' }, sospesi.map(sospeso)) : el('p', { class: 't-didascalia' }, t('registra.nessuna_da_completare'))),
    el('section', { class: 'sezione' }, el('h2', { class: 't-sottotitolo' }, t('registra.in_arrivo')),
      candidati.length ? el('div', { class: 'elenco' }, candidati.map(scheda)) : el('p', { class: 't-didascalia' }, t('registra.nessun_candidato'))));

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

function testataOggetto({ codice, titolo, passo, controllo, uid }) {
  const passi = ['a', 'b', 'c', 'd'].map((p) => el('button', {
    type: 'button', 'aria-pressed': String(p === passo), disabled: !uid || p === 'a',
    onclick: () => vai({ uid, passo: p }),
  }, t(`registra.passi.${p}`)));
  const ob = controllo?.obbligatori ?? { fatti: 0, totale: 4 };
  return el('header', { class: 'testata-oggetto' },
    el('div', {}, el('p', { class: 't-dato secondario' }, codice ?? '—'), el('h1', { class: 't-titolo' }, titolo ?? t('registra.titolo'))),
    el('div', { class: 'completezza' },
      el('span', { class: 't-didascalia' }, `${t('registra.obbligatori')}: `, el('span', { class: 't-dato' }, `${ob.fatti} ${t('registra.di')} ${ob.totale}`)),
      controllo ? el('span', { class: 't-didascalia' }, `${t('registra.pronto_sito')}: ${controllo.pubblicabile ? t('registra.si') : t('registra.no')}`) : null),
    el('nav', { class: 'passi', 'aria-label': t('registra.passo') }, passi));
}

// ======================================================================== passo a: immagini

async function passoA(id) {
  const c = await api('GET', `/candidati/analisi?id=${encodeURIComponent(id)}`);
  if (c.tipo_cartella === 'registrata') { history.replaceState(null, '', `?unisci=${encodeURIComponent(id)}`); return unisci(id); }
  const scelte = new Set(c.immagini);
  let principale = c.principale;
  const errore = erroreCampo();
  const avanti = el('button', { type: 'button', class: 'primario' }, t('registra.avanti'));
  const aggiornaAvanti = () => { avanti.disabled = !scelte.size; errore.textContent = scelte.size ? '' : `⚠ ${t('registra.manca_immagine')}`; };

  const griglia = el('div', { class: 'griglia-immagini' }, c.immagini.map((f) => {
    const img = el('img', { src: `/api/candidati/miniatura?id=${encodeURIComponent(id)}&file=${encodeURIComponent(f)}`, alt: f });
    const nota = el('p', { class: 't-didascalia' });
    const incl = el('input', { type: 'checkbox', checked: true });
    const princ = el('input', { type: 'radio', name: 'principale', checked: f === principale });
    img.addEventListener('error', () => { nota.textContent = `⚠ ${t('registra.non_si_apre')}`; incl.checked = false; incl.disabled = true; princ.disabled = true; scelte.delete(f); aggiornaAvanti(); });
    incl.addEventListener('change', () => { incl.checked ? scelte.add(f) : scelte.delete(f); aggiornaAvanti(); });
    princ.addEventListener('change', () => { principale = f; });
    return el('figure', { class: 'immagine-candidata pannello' }, img,
      el('figcaption', { class: 't-dato' }, f), nota,
      el('label', { class: 't-didascalia' }, incl, t('registra.includi')),
      el('label', { class: 't-didascalia' }, princ, t('registra.principale')));
  }));

  avanti.addEventListener('click', async () => {
    avanti.disabled = true;
    try {
      const r = await api('POST', '/oggetti', { candidato: id, immagini: c.immagini.filter((f) => scelte.has(f)), principale, modo: c.tipo_cartella === 'candidato-minimo' ? 'manuale' : 'cartella' });
      history.replaceState(null, '', '/registra/');
      vai({ uid: r.oggetto.uid, passo: 'b' });
    } catch (e) { errore.textContent = `⚠ ${e.message}`; avanti.disabled = false; }
  });

  pagina.replaceChildren(
    testataOggetto({ titolo: c.proposta.titolo, passo: 'a' }),
    el('h2', { class: 't-sottotitolo' }, t('registra.passi.a')),
    el('p', { class: 't-didascalia' }, t('registra.a_intro')),
    ...c.avvisi.map(msg),
    griglia, errore,
    el('div', { class: 'navigazione' }, el('a', { href: '/registra/', class: 'pulsante' }, t('registra.indietro')), avanti));
  aggiornaAvanti();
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
  if (passo === 'b') return passoB(dati);
  if (passo === 'c') return passoC(dati);
  return passoD(dati);
}

const intestazioneOggetto = (dati, passo) => testataOggetto({
  uid: dati.oggetto.uid, codice: dati.oggetto.codice, titolo: dati.oggetto.titolo, passo, controllo: dati.controllo,
});

// ======================================================================== passo b: metadati nativi

async function passoB(dati) {
  const { oggetto: o, nativi: n } = dati;
  const [provenienze, gpsLetti] = await Promise.all([api('GET', '/provenienze'), api('GET', `/oggetti/${o.uid}/gps`)]);
  let tipo = o.tipo_confermato ? o.tipo : null;
  const proposto = o.tipo_confermato ? null : (o.tipo_proposto ?? null);
  const etichettaOrigine = (orig) => (orig ? el('span', { class: 't-didascalia' }, t(`registra.origine.${orig}`)) : null);

  // --- tipo: due pulsanti grandi, mai accettato in silenzio
  const errTipo = erroreCampo();
  const bottoniTipo = ['ObjA', 'ObjF'].map((k) => el('button', {
    type: 'button', 'aria-pressed': String(tipo === k), class: k === proposto ? 'proposto' : null,
    onclick: async () => {
      tipo = k; bottoniTipo.forEach((b, i) => b.setAttribute('aria-pressed', String(['ObjA', 'ObjF'][i] === k)));
      errTipo.textContent = '';
      aggiornaBlocchi();
      try {
        Object.assign(dati, await api('PATCH', `/oggetti/${o.uid}/nativi`, { tipo: k }));
        ricostruisciTestata();
        // per una foto la data di ripresa (EXIF) diventa la datazione proposta
        const dz = dati.nativi.descrizione?.datazione;
        if (dz && !$('#datazione').value) { $('#datazione').value = dz.valore; Object.assign(d, { datazione: dz }); origineDatazione.replaceChildren(t(`registra.origine.${dz.origine}`)); }
      } catch (e) { errTipo.textContent = `⚠ ${e.message}`; }
    },
  }, el('span', { class: 't-sottotitolo' }, t(`registra.tipo_${k.slice(-1)}`)),
    el('span', { class: 't-didascalia' }, t(`registra.tipo_${k.slice(-1)}_esempio`)),
    k === proposto ? el('span', { class: 't-didascalia t-evidenza' }, t('registra.tipo_proposto')) : null));

  // --- titolo
  const errTitolo = erroreCampo();
  const titolo = el('input', { type: 'text', id: 'titolo', value: o.titolo, required: true, class: 'obbligatorio', maxlength: 120 });
  titolo.addEventListener('input', () => { errTitolo.textContent = titoloValido(titolo.value) ? '' : `⚠ ${t('registra.manca_titolo')}`; });

  // --- provenienza
  const prov = el('select', { id: 'provenienza' }, Object.entries(provenienze.provenienze).map(([k, v]) => el('option', { value: k, selected: k === n.fonte?.sigla }, `${k} · ${v.nome}`)));

  // --- altri dati (facoltativi), divisi per tipo
  const d = n.descrizione ?? {};
  const testo = (id, etichetta, valore, attr = {}) => el('div', { class: 'campo' }, el('label', { for: id, class: 't-didascalia' }, etichetta), el('input', { type: 'text', id, value: valore ?? '', ...attr }));
  const area = (id, etichetta, valore) => el('div', { class: 'campo' }, el('label', { for: id, class: 't-didascalia' }, etichetta), el('textarea', { id }, valore ?? ''));
  const bloccoA = el('div', { class: 'altri' },
    testo('materiali', t('registra.materiali'), (n.artefatto?.materiali ?? []).join(', ')),
    testo('tecniche', t('registra.tecniche'), (n.artefatto?.tecniche ?? []).join(', ')),
    testo('dimensioni', t('registra.dimensioni'), n.artefatto?.dimensioni?.testo));
  const bloccoF = el('div', { class: 'altri' },
    testo('fotografo', t('registra.fotografo'), n.foto?.fotografo),
    testo('supporto', t('registra.supporto'), n.foto?.supporto),
    testo('tecnica_foto', t('registra.tecnica_foto'), n.foto?.tecnica),
    testo('luogo_ripresa', t('registra.luogo_ripresa'), n.foto?.luogo_ripresa));
  const aggiornaBlocchi = () => { bloccoA.hidden = tipo !== 'ObjA'; bloccoF.hidden = tipo !== 'ObjF'; };
  const origineDatazione = el('span', { class: 't-didascalia' }, d.datazione?.origine ? t(`registra.origine.${d.datazione.origine}`) : '');
  const altri = el('details', { class: 'pannello altri' },
    el('summary', { class: 't-testo t-evidenza' }, t('registra.altri_dati')),
    el('div', { class: 'campo' }, el('span', { class: 'etichetta' }, el('label', { for: 'datazione', class: 't-didascalia' }, t('registra.datazione')), origineDatazione),
      el('input', { type: 'text', id: 'datazione', value: d.datazione?.valore ?? '' })),
    testo('luogo', t('registra.luogo'), d.luogo?.valore),
    area('descrizione', t('registra.descrizione'), d.descrizione?.valore),
    area('autori', t('registra.autori'), (d.autori ?? []).map((a) => a.nome).join('\n')),
    bloccoA, bloccoF);

  // --- diritti: obbligatori solo per pubblicare
  const personale = n.fonte?.tipo === 'personale';
  const valoreMio = t('registra.diritti_mio_valore');
  const diritti = personale
    ? el('label', { class: 't-testo' }, el('input', { type: 'checkbox', id: 'diritti', checked: n.fonte?.diritti_immagini === valoreMio }), ' ', t('registra.diritti_mio'))
    : el('input', { type: 'text', id: 'diritti', value: n.fonte?.diritti_immagini ?? '' });

  // --- GPS (D6): compare solo se almeno un'immagine lo contiene; spento di default
  const conGps = Object.keys(gpsLetti);
  const sceltaGps = Object.fromEntries(o.immagini.map((i) => {
    const salvato = n.immagini.find((x) => x.id === i.id)?.gps;
    return [i.id, { attivo: !!salvato, precisione: salvato?.precisione ?? 'zona' }];
  }));
  const righeGps = conGps.map((id) => {
    const g = gpsLetti[id], s = sceltaGps[id];
    const on = el('input', { type: 'checkbox', checked: s.attivo });
    const prec = el('select', {}, el('option', { value: 'zona', selected: s.precisione === 'zona' }, t('registra.gps_zona')), el('option', { value: 'esatta', selected: s.precisione === 'esatta' }, t('registra.gps_esatta')));
    on.addEventListener('change', () => (s.attivo = on.checked));
    prec.addEventListener('change', () => (s.precisione = prec.value));
    return { id, on, prec, el: el('div', { class: 'gps-riga' }, el('label', {}, on, ' ', el('span', { class: 't-dato' }, id)), prec, el('span', { class: 't-dato secondario' }, `${g.lat.toFixed(5)}, ${g.lon.toFixed(5)}`)) };
  });
  const bloccoGps = conGps.length ? el('section', { class: 'pannello gps' },
    el('h3', { class: 't-sottotitolo' }, t('registra.gps_titolo')),
    el('p', { class: 't-testo' }, t('registra.gps_domanda')),
    righeGps.map((r) => r.el),
    righeGps.length > 1 ? el('button', { type: 'button', onclick: () => { const v = righeGps[0]; for (const r of righeGps) { r.on.checked = v.on.checked; r.prec.value = v.prec.value; sceltaGps[r.id] = { attivo: v.on.checked, precisione: v.prec.value }; } } }, t('registra.gps_tutte')) : null) : null;

  // --- rilevato dai file
  const rilevato = el('details', { class: 'pannello altri' }, el('summary', { class: 't-didascalia' }, t('registra.rilevato')),
    el('table', { class: 'tabella-rilevato t-dato' }, n.immagini.map((i) => {
      const m = o.immagini.find((x) => x.id === i.id)?.master;
      return el('tr', {},
        el('th', {}, i.id), el('td', {}, i.file_originale),
        el('td', {}, `${i.larghezza} × ${i.altezza} px`),
        el('td', {}, `${t('registra.qualita')} ${i.qualita} · ${t('registra.stampa_max')} ${String(i.stampa_max_cm).replace('.', ',')} cm${m?.ridotto ? ` · ${t('registra.master_ridotto')}` : ''}`),
        el('td', {}, [i.data_ripresa ? `${t('registra.data_ripresa')} ${i.data_ripresa.replace('T', ' ').slice(0, 16)}` : null, i.fotocamera].filter(Boolean).join(' · ')));
    })));

  const errGenerale = erroreCampo();
  const avanti = el('button', { type: 'button', class: 'primario' }, t('registra.avanti'));
  const val = (id) => $(`#${id}`)?.value?.trim() ?? '';
  const lista = (s, sep = ',') => s.split(sep).map((x) => x.trim()).filter(Boolean);

  async function salva() {
    errGenerale.textContent = '';
    if (!tipo) { errTipo.textContent = `⚠ ${t('registra.manca_tipo')}`; bottoniTipo[0].focus(); return false; }
    if (!titoloValido(titolo.value)) { errTitolo.textContent = `⚠ ${t('registra.manca_titolo')}`; titolo.focus(); return false; }
    const datazione = val('datazione'), anni = datazione.match(/\d{3,4}/g)?.map(Number) ?? [];
    const patch = {
      tipo, titolo: titolo.value, provenienza: prov.value, passo: 'b',
      descrizione: {
        ...(datazione !== (d.datazione?.valore ?? '') ? { datazione: datazione ? { valore: datazione, da: anni[0] ?? null, a: anni.at(-1) ?? null, origine: 'utente' } : null } : {}),
        ...(val('luogo') !== (d.luogo?.valore ?? '') ? { luogo: val('luogo') ? { valore: val('luogo'), origine: 'utente' } : null } : {}),
        ...(val('descrizione') !== (d.descrizione?.valore ?? '') ? { descrizione: val('descrizione') ? { valore: val('descrizione'), origine: 'utente' } : null } : {}),
        ...(val('autori') !== (d.autori ?? []).map((a) => a.nome).join('\n') ? { autori: lista(val('autori'), '\n').map((nome) => ({ nome })) } : {}),
      },
      fonte: { diritti_immagini: personale ? ($('#diritti').checked ? valoreMio : null) : (val('diritti') || null) },
      gps: Object.entries(sceltaGps).map(([id, s]) => ({ id, ...s })),
    };
    if (tipo === 'ObjA') patch.artefatto = { materiali: lista(val('materiali')), tecniche: lista(val('tecniche')), dimensioni: { ...(n.artefatto?.dimensioni ?? {}), testo: val('dimensioni') || null } };
    if (tipo === 'ObjF') patch.foto = { fotografo: val('fotografo') || null, supporto: val('supporto') || null, tecnica: val('tecnica_foto') || null, luogo_ripresa: val('luogo_ripresa') || null };
    try {
      Object.assign(dati, await api('PATCH', `/oggetti/${o.uid}/nativi`, patch));
      return true;
    } catch (e) { errGenerale.textContent = `⚠ ${e.message}`; return false; }
  }
  avanti.addEventListener('click', async () => { avanti.disabled = true; if (await salva()) vai({ uid: o.uid, passo: 'c' }); avanti.disabled = false; });

  let testata = intestazioneOggetto(dati, 'b');
  const ricostruisciTestata = () => { const nuova = intestazioneOggetto(dati, 'b'); testata.replaceWith(nuova); testata = nuova; };

  pagina.replaceChildren(testata,
    el('div', { class: 'modulo' },
      el('h2', { class: 't-sottotitolo' }, t('registra.passi.b')),
      el('div', { class: 'campo' }, el('span', { class: 't-testo t-evidenza' }, `${t('registra.tipo_domanda')} *`), el('div', { class: 'tipi' }, bottoniTipo), errTipo),
      el('div', { class: 'campo' }, el('span', { class: 'etichetta' }, el('label', { for: 'titolo', class: 't-didascalia' }, `${t('registra.campo_titolo')} *`), etichettaOrigine(n.descrizione?.titolo?.origine)), titolo, errTitolo),
      el('div', { class: 'campo' }, el('span', { class: 't-didascalia' }, `${t('registra.campo_archivista')} *`), el('input', { type: 'text', value: n.registrazione.archivista, readonly: true })),
      el('div', { class: 'campo' }, el('label', { for: 'provenienza', class: 't-didascalia' }, t('registra.campo_provenienza')), prov),
      el('div', { class: 'campo' }, el('label', { for: 'diritti', class: 't-didascalia' }, t('registra.diritti')), diritti, el('p', { class: 't-didascalia' }, t('registra.diritti_aiuto'))),
      bloccoGps, altri, rilevato, errGenerale,
      el('div', { class: 'navigazione' }, el('a', { href: '/registra/', class: 'pulsante' }, t('registra.indietro')), avanti)));
  aggiornaBlocchi();
  (tipo ? titolo : bottoniTipo[0]).focus();
}

// ======================================================================== passo c: tassonomie

async function passoC(dati, attiva) {
  const { oggetto: o } = dati;
  const corrente = attiva ?? o.immagini.find((i) => !dati.tassonomie[i.id])?.id ?? o.immagini[0].id;
  const stato = el('p', { class: 't-didascalia', role: 'status' });
  const barra = el('progress', { max: 1, value: 0, hidden: true });
  const contenitore = el('div', { class: 'editor' });
  const avanti = el('button', { type: 'button', class: 'primario', disabled: dati.controllo.senza_tassonomie.length > 0 }, t('registra.avanti'));
  avanti.addEventListener('click', () => vai({ uid: o.uid, passo: 'd' }));

  const schede = el('div', { class: 'schede-immagini' }, o.immagini.map((i) => el('button', {
    type: 'button', 'aria-pressed': String(i.id === corrente), onclick: () => cambia(i.id),
  }, el('span', { class: 't-dato' }, i.id), el('span', { class: 't-didascalia' }, dati.tassonomie[i.id] ? t('registra.salvata') : t('registra.da_fare')))));

  const salvaUna = el('button', { type: 'button', class: 'primario' }, t('registra.salva_immagine'));
  const salvaTutte = el('button', { type: 'button' }, t('registra.salva_tutte'));
  salvaTutte.hidden = o.immagini.filter((i) => !dati.tassonomie[i.id] && i.id !== corrente).length === 0;

  pagina.replaceChildren(intestazioneOggetto(dati, 'c'),
    el('h2', { class: 't-sottotitolo' }, t('registra.passi.c')),
    el('p', { class: 't-didascalia' }, t('registra.c_intro')),
    schede, contenitore,
    el('div', { class: 'azioni-c' }, salvaUna, salvaTutte, barra, stato),
    el('div', { class: 'navigazione' }, el('button', { type: 'button', onclick: () => vai({ uid: o.uid, passo: 'b' }) }, t('registra.indietro')), avanti));

  const caricaImmagine = async (id) => {
    const voce = o.immagini.find((i) => i.id === id);
    const r = await fetch(`/file/${o.uid}/${voce.master.file}`);
    if (!r.ok) throw new Error(t('registra.non_si_apre'));
    return createImageBitmap(await r.blob(), { imageOrientation: 'from-image' });
  };

  // un ritaglio parte dalla ricetta della sua immagine intera (senza le correzioni a pennello, che valgono solo lì)
  const daSorgente = (id) => {
    const v = o.immagini.find((i) => i.id === id), base = v?.derivata_da && dati.tassonomie[v.derivata_da];
    if (!base) return undefined;
    const r = structuredClone(base);
    if (r.sfondo) r.sfondo.correzioni = [];
    delete r.creato_da; delete r.creato_il;
    return r;
  };
  editorAttivo = await creaEditor(contenitore, { ricetta: dati.tassonomie[corrente] ?? daSorgente(corrente) });
  const editor = editorAttivo;
  await editor.carica(await caricaImmagine(corrente));

  /** Calcola a piena risoluzione con l'editor dato e invia tutto al server. */
  async function salvaCon(ed, id) {
    const v = o.immagini.find((i) => i.id === id);
    Object.assign(ed.ricetta(), { immagine: id, sorgente_sha256: v.sha256 ?? null, master: { lato_lungo: v.master.lato_lungo, ridotto: v.master.ridotto } });
    const { file } = await ed.pieno((v) => (barra.value = v));
    for (const [nome, blob] of Object.entries(file)) {
      const r = await fetch(`/api/oggetti/${o.uid}/tassonomie/${id}/file/${nome}`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: blob });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).errore ?? `Errore ${r.status}`);
    }
    return api('PUT', `/oggetti/${o.uid}/tassonomie/${id}`, ed.ricetta());
  }

  async function esegui(fn) {
    salvaUna.disabled = salvaTutte.disabled = avanti.disabled = true;
    barra.hidden = false; barra.value = 0;
    stato.textContent = `${t('registra.salvataggio')}…`;
    try { await fn(); } catch (e) { stato.replaceChildren(msg(e.message)); salvaUna.disabled = salvaTutte.disabled = false; barra.hidden = true; return; }
    barra.hidden = true;
  }

  salvaUna.addEventListener('click', () => esegui(async () => {
    const nuovi = await salvaCon(editor, corrente);
    Object.assign(dati, nuovi);
    const prossima = o.immagini.find((i) => !nuovi.tassonomie[i.id])?.id;
    editor.distruggi(); editorAttivo = null;
    prossima ? passoC(dati, prossima) : passoC(dati, corrente);
  }));

  // la stessa ricetta (senza correzioni a pennello, che valgono per una sola immagine) per le immagini mancanti
  salvaTutte.addEventListener('click', () => esegui(async () => {
    let nuovi = await salvaCon(editor, corrente);
    const base = structuredClone(editor.ricetta());
    for (const i of o.immagini) {
      if (nuovi.tassonomie[i.id] || i.id === corrente) continue;
      stato.textContent = `${t('registra.salvataggio')}: ${i.id}…`;
      const ricetta = structuredClone(base);
      ricetta.sfondo.correzioni = [];
      delete ricetta.creato_da; delete ricetta.creato_il;
      const nascosto = el('div', { hidden: true });
      document.body.append(nascosto);
      const ed = await creaEditor(nascosto, { ricetta });
      try {
        await ed.carica(await caricaImmagine(i.id));
        nuovi = await salvaCon(ed, i.id);
      } finally { ed.distruggi(); nascosto.remove(); }
    }
    Object.assign(dati, nuovi);
    editor.distruggi(); editorAttivo = null;
    passoC(dati, corrente);
  }));

  function cambia(id) { editor.distruggi(); editorAttivo = null; passoC(dati, id); }
}

// ======================================================================== passo d: primi tag

async function passoD(dati) {
  const { oggetto: o } = dati;
  const campi = (await api('GET', '/campi')).campi;
  const agg = structuredClone(dati.aggiunti);
  const stato = el('span', { class: 't-didascalia', role: 'status' });
  let timer = null;
  const salvaPresto = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try { Object.assign(dati, await api('PUT', `/oggetti/${o.uid}/aggiunti`, { oggetto: agg.oggetto, immagini: agg.immagini, passo: 'd' })); stato.textContent = t('registra.salvato_auto'); }
      catch (e) { stato.textContent = `⚠ ${e.message}`; }
    }, 500);
  };

  const elencoVoci = (c) => [...new Set([...(campi[c]?.voci_suggerite ?? []), ...(campi[c]?.voci_usate ?? [])])];
  const datalist = (c) => { const id = `voci-${c}`; if (!document.getElementById(id)) document.body.append(el('datalist', { id }, elencoVoci(c).map((v) => el('option', { value: v })))); return id; };

  /** Campo con le sue voci a "chip": Invio o virgola aggiungono, × toglie. */
  function campoTag(blocco, c) {
    const chips = el('div', { class: 'chips' });
    const input = el('input', { type: 'text', list: datalist(c), 'aria-label': campi[c]?.etichetta ?? c });
    const disegna = () => {
      chips.replaceChildren(...(blocco[c] ?? []).map((v) => el('span', { class: 'chip t-testo' }, v,
        el('button', { type: 'button', 'aria-label': `${t('tassonomie.rimuovi')} ${v}`, onclick: () => { blocco[c] = blocco[c].filter((x) => x !== v); if (!blocco[c].length) delete blocco[c]; disegna(); salvaPresto(); } }, '×'))), input);
    };
    const aggiungi = () => {
      const v = input.value.toLowerCase().replace(/\s+/g, ' ').trim().replace(/,$/, '');
      input.value = '';
      if (!v) return;
      blocco[c] = [...new Set([...(blocco[c] ?? []), v])];
      disegna(); input.focus(); salvaPresto();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); aggiungi(); } });
    input.addEventListener('change', () => { if (elencoVoci(c).includes(input.value)) aggiungi(); });
    disegna();
    return el('div', { class: 'tag-campo' }, el('span', { class: 't-didascalia' }, campi[c]?.etichetta ?? c), chips);
  }

  /** Blocco di campi per un livello, con "nuovo campo". */
  function bloccoTag(blocco, livello) {
    const contenitore = el('div', { class: 'cursori' });
    const disegna = () => {
      const nomi = Object.keys(campi).filter((c) => campi[c].livelli.includes(livello));
      for (const c of Object.keys(blocco)) if (!nomi.includes(c)) nomi.push(c);
      contenitore.replaceChildren(...nomi.map((c) => campoTag(blocco, c)));
    };
    const nuovo = el('input', { type: 'text', placeholder: t('registra.nuovo_campo'), 'aria-label': t('registra.nuovo_campo') });
    const aggiungi = () => {
      const c = nuovo.value.toLowerCase().trim().replace(/[^a-z0-9àèéìòù]+/g, '_').replace(/^_+|_+$/g, '');
      nuovo.value = '';
      if (!c) return;
      campi[c] ??= { etichetta: c[0].toUpperCase() + c.slice(1).replace(/_/g, ' '), livelli: [] };
      if (!campi[c].livelli.includes(livello)) campi[c].livelli.push(livello);
      disegna();
    };
    nuovo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); aggiungi(); } });
    disegna();
    return el('div', { class: 'cursori' }, contenitore, el('div', { class: 'nuovo-campo' }, nuovo, el('button', { type: 'button', onclick: aggiungi }, t('registra.aggiungi_campo'))));
  }

  const copertina = (id) => {
    const q = o.copertina?.quadrante ?? 'silhouette-piena';
    return `/file/${o.uid}/web/${id}/${QUADRANTI.includes(q) ? q : 'silhouette-piena'}.webp?r=${o.revisione}`;
  };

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

  pagina.replaceChildren(intestazioneOggetto(dati, 'd'),
    el('h2', { class: 't-sottotitolo' }, t('registra.passi.d')),
    el('p', { class: 't-didascalia' }, t('registra.d_intro')),
    el('section', { class: 'pannello tag-blocco' }, el('h3', { class: 't-sottotitolo' }, t('registra.livello_oggetto')), bloccoTag(agg.oggetto, 'oggetto')),
    ...o.immagini.map((i) => {
      agg.immagini[i.id] ??= {};
      return el('section', { class: 'pannello tag-immagine' },
        el('figure', {}, el('img', { src: copertina(i.id), alt: i.id, class: 'carta' }), el('figcaption', { class: 't-dato' }, i.id),
          i.derivata_da ? null : el('a', { href: `/ritaglia/?uid=${o.uid}&img=${i.id}`, class: 't-didascalia' }, t('registra.ritaglia'))),
        bloccoTag(agg.immagini[i.id], 'immagine'));
    }),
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
