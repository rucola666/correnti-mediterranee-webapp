// Interfaccia di ritaglio (tappa 4, cap. 4 "Ritagli", D9): l'unico punto in cui si vede l'originale.
// Il rettangolo si sceglie sull'anteprima e si salva in pixel dell'originale orientato.

import { intestazione, t, $, el, api } from '/comune.js';

await intestazione();
const pagina = $('#pagina');
const p = new URLSearchParams(location.search);
const uid = p.get('uid');

try {
  await avvia(await api('GET', `/oggetti/${uid}`), p.get('img'));
} catch (e) {
  pagina.replaceChildren(el('p', { class: 'avviso t-testo', role: 'alert' }, `⚠ ${e.message}`), el('a', { href: '/archivio/' }, t('app.torna')));
}

async function avvia(dati, idScelto) {
  const { oggetto: o, nativi: n } = dati;
  const intere = o.immagini.filter((i) => !i.derivata_da);
  const richiesta = o.immagini.find((i) => i.id === idScelto);
  const src = intere.find((i) => i.id === idScelto) ?? intere.find((i) => i.ruolo === 'principale') ?? intere[0];
  const nat = n.immagini.find((i) => i.id === src.id);
  const W = nat.larghezza, H = nat.altezza;
  const indietro = document.referrer && new URL(document.referrer).origin === location.origin ? document.referrer : `/archivio/`;

  // --- selezione in pixel dell'originale
  let sel = null; // { x, y, w, h }
  const quadro = el('div', { class: 'quadro' });
  const immagine = el('img', { alt: o.titolo, draggable: 'false' });
  const riquadro = el('div', { class: 'riquadro', hidden: true }, ...['nw', 'ne', 'sw', 'se'].map((a) => el('span', { class: `maniglia ${a}`, dataset: { angolo: a } })));
  quadro.append(immagine, riquadro);
  const info = el('p', { class: 't-dato', role: 'status' });
  const crea = el('button', { type: 'button', class: 'primario', disabled: true }, t('ritaglia.crea'));
  const errore = el('p', { class: 't-didascalia messaggio-campo', role: 'alert' });

  const scala = () => W / immagine.clientWidth;
  const qualitaDi = (lato) => (lato < 1000 ? 'bassa' : lato < 2500 ? 'media' : lato < 4961 ? 'alta' : 'stampa');
  function disegna() {
    if (!sel) { riquadro.hidden = true; info.textContent = t('ritaglia.nessuna_selezione'); crea.disabled = true; return; }
    const k = scala();
    Object.assign(riquadro.style, { left: `${sel.x / k}px`, top: `${sel.y / k}px`, width: `${sel.w / k}px`, height: `${sel.h / k}px` });
    riquadro.hidden = false;
    const lato = Math.max(sel.w, sel.h);
    const cm = Math.round((Math.min(lato, 4961) / 300) * 2.54 * 10) / 10;
    info.textContent = `${t('ritaglia.selezione')}: ${sel.w} × ${sel.h} ${t('ritaglia.px_originale')} · ${t('ritaglia.qualita')} ${qualitaDi(lato)} · ${t('ritaglia.stampa_max')} ${String(cm).replace('.', ',')} cm`;
    crea.disabled = sel.w < 16 || sel.h < 16;
  }
  const limita = (r) => {
    const x = Math.max(0, Math.min(r.x, W - 1)), y = Math.max(0, Math.min(r.y, H - 1));
    return { x: Math.round(x), y: Math.round(y), w: Math.round(Math.max(1, Math.min(r.w, W - x))), h: Math.round(Math.max(1, Math.min(r.h, H - y))) };
  };

  // --- trascinamento: nuovo riquadro, spostamento, angoli
  let azione = null;
  const punto = (e) => { const b = immagine.getBoundingClientRect(), k = scala(); return { x: Math.max(0, Math.min(W, (e.clientX - b.left) * k)), y: Math.max(0, Math.min(H, (e.clientY - b.top) * k)) }; };
  quadro.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    quadro.setPointerCapture(e.pointerId);
    const p0 = punto(e), angolo = e.target.dataset?.angolo;
    if (angolo && sel) azione = { tipo: 'angolo', angolo, fisso: { x: angolo.includes('w') ? sel.x + sel.w : sel.x, y: angolo.includes('n') ? sel.y + sel.h : sel.y } };
    else if (sel && e.target === riquadro) azione = { tipo: 'sposta', p0, sel0: { ...sel } };
    else azione = { tipo: 'nuovo', fisso: p0 };
  });
  quadro.addEventListener('pointermove', (e) => {
    if (!azione) return;
    const q = punto(e);
    if (azione.tipo === 'sposta') {
      const { sel0, p0 } = azione;
      sel = { ...sel0, x: Math.round(Math.max(0, Math.min(W - sel0.w, sel0.x + q.x - p0.x))), y: Math.round(Math.max(0, Math.min(H - sel0.h, sel0.y + q.y - p0.y))) };
    } else {
      const f = azione.fisso;
      sel = limita({ x: Math.min(f.x, q.x), y: Math.min(f.y, q.y), w: Math.abs(q.x - f.x), h: Math.abs(q.y - f.y) });
    }
    disegna();
  });
  const fine = () => { if (azione && sel && (sel.w < 4 || sel.h < 4)) sel = null; azione = null; disegna(); };
  quadro.addEventListener('pointerup', fine);
  quadro.addEventListener('pointercancel', fine);
  addEventListener('resize', disegna);

  crea.addEventListener('click', async () => {
    crea.disabled = true; errore.textContent = ''; info.textContent = t('ritaglia.creazione');
    try {
      await api('POST', `/oggetti/${uid}/ritagli`, { da: src.id, ...sel });
      location.href = `/registra/?uid=${uid}&passo=c`;
    } catch (e) { errore.textContent = `⚠ ${e.message}`; disegna(); }
  });

  const ritagli = o.immagini.filter((i) => i.derivata_da === src.id);
  pagina.replaceChildren(...[
    el('header', { class: 'intro' },
      el('p', { class: 't-dato secondario' }, o.codice),
      el('h1', { class: 't-titolo' }, t('ritaglia.titolo')),
      el('p', { class: 't-sottotitolo' }, o.titolo),
      el('p', { class: 't-didascalia' }, t('ritaglia.intro'), ' ', t('ritaglia.solo_qui'))),
    richiesta?.derivata_da ? el('p', { class: 'avviso t-testo' }, t('ritaglia.solo_intere')) : null,
    intere.length > 1 ? el('div', { class: 'pulsanti', role: 'group', 'aria-label': t('ritaglia.sorgente') }, intere.map((i) => el('a', {
      class: 'pulsante', href: `?uid=${uid}&img=${i.id}`, 'aria-current': i.id === src.id ? 'true' : null,
    }, i.id))) : null,
    el('div', { class: 'area-ritaglio' }, quadro,
      el('aside', { class: 'pannello-ritaglio' },
        info,
        el('button', { type: 'button', onclick: () => { sel = { x: 0, y: 0, w: W, h: H }; disegna(); } }, t('ritaglia.tutta')),
        crea, errore,
        el('a', { class: 'pulsante', href: indietro }, t('ritaglia.annulla')),
        el('h2', { class: 't-sottotitolo' }, t('ritaglia.ritagli_esistenti')),
        ritagli.length ? el('ul', { class: 'ritagli' }, ritagli.map((r) => el('li', { class: 't-dato' }, `${r.id} · ${r.ritaglio.w} × ${r.ritaglio.h} px`)))
          : el('p', { class: 't-didascalia' }, t('ritaglia.nessun_ritaglio')))),
  ].filter(Boolean));

  immagine.src = `/api/oggetti/${uid}/originale?img=${src.id}`;
  await immagine.decode().catch(() => {});
  disegna();
}
