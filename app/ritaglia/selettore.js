// Selettore di un rettangolo su un'immagine (ritagli e inquadratura).
// Il rettangolo è in pixel dell'immagine di riferimento (W × H), qualunque sia la scala a schermo.

import { el } from '/comune.js';

/**
 * @param {{src:string, W:number, H:number, alt?:string, iniziale?:{x,y,w,h}|null, onCambio?:(sel)=>void}} opz
 * @returns {{nodo:HTMLElement, valore:()=>object|null, imposta:(r)=>void, ridisegna:()=>void, pronto:Promise}}
 */
export function creaSelettore({ src, W, H, alt = '', iniziale = null, onCambio = () => {} }) {
  let sel = iniziale ? { ...iniziale } : null;
  const quadro = el('div', { class: 'quadro' });
  const immagine = el('img', { alt, draggable: 'false' });
  const riquadro = el('div', { class: 'riquadro', hidden: true }, ...['nw', 'ne', 'sw', 'se'].map((a) => el('span', { class: `maniglia ${a}`, dataset: { angolo: a } })));
  quadro.append(immagine, riquadro);

  const scala = () => W / (immagine.clientWidth || W);
  function ridisegna() {
    if (sel && immagine.clientWidth) {
      const k = scala();
      Object.assign(riquadro.style, { left: `${sel.x / k}px`, top: `${sel.y / k}px`, width: `${sel.w / k}px`, height: `${sel.h / k}px` });
    }
    riquadro.hidden = !sel;
    onCambio(sel);
  }
  const limita = (r) => {
    const x = Math.max(0, Math.min(r.x, W - 1)), y = Math.max(0, Math.min(r.y, H - 1));
    return { x: Math.round(x), y: Math.round(y), w: Math.round(Math.max(1, Math.min(r.w, W - x))), h: Math.round(Math.max(1, Math.min(r.h, H - y))) };
  };

  // trascinamento: nuovo riquadro, spostamento, angoli
  let azione = null;
  const punto = (e) => { const b = immagine.getBoundingClientRect(), k = scala(); return { x: Math.max(0, Math.min(W, (e.clientX - b.left) * k)), y: Math.max(0, Math.min(H, (e.clientY - b.top) * k)) }; };
  quadro.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    quadro.setPointerCapture(e.pointerId);
    const p0 = punto(e), angolo = e.target.dataset?.angolo;
    if (angolo && sel) azione = { tipo: 'angolo', fisso: { x: angolo.includes('w') ? sel.x + sel.w : sel.x, y: angolo.includes('n') ? sel.y + sel.h : sel.y } };
    // un riquadro grande quanto tutta l'immagine non si sposta: trascinando se ne disegna uno nuovo
    else if (sel && e.target === riquadro && (sel.w < W || sel.h < H)) azione = { tipo: 'sposta', p0, sel0: { ...sel } };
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
    ridisegna();
  });
  const fine = () => { if (azione && sel && (sel.w < 4 || sel.h < 4)) sel = null; azione = null; ridisegna(); };
  quadro.addEventListener('pointerup', fine);
  quadro.addEventListener('pointercancel', fine);
  new ResizeObserver(() => ridisegna()).observe(immagine);

  immagine.src = src;
  const pronto = immagine.decode().catch(() => {}).then(ridisegna);
  return { nodo: quadro, valore: () => sel, imposta: (r) => { sel = r ? { ...r } : null; ridisegna(); }, ridisegna, pronto };
}
