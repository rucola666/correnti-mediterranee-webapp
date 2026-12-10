// Scheda A4 di un oggetto, da forare e mettere nel faldone.
// Una "pagina dentro la pagina": a sinistra il modulo (immagine, elaborazioni, rubrica, dati e testi da riportare),
// a destra l'anteprima del foglio. "Stampa o salva PDF" usa la stampa del browser in formato A4.
// Il foglio si stampa in bianco e nero: niente fotografie, solo le elaborazioni grafiche (la principale in mezzitoni).
// Niente viene salvato nell'oggetto: le scelte valgono solo per il foglio.

import { t, el, api } from '/comune.js';

const MM = 96 / 25.4; // pixel CSS per millimetro: il foglio è 210 × 297 mm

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

/**
 * Apre il modulo della scheda A4.
 * @param {{uid:string, immagine?:string, campi:object, motori:object}} opz
 */
export async function apriFoglioA4({ uid, immagine, campi, motori }) {
  const dati = await api('GET', `/oggetti/${uid}`);
  const o = dati.oggetto, n = dati.nativi, d = n.descrizione ?? {};
  const agg = dati.aggiunti ?? {};

  // ---------- i dati che si possono riportare (solo quelli che hanno un valore)
  const dati_ = [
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
  // Cade a un'altezza diversa secondo la voce scelta, così nel faldone i fogli si ritrovano a colpo d'occhio.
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
  // per ogni criterio: testo dell'unghia, posizione (0…1) lungo il bordo
  const RUBRICHE = {
    secolo: secoloNum == null ? null : { voce: nomeSecolo(secoloNum), pos: Math.min(1, Math.max(0, (secoloNum + 30) / 51)) }, // dal XXX a.C. al XXI
    tipo: { voce: t(`foglio.tipo_${o.tipo}`), pos: o.tipo === 'ObjF' ? 1 : 0 },
    fonte: parti[2] ? { voce: parti[2], pos: Math.max(0, FONTI.indexOf(parti[2])) / (FONTI.length - 1) } : null,
    luogo: lettera ? { voce: GRUPPI_LETTERE.find((g) => lettera >= g[0] && lettera <= g[1]) ?? lettera, pos: Math.max(0, GRUPPI_LETTERE.findIndex((g) => lettera >= g[0] && lettera <= g[1])) / (GRUPPI_LETTERE.length - 1) } : null,
  };

  // ---------- scelte del modulo (nel foglio solo elaborazioni grafiche, mai le fotografie)
  const immagini = o.immagini;
  const conTass = (i) => !!dati.tassonomie?.[i.id];
  const prima = immagini.find((i) => i.id === immagine && conTass(i)) ?? immagini.find((i) => i.id === o.copertina?.immagine && conTass(i)) ?? immagini.find(conTass) ?? immagini[0];
  const st = {
    img: prima.id,
    tratto: true,
    silhouette: true,
    altre: immagini.filter(conTass).length > 1,
    rubrica: RUBRICHE.secolo ? 'secolo' : 'tipo',
    campi: new Set(dati_.map(([k]) => k)),
    blocchi: new Set(blocchi.filter(([, , , si]) => si).map(([k]) => k)),
    tag: true,
    soggetti: !!soggettiFonte,
    fonte: true,
  };
  const urlResa = (i, q) => (conTass(i) ? `/file/${o.uid}/web/${i.id}/${q}.webp?r=${o.revisione}` : null);
  const figura = (src, classe) => el('div', { class: classe }, src ? el('img', { src, alt: '' }) : null);

  // ---------- il foglio (impaginato della prima versione): bianco e nero, Inter, mono solo per codice e tag
  const foglio = el('article', { class: 'foglio', 'aria-label': t('foglio.anteprima') });

  function disegnaFoglio() {
    const i = immagini.find((x) => x.id === st.img) ?? prima;
    const secondarie = [
      st.tratto ? urlResa(i, 'tratto') : null,
      st.silhouette ? urlResa(i, 'silhouette-piena') : null,
      ...(st.altre ? immagini.filter((x) => x.id !== i.id && conTass(x)).map((x) => urlResa(x, 'silhouette-piena')) : []),
    ].filter(Boolean).slice(0, 6);
    const righe = dati_.filter(([k]) => st.campi.has(k));
    const tag = st.tag ? tagDi(i.id) : [];
    const testi = blocchi.filter(([k]) => st.blocchi.has(k));
    const fonte = n.fonte ?? {};
    const rub = RUBRICHE[st.rubrica];

    // replaceChildren scriverebbe "null" per i blocchi spenti: si filtrano prima
    foglio.replaceChildren(...[
      el('div', { class: 'f-fori', 'aria-hidden': 'true' }, el('i'), el('i')),
      rub ? el('div', { class: 'f-unghia', style: `--pos: ${rub.pos.toFixed(3)}` }, el('span', {}, rub.voce)) : null,
      el('header', { class: 'f-testa' },
        el('div', {}, el('p', { class: 'f-marchio' }, `${t('app.marchio_1')} ${t('app.marchio_2')}`), el('p', { class: 'f-sotto' }, t('app.sottotitolo'))),
        el('p', { class: 'f-tipo-scheda' }, t('foglio.scheda_di_catalogo'))),
      el('div', { class: 'f-titolo' }, el('p', { class: 'f-codice' }, o.codice), el('h1', { class: 'f-nome' }, o.titolo)),
      el('div', { class: 'f-corpo' },
        el('dl', { class: 'f-dati' }, righe.map(([, nome, v]) => el('div', { class: 'f-riga' }, el('dt', {}, nome), el('dd', {}, v)))),
        figura(urlResa(i, 'mezzitoni'), 'f-immagine')),
      secondarie.length ? el('div', { class: 'f-striscia' }, secondarie.map((src) => figura(src, 'f-mini'))) : null,
      ...testi.map(([k, nome, v]) => el('section', { class: `f-blocco f-${k}` }, el('h2', {}, nome), el('p', {}, v))),
      el('div', { class: 'f-due' },
        el('section', { class: 'f-blocco f-tag' },
          tag.length ? [el('h2', {}, t('foglio.tag')),
            tag.map(([, nome, voci]) => el('p', { class: 'f-elenco' }, el('b', {}, `${nome}: `), el('span', { class: 'f-voci' }, voci.join('; '))))] : null,
          st.soggetti && soggettiFonte ? [el('h2', {}, t('foglio.soggetti_fonte')),
            el('p', { class: 'f-elenco' }, el('span', { class: 'f-voci' }, soggettiFonte.split(', ').join('; ')))] : null),
        // le note ci sono sempre e restano vuote (senza righe): si scrivono a mano sul foglio stampato
        el('section', { class: 'f-blocco f-note' }, el('h2', {}, t('foglio.note')), el('div', { class: 'f-righe' }))),
      el('footer', { class: 'f-piede' },
        el('div', { class: 'f-cella f-fonte' }, el('span', { class: 'f-etichetta' }, t('foglio.fonte')),
          el('span', {}, st.fonte ? ([fonte.nome, fonte.id].filter(Boolean).join(' · ') || t('foglio.fonte_propria')) : '—')),
        el('div', { class: 'f-cella' }, el('span', { class: 'f-etichetta' }, t('foglio.catalogato_il')), el('span', {}, data(n.registrazione?.data ?? o.creato_il))),
        el('div', { class: 'f-cella' }, el('span', { class: 'f-etichetta' }, t(`foglio.rubrica_${st.rubrica}`)), el('span', {}, rub?.voce ?? '—'))),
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
  const sceltaRubrica = el('div', { class: 'm-pillole' });
  function disegnaRubrica() {
    sceltaRubrica.replaceChildren(...Object.entries(RUBRICHE).filter(([, r]) => r).map(([k]) => el('button', {
      type: 'button', class: 'pillola-scelta pillola-nera', 'aria-pressed': String(k === st.rubrica),
      onclick: () => { st.rubrica = k; disegnaRubrica(); disegnaFoglio(); },
    }, t(`foglio.rubrica_${k}`))));
  }

  const modulo = el('div', { class: 'm-modulo' },
    gruppo(t('foglio.immagine_principale'), el('p', { class: 't-didascalia' }, t('foglio.sempre_mezzitoni')), sceltaImmagine),
    gruppo(t('foglio.altre_elaborazioni'), pillole(
      pillola(t('foglio.tratto'), st.tratto, (v) => { st.tratto = v; }, false),
      pillola(t('foglio.silhouette'), st.silhouette, (v) => { st.silhouette = v; }, false),
      immagini.filter(conTass).length > 1 ? pillola(t('foglio.altre_immagini'), st.altre, (v) => { st.altre = v; }, false) : null)),
    gruppo(t('foglio.rubrica'), el('p', { class: 't-didascalia' }, t('foglio.rubrica_aiuto')), sceltaRubrica),
    gruppo(t('foglio.dati'), pillole(dati_.map(([k, nome]) => pillola(nome, true, (v) => { v ? st.campi.add(k) : st.campi.delete(k); })))),
    gruppo(t('foglio.testi'), pillole(
      blocchi.map(([k, nome, , si]) => pillola(nome, si, (v) => { v ? st.blocchi.add(k) : st.blocchi.delete(k); })),
      pillola(t('foglio.tag'), st.tag, (v) => { st.tag = v; }),
      soggettiFonte ? pillola(t('foglio.soggetti_fonte'), st.soggetti, (v) => { st.soggetti = v; }) : null,
      pillola(t('foglio.fonte'), st.fonte, (v) => { st.fonte = v; }))));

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
  finestra.oncancel = (e) => { e.preventDefault(); chiudi(); };
  finestra.append(
    el('header', { class: 'm-testa' },
      el('div', {}, el('p', { class: 't-dato secondario' }, o.codice), el('h2', { class: 't-sottotitolo' }, t('foglio.titolo'))),
      el('p', { class: 't-didascalia m-aiuto' }, t('foglio.aiuto')),
      el('div', { class: 'm-azioni' },
        el('button', { type: 'button', onclick: chiudi }, t('archivio.chiudi')),
        el('button', { type: 'button', class: 'primario', onclick: stampa }, t('foglio.stampa')))),
    el('div', { class: 'm-corpo' }, modulo, anteprima));
  document.body.append(finestra);
  disegnaScelte();
  disegnaRubrica();
  disegnaFoglio();
  finestra.showModal();
  oss.observe(anteprima);
  adatta();
}
