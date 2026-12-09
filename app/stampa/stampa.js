// PDF A3 della vista corrente (tappa 5, D14): impaginazione condivisa, generazione con pdf-lib,
// anteprima con pdf.js. La vista arriva dall'indirizzo (#…), la stessa dell'Archivio.

import { intestazione, t, $, el, api } from '/comune.js';
import { applicaVista, VISTA_VUOTA } from '/shared/viste/viste.js';
import { quadranteValido } from '/shared/tassonomie/ricette.js';
import { impagina, DPI_STAMPA } from '/shared/stampa/impagina.js';
import { creaPdf } from '/shared/stampa/pdf.js';
import { slug } from '/shared/schema/codice.js';
import * as pdfjs from 'pdfjs';

pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
const imp = await intestazione();
const pagina = $('#pagina');

let vista;
try { vista = { ...structuredClone(VISTA_VUOTA), ...JSON.parse(decodeURIComponent(location.hash.slice(1))) }; }
catch { vista = structuredClone(VISTA_VUOTA); }
vista.quadrante = quadranteValido(vista.quadrante);

const [indice, motori, font] = await Promise.all([
  api('GET', '/indice'),
  fetch('/shared/tassonomie/motori.json').then((r) => r.json()),
  Promise.all(['Inter-Regular', 'Inter-SemiBold', 'JetBrainsMono-Regular'].map((f) => fetch(`/shared/stile/font/pdf/${f}.ttf`).then((r) => r.arrayBuffer()))),
]);
const nomeQuadrante = motori.quadranti?.[vista.quadrante]?.nome ?? motori[vista.quadrante]?.nome ?? vista.quadrante;

// token di stile.css: colori e corpi in punti (cap. 11.4) da un solo posto
const token = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const corpi = Object.fromEntries(['titolo', 'sottotitolo', 'testo', 'didascalia', 'dato'].map((s) => [s, Number(token(`--pdf-${s}-pt`)) || 10]));
const colori = { testo: token('--nero'), secondario: token('--grigio-70') };

// --- controlli
const oggi = new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const opz = { orientamento: vista.layout.tipo === 'sequenza' ? 'orizzontale' : 'verticale', didascalie: true, titolo: vista.titolo || t('stampa.titolo_predefinito') };
const titolo = el('input', { type: 'text', value: opz.titolo, 'aria-label': t('stampa.titolo_pdf') });
titolo.addEventListener('change', () => { opz.titolo = titolo.value; genera(); });
const orient = ['verticale', 'orizzontale'].map((o) => el('button', { type: 'button', 'aria-pressed': String(o === opz.orientamento), onclick: () => {
  opz.orientamento = o; orient.forEach((b, i) => b.setAttribute('aria-pressed', String(['verticale', 'orizzontale'][i] === o))); genera();
} }, t(`stampa.${o}`)));
const didascalie = el('input', { type: 'checkbox', checked: true });
didascalie.addEventListener('change', () => { opz.didascalie = didascalie.checked; genera(); });
const stato = el('p', { class: 't-didascalia', role: 'status' });
const barra = el('progress', { max: 1, value: 0, hidden: true });
const scarica = el('a', { class: 'pulsante primario', hidden: true }, t('stampa.scarica'));
const anteprima = el('div', { class: 'anteprima' });

pagina.replaceChildren(
  el('div', { class: 'intro' }, el('h1', { class: 't-titolo' }, t('stampa.titolo')), el('p', { class: 't-didascalia' }, t('stampa.intro'))),
  el('div', { class: 'stampa' },
    el('aside', { class: 'opzioni' },
      el('label', { class: 'campo' }, el('span', { class: 't-didascalia' }, t('stampa.titolo_pdf')), titolo),
      el('div', { class: 'campo' }, el('span', { class: 't-didascalia' }, t('stampa.orientamento')), el('div', { class: 'pulsanti' }, orient)),
      el('label', { class: 't-testo' }, didascalie, ' ', t('stampa.didascalie')),
      barra, stato, scarica,
      el('a', { class: 'pulsante', href: `/archivio/${location.hash}` }, t('stampa.torna'))),
    el('section', { class: 'colonna-anteprima' }, el('h2', { class: 't-sottotitolo' }, t('stampa.anteprima')), anteprima)));

// --- dati della vista (la sequenza nel tempo è sempre per decennio, come nell'Archivio)
const v = vista.layout.tipo === 'sequenza' ? { ...vista, raggruppa: 'decennio', ordina: [{ campo: 'nativi.datazione.da', verso: 'crescente' }] } : vista;
const risultato = applicaVista(indice, v);
const gruppi = risultato.gruppi.map((g) => ({ ...g, elementi: g.elementi.filter((e) => e.immagine) }));
const etichettaGruppo = (g) => {
  if (g.titolo == null) return v.raggruppa === 'decennio' ? t('archivio.senza_data') : t('archivio.senza_valore');
  if (v.raggruppa === 'decennio') return `${g.titolo}–${Number(g.titolo) + 9}`;
  if (v.raggruppa === 'tipo') return t(`archivio.tipo_${g.titolo}`);
  return String(g.titolo);
};

/** PNG della tassonomia, ridotto alla dimensione di stampa a 300 dpi se è più grande (mai ingrandito). */
async function immagine(z) {
  const e = z.elemento;
  if (!e.immagine.tassonomie) return null;
  const r = await fetch(`/file/${e.uid}/tassonomie/${e.immagine.id}/${vista.quadrante}.png?r=${e.oggetto.revisione ?? 0}`);
  if (!r.ok) return null;
  const blob = await r.blob();
  const w = Math.round((z.w / 72) * DPI_STAMPA), h = Math.round((z.h / 72) * DPI_STAMPA);
  if (w >= z.px.w * 0.9) return new Uint8Array(await blob.arrayBuffer()); // già della misura giusta
  const bmp = await createImageBitmap(blob, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d').drawImage(bmp, 0, 0);
  bmp.close();
  return new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
}

let generazione = 0, urlPdf = null;
async function genera() {
  const mia = ++generazione;
  const n = gruppi.reduce((a, g) => a + g.elementi.length, 0);
  if (!n) { stato.textContent = t('stampa.vuota'); anteprima.replaceChildren(); scarica.hidden = true; return; }
  scarica.hidden = true; barra.hidden = false; barra.value = 0;
  stato.textContent = `${t('stampa.generazione')}…`;
  const sottotitolo = `${n} ${t('stampa.immagini_n')} · ${nomeQuadrante} · ${t(`archivio.layout_${vista.layout.tipo}`)} · ${oggi}`;
  const impaginato = impagina(gruppi, vista, {
    ...opz, sottotitolo, corpi, etichettaGruppo,
    piede: `Correnti Mediterranee · ${imp.archivista ?? ''} · ${oggi}`,
  });
  try {
    const byte = await creaPdf(impaginato, {
      font: { regolare: font[0], evidenza: font[1], dato: font[2] }, colori, corpi, immagine,
      metadati: { titolo: opz.titolo, autore: imp.archivista },
      avanza: (f, tot) => { if (mia === generazione) barra.value = f / tot; },
    });
    if (mia !== generazione) return; // nel frattempo è cambiata un'opzione
    if (urlPdf) URL.revokeObjectURL(urlPdf);
    urlPdf = URL.createObjectURL(new Blob([byte], { type: 'application/pdf' }));
    scarica.href = urlPdf;
    scarica.download = `correnti-${slug(opz.titolo)}-${new Date().toISOString().slice(0, 10)}.pdf`;
    scarica.hidden = false;
    const np = impaginato.pagine.length;
    stato.textContent = `A3 ${t(`stampa.${opz.orientamento}`).toLowerCase()} · ${np} ${t(np === 1 ? 'stampa.pagine_1' : 'stampa.pagine_n')} · ${t('stampa.peso')} ${(byte.length / 1e6).toFixed(1).replace('.', ',')} MB`;
    await mostra(byte, mia);
  } catch (e) {
    if (mia === generazione) stato.textContent = `⚠ ${e.message}`;
  } finally {
    if (mia === generazione) barra.hidden = true;
  }
}

/** Anteprima con pdf.js: ogni pagina disegnata in un canvas, alla larghezza della colonna. */
async function mostra(byte, mia) {
  const pdf = await pdfjs.getDocument({ data: byte.slice() }).promise;
  const tele = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    if (mia !== generazione) return;
    const p = await pdf.getPage(i);
    const base = p.getViewport({ scale: 1 });
    const larghezza = Math.min(anteprima.clientWidth || 700, 900);
    const scala = (larghezza / base.width) * (devicePixelRatio || 1);
    const vp = p.getViewport({ scale: scala });
    const c = el('canvas', { class: 'foglio carta', width: Math.round(vp.width), height: Math.round(vp.height), 'aria-label': `${i} / ${pdf.numPages}` });
    await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: vp }).promise;
    tele.push(c);
  }
  if (mia === generazione) anteprima.replaceChildren(...tele);
  pdf.destroy();
}

genera();
