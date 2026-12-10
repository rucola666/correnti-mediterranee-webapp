// Scheda dell'oggetto nella webapp: rilettura e modifica di dati, tag e varianti senza ripassare
// dalla registrazione. Le modifiche restano in sospeso finché non si preme Salva (attivo solo se
// qualcosa è cambiato). "Modifica" (uno per immagine) riapre in una finestra l'elaborazione grafica
// completa, come nella registrazione: ritaglio, sfondo e le tre elaborazioni threshold.
// Il sito statico non carica questo file: lì la scheda resta in sola lettura (archivio.js).

import { t, el, api, conferma } from '/comune.js';
import { titoloValido } from '/shared/schema/schema.js';
import { QUADRANTI, fileVariante, migraRicetta } from '/shared/tassonomie/ricette.js';
import { bloccoTag, cancellaCampoGlobale } from '/tag.js';
import { CAMPI_LUOGO, origineLuogo } from '/luoghi.js';
import { contenutoRitaglio } from '/tassonomie/ritaglio.js';

for (const href of ['/tag.css', '/tassonomie/tassonomie.css', '/ritaglia/ritaglia.css']) {
  if (!document.querySelector(`link[href="${href}"]`)) document.head.append(el('link', { rel: 'stylesheet', href }));
}

const uguali = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const lista = (s, sep = ',') => s.split(sep).map((x) => x.trim()).filter(Boolean);
// i tag senza voci non contano: { oggetto, immagini } ripuliti, per confrontarli e salvarli
const pulisci = (b) => Object.fromEntries(Object.entries(b ?? {}).filter(([, v]) => v?.length));
const tagPuliti = (a) => ({
  oggetto: pulisci(a.oggetto),
  immagini: Object.fromEntries(Object.entries(a.immagini ?? {}).map(([k, b]) => [k, pulisci(b)]).filter(([, b]) => Object.keys(b).length)),
});

/** Valori del modulo dei dati, come stringhe (per confrontarli e rimandarli al server). */
function moduloDa(n, o) {
  const d = n.descrizione ?? {};
  return {
    titolo: o.titolo ?? '',
    link: n.fonte?.url ?? '',
    datazione: d.datazione?.valore ?? '',
    ...Object.fromEntries(CAMPI_LUOGO.map((k) => [k, d[k]?.valore ?? ''])),
    descrizione: d.descrizione?.valore ?? '',
    autori: (d.autori ?? []).map((a) => a.nome).join('\n'),
    materiali: (n.artefatto?.materiali ?? []).join(', '),
    tecniche: (n.artefatto?.tecniche ?? []).join(', '),
    dimensioni: n.artefatto?.dimensioni?.testo ?? '',
    fotografo: n.foto?.fotografo ?? '',
    supporto: n.foto?.supporto ?? '',
    tecnica_foto: n.foto?.tecnica ?? '',
    luogo_ripresa: n.foto?.luogo_ripresa ?? '',
  };
}

/** Ordine delle varianti per immagine e quadrante: 'principale' e gli id (v1, v2…). */
function ordiniDa(tassonomie) {
  const out = {};
  for (const [img, r0] of Object.entries(tassonomie ?? {})) {
    if (!r0) continue;
    const r = migraRicetta(r0);
    out[img] = Object.fromEntries(QUADRANTI.map((q) => [q, ['principale', ...(r.quadranti[q]?.alternative ?? []).map((a) => a.id)]]));
  }
  return out;
}

/**
 * Apre la scheda modificabile di un oggetto dentro `dialogo`.
 * @param {{uid:string, immagine?:string, quadrante?:string, campi:object, motori:object, onSalvato:()=>void}} opz
 */
export async function apriSchedaModifica(dialogo, { uid, immagine, quadrante, campi, motori, onSalvato }) {
  let dati = await api('GET', `/oggetti/${uid}`);
  let modulo, agg, ordini, inizio;
  const azzera = () => {
    modulo = moduloDa(dati.nativi, dati.oggetto);
    agg = { oggetto: structuredClone(dati.aggiunti.oggetto ?? {}), immagini: structuredClone(dati.aggiunti.immagini ?? {}) };
    ordini = ordiniDa(dati.tassonomie);
    inizio = structuredClone({ modulo, agg: tagPuliti(agg), ordini });
  };
  azzera();
  let img = dati.oggetto.immagini.some((i) => i.id === immagine) ? immagine : dati.oggetto.immagini[0].id;
  let scelta = { q: QUADRANTI.includes(quadrante) ? quadrante : QUADRANTI[0], chiave: 'principale' };
  const nomeQ = (q) => motori.quadranti?.[q]?.nome ?? q;
  const cambiato = () => !uguali({ modulo, agg: tagPuliti(agg), ordini }, inizio);

  const stato = el('p', { class: 't-didascalia', role: 'status' });
  const salva = el('button', { type: 'button', class: 'primario', disabled: true }, t('archivio.salva'));
  // un pulsante "Modifica" per immagine: riapre la sua elaborazione grafica completa
  const modifiche = [];
  const segna = () => {
    const c = cambiato();
    salva.disabled = !c;
    for (const b of modifiche) { b.disabled = c; b.title = c ? t('archivio.prima_salva') : t('archivio.modifica_aiuto'); }
  };

  const o = () => dati.oggetto;
  const urlVariante = (i, q, chiave) => `/file/${o().uid}/web/${i}/${chiave === 'principale' ? q : fileVariante(q, chiave)}.webp?r=${o().revisione}`;
  const ricettaQ = (i, q) => migraRicetta(dati.tassonomie?.[i])?.quadranti?.[q];
  const descriviVariante = (i, q, chiave) => {
    const r = ricettaQ(i, q);
    const v = chiave === 'principale' ? r : r?.alternative?.find((a) => a.id === chiave);
    if (!v) return '';
    return `${motori.motori[v.motore]?.nome ?? v.motore}${v.inverti ? ` · ${t('tassonomie.invertito')}` : ''}`;
  };
  const immagineVista = (src, alt) => {
    const im = el('img', { src, alt, class: 'carta', loading: 'lazy' });
    im.addEventListener('error', () => im.replaceWith(el('div', { class: 'segnaposto t-didascalia' }, t('archivio.variante_senza_immagine'))), { once: true });
    return im;
  };

  // ------------------------------------------------ colonna delle immagini
  const grande = el('div', { class: 'grande' });
  const tabella = el('div', { class: 'tabella-varianti', role: 'table', 'aria-label': t('archivio.elaborazioni') });

  function disegnaGrande() {
    const tass = o().immagini.find((i) => i.id === img);
    const haTass = !!dati.tassonomie?.[img];
    grande.replaceChildren(haTass ? immagineVista(urlVariante(img, scelta.q, scelta.chiave), o().titolo) : el('div', { class: 'segnaposto t-didascalia' }, t('archivio.senza_tassonomie')));
    grande.dataset.immagine = tass?.id ?? '';
  }

  /** Sposta una variante nella lista di un'immagine e quadrante (in sospeso fino a Salva). */
  function sposta(i, q, da, a) {
    const voci = [...ordini[i][q]];
    if (a < 0 || a >= voci.length || da === a) return;
    const [x] = voci.splice(da, 1);
    voci.splice(a, 0, x);
    ordini[i][q] = voci;
    disegnaTabella(); segna();
  }

  /** Sceglie cosa si vede in grande; se cambia immagine, cambiano anche i suoi tag. */
  function scegli(i, q, chiave) {
    const altra = i !== img;
    img = i; scelta = { q, chiave };
    disegnaGrande(); disegnaTabella();
    if (altra) disegnaDati();
  }

  /** Una cella della tabella: le varianti di un'immagine per un quadrante. */
  function cella(i, q) {
    const voci = ordini[i]?.[q] ?? [];
    let trascinata = null;
    const togliLinee = () => elenco.querySelectorAll('.linea-sopra, .linea-sotto').forEach((x) => x.classList.remove('linea-sopra', 'linea-sotto'));
    const elenco = el('ol', { class: 'varianti' }, voci.map((chiave, n) => {
      const piccolo = (testo, etichetta, onclick, attivo = true) => el('button', { type: 'button', class: 'piccolo', title: etichetta, 'aria-label': etichetta, disabled: !attivo, onclick }, testo);
      const immagine = immagineVista(urlVariante(i, q, chiave), descriviVariante(i, q, chiave));
      immagine.draggable = false;
      const li = el('li', { class: 'variante', draggable: voci.length > 1 ? 'true' : 'false' },
        el('button', { type: 'button', class: 'scegli', draggable: 'false', 'aria-pressed': String(img === i && scelta.q === q && scelta.chiave === chiave), title: descriviVariante(i, q, chiave), onclick: () => scegli(i, q, chiave) },
          immagine,
          el('span', { class: 't-didascalia' }, n === 0 ? `★ ${t('archivio.predefinita')}` : `${n + 1}. ${descriviVariante(i, q, chiave)}`)),
        voci.length > 1 ? el('div', { class: 'azioni-variante' },
          el('span', { class: 'maniglia t-didascalia', title: t('archivio.trascina'), 'aria-hidden': 'true' }, '⠿'),
          piccolo('↑', t('archivio.su'), () => sposta(i, q, n, n - 1), n > 0),
          piccolo('↓', t('archivio.giu'), () => sposta(i, q, n, n + 1), n < voci.length - 1),
          n > 0 ? piccolo('★', t('archivio.rendi_predefinita'), () => sposta(i, q, n, 0)) : null,
          piccolo('×', t('archivio.togli_variante'), () => {
            ordini[i][q] = voci.filter((k) => k !== chiave);
            if (img === i && scelta.q === q && scelta.chiave === chiave) scelta = { q, chiave: ordini[i][q][0] };
            disegnaTabella(); disegnaGrande(); segna();
          })) : null);
      // trascinamento: una linea arancione mostra dove cadrà la variante
      li.addEventListener('dragstart', (e) => { trascinata = n; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', chiave); li.classList.add('trascinata'); });
      li.addEventListener('dragend', () => { li.classList.remove('trascinata'); togliLinee(); trascinata = null; });
      li.addEventListener('dragover', (e) => {
        if (trascinata == null) return;
        e.preventDefault();
        const sotto = e.clientY > li.getBoundingClientRect().top + li.offsetHeight / 2;
        togliLinee();
        li.classList.add(sotto ? 'linea-sotto' : 'linea-sopra');
      });
      li.addEventListener('drop', (e) => {
        e.preventDefault();
        if (trascinata == null) return;
        let a = n + (li.classList.contains('linea-sotto') ? 1 : 0);
        if (trascinata < a) a -= 1;
        const da = trascinata; trascinata = null; togliLinee();
        sposta(i, q, da, a);
      });
      return li;
    }));
    return el('div', { class: 'cella', role: 'cell' },
      voci.length ? elenco : el('p', { class: 't-didascalia' }, t('archivio.senza_tassonomie')));
  }

  /** Tabella delle elaborazioni grafiche: una riga per immagine, una colonna per quadrante. */
  function disegnaTabella() {
    modifiche.length = 0;
    tabella.replaceChildren(
      el('div', { class: 'riga-tabella testa', role: 'row' },
        el('span', { role: 'columnheader' }),
        ...QUADRANTI.map((q) => el('div', { role: 'columnheader' }, el('button', { type: 'button', class: 'quadrante-testa', 'aria-pressed': String(scelta.q === q),
          onclick: () => scegli(img, q, ordini[img]?.[q]?.[0] ?? 'principale') }, nomeQ(q))))),
      ...o().immagini.map((i) => el('div', { class: 'riga-tabella', role: 'row' },
        el('div', { role: 'rowheader', class: 'testa-riga' }, el('button', { type: 'button', class: 'immagine-testa', 'aria-pressed': String(i.id === img),
          onclick: () => scegli(i.id, scelta.q, ordini[i.id]?.[scelta.q]?.[0] ?? 'principale') }, i.id),
          // ritaglio, sfondo e le tre elaborazioni dell'immagine: tutto nella stessa finestra
          (() => { const b = el('button', { type: 'button', class: 'piccolo', title: t('archivio.modifica_aiuto'), onclick: () => { if (img !== i.id) scegli(i.id, scelta.q, ordini[i.id]?.[scelta.q]?.[0] ?? 'principale'); apriElaborazione(); } }, t('archivio.modifica')); modifiche.push(b); return b; })()),
        ...QUADRANTI.map((q) => cella(i.id, q)))));
    segna();
  }

  // ------------------------------------------------ colonna dei dati
  const datiBox = el('div', { class: 'dati-scheda' });
  const aperte = { dati: true, catalogazione: true };
  const bottoneA4 = el('button', { type: 'button', class: 'apri-a4', title: t('foglio.apri_aiuto'), onclick: async () => {
    if (cambiato()) { stato.textContent = `⚠ ${t('archivio.prima_salva')}`; return; }
    const { apriFoglioA4 } = await import('./foglio.js');
    apriFoglioA4({ uid, immagine: img, campi, motori });
  } }, t('foglio.apri'));
  const titoloH = el('h2', { class: 't-titolo' });
  const codiceP = el('p', { class: 't-dato secondario' });

  function campoTesto(k, etichetta, { area = false, tipo = 'text', aiuto = null } = {}) {
    const c = area ? el('textarea', {}, modulo[k]) : el('input', { type: tipo, value: modulo[k] });
    c.addEventListener('input', () => { modulo[k] = c.value; if (k === 'titolo') titoloH.textContent = c.value; segna(); });
    return el('label', { class: 'campo' }, el('span', { class: 't-didascalia' }, etichetta), c, aiuto ? el('span', { class: 't-didascalia' }, aiuto) : null);
  }

  function disegnaDati() {
    const n = dati.nativi, tipo = o().tipo;
    titoloH.textContent = modulo.titolo;
    codiceP.textContent = o().codice;
    // dati del catalogo che non si scrivono qui (vengono dalla fonte): solo da rileggere
    const sola = Object.entries(t('archivio.campi_sola_lettura')).map(([campo, nome]) => {
      const v = campo.split('.').reduce((x, k) => x?.[k], n);
      const val = v?.valore ?? v;
      if (val == null || (Array.isArray(val) && !val.length) || typeof val === 'object' && !Array.isArray(val)) return null;
      return [el('dt', { class: 't-etichetta' }, nome), el('dd', { class: 't-testo' }, Array.isArray(val) ? val.map((x) => x?.valore ?? x).join(', ') : String(val))];
    }).filter(Boolean).flat();
    const tagImmagine = (agg.immagini[img] ??= {});
    // "Dati" e "Catalogazione" si chiudono e si riaprono; restano come li si è lasciati finché la scheda è aperta
    const tendina = (chiave, titolo, classe, ...figli) => {
      const d = el('details', { class: `tendina ${classe}`, open: aperte[chiave] }, el('summary', {}, el('h3', { class: 't-sottotitolo' }, titolo)), el('div', { class: 'corpo-tendina' }, ...figli));
      d.addEventListener('toggle', () => { aperte[chiave] = d.open; });
      return d;
    };
    datiBox.replaceChildren(
      bottoneA4,
      tendina('dati', t('archivio.scheda_catalogo'), 'modulo-scheda',
        el('p', { class: 't-didascalia' }, t(`archivio.tipo_${tipo}`)),
        campoTesto('titolo', t('registra.campo_titolo')),
        campoTesto('link', t('registra.campo_link')),
        campoTesto('datazione', t('registra.datazione')),
        ...CAMPI_LUOGO.map((k) => campoTesto(k, t(`registra.${k}`), { aiuto: n.descrizione?.[k]?.ruolo === 'provenienza' ? origineLuogo(n.descrizione[k]) : null })),
        n.descrizione?.luogo?.valore ? el('p', { class: 't-didascalia' }, t('registra.luogo_da_assegnare').replace('{luogo}', n.descrizione.luogo.valore)) : null,
        campoTesto('descrizione', t('registra.descrizione'), { area: true }),
        campoTesto('autori', t('registra.autori'), { area: true, aiuto: t('archivio.uno_per_riga') }),
        ...(tipo === 'ObjA' ? [campoTesto('materiali', t('registra.materiali')), campoTesto('tecniche', t('registra.tecniche')), campoTesto('dimensioni', t('registra.dimensioni'))] : []),
        ...(tipo === 'ObjF' ? [campoTesto('fotografo', t('registra.fotografo')), campoTesto('supporto', t('registra.supporto')), campoTesto('tecnica_foto', t('registra.tecnica_foto')), campoTesto('luogo_ripresa', t('registra.luogo_ripresa'))] : []),
        sola.length ? el('dl', {}, sola) : null),
      tendina('catalogazione', t('archivio.scheda_noi'), 'tag-scheda',
        el('p', { class: 't-didascalia' }, t('archivio.livello_oggetto')),
        bloccoTag(campi, agg.oggetto, 'oggetto', segna, cancellaCampo),
        el('p', { class: 't-didascalia' }, `${t('archivio.livello_immagine')} ${img}`),
        bloccoTag(campi, tagImmagine, 'immagine', segna, cancellaCampo)));
  }

  /** Cancella un campo da tutto il catalogo, dopo un avviso che va approvato. */
  async function cancellaCampo(c) {
    if (cambiato()) { stato.textContent = `⚠ ${t('archivio.prima_salva')}`; return; }
    const nome = campi[c]?.etichetta ?? c;
    try {
      if (!(await cancellaCampoGlobale(campi, c))) return;
      dati = await api('GET', `/oggetti/${uid}`);
      azzera();
      disegnaTutto();
      stato.textContent = t('tag.cancellato').replace('{campo}', nome);
      onSalvato?.();
    } catch (e) { stato.textContent = `⚠ ${e.message}`; }
  }

  function disegnaTutto() { disegnaGrande(); disegnaTabella(); disegnaDati(); segna(); }

  // ------------------------------------------------ salvataggio
  function patchNativi() {
    const m = modulo, p = inizio.modulo, n = dati.nativi, patch = {};
    if (m.titolo !== p.titolo) patch.titolo = m.titolo;
    if (m.link !== p.link) patch.link = m.link.trim();
    const descr = {};
    if (m.datazione !== p.datazione) {
      const anni = m.datazione.match(/\d{3,4}/g)?.map(Number) ?? [];
      descr.datazione = m.datazione.trim() ? { valore: m.datazione.trim(), da: anni[0] ?? null, a: anni.at(-1) ?? null, origine: 'utente' } : null;
    }
    for (const k of [...CAMPI_LUOGO, 'descrizione']) if (m[k] !== p[k]) descr[k] = m[k].trim() ? { valore: m[k].trim(), origine: 'utente' } : null;
    if (m.autori !== p.autori) descr.autori = lista(m.autori, '\n').map((nome) => ({ nome }));
    if (Object.keys(descr).length) patch.descrizione = descr;
    if (['materiali', 'tecniche', 'dimensioni'].some((k) => m[k] !== p[k])) {
      patch.artefatto = { materiali: lista(m.materiali), tecniche: lista(m.tecniche), dimensioni: { ...(n.artefatto?.dimensioni ?? {}), testo: m.dimensioni.trim() || null } };
    }
    if (['fotografo', 'supporto', 'tecnica_foto', 'luogo_ripresa'].some((k) => m[k] !== p[k])) {
      patch.foto = { fotografo: m.fotografo.trim() || null, supporto: m.supporto.trim() || null, tecnica: m.tecnica_foto.trim() || null, luogo_ripresa: m.luogo_ripresa.trim() || null };
    }
    return patch;
  }

  salva.addEventListener('click', async () => {
    if (!titoloValido(modulo.titolo)) { stato.textContent = `⚠ ${t('registra.manca_titolo')}`; return; }
    if (modulo.link.trim() && !/^https?:\/\/\S+\.\S+$/i.test(modulo.link.trim())) { stato.textContent = `⚠ ${t('registra.link_non_valido')}`; return; }
    salva.disabled = true; stato.textContent = t('archivio.salvataggio');
    try {
      const patch = patchNativi();
      if (Object.keys(patch).length) await api('PATCH', `/oggetti/${uid}/nativi`, patch);
      const tag = tagPuliti(agg);
      if (!uguali(tag, inizio.agg)) await api('PUT', `/oggetti/${uid}/aggiunti`, tag);
      for (const [i, perQ] of Object.entries(ordini)) {
        for (const [q, ordine] of Object.entries(perQ)) {
          if (!uguali(ordine, inizio.ordini[i]?.[q])) await api('PUT', `/oggetti/${uid}/tassonomie/${i}/varianti/${q}`, { ordine });
        }
      }
      dati = await api('GET', `/oggetti/${uid}`);
      // i campi nuovi ora sono nel catalogo: si aggiornano (e perdono il segno "solo qui")
      const nuovi = (await api('GET', '/campi')).campi;
      for (const k of Object.keys(campi)) if (!nuovi[k]) delete campi[k];
      Object.assign(campi, nuovi);
      azzera();
      scelta = { q: scelta.q, chiave: 'principale' };
      disegnaTutto();
      stato.textContent = t('archivio.salvato');
      onSalvato?.();
    } catch (e) {
      stato.textContent = `⚠ ${e.message}`;
      segna();
    }
  });

  // ------------------------------------------------ elaborazione grafica in una finestra
  // La stessa dell'elaborazione grafica della registrazione: card "Immagine" con il ritaglio, card dello sfondo,
  // i tre quadranti. Un ritaglio applicato riscrive subito il master: l'editor si riapre sull'inquadratura nuova.
  const finestra = el('dialog', { class: 'finestra-elaborazione' });
  dialogo.after(finestra);
  async function apriElaborazione(ricettaInCorso) {
    if (cambiato()) return;
    const voce = o().immagini.find((i) => i.id === img);
    const [{ creaEditor }, { caricaMaster, salvaTassonomie }] = await Promise.all([import('/tassonomie/editor.js'), import('/tassonomie/salva.js')]);
    const corpo = el('div', { class: 'editor' });
    const barra = el('progress', { max: 1, value: 0, hidden: true });
    const statoE = el('p', { class: 't-didascalia', role: 'status' });
    const annulla = el('button', { type: 'button' }, t('app.annulla'));
    const ok = el('button', { type: 'button', class: 'primario' }, t('archivio.salva_elaborazione'));
    finestra.replaceChildren(
      el('header', {}, el('h2', { class: 't-sottotitolo' }, `${t('archivio.modifica')} · ${o().codice} · ${img}`)),
      corpo,
      el('footer', {}, barra, statoE, annulla, ok));
    if (!finestra.open) finestra.showModal();
    let ed = null, ritagliata = !!ricettaInCorso;
    const chiudi = () => {
      ed?.distruggi(); ed = null; finestra.close(); finestra.replaceChildren();
      // dopo un ritaglio le elaborazioni salvate non valgono più: la scheda lo deve mostrare
      if (ritagliata) { azzera(); disegnaTutto(); onSalvato?.(); }
    };
    annulla.onclick = chiudi;
    finestra.oncancel = (e) => { e.preventDefault(); chiudi(); };
    try {
      const ritaglio = contenutoRitaglio(dati, voce, {
        ricettaCorrente: () => ed.ricetta(),
        onAggiornato: (nuovi) => { dati = nuovi; },
        riapri: (r) => { ed?.distruggi(); ed = null; apriElaborazione(r); },
      });
      if (ricettaInCorso) statoE.textContent = `⚠ ${t('archivio.ritaglio_fatto')}`;
      ed = await creaEditor(corpo, { ricetta: ricettaInCorso ?? dati.tassonomie?.[img] ?? undefined, immagine: ritaglio });
      await ed.carica(await caricaMaster(o(), o().immagini.find((i) => i.id === img)));
    } catch (e) { statoE.textContent = `⚠ ${e.message}`; }
    ok.onclick = async () => {
      ok.disabled = annulla.disabled = true; barra.hidden = false; statoE.textContent = t('archivio.salvataggio');
      try {
        dati = await salvaTassonomie(o(), o().immagini.find((i) => i.id === img), ed, (x) => (barra.value = x));
        ritagliata = true; // ridisegna la scheda alla chiusura
        scelta = { q: scelta.q, chiave: 'principale' };
        chiudi();
        stato.textContent = t('archivio.elaborazione_salvata');
      } catch (e) {
        statoE.textContent = `⚠ ${e.message}`; ok.disabled = annulla.disabled = false; barra.hidden = true;
      }
    };
  }

  // ------------------------------------------------ apertura e chiusura
  const chiudiScheda = async () => {
    if (cambiato() && !(await conferma({ titolo: t('archivio.chiudi_senza_salvare'), testo: t('archivio.chiudi_senza_salvare_testo'), si: t('archivio.chiudi_comunque') }))) return;
    dialogo.close();
    finestra.remove();
  };
  dialogo.oncancel = (e) => { e.preventDefault(); chiudiScheda(); };
  dialogo.onclick = (e) => { if (e.target === dialogo) chiudiScheda(); };

  dialogo.replaceChildren(el('div', { class: 'contenuto' },
    el('header', { class: 'testata-scheda' },
      el('div', {}, codiceP, titoloH),
      el('button', { type: 'button', onclick: chiudiScheda, 'aria-label': t('archivio.chiudi') }, '×')),
    el('div', { class: 'corpo-scheda' },
      el('div', { class: 'immagini-scheda' }, grande, tabella),
      datiBox),
    el('footer', { class: 'piede-scheda' },
      el('span', { class: 'azioni-piede' },
        el('a', { class: 'pulsante', href: `/api/oggetti/${uid}/zip`, download: '', title: t('archivio.scarica_zip_aiuto') }, t('archivio.scarica_zip'))),
      el('span', { class: 'salva-scheda' }, stato, salva))));
  disegnaTutto();
  dialogo.showModal();
}
