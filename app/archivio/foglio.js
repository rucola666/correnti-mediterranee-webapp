// Scheda A4 di un oggetto, da forare e mettere nel faldone.
// Una "pagina dentro la pagina": a sinistra il modulo (immagine, rubriche, dati, testi, note da riportare),
// a destra l'anteprima del foglio. "Scarica PDF" crea il PDF A4 con pdf-lib (lo stesso di "Esporta schede A4"
// nell'archivio); "Stampa" usa la stampa del browser.
// Il foglio è in bianco e nero: niente fotografie, una sola elaborazione grafica grande (in mezzitoni).
// Niente viene salvato nell'oggetto: le scelte valgono solo per il foglio.

import { t, el, api } from '/comune.js';

const MM = 96 / 25.4; // pixel CSS per millimetro: il foglio è 210 × 297 mm
const PT = 72 / 25.4; // punti PDF per millimetro

/** Testo leggibile da un valore dei nativi: stringa, {valore}, {testo}, {nome} o elenco. */
function testo(x) {
  if (x == null) return '';
  if (Array.isArray(x)) return x.map(testo).filter(Boolean).join(', ');
  if (typeof x === 'object') return testo(x.valore ?? x.testo ?? x.nome ?? x.place ?? null);
  return String(x).trim();
}

const data = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(+d) ? String(iso) : d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

/** Dati del foglio di un oggetto, ricavati una volta sola: li usano l'anteprima e il PDF. */
export function modelloFoglio(dati, campi, immagine) {
  const o = dati.oggetto, n = dati.nativi, d = n.descrizione ?? {};
  const agg = dati.aggiunti ?? {};

  // ---------- i dati che si possono riportare (solo quelli che hanno un valore)
  const righe = [
    ['tipologia', t('foglio.tipologia'), testo(d.tipologia)],
    ['datazione', t('registra.datazione'), testo(d.datazione)],
    ['periodo', t('foglio.periodo'), testo(d.periodo)],
    ['cultura', t('registra.cultura'), testo(d.cultura)],
    ['luogo_rinvenimento', t('registra.luogo_rinvenimento'), testo(d.luogo_rinvenimento)],
    ['luogo_conservazione', t('registra.luogo_conservazione'), testo(d.luogo_conservazione)],
    ['autori', t('foglio.autori'), testo(d.autori)],
    ['materiali', t('foglio.materiali'), testo(n.artefatto?.materiali)],
    ['tecniche', t('foglio.tecniche'), testo(n.artefatto?.tecniche)],
    ['dimensioni', t('registra.dimensioni'), testo(n.artefatto?.dimensioni)],
    ['provenienza', t('foglio.provenienza'), testo(n.artefatto?.provenienza)],
    ['fotografo', t('registra.fotografo'), testo(n.foto?.fotografo)],
    ['supporto', t('registra.supporto'), testo(n.foto?.supporto)],
    ['tecnica_foto', t('registra.tecnica_foto'), testo(n.foto?.tecnica)],
    ['luogo_ripresa', t('registra.luogo_ripresa'), testo(n.foto?.luogo_ripresa)],
    ['inventario', t('foglio.inventario'), testo(d.inventario)],
    ['collezione', t('foglio.collezione'), testo(d.collezione)],
  ].filter(([, , v]) => v);
  const blocchi = [
    ['descrizione', t('registra.descrizione'), testo(d.descrizione), true],
    ['notizie', t('foglio.notizie'), testo(d.notizie_storiche), false],
    ['bibliografia', t('foglio.bibliografia'), testo(d.bibliografia), false],
  ].filter(([, , v]) => v);

  // tag: quelli di tutto l'oggetto più quelli dell'immagine scelta, senza doppioni
  const tagDi = (img) => {
    const out = {};
    for (const fonte of [agg.oggetto ?? {}, agg.immagini?.[img] ?? {}]) {
      for (const [c, voci] of Object.entries(fonte)) for (const v of voci ?? []) (out[c] ??= new Set()).add(v);
    }
    return Object.entries(out).map(([c, s]) => [c, campi?.[c]?.etichetta ?? c, [...s]]);
  };
  const soggettiFonte = testo(d.soggetti_fonte);

  // ---------- rubricatura: un'unghia sul bordo destro, come negli schedari.
  // Cade a un'altezza diversa secondo la voce, così nel faldone i fogli si ritrovano a colpo d'occhio.
  const parti = (o.codice ?? '').split('-'); // sigla-tipo-provenienza-numero
  const romano = (x) => { let k = x, r = ''; for (const [v, c] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) while (k >= v) { r += c; k -= v; } return r; };
  const secoloDi = (y) => (y > 0 ? Math.ceil(y / 100) : -Math.max(1, Math.ceil(-y / 100)));
  const nomeSecolo = (c) => (c > 0 ? `${romano(c)} ${t('foglio.sec')}` : `${romano(-c)} ${t('foglio.sec')} a.C.`);
  const { da, a: aa } = d.datazione ?? {};
  const secoloNum = Number.isFinite(da) ? secoloDi(da) : Number.isFinite(aa) ? secoloDi(aa) : null;
  // dopo la migrazione dei luoghi il vecchio `luogo` resta solo dove nessuno l'ha ancora assegnato
  const luogo = testo(d.luogo_rinvenimento) || testo(d.luogo_conservazione) || testo(d.luogo) || testo(n.artefatto?.provenienza) || testo(n.foto?.luogo_ripresa);
  const lettera = (luogo.normalize('NFD').replace(/[^A-Za-z]/g, '')[0] ?? '').toUpperCase();
  const GRUPPI_LETTERE = ['AB', 'CD', 'EF', 'GH', 'IL', 'MN', 'OP', 'QR', 'ST', 'UZ'];
  const FONTI = ['ICCD', 'MdL', 'BM', 'NAM', 'GEM', 'SC', 'CP', 'NA'];
  // per ogni criterio: testo dell'unghia, posizione (0…1) lungo il bordo. Quelli senza valore non ci sono.
  const rubriche = Object.fromEntries(Object.entries({
    secolo: secoloNum == null ? null : { voce: nomeSecolo(secoloNum), pos: Math.min(1, Math.max(0, (secoloNum + 30) / 51)) }, // dal XXX a.C. al XXI
    tipo: { voce: t(`foglio.tipo_${o.tipo}`), pos: o.tipo === 'ObjF' ? 1 : 0 },
    fonte: parti[2] ? { voce: parti[2], pos: Math.max(0, FONTI.indexOf(parti[2])) / (FONTI.length - 1) } : null,
    luogo: lettera ? { voce: GRUPPI_LETTERE.find((g) => lettera >= g[0] && lettera <= g[1]) ?? lettera, pos: Math.max(0, GRUPPI_LETTERE.findIndex((g) => lettera >= g[0] && lettera <= g[1])) / (GRUPPI_LETTERE.length - 1) } : null,
  }).filter(([, r]) => r));

  // ---------- nel foglio solo elaborazioni grafiche, mai le fotografie
  const immagini = o.immagini;
  const conTass = (i) => !!dati.tassonomie?.[i.id];
  const prima = immagini.find((i) => i.id === immagine && conTass(i)) ?? immagini.find((i) => i.id === o.copertina?.immagine && conTass(i)) ?? immagini.find(conTass) ?? immagini[0];
  /** Scelte iniziali del modulo (le stesse dell'esportazione di tutte le schede). */
  const sceltePredefinite = () => ({
    img: prima.id,
    rubriche: new Set([rubriche.secolo ? 'secolo' : 'tipo']),
    campi: new Set(righe.map(([k]) => k)),
    blocchi: new Set(blocchi.filter(([, , , si]) => si).map(([k]) => k)),
    tag: true,
    soggetti: !!soggettiFonte,
    fonte: true,
    note: '',
  });
  return { o, n, righe, blocchi, tagDi, soggettiFonte, rubriche, immagini, conTass, prima, sceltePredefinite };
}

/** Il contenuto del foglio per le scelte date: quello che va disegnato, uguale per anteprima e PDF. */
function contenuto(m, st) {
  const i = m.immagini.find((x) => x.id === st.img) ?? m.prima;
  const fonte = m.n.fonte ?? {};
  const unghie = Object.entries(m.rubriche).filter(([k]) => st.rubriche.has(k)).map(([k, r]) => ({ chiave: k, ...r }));
  return {
    i,
    immagine: m.conTass(i) ? i.id : null,
    righe: m.righe.filter(([k]) => st.campi.has(k)),
    testi: m.blocchi.filter(([k]) => st.blocchi.has(k)),
    tag: st.tag ? m.tagDi(i.id) : [],
    soggetti: st.soggetti && m.soggettiFonte ? m.soggettiFonte.split(', ') : [],
    note: (st.note ?? '').trim(),
    unghie: posizioniUnghie(unghie),
    fonte: st.fonte ? ([fonte.nome, fonte.id].filter(Boolean).join(' · ') || t('foglio.fonte_propria')) : '—',
    catalogato: data(m.n.registrazione?.data ?? m.o.creato_il),
    rubrica: unghie.map((u) => u.voce).join(' · ') || '—',
  };
}

// unghie: 30 mm di altezza, fra 14 mm dall'alto e 14 mm dal basso del foglio
const UNGHIA = { h: 30, min: 14, max: 297 - 14 - 30 };
/** Altezza (mm dall'alto) di ogni unghia scelta; se due si toccano, quella sotto scende (o sale, in fondo al foglio). */
function posizioniUnghie(unghie) {
  const u = unghie.map((x) => ({ ...x, top: UNGHIA.min + (UNGHIA.max - UNGHIA.min) * x.pos })).sort((a, b) => a.top - b.top);
  for (let k = 1; k < u.length; k++) u[k].top = Math.max(u[k].top, u[k - 1].top + UNGHIA.h + 1);
  for (let k = u.length - 1; k >= 0; k--) {
    const limite = k === u.length - 1 ? UNGHIA.max : u[k + 1].top - UNGHIA.h - 1;
    u[k].top = Math.max(0, Math.min(u[k].top, limite));
  }
  return u;
}

/**
 * Apre il modulo della scheda A4.
 * @param {{uid:string, immagine?:string, campi:object, motori:object}} opz
 */
export async function apriFoglioA4({ uid, immagine, campi }) {
  const dati = await api('GET', `/oggetti/${uid}`);
  const m = modelloFoglio(dati, campi, immagine);
  const { o, immagini, conTass } = m;
  const st = m.sceltePredefinite();
  const urlResa = (i, q) => (conTass(i) ? `/file/${o.uid}/web/${i.id}/${q}.webp?r=${o.revisione}` : null);

  // ---------- il foglio: bianco e nero, Inter, mono solo per codice e tag
  const foglio = el('article', { class: 'foglio', 'aria-label': t('foglio.anteprima') });

  function disegnaFoglio() {
    const c = contenuto(m, st);
    // replaceChildren scriverebbe "null" per i blocchi spenti: si filtrano prima
    foglio.replaceChildren(...[
      el('div', { class: 'f-fori', 'aria-hidden': 'true' }, el('i'), el('i')),
      ...c.unghie.map((u) => el('div', { class: 'f-unghia', style: `top: ${u.top.toFixed(2)}mm` }, el('span', {}, u.voce))),
      el('header', { class: 'f-testa' },
        el('div', {}, el('p', { class: 'f-marchio' }, `${t('app.marchio_1')} ${t('app.marchio_2')}`), el('p', { class: 'f-sotto' }, t('app.sottotitolo'))),
        el('p', { class: 'f-tipo-scheda' }, t('foglio.scheda_di_catalogo'))),
      el('div', { class: 'f-titolo' }, el('p', { class: 'f-codice' }, o.codice), el('h1', { class: 'f-nome' }, o.titolo)),
      el('div', { class: 'f-corpo' },
        el('dl', { class: 'f-dati' }, c.righe.map(([, nome, v]) => el('div', { class: 'f-riga' }, el('dt', {}, nome), el('dd', {}, v)))),
        el('div', { class: 'f-immagine' }, c.immagine ? el('img', { src: urlResa(c.i, 'mezzitoni'), alt: '' }) : null)),
      ...c.testi.map(([k, nome, v]) => el('section', { class: `f-blocco f-${k}` }, el('h2', {}, nome), el('p', {}, v))),
      el('div', { class: 'f-due' },
        el('section', { class: 'f-blocco f-tag' },
          ...(c.tag.length ? [el('h2', {}, t('foglio.tag')),
            ...c.tag.map(([, nome, voci]) => el('p', { class: 'f-elenco' }, el('b', {}, `${nome}: `), el('span', { class: 'f-voci' }, voci.join('; '))))] : []),
          ...(c.soggetti.length ? [el('h2', {}, t('foglio.soggetti_fonte')),
            el('p', { class: 'f-elenco' }, el('span', { class: 'f-voci' }, c.soggetti.join('; ')))] : [])),
        // senza testo il riquadro delle note resta vuoto, per scrivere a mano sul foglio stampato
        el('section', { class: 'f-blocco f-note' }, el('h2', {}, t('foglio.note')), el('p', { class: 'f-testo-note' }, c.note))),
      el('footer', { class: 'f-piede' },
        el('div', { class: 'f-cella f-fonte' }, el('span', { class: 'f-etichetta' }, t('foglio.fonte')), el('span', {}, c.fonte)),
        el('div', { class: 'f-cella' }, el('span', { class: 'f-etichetta' }, t('foglio.catalogato_il')), el('span', {}, c.catalogato)),
        el('div', { class: 'f-cella' }, el('span', { class: 'f-etichetta' }, t('foglio.rubrica')), el('span', {}, c.rubrica))),
    ].filter(Boolean));
  }

  // ---------- il modulo. Arancio solo per la scelta delle elaborazioni; il resto è nero pieno con testo chiaro
  const gruppo = (titolo, ...figli) => el('section', { class: 'm-gruppo' }, el('h3', { class: 't-etichetta' }, titolo), ...figli);
  const pillola = (testoP, acceso, cambia, nera = true) => {
    const b = el('button', { type: 'button', class: `pillola-scelta${nera ? ' pillola-nera' : ''}`, 'aria-pressed': String(!!acceso) });
    b.textContent = testoP;
    b.addEventListener('click', () => { const v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(v)); cambia(v); disegnaFoglio(); });
    return b;
  };
  const pillole = (...p) => el('div', { class: 'm-pillole' }, ...p.flat().filter(Boolean));
  const sceltaImmagine = el('div', { class: 'm-miniature' });
  function disegnaScelte() {
    sceltaImmagine.replaceChildren(...immagini.map((i) => el('button', {
      type: 'button', class: 'm-miniatura', 'aria-pressed': String(i.id === st.img), disabled: !conTass(i),
      title: conTass(i) ? i.id : t('foglio.senza_elaborazioni'),
      onclick: () => { st.img = i.id; disegnaScelte(); disegnaFoglio(); },
    }, conTass(i) ? el('img', { src: urlResa(i, 'mezzitoni'), alt: '' }) : el('span', { class: 'm-vuota' }), el('span', {}, i.id))));
  }
  // rubriche: ognuna si accende e si spegne da sola; sul foglio un'unghia per ciascuna
  const rubriche = pillole(Object.entries(m.rubriche).map(([k]) => pillola(t(`foglio.rubrica_${k}`), st.rubriche.has(k), (v) => { v ? st.rubriche.add(k) : st.rubriche.delete(k); })));
  const note = el('textarea', { rows: 5, placeholder: t('foglio.note_segnaposto'), 'aria-label': t('foglio.note') });
  note.addEventListener('input', () => { st.note = note.value; disegnaFoglio(); });

  const modulo = el('div', { class: 'm-modulo' },
    gruppo(t('foglio.immagine_principale'), el('p', { class: 't-didascalia' }, t('foglio.sempre_mezzitoni')), sceltaImmagine),
    gruppo(t('foglio.rubrica'), el('p', { class: 't-didascalia' }, t('foglio.rubrica_aiuto')), rubriche),
    gruppo(t('foglio.dati'), pillole(m.righe.map(([k, nome]) => pillola(nome, true, (v) => { v ? st.campi.add(k) : st.campi.delete(k); })))),
    gruppo(t('foglio.testi'), pillole(
      m.blocchi.map(([k, nome, , si]) => pillola(nome, si, (v) => { v ? st.blocchi.add(k) : st.blocchi.delete(k); })),
      pillola(t('foglio.tag'), st.tag, (v) => { st.tag = v; }),
      m.soggettiFonte ? pillola(t('foglio.soggetti_fonte'), st.soggetti, (v) => { st.soggetti = v; }) : null,
      pillola(t('foglio.fonte'), st.fonte, (v) => { st.fonte = v; }))),
    gruppo(t('foglio.note'), el('p', { class: 't-didascalia' }, t('foglio.note_aiuto')), note));

  // ---------- anteprima in scala, finestra, stampa
  const scala = el('div', { class: 'f-scala' }, foglio);
  const anteprima = el('div', { class: 'm-anteprima' }, scala);
  const adatta = () => {
    const k = Math.min(1, (anteprima.clientWidth - 32) / (210 * MM));
    foglio.style.transform = `scale(${k})`;
    scala.style.width = `${210 * MM * k}px`;
    scala.style.height = `${297 * MM * k}px`;
  };
  const oss = new ResizeObserver(adatta);

  const finestra = el('dialog', { class: 'foglio-finestra' });
  const chiudi = () => { oss.disconnect(); finestra.close(); finestra.remove(); };
  const stampa = () => {
    const copia = el('div', { class: 'foglio-stampa' }, foglio.cloneNode(true));
    copia.firstChild.style.transform = '';
    document.body.append(copia);
    document.body.classList.add('stampa-foglio');
    finestra.close();
    const fine = () => { document.body.classList.remove('stampa-foglio'); copia.remove(); finestra.showModal(); };
    window.addEventListener('afterprint', fine, { once: true });
    const titoloPrima = document.title;
    document.title = `${o.codice} scheda A4`;
    window.print();
    document.title = titoloPrima;
  };
  // PDF A4 vero (pdf-lib): lo stesso impaginato di "Esporta schede A4" nell'archivio
  const statoPdf = el('p', { class: 't-didascalia m-stato', role: 'status' });
  const scaricaPdf = el('button', { type: 'button', class: 'primario', onclick: async () => {
    scaricaPdf.disabled = true; statoPdf.textContent = t('foglio.pdf_in_corso');
    try {
      const byte = await pdfFoglio(m, st, await risorsePdf());
      scarica(new Blob([byte], { type: 'application/pdf' }), nomePdf(o));
      statoPdf.textContent = '';
    } catch (e) { statoPdf.textContent = `⚠ ${e.message}`; }
    scaricaPdf.disabled = false;
  } }, t('foglio.scarica_pdf'));
  finestra.oncancel = (e) => { e.preventDefault(); chiudi(); };
  finestra.append(
    el('header', { class: 'm-testa' },
      el('div', {}, el('p', { class: 't-dato secondario' }, o.codice), el('h2', { class: 't-sottotitolo' }, t('foglio.titolo'))),
      el('p', { class: 't-didascalia m-aiuto' }, t('foglio.aiuto')),
      el('div', { class: 'm-azioni' },
        el('button', { type: 'button', onclick: chiudi }, t('archivio.chiudi')),
        el('button', { type: 'button', onclick: stampa }, t('foglio.stampa')),
        scaricaPdf)),
    statoPdf,
    el('div', { class: 'm-corpo' }, modulo, anteprima));
  document.body.append(finestra);
  disegnaScelte();
  disegnaFoglio();
  finestra.showModal();
  oss.observe(anteprima);
  adatta();
}

// ======================================================================== PDF A4 (pdf-lib)
// Riprende l'impaginato dell'anteprima (foglio.css e la sezione "Scheda A4" di stile.css):
// margini, filetti, corpi in punti, Inter e JetBrains Mono. Si lavora in millimetri dall'alto.

/** Nome del file PDF di un oggetto. */
const nomePdf = (o) => `${o.codice} scheda A4.pdf`;

/** Fa scaricare un blob con il nome dato. */
function scarica(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: nome });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

let risorse = null;
/** pdf-lib, fontkit, i byte dei font e i colori (dai token di stile.css): caricati una volta sola. */
async function risorsePdf() {
  risorse ??= (async () => {
    const [{ PDFDocument, rgb, degrees }, { default: fontkit }, font] = await Promise.all([
      import('pdf-lib'), import('@pdf-lib/fontkit'),
      Promise.all(['Inter-Regular', 'Inter-SemiBold', 'JetBrainsMono-Regular'].map((f) => fetch(`/shared/stile/font/pdf/${f}.ttf`).then((r) => r.arrayBuffer()))),
    ]);
    const token = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    const colore = (hex) => { const v = Number.parseInt(hex.replace('#', ''), 16); return rgb(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255); };
    return { PDFDocument, degrees, fontkit, font, nero: colore(token('--nero') || '#000000'), bianco: colore(token('--bianco') || '#FFFFFF') };
  })();
  try { return await risorse; } catch (e) { risorse = null; throw e; }
}

/** L'elaborazione in mezzitoni come PNG, al massimo `lato` pixel sul lato lungo (basta per 300 dpi). */
async function pngElaborazione(o, img, lato = 1800) {
  let r = await fetch(`/file/${o.uid}/tassonomie/${img}/mezzitoni.png?r=${o.revisione ?? 0}`);
  if (!r.ok) r = await fetch(`/file/${o.uid}/web/${img}/mezzitoni.webp?r=${o.revisione ?? 0}`);
  if (!r.ok) return null;
  const bmp0 = await createImageBitmap(await r.blob());
  const k = Math.min(1, lato / Math.max(bmp0.width, bmp0.height));
  const w = Math.max(1, Math.round(bmp0.width * k)), h = Math.max(1, Math.round(bmp0.height * k));
  const bmp = k < 1 ? await createImageBitmap(bmp0, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }) : bmp0;
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d').drawImage(bmp, 0, 0);
  return { byte: new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()), w, h };
}

/**
 * Crea il PDF A4 di un oggetto con le scelte date.
 * @returns {Promise<Uint8Array>}
 */
export async function pdfFoglio(m, st, R) {
  const c = contenuto(m, st);
  const { o } = m;
  const doc = await R.PDFDocument.create();
  doc.registerFontkit(R.fontkit);
  // niente sottoinsieme: con questi font il sottoinsieme di fontkit perde dei glifi (come nel PDF A3)
  const [reg, sem, mono] = await Promise.all(R.font.map((b) => doc.embedFont(b, { subset: false })));
  doc.setTitle(`${o.codice} · ${o.titolo}`);
  doc.setCreator('Correnti Mediterranee · archivio visivo');
  const pagina = doc.addPage([210 * PT, 297 * PT]);
  const nero = R.nero, bianco = R.bianco;
  const Y = (mm) => (297 - mm) * PT; // dall'alto (mm) alle coordinate PDF
  const MAIUSC = (s) => String(s).toLocaleUpperCase('it-IT');
  const largh = (s, f, pt) => f.widthOfTextAtSize(s, pt) / PT; // in mm
  const pulito = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

  /** Divide un testo in righe larghe al massimo `max` mm; oltre `righe` taglia con "…". La prima riga può partire rientrata. */
  function righeDi(testoR, f, pt, max, righe = Infinity, rientro = 0) {
    const parole = pulito(testoR).split(' ').filter(Boolean);
    const out = [];
    let riga = '';
    const limite = () => max - (out.length ? 0 : rientro);
    for (const p of parole) {
      const prova = riga ? `${riga} ${p}` : p;
      if (largh(prova, f, pt) <= limite() || !riga) {
        riga = prova;
        // una parola sola più larga della riga: si spezza a caratteri
        while (largh(riga, f, pt) > limite() && riga.length > 1) {
          let k = riga.length - 1;
          while (k > 1 && largh(riga.slice(0, k), f, pt) > limite()) k--;
          out.push(riga.slice(0, k)); riga = riga.slice(k);
        }
      } else { out.push(riga); riga = p; }
    }
    if (riga) out.push(riga);
    if (out.length > righe) {
      const r = out.slice(0, righe);
      let ultima = r[righe - 1];
      while (ultima.length > 1 && largh(`${ultima}…`, f, pt) > (righe === 1 ? limite() : max)) ultima = ultima.slice(0, -1);
      r[righe - 1] = `${ultima.trimEnd()}…`;
      return r;
    }
    return out;
  }
  const scrivi = (s, x, top, f, pt, colore = nero) => { if (s) pagina.drawText(s, { x: x * PT, y: Y(top), size: pt, font: f, color: colore }); };
  const filetto = (x1, x2, top, spessore) => pagina.drawLine({ start: { x: x1 * PT, y: Y(top) }, end: { x: x2 * PT, y: Y(top) }, thickness: spessore * PT, color: nero });
  const linea = (pt, lh) => (pt * lh) / PT; // altezza di una riga in mm
  /** Scrive righe di testo dall'alto `top`; restituisce l'altezza usata (mm). */
  const paragrafo = (righe, x, top, f, pt, lh) => {
    const h = linea(pt, lh);
    righe.forEach((r, k) => scrivi(r, x, top + k * h + (h + pt * 0.72 / PT) / 2, f, pt));
    return righe.length * h;
  };

  const SX = 27, DX = 210 - 17, ALTO = 12, BASSO = 297 - 10, L = DX - SX, GAP = 4;

  // fori (ISO 838): due, a 80 mm uno dall'altro, a 12 mm dal bordo
  for (const cy of [148.5 - 40, 148.5 + 40]) pagina.drawEllipse({ x: 12 * PT, y: Y(cy), xScale: 2.75 * PT, yScale: 2.75 * PT, borderColor: nero, borderWidth: 0.25 * PT, borderDashArray: [1.2 * PT, 1 * PT] });

  // unghie della rubrica: nere sul bordo destro, testo bianco che si legge dal basso verso l'alto
  for (const u of c.unghie) {
    pagina.drawRectangle({ x: 199 * PT, y: Y(u.top + UNGHIA.h), width: 11 * PT, height: UNGHIA.h * PT, color: nero });
    const pt = 7.5, voce = righeDi(MAIUSC(u.voce), sem, pt, 28, 1)[0] ?? '';
    const w = largh(voce, sem, pt);
    pagina.drawText(voce, { x: (204.5 + pt * 0.36 / PT) * PT, y: Y(u.top + UNGHIA.h / 2 + w / 2), size: pt, font: sem, color: bianco, rotate: R.degrees(90) });
  }

  // testata
  let y = ALTO;
  scrivi(MAIUSC(`${t('app.marchio_1')} ${t('app.marchio_2')}`), SX, y + 3, sem, 8);
  scrivi(t('app.sottotitolo'), SX, y + 6.4, reg, 7);
  const tipoScheda = MAIUSC(t('foglio.scheda_di_catalogo'));
  scrivi(tipoScheda, DX - largh(tipoScheda, sem, 7), y + 6.4, sem, 7);
  y += 8.2;
  filetto(SX, DX, y + 0.25, 0.5);
  y += 0.5 + GAP;

  // codice e titolo (al massimo due righe)
  y += paragrafo([o.codice], SX, y, mono, 14, 1);
  y += 1;
  y += paragrafo(righeDi(o.titolo, sem, 15, L, 2), SX, y, sem, 15, 1.15);
  y += GAP;

  // dati a sinistra (0.8), l'elaborazione grande a destra (1.2), senza cornice
  const colDati = (L - 6) * 0.4, xImm = SX + colDati + 6, wImm = L - colDati - 6, hImm = 140;
  let yd = y;
  c.righe.forEach(([, nome, v], k) => {
    const et = righeDi(MAIUSC(nome), sem, 6.5, 22, 2), val = righeDi(v, reg, 8, colDati - 24.5, 3);
    const h = Math.max(et.length * linea(6.5, 1.25), val.length * linea(8, 1.3)) + 2.4;
    filetto(SX, SX + colDati, yd, 0.2);
    paragrafo(et, SX, yd + 1.2 + (linea(8, 1.3) - linea(6.5, 1.25)) / 2, sem, 6.5, 1.25);
    paragrafo(val, SX + 24.5, yd + 1.2, reg, 8, 1.3);
    yd += h;
    if (k === c.righe.length - 1) filetto(SX, SX + colDati, yd, 0.2);
  });
  if (c.immagine) {
    const png = await pngElaborazione(o, c.immagine);
    if (png) {
      const img = await doc.embedPng(png.byte);
      const k = Math.min(wImm / png.w, hImm / png.h);
      const w = png.w * k, h = png.h * k;
      pagina.drawImage(img, { x: (xImm + (wImm - w) / 2) * PT, y: Y(y + (hImm - h) / 2 + h), width: w * PT, height: h * PT });
    }
  }
  y = Math.max(yd, y + hImm) + GAP;

  // descrizione, notizie storiche, bibliografia
  const RIGHE_TESTI = { descrizione: 6, notizie: 4, bibliografia: 2 };
  const titoletto = (s, x, top) => { scrivi(MAIUSC(s), x, top + 1.6 + 3, sem, 8); return 1.6 + linea(8, 1.2) + 1.2; };
  for (const [k, nome, v] of c.testi) {
    filetto(SX, DX, y + 0.25, 0.5);
    let h = 0.5 + titoletto(nome, SX, y + 0.5);
    h += paragrafo(righeDi(v, reg, 8, L, RIGHE_TESTI[k] ?? 3), SX, y + h, reg, 8, 1.38);
    y += h + GAP;
  }

  // cartiglio in fondo: fonte, data di catalogazione, rubrica
  const hPiede = 0.5 + 1.4 + linea(6.5, 1.25) + 0.5 + linea(7.5, 1.25);
  const yPiede = BASSO - hPiede;
  filetto(SX, DX, yPiede + 0.25, 0.5);
  const celle = [[t('foglio.fonte'), c.fonte, 1.8], [t('foglio.catalogato_il'), c.catalogato, 1], [t('foglio.rubrica'), c.rubrica, 1]];
  const tot = celle.reduce((n, [, , f]) => n + f, 0);
  let xc = SX;
  celle.forEach(([et, v, f], k) => {
    const w = L * f / tot, x = k ? xc + 3 : xc, max = w - (k ? 6 : 3);
    if (k) pagina.drawLine({ start: { x: xc * PT, y: Y(yPiede + 0.5) }, end: { x: xc * PT, y: Y(BASSO) }, thickness: 0.2 * PT, color: nero });
    paragrafo(righeDi(MAIUSC(et), sem, 6.5, max, 1), x, yPiede + 0.5 + 1.4, sem, 6.5, 1.25);
    paragrafo(righeDi(v, reg, 7.5, max, 1), x, yPiede + 0.5 + 1.4 + linea(6.5, 1.25) + 0.5, reg, 7.5, 1.25);
    xc += w;
  });

  // tag e note affiancati, nello spazio che resta sopra il cartiglio
  const fondo = yPiede - GAP;
  if (fondo - y > 12) {
    const wTag = (L - 6) * 1.2 / 2.2, xNote = SX + wTag + 6, wNote = L - wTag - 6;
    filetto(SX, SX + wTag, y + 0.25, 0.5);
    filetto(xNote, DX, y + 0.25, 0.5);
    let yt = y + 0.5;
    const elenco = (nome, voci) => {
      // "Nome: " in grassetto, poi le voci in mono sulla stessa riga; al massimo due righe
      const testa = nome ? `${nome}: ` : '';
      const wTesta = testa ? largh(testa, sem, 8) : 0;
      const r = righeDi(voci.join('; '), mono, 7.5, wTag, 2, wTesta);
      const h = linea(8, 1.38);
      if (yt + r.length * h > fondo) return false;
      r.forEach((riga, k) => {
        const base = yt + k * h + (h + 8 * 0.72 / PT) / 2;
        if (!k && testa) scrivi(testa, SX, base, sem, 8);
        scrivi(riga, SX + (k ? 0 : wTesta), base, mono, 7.5);
      });
      yt += r.length * h;
      return true;
    };
    if (c.tag.length) {
      yt += titoletto(t('foglio.tag'), SX, yt);
      for (const [, nome, voci] of c.tag) if (!elenco(nome, voci)) break;
    }
    if (c.soggetti.length && yt + 10 < fondo) {
      yt += 1.6 + titoletto(t('foglio.soggetti_fonte'), SX, yt);
      elenco('', c.soggetti);
    }
    // note: il testo scritto nel modulo; senza testo il riquadro resta vuoto, per scrivere a mano
    let yn = y + 0.5 + titoletto(t('foglio.note'), xNote, y + 0.5);
    const hRiga = linea(8, 1.38);
    const quante = Math.max(0, Math.floor((fondo - yn) / hRiga));
    const righeNote = c.note.split('\n').flatMap((p) => (p.trim() ? righeDi(p, reg, 8, wNote) : ['']));
    if (righeNote.length > quante && quante) {
      righeNote.length = quante;
      righeNote[quante - 1] = `${righeNote[quante - 1].replace(/.$/, '')}…`;
    }
    yn += paragrafo(righeNote.slice(0, quante), xNote, yn, reg, 8, 1.38);
  }

  return doc.save();
}

/**
 * Esporta le schede A4 di più oggetti in uno zip (una cartella, un PDF per oggetto), con le scelte iniziali del modulo.
 * @param {string[]} uids
 * @param {{campi:object, avanza?:(fatti:number, totale:number)=>void}} opz
 * @returns {Promise<{fatti:number, errori:string[]}>}
 */
export async function esportaSchedeA4(uids, { campi, avanza = () => {} }) {
  const [R, { zipSync }] = await Promise.all([risorsePdf(), import('fflate')]);
  const giorno = new Date().toISOString().slice(0, 10);
  const cartella = `schede-A4-${giorno}`;
  const file = {}, errori = [];
  let fatti = 0;
  avanza(0, uids.length);
  for (const uid of uids) {
    try {
      const m = modelloFoglio(await api('GET', `/oggetti/${uid}`), campi);
      file[`${cartella}/${nomePdf(m.o)}`] = [await pdfFoglio(m, m.sceltePredefinite(), R), { level: 0 }];
      fatti++;
    } catch (e) { errori.push(`${uid}: ${e.message}`); }
    avanza(fatti + errori.length, uids.length);
  }
  if (fatti) scarica(new Blob([zipSync(file)], { type: 'application/zip' }), `${cartella}.zip`);
  return { fatti, errori };
}
