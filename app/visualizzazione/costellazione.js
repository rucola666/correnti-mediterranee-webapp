// Costellazione: vista interattiva dei collegamenti tra i record, solo per lo schermo.
// Non si stampa e non si scarica: serve a rubricare a colpo d'occhio i contenuti e a vedere
// che cosa li lega. Criteri di appartenenza: i tag che ricorrono in almeno due dei record scelti
// (la stessa parola in campi diversi è un solo tag); ogni record sta legato ai suoi tag.
// Il disegno si assesta da solo (forze semplici); i nodi si trascinano, passando sopra un nodo
// si accendono i suoi legami, con un clic lo si fissa e se ne leggono i dati.

import { el } from '/comune.js';

const NS = 'http://www.w3.org/2000/svg';
const linea = () => document.createElementNS(NS, 'line');
const MASSIMO_TAG = 28;

// ---------------------------------------------------------------- immagini tinte d'arancio

const tinte = new Map();
/** L'elaborazione (nero su bianco) ridipinta: l'inchiostro diventa del colore dato, la carta trasparente. */
function tinta(url, hex) {
  const k = `${url}|${hex}`;
  if (!tinte.has(k)) {
    tinte.set(k, (async () => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(String(r.status));
      const bmp = await createImageBitmap(await r.blob());
      const s = Math.min(1, 240 / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
      const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(bmp, 0, 0, w, h);
      const id = g.getImageData(0, 0, w, h), d = id.data;
      const v = Number.parseInt(hex.replace('#', ''), 16), R = (v >> 16) & 255, G = (v >> 8) & 255, B = v & 255;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        d[i + 3] = Math.round((255 - lum) * (d[i + 3] / 255));
        d[i] = R; d[i + 1] = G; d[i + 2] = B;
      }
      g.putImageData(id, 0, 0);
      return URL.createObjectURL(await c.convertToBlob({ type: 'image/png' }));
    })().catch((e) => { tinte.delete(k); throw e; }));
  }
  return tinte.get(k);
}

// ---------------------------------------------------------------- dati

/** Tag ricorrenti (per parola) e record che ne hanno almeno uno. */
export function datiCostellazione(records) {
  const tag = new Map();
  const perRecord = records.map((r) => {
    const parole = new Map();
    for (const v of r.tag.values()) parole.set(v.voce.toLowerCase(), v.voce);
    return { r, parole };
  });
  for (const { parole } of perRecord) for (const [k, voce] of parole) {
    const x = tag.get(k) ?? { chiave: k, voce, n: 0 };
    x.n++; tag.set(k, x);
  }
  const tenuti = [...tag.values()].filter((x) => x.n >= 2).sort((a, b) => b.n - a.n || a.voce.localeCompare(b.voce, 'it')).slice(0, MASSIMO_TAG);
  const chiavi = new Set(tenuti.map((x) => x.chiave));
  const legati = perRecord.map(({ r, parole }) => ({ r, tag: [...parole.keys()].filter((k) => chiavi.has(k)) })).filter((x) => x.tag.length);
  return { tag: tenuti, record: legati };
}

// ---------------------------------------------------------------- il piano

/**
 * @param {{records:Array, urlImmagine:(o, q)=>string|null, quadrante:string, colore:string,
 *          onScegli:(scelta:null|{tipo:'record', o:object}|{tipo:'tag', voce:string, records:object[]})=>void}} opz
 * @returns {{nodo:HTMLElement, ferma:()=>void, tag:number, record:number}}
 */
export function creaCostellazione({ records, urlImmagine, quadrante, colore, onScegli }) {
  const dati = datiCostellazione(records);
  const piano = el('div', { class: 'cs-piano' });
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'cs-fili');
  piano.append(svg);
  if (!dati.tag.length) return { nodo: piano, ferma: () => {}, tag: 0, record: 0, vuota: true };

  // nodi: prima i tag, poi i record
  const nodi = [], perChiave = new Map();
  for (const x of dati.tag) {
    const n = { tipo: 'tag', chiave: x.chiave, voce: x.voce, peso: x.n, x: 0, y: 0, vx: 0, vy: 0, fisso: false, vicini: new Set() };
    n.el = el('button', { type: 'button', class: 'cs-tag' }, x.voce, el('span', { class: 'cs-n' }, String(x.n)));
    nodi.push(n); perChiave.set(x.chiave, n);
  }
  const fili = [];
  for (const { r, tag } of dati.record) {
    const o = r.o, url = urlImmagine(o, quadrante);
    const im = el('img', { alt: '', draggable: 'false' });
    if (url) tinta(url, colore).then((u) => { im.src = u; }).catch(() => {});
    const n = { tipo: 'record', o, x: 0, y: 0, vx: 0, vy: 0, fisso: false, vicini: new Set() };
    n.el = el('button', { type: 'button', class: 'cs-record', title: o.titolo }, el('span', { class: 'cs-figura' }, im), el('span', { class: 'cs-codice' }, o.codice));
    nodi.push(n);
    for (const k of tag) {
      const t = perChiave.get(k), f = { a: n, b: t, el: linea() };
      n.vicini.add(t); t.vicini.add(n);
      svg.append(f.el); fili.push(f);
    }
  }
  for (const n of nodi) piano.append(n.el);

  // ------------------------------------------------ simulazione
  let W = 800, H = 600, alfa = 1, giro = null;
  const misura = () => {
    W = piano.clientWidth || 800; H = piano.clientHeight || 600;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    for (const n of nodi) { n.w = n.el.offsetWidth || 60; n.h = n.el.offsetHeight || 30; n.raggio = Math.hypot(n.w, n.h) / 2; }
  };
  function posizioniIniziali() {
    const tags = nodi.filter((n) => n.tipo === 'tag');
    const R = Math.min(W, H) * 0.4;
    tags.forEach((n, i) => { const a = -Math.PI / 2 + (i / tags.length) * Math.PI * 2; n.x = W / 2 + R * Math.cos(a) * (W / H > 1.3 ? 1.35 : 1); n.y = H / 2 + R * Math.sin(a); });
    nodi.filter((n) => n.tipo === 'record').forEach((n, j) => {
      const v = [...n.vicini];
      n.x = v.reduce((s, t) => s + t.x, 0) / v.length; n.y = v.reduce((s, t) => s + t.y, 0) / v.length;
      if (v.length === 1) { n.x = W / 2 + (n.x - W / 2) * 0.65; n.y = H / 2 + (n.y - H / 2) * 0.65; }
      const a = j * 2.39996; n.x += Math.cos(a) * 30; n.y += Math.sin(a) * 30;
    });
  }
  function passo() {
    const L = Math.max(110, Math.min(W, H) * 0.24);
    for (const f of fili) {
      const dx = f.b.x - f.a.x, dy = f.b.y - f.a.y, d = Math.hypot(dx, dy) || 1, k = ((d - L) / d) * 0.05 * alfa;
      if (!f.a.fisso) { f.a.vx += dx * k; f.a.vy += dy * k; }
      if (!f.b.fisso) { f.b.vx -= dx * k * 0.5; f.b.vy -= dy * k * 0.5; }
    }
    for (let i = 0; i < nodi.length; i++) for (let j = i + 1; j < nodi.length; j++) {
      const a = nodi[i], b = nodi[j];
      let dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy || 0.01, d = Math.sqrt(d2), min = a.raggio + b.raggio + 16;
      let f = (9000 * alfa) / Math.max(d2, 400);
      if (d < min) f += ((min - d) / d) * 0.5;
      dx *= f / d; dy *= f / d;
      if (!a.fisso) { a.vx -= dx; a.vy -= dy; }
      if (!b.fisso) { b.vx += dx; b.vy += dy; }
    }
    for (const n of nodi) {
      if (n.fisso) { n.vx = n.vy = 0; continue; }
      n.vx += (W / 2 - n.x) * 0.0015 * alfa; n.vy += (H / 2 - n.y) * 0.002 * alfa;
      n.vx *= 0.62; n.vy *= 0.62;
      n.x = Math.max(n.w / 2 + 6, Math.min(W - n.w / 2 - 6, n.x + n.vx));
      n.y = Math.max(n.h / 2 + 6, Math.min(H - n.h / 2 - 6, n.y + n.vy));
    }
  }
  function disegna() {
    for (const n of nodi) n.el.style.transform = `translate(${(n.x - n.w / 2).toFixed(1)}px, ${(n.y - n.h / 2).toFixed(1)}px)`;
    for (const f of fili) {
      // il filo parte dal centro dell'immagine (non dal codice sotto)
      const ay = f.a.y - 8;
      f.el.setAttribute('x1', f.a.x.toFixed(1)); f.el.setAttribute('y1', ay.toFixed(1));
      f.el.setAttribute('x2', f.b.x.toFixed(1)); f.el.setAttribute('y2', f.b.y.toFixed(1));
    }
  }
  function anima() {
    passo(); disegna();
    alfa *= 0.985;
    giro = alfa > 0.015 ? requestAnimationFrame(anima) : null;
  }
  const scalda = (a = 0.35) => { alfa = Math.max(alfa, a); if (!giro) giro = requestAnimationFrame(anima); };

  // ------------------------------------------------ accendere i legami
  let fissato = null;
  function evidenzia(n) {
    piano.classList.toggle('cs-filtra', !!n);
    const accesi = n ? new Set([n, ...n.vicini]) : new Set();
    for (const m of nodi) m.el.classList.toggle('acceso', accesi.has(m));
    for (const f of fili) f.el.classList.toggle('acceso', !!n && (f.a === n || f.b === n));
    for (const m of nodi) m.el.setAttribute('aria-pressed', String(m === fissato));
  }
  function scegli(n) {
    fissato = n;
    evidenzia(n);
    if (!n) onScegli?.(null);
    else if (n.tipo === 'record') onScegli?.({ tipo: 'record', o: n.o });
    else onScegli?.({ tipo: 'tag', voce: n.voce, records: [...n.vicini].map((m) => m.o) });
  }

  // ------------------------------------------------ trascinare e scegliere
  for (const n of nodi) {
    n.el.addEventListener('pointerenter', () => { if (!fissato) evidenzia(n); });
    n.el.addEventListener('pointerleave', () => { if (!fissato) evidenzia(null); });
    n.el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      const r = piano.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
      const off = { x: e.clientX - r.left - n.x, y: e.clientY - r.top - n.y };
      let mosso = false;
      n.el.setPointerCapture(e.pointerId);
      const muovi = (m) => {
        if (!mosso && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return;
        mosso = true; n.fisso = true; n.el.classList.add('trascinato');
        n.x = m.clientX - r.left - off.x; n.y = m.clientY - r.top - off.y;
        scalda(0.25);
      };
      const fine = () => {
        n.el.removeEventListener('pointermove', muovi); n.el.removeEventListener('pointerup', fine); n.el.removeEventListener('pointercancel', fine);
        n.el.classList.remove('trascinato');
        n.fisso = false;
        if (!mosso) scegli(fissato === n ? null : n);
      };
      n.el.addEventListener('pointermove', muovi); n.el.addEventListener('pointerup', fine); n.el.addEventListener('pointercancel', fine);
    });
  }
  piano.addEventListener('pointerdown', (e) => { if (e.target === piano || e.target === svg) scegli(null); });

  const oss = new ResizeObserver(() => { const w = W, h = H; misura(); if (Math.abs(w - W) > 4 || Math.abs(h - H) > 4) scalda(0.3); });
  // si parte quando il piano è nella pagina e ha una misura
  requestAnimationFrame(() => { misura(); posizioniIniziali(); disegna(); oss.observe(piano); scalda(1); });

  return {
    nodo: piano, tag: dati.tag.length, record: dati.record.length,
    ferma: () => { if (giro) cancelAnimationFrame(giro); giro = null; oss.disconnect(); },
  };
}
