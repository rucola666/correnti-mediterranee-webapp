// Editor delle tassonomie: sfondo (card + finestra col pennello), regolazioni comuni, i tre quadranti.
// Si parte sempre dalla ricetta predefinita (preset.json "standard"): i preset non si scelgono più.
// Usato dal laboratorio (/tassonomie/) e dal passo c della registrazione.
// Ogni editor ha il suo Web Worker; il calcolo vive in shared/tassonomie/.

import { t, el, conferma } from '/comune.js';
import { QUADRANTI, ricettaDaPreset, normalizzaParametri, stessaRicettaQuadrante, migraRicetta, prossimoIdVariante } from '/shared/tassonomie/ricette.js';

export const LATO_ANTEPRIMA = 1000;   // 900–1200 px (cap. 5 §2)
export const LATO_MASTER = 4961;      // A3 a 300 dpi (D4)

let datiMotori = null;
export async function caricaDatiMotori() {
  datiMotori ??= await Promise.all([
    fetch('/shared/tassonomie/motori.json').then((r) => r.json()),
    fetch('/shared/tassonomie/preset.json').then((r) => r.json()),
  ]);
  return { motori: datiMotori[0], preset: datiMotori[1] };
}

const coloreDi = (cls) => { const s = el('span', { class: cls }); document.body.append(s); const v = getComputedStyle(s).color; s.remove(); return v; };

function cursore(def, valore, onInput, { aiuto = true } = {}) {
  const id = `c-${Math.random().toString(36).slice(2)}`;
  const out = el('output', { class: 't-dato', for: id }, String(valore));
  const r = el('input', { type: 'range', id, min: def.min, max: def.max, step: def.passo, value: valore });
  r.addEventListener('input', () => { out.textContent = r.value; onInput(Number(r.value)); });
  // la spiegazione non è più scritta sotto: compare passando sopra il cursore
  return el('div', { class: 'cursore', title: aiuto && def.aiuto ? def.aiuto : null },
    el('label', { for: id, class: 't-didascalia' }, def.nome), r, out);
}

/**
 * @param {HTMLElement} contenitore
 * @param {{ricetta?:object, immagine?:HTMLElement, onCambio?:(ricetta)=>void, onCaricata?:(info)=>void}} opz
 *   immagine: contenuto in più per la card "Immagine" (es. il ritaglio nella registrazione)
 */
export async function creaEditor(contenitore, opz = {}) {
  const { motori, preset } = await caricaDatiMotori();
  const worker = new Worker('/shared/tassonomie/worker.js', { type: 'module' });
  let ricetta = opz.ricetta ? structuredClone(migraRicetta(opz.ricetta)) : ricettaDaPreset(motori, preset, preset.predefinito);
  for (const q of QUADRANTI) ricetta.quadranti[q] ??= structuredClone(ricettaDaPreset(motori, preset, preset.predefinito).quadranti[q]);
  ricetta.sfondo = { attivo: false, metodo: 'riempimento-bordi', tolleranza: 18, pulizia: 1, sfumatura: 0, trasparente: true, correzioni: [], ...ricetta.sfondo };
  let info = null, istogramma = null;
  const soglie = {}, ui = {};
  let attesaPieno = null, attesaCaricata = null;

  const box = {
    globali: el('div', { class: 'canali', role: 'group', 'aria-label': motori.globali.canale.nome }),
    info: el('p', { class: 't-dato secondario info' }),
    quadranti: el('section', { class: 'quadranti' }),
    sfondo: el('section', { class: 'pannello scheda-lavoro sfondo' }),
  };
  // card "Immagine": il canale da cui si parte (con le anteprime in grigio), il ritaglio se c'è, i dati
  box.immagine = el('section', { class: 'pannello scheda-lavoro immagine' },
    el('h3', { class: 't-sottotitolo' }, t('tassonomie.immagine')),
    el('span', { class: 't-didascalia' }, motori.globali.canale.nome), box.globali,
    opz.immagine ?? null, box.info);
  contenitore.replaceChildren(el('div', { class: 'schede-lavoro' }, box.immagine, box.sfondo), box.quadranti);

  const cambiato = () => opz.onCambio?.(ricetta);

  // ---------------------------------------------------------------- worker
  worker.onmessage = ({ data: m }) => {
    switch (m.tipo) {
      case 'caricata':
        info = m;
        // dimensioni dell'immagine finale e stampa massima a 300 dpi: si conservano nella ricetta
        ricetta.master = { lato_lungo: m.master.lato_lungo, ridotto: ricetta.master?.ridotto ?? m.master.ridotto, larghezza: m.master.larghezza, altezza: m.master.altezza, stampa_max_cm: Math.round(m.master.lato_lungo / 300 * 2.54 * 10) / 10 };
        mostraInfo();
        inviaContesto();
        attesaCaricata?.(m); attesaCaricata = null;
        opz.onCaricata?.(m);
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
        attesaPieno?.avanza?.(m.fatto / m.totale);
        break;
      case 'pieno':
        attesaPieno?.ok(m); attesaPieno = null;
        break;
      case 'errore':
        console.error(m);
        if (m.per === 'pieno') { attesaPieno?.ko(new Error(m.messaggio)); attesaPieno = null; }
        break;
    }
  };

  function inviaContesto() {
    cambiato();
    if (!info) return;
    worker.postMessage({ tipo: 'contesto', globali: ricetta.globali, sfondo: ricetta.sfondo });
    QUADRANTI.forEach(calcola);
  }

  function calcola(q) {
    cambiato();
    if (!info) return;
    const r = ricetta.quadranti[q];
    worker.postMessage({ tipo: 'calcola', quadrante: q, motore: r.motore, parametri: r.parametri, inverti: !!r.inverti, inchiostro: ricetta.globali.inchiostro, carta: ricetta.globali.carta });
  }

  function mostraInfo() {
    const { anteprima: a, master: m } = info;
    const cm = (m.lato_lungo / 300 * 2.54).toFixed(1).replace('.', ',');
    const voce = (k, v) => el('span', {}, el('span', { class: 't-didascalia' }, `${k} `), v);
    box.info.replaceChildren(
      voce(t('tassonomie.anteprima'), `${a.larghezza} × ${a.altezza} px`),
      voce(t('tassonomie.master'), `${m.larghezza} × ${m.altezza} px${ricetta.master?.ridotto ? ` (${t('tassonomie.ridotto')})` : ''}`),
      voce(t('tassonomie.stampa_max'), `${cm} cm`));
  }

  // ---------------------------------------------------------------- canale
  // Pre-sfocatura, inchiostro e carta restano nella ricetta ai valori iniziali, ma non si regolano più.
  const teleCanali = {};
  function costruisciGlobali() {
    const g = ricetta.globali, mc = motori.globali.canale;
    const bottoni = mc.opzioni.map((o) => {
      let tela = teleCanali[o.valore];
      if (!tela) {
        tela = teleCanali[o.valore] = el('canvas', { class: 'tela-canale' });
        const off = tela.transferControlToOffscreen();
        worker.postMessage({ tipo: 'tele', tele: { [`canale-${o.valore}`]: off } }, [off]);
      }
      return el('button', { type: 'button', class: 'canale', 'aria-pressed': String(g.canale === o.valore), title: mc.aiuto, onclick: () => {
        g.canale = o.valore; costruisciGlobali(); inviaContesto();
      } }, tela, el('span', { class: 't-didascalia' }, o.nome));
    });
    box.globali.replaceChildren(...bottoni);
  }

  // ---------------------------------------------------------------- quadranti
  function costruisciQuadrante(q) {
    const dq = motori.quadranti[q], r = ricetta.quadranti[q], dm = motori.motori[r.motore];
    let u = ui[q];
    if (!u) {
      const tela = el('canvas', { class: 'tela scacchiera', 'aria-label': dq.nome });
      const off = tela.transferControlToOffscreen();
      worker.postMessage({ tipo: 'tele', tele: { [q]: off } }, [off]);
      u = ui[q] = { tela, ms: el('span', { class: 't-dato secondario' }), ist: el('canvas', { class: 'istogramma' }), corpo: el('div', { class: 'corpo' }), box: el('article', { class: 'quadrante pannello', 'data-quadrante': q }) };
      u.box.append(el('header', {}, el('h3', { class: 't-sottotitolo' }, dq.nome), u.ms), u.tela, u.ist, u.corpo);
      box.quadranti.append(u.box);
    }

    const principali = dm.parametri.filter((p) => p.principale), avanzati = dm.parametri.filter((p) => !p.principale);
    const sposta = (k) => (v) => { r.parametri[k] = v; ricetta.preset = null; calcola(q); };
    const inv = el('input', { type: 'checkbox', checked: !!r.inverti });
    inv.addEventListener('change', () => { r.inverti = inv.checked; calcola(q); });

    let scelta = null;
    if (dq.motori.length > 1) {
      const s = el('select', { 'aria-label': t('tassonomie.motore') }, dq.motori.map((k) => el('option', { value: k, selected: k === r.motore }, motori.motori[k].nome)));
      s.addEventListener('change', () => {
        r.motore = s.value; r.parametri = normalizzaParametri(motori, s.value, {}); ricetta.preset = null;
        costruisciQuadrante(q); calcola(q);
      });
      scelta = s;
    }
    // in alto: Inverti a sinistra, il motore a destra (al posto della scritta "Motore")
    const interruttore = el('label', { class: 'interruttore' }, inv, el('span', {}, t('tassonomie.inverti')));

    u.corpo.replaceChildren(el('div', { class: 'cursori' },
      el('div', { class: 'riga-opzioni' }, interruttore, scelta),
      el('p', { class: 't-didascalia descrizione-motore', title: dm.quando ?? null }, dm.descrizione),
      principali.map((p) => cursore(p, r.parametri[p.k], sposta(p.k))),
      avanzati.length ? el('details', {}, el('summary', { class: 't-didascalia' }, t('tassonomie.avanzate')),
        el('div', { class: 'cursori' }, avanzati.map((p) => cursore(p, r.parametri[p.k], sposta(p.k))))) : null,
      dq.guida ? el('details', {}, el('summary', { class: 't-didascalia' }, t('tassonomie.guida')),
        el('ul', { class: 't-didascalia' }, dq.guida.map((g) => el('li', {}, g)))) : null,
      alternative(q)));
  }

  /** D10: in ogni quadrante la regolazione attuale è la principale; quelle salvate come varianti restano nella ricetta. */
  function alternative(q) {
    const r = ricetta.quadranti[q], lista = r.alternative ?? [];
    const nome = (a) => `${motori.motori[a.motore].nome} · ${Object.entries(a.parametri).map(([k, v]) => `${k} ${v}`).join(', ')}${a.inverti ? ` · ${t('tassonomie.invertito')}` : ''}`;
    // anche l'inversione fa parte della variante
    const attuale = () => ({ motore: r.motore, parametri: { ...r.parametri }, ...(r.inverti ? { inverti: true } : {}) });
    const aggiorna = () => { if (!r.alternative?.length) delete r.alternative; costruisciQuadrante(q); calcola(q); };
    return el('div', { class: 'alternative' },
      el('button', { type: 'button', class: 'primario salva-variante', onclick: () => {
        const nuova = attuale();
        if (!lista.some((a) => stessaRicettaQuadrante(a, nuova))) r.alternative = [...lista, { id: prossimoIdVariante(r), ...nuova }];
        aggiorna();
      } }, t('tassonomie.alternativa')),
      el('p', { class: 'varianti-salvate' }, `${t('tassonomie.alternative')}: `, lista.length ? String(lista.length) : t('tassonomie.nessuna_alternativa')),
      lista.length
        ? el('ul', {}, lista.map((a, i) => el('li', {}, el('span', { class: 't-dato' }, nome(a)), el('span', {},
          el('button', { type: 'button', onclick: () => {
            const vecchia = { id: a.id, ...attuale() };
            r.motore = a.motore; r.parametri = { ...a.parametri }; r.inverti = !!a.inverti; lista[i] = vecchia; r.alternative = lista; ricetta.preset = null;
            aggiorna();
          } }, t('tassonomie.usa')), ' ',
          el('button', { type: 'button', onclick: () => { lista.splice(i, 1); r.alternative = lista; aggiorna(); } }, t('tassonomie.rimuovi'))))))
        : null);
  }

  function disegnaIstogramma(q) {
    const c = ui[q]?.ist;
    if (!c || c.hidden || !istogramma || !c.isConnected) return;
    const dpr = devicePixelRatio || 1, W = (c.width = Math.round(c.clientWidth * dpr) || 256), H = (c.height = Math.round(36 * dpr));
    const g = c.getContext('2d'), mx = Math.max(...istogramma) || 1;
    g.fillStyle = coloreDi('colore-istogramma');
    for (let i = 0; i < 256; i++) { const bh = Math.sqrt(istogramma[i] / mx) * H; g.fillRect(i * W / 256, H - bh, Math.ceil(W / 256), bh); }
    if (soglie[q] != null) { g.fillStyle = coloreDi('colore-soglia'); g.fillRect(soglie[q] * W / 256 - dpr, 0, 2 * dpr, H); }
  }

  // ---------------------------------------------------------------- sfondo e pennello
  // La card resta in cima con le regolazioni e una piccola maschera; il pennello lavora in una
  // finestra grande. La tela della maschera è una sola (è del worker): si sposta fra card e finestra.
  function costruisciSfondo() {
    const sf = ricetta.sfondo, d = motori.sfondo;
    const attivo = el('input', { type: 'checkbox', checked: sf.attivo });
    const tele = el('div', { class: `tela-maschera scacchiera${sf.attivo ? '' : ' spenta'}` });
    const trasp = el('input', { type: 'checkbox', checked: sf.trasparente !== false });
    trasp.addEventListener('change', () => { sf.trasparente = trasp.checked; QUADRANTI.forEach(calcola); });

    const telaMaschera = el('canvas', { 'aria-label': t('tassonomie.maschera') });
    const sopra = el('canvas', { class: 'sopra' });
    const off = telaMaschera.transferControlToOffscreen();
    worker.postMessage({ tipo: 'tele', tele: { maschera: off } }, [off]);
    tele.append(telaMaschera, sopra);
    const postoCard = el('div', { class: 'posto-maschera' }, tele);

    // --- pennello: solo nella finestra; "oggetto" aggiunge alla sagoma, "sfondo" toglie,
    //     "riempi" toglie con un clic lo sfondo chiuso attorno al punto (es. dentro i manici di un vaso)
    let modo = 'riempi', dimensione = 24, inFinestra = false;
    // una riga sola di spiegazione, quella dello strumento scelto
    const aiutoModo = el('p', { class: 't-didascalia' }, t('tassonomie.aiuto_riempi'));
    const AIUTI = { riempi: 'aiuto_riempi', aggiungi: 'aiuto_oggetto', togli: 'aiuto_sfondo' };
    const bottoni = [['pennello_riempi', 'riempi'], ['pennello_aggiungi', 'aggiungi'], ['pennello_togli', 'togli']].map(([k, m]) =>
      el('button', { type: 'button', 'aria-pressed': String(modo === m), onclick: (e) => {
        modo = m; bottoni.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
        dimensioneBox.hidden = m === 'riempi';
        aiutoModo.textContent = t(`tassonomie.${AIUTI[m]}`);
        disegnaSopra();
      } }, t(`tassonomie.${k}`)));

    // tratto in corso: coordinate in frazioni (0..1), indipendenti dalla risoluzione
    let tratto = null, ultimo = null;
    const punto = (e) => { const r = sopra.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height].map((v) => Number(v.toFixed(4))); };
    sopra.addEventListener('pointerdown', (e) => {
      if (!inFinestra || !sf.attivo || !info) return;
      if (modo === 'riempi') {
        sf.correzioni = [...(sf.correzioni ?? []), { modo: 'riempi', r: 0, punti: [punto(e)] }];
        disegnaSopra(); inviaContesto();
        return;
      }
      sopra.setPointerCapture(e.pointerId);
      const L = Math.max(info.anteprima.larghezza, info.anteprima.altezza);
      tratto = { modo, r: Number((dimensione / 2 / L).toFixed(4)), punti: [punto(e)] };
      ultimo = tratto.punti[0];
      disegnaSopra();
    });
    sopra.addEventListener('pointermove', (e) => {
      if (!inFinestra) return;
      ultimo = punto(e);
      if (tratto) tratto.punti.push(ultimo);
      disegnaSopra();
    });
    sopra.addEventListener('pointerleave', () => { if (!tratto) { ultimo = null; disegnaSopra(); } });
    const fine = () => {
      if (!tratto) return;
      sf.correzioni = [...(sf.correzioni ?? []), tratto];
      tratto = null;
      disegnaSopra();
      inviaContesto();
    };
    sopra.addEventListener('pointerup', fine);
    sopra.addEventListener('pointercancel', fine);

    /** Tratto in corso e, sotto il puntatore, l'impronta del pennello in trasparenza (la sua grandezza vera). */
    function disegnaSopra() {
      const r = sopra.getBoundingClientRect(), dpr = devicePixelRatio || 1;
      sopra.width = Math.round(r.width * dpr); sopra.height = Math.round(r.height * dpr);
      const g = sopra.getContext('2d');
      if (!info || !r.width) return;
      const diametro = dimensione * (r.width / info.anteprima.larghezza) * dpr;
      // i punti di riempimento già messi: un piccolo mirino ciascuno
      const mirino = (x, y, k) => {
        g.globalAlpha = 1; g.lineWidth = 2 * dpr; g.strokeStyle = coloreDi('colore-soglia');
        g.beginPath(); g.arc(x, y, k, 0, Math.PI * 2);
        g.moveTo(x - 2 * k, y); g.lineTo(x + 2 * k, y); g.moveTo(x, y - 2 * k); g.lineTo(x, y + 2 * k); g.stroke();
      };
      for (const c of sf.correzioni ?? []) if (c.modo === 'riempi') for (const [x, y] of c.punti) mirino(x * sopra.width, y * sopra.height, 5 * dpr);
      if (modo === 'riempi') { if (ultimo) mirino(ultimo[0] * sopra.width, ultimo[1] * sopra.height, 7 * dpr); return; }
      const colore = coloreDi(modo === 'aggiungi' ? 'colore-pennello' : 'colore-pennello-sfondo');
      if (tratto) {
        g.strokeStyle = colore; g.globalAlpha = 0.6;
        g.lineWidth = diametro; g.lineCap = g.lineJoin = 'round';
        g.beginPath();
        tratto.punti.forEach(([x, y], i) => (i ? g.lineTo(x * sopra.width, y * sopra.height) : g.moveTo(x * sopra.width, y * sopra.height)));
        if (tratto.punti.length === 1) g.lineTo(tratto.punti[0][0] * sopra.width + 0.1, tratto.punti[0][1] * sopra.height);
        g.stroke();
      }
      if (ultimo) {
        const [x, y] = [ultimo[0] * sopra.width, ultimo[1] * sopra.height];
        g.globalAlpha = 0.35; g.fillStyle = colore;
        g.beginPath(); g.arc(x, y, diametro / 2, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1; g.lineWidth = dpr; g.strokeStyle = coloreDi('colore-soglia');
        g.stroke();
      }
    }

    const dimensioneBox = el('div', { hidden: modo === 'riempi' }, cursore({ nome: t('tassonomie.pennello_dimensione'), min: 2, max: 120, passo: 1 }, dimensione, (v) => { dimensione = v; disegnaSopra(); }, { aiuto: false }));

    // --- finestra del pennello
    const cancella = el('button', { type: 'button', onclick: async () => {
      if (!(sf.correzioni ?? []).length) return;
      const ok = await conferma({ titolo: t('tassonomie.cancella_tratti_titolo'), testo: t('tassonomie.cancella_tratti_testo'), si: t('tassonomie.cancella_tratti') });
      if (ok) { sf.correzioni = []; disegnaSopra(); inviaContesto(); }
    } }, t('tassonomie.cancella_tratti'));
    const postoFinestra = el('div', { class: 'posto-maschera' });
    const fatto = el('button', { type: 'button', class: 'primario' }, t('tassonomie.fatto'));
    let velo = 60;
    const vista = (sovrapposta) => worker.postMessage({ tipo: 'vista-maschera', vista: { sovrapposta, opacita: velo / 100 } });
    const finestra = el('dialog', { class: 'finestra-pennello' },
      el('header', {}, el('h2', { class: 't-sottotitolo' }, t('tassonomie.pennello_titolo')), fatto),
      el('div', { class: 'corpo-pennello' },
        postoFinestra,
        // colonna di destra: tre gruppi in ordine d'uso, ognuno con la sua etichetta
        el('div', { class: 'strumenti strumenti-pennello' },
          el('section', { class: 'gruppo-pennello' },
            el('h3', { class: 't-etichetta' }, t('tassonomie.strumento')),
            el('div', { class: 'segmenti' }, bottoni),
            aiutoModo,
            dimensioneBox),
          el('section', { class: 'gruppo-pennello' },
            el('h3', { class: 't-etichetta' }, t('tassonomie.velo_sfondo')),
            cursore({ nome: t('tassonomie.velo_intensita'), min: 0, max: 100, passo: 5, aiuto: t('tassonomie.velo_aiuto') }, velo, (v) => { velo = v; vista(true); })),
          el('section', { class: 'gruppo-pennello' },
            el('h3', { class: 't-etichetta' }, t('tassonomie.correzioni')),
            el('div', { class: 'riga-tratti' },
              el('button', { type: 'button', onclick: () => { sf.correzioni = (sf.correzioni ?? []).slice(0, -1); disegnaSopra(); inviaContesto(); } }, t('tassonomie.annulla_tratto')),
              cancella)))));
    fatto.addEventListener('click', () => finestra.close());
    finestra.addEventListener('close', () => { vista(false); inFinestra = false; ultimo = null; postoCard.append(tele); disegnaSopra(); });
    const apri = el('button', { type: 'button', disabled: !sf.attivo, onclick: () => {
      inFinestra = true; postoFinestra.append(tele); vista(true);
      document.body.append(finestra); finestra.showModal();
    } }, t('tassonomie.pennello_apri'));
    attivo.addEventListener('change', () => { sf.attivo = attivo.checked; tele.classList.toggle('spenta', !sf.attivo); apri.disabled = !sf.attivo; inviaContesto(); });

    function sposta(k) { return (v) => { sf[k] = v; inviaContesto(); }; }
    // a sinistra la maschera a tutta altezza; a destra titolo, interruttori, tolleranza e il pulsante
    box.sfondo.replaceChildren(
      el('div', { class: 'sfondo-layout' },
        postoCard,
        el('div', { class: 'sfondo-controlli' },
          el('h3', { class: 't-sottotitolo' }, d.nome),
          el('p', { class: 't-didascalia' }, d.descrizione),
          el('div', { class: 'interruttori' },
            el('label', { class: 'interruttore' }, attivo, el('span', {}, t('tassonomie.sfondo_attiva'))),
            el('label', { class: 'interruttore', title: t('tassonomie.sfondo_trasparente_aiuto') }, trasp, el('span', {}, t('tassonomie.sfondo_trasparente')))),
          d.parametri.filter((p) => p.principale).map((p) => cursore(p, sf[p.k], sposta(p.k), { aiuto: false })),
          el('details', {}, el('summary', { class: 't-didascalia' }, t('tassonomie.avanzate')),
            el('div', { class: 'cursori' }, d.parametri.filter((p) => !p.principale).map((p) => cursore(p, sf[p.k], sposta(p.k))))),
          el('div', { class: 'azioni-scheda' }, apri))));
    distruggiSfondo = () => finestra.remove();
  }
  let distruggiSfondo = () => {};

  costruisciGlobali();
  QUADRANTI.forEach(costruisciQuadrante);
  costruisciSfondo();
  const ridisegna = () => QUADRANTI.forEach(disegnaIstogramma);
  addEventListener('resize', ridisegna);

  return {
    /** Carica un'immagine (ImageBitmap già orientata). Risolve quando l'anteprima è pronta. */
    carica(bitmap) {
      return new Promise((ok) => {
        attesaCaricata = ok;
        worker.postMessage({ tipo: 'carica', bitmap, lato_anteprima: LATO_ANTEPRIMA, lato_master_max: LATO_MASTER }, [bitmap]);
      });
    },
    ricetta: () => ricetta,
    /** Calcolo a piena risoluzione: { file: { 'silhouette-piena.png': Blob, … }, master }. */
    pieno(avanza) {
      return new Promise((ok, ko) => {
        attesaPieno = { ok, ko, avanza };
        worker.postMessage({ tipo: 'pieno', ricetta: structuredClone(ricetta) });
      });
    },
    distruggi() { worker.terminate(); removeEventListener('resize', ridisegna); distruggiSfondo(); contenitore.replaceChildren(); },
  };
}
