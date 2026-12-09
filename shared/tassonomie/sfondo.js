// Rimozione dello sfondo "a riempimento dai bordi" (D8, cap. 5 §3). Niente machine learning.
//
// 1. Colore dello sfondo = mediana dei pixel sul bordo dell'immagine (leggermente sfocata).
// 2. Riempimento (flood fill) partendo da tutti i pixel del bordo: diventa sfondo ogni pixel
//    collegato al bordo il cui colore dista dallo sfondo meno della tolleranza.
// 3. Pulizia morfologica (apertura + chiusura, la stessa `morph` dei motori).
// 4. Correzioni a pennello (aggiungi/togli), salvate nella ricetta in coordinate 0..1
//    così si riapplicano identiche a piena risoluzione.
// 5. Sfumatura del bordo di 1–2 px.
//
// Maschera: Float32Array 0..1, 1 = soggetto, 0 = sfondo.

import { blur1, morph } from './motori.js';

const mediana = (a) => { const s = Float32Array.from(a).sort(); return s[s.length >> 1]; };

/**
 * @param {{width:number,height:number,data:Uint8ClampedArray}} id
 * @param {number} s scala rispetto all'anteprima (raggi riscalati come nei motori)
 * @param {{tolleranza?:number,pulizia?:number,sfumatura?:number,correzioni?:Array}} p
 */
export function calcolaMaschera(id, s, { tolleranza = 18, pulizia = 1, sfumatura = 1, correzioni = [] } = {}) {
  const { width: w, height: h, data: d } = id, n = w * h;

  // canali leggermente sfocati: il rumore della carta non deve fermare il riempimento
  const rr = new Float32Array(n), gg = new Float32Array(n), bb = new Float32Array(n);
  for (let i = 0; i < n; i++) { rr[i] = d[4 * i]; gg[i] = d[4 * i + 1]; bb[i] = d[4 * i + 2]; }
  const rb = Math.max(1, Math.round(s));
  const R = blur1(rr, w, h, rb), G = blur1(gg, w, h, rb), B = blur1(bb, w, h, rb);

  // pixel del bordo
  const bordo = [];
  for (let x = 0; x < w; x++) bordo.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) bordo.push(y * w, y * w + w - 1);
  const ref = [mediana(bordo.map((i) => R[i])), mediana(bordo.map((i) => G[i])), mediana(bordo.map((i) => B[i]))];

  // tolleranza 0..100 → distanza RGB 0..255 (100 = un intero canale di differenza)
  const lim = (tolleranza / 100) * 255, lim2 = lim * lim;
  const m = new Float32Array(n).fill(1); // 1 = soggetto

  /** Riempimento: dai pixel di partenza si allarga ai vicini di colore simile a `rif`, fino ai contorni. */
  const riempi = (partenze, rif) => {
    const vicino = (i) => { const a = R[i] - rif[0], b = G[i] - rif[1], c = B[i] - rif[2]; return a * a + b * b + c * c <= lim2; };
    const pila = [];
    for (const i of partenze) if (m[i] && vicino(i)) { m[i] = 0; pila.push(i); }
    while (pila.length) {
      const i = pila.pop(), x = i % w;
      if (x > 0 && m[i - 1] && vicino(i - 1)) { m[i - 1] = 0; pila.push(i - 1); }
      if (x < w - 1 && m[i + 1] && vicino(i + 1)) { m[i + 1] = 0; pila.push(i + 1); }
      if (i >= w && m[i - w] && vicino(i - w)) { m[i - w] = 0; pila.push(i - w); }
      if (i < n - w && m[i + w] && vicino(i + w)) { m[i + w] = 0; pila.push(i + w); }
    }
  };
  riempi(bordo, ref);

  // punti di sfondo cliccati (es. lo spazio chiuso dentro i manici di un vaso): da ogni punto il
  // riempimento si allarga verso l'esterno con il colore di quel punto, fino ai contorni dell'oggetto
  for (const c of correzioni) {
    if (c.modo !== 'riempi') continue;
    for (const [fx, fy] of c.punti) {
      if (!(fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1)) continue;
      const i = Math.min(h - 1, Math.floor(fy * h)) * w + Math.min(w - 1, Math.floor(fx * w));
      m[i] = 1; // il punto stesso parte sempre, anche se era già sfondo
      riempi([i], [R[i], G[i], B[i]]);
    }
  }

  // pulizia: apertura (toglie puntini) + chiusura (chiude piccoli buchi)
  let out = m;
  const rp = Math.round(pulizia * s);
  if (rp >= 1) {
    out = morph(morph(out, w, h, rp, false), w, h, rp, true);
    out = morph(morph(out, w, h, rp, true), w, h, rp, false);
  }

  applicaCorrezioni(out, w, h, correzioni);

  const rs = Math.round(sfumatura * s);
  return rs >= 1 ? blur1(out, w, h, rs) : out;
}

/**
 * Pennello: ogni correzione è { modo: 'aggiungi'|'togli', r, punti: [[x,y],…] } con x, y, r
 * in frazioni del lato lungo / dell'immagine (0..1), indipendenti dalla risoluzione.
 */
export function applicaCorrezioni(m, w, h, correzioni = []) {
  const L = Math.max(w, h);
  for (const c of correzioni) {
    if (c.modo === 'riempi') continue; // già fatto nel riempimento
    const v = c.modo === 'togli' ? 0 : 1, r = Math.max(0.5, c.r * L), r2 = r * r;
    let prec = null;
    for (const [fx, fy] of c.punti) {
      const p = [fx * w, fy * h];
      // interpola tra un punto e il successivo, così il tratto è continuo
      const passi = prec ? Math.max(1, Math.ceil(Math.hypot(p[0] - prec[0], p[1] - prec[1]) / (r / 2))) : 1;
      for (let k = 1; k <= passi; k++) {
        const cx = prec ? prec[0] + (p[0] - prec[0]) * k / passi : p[0];
        const cy = prec ? prec[1] + (p[1] - prec[1]) * k / passi : p[1];
        const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w - 1, Math.ceil(cx + r));
        const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(h - 1, Math.ceil(cy + r));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
          if (dx * dx + dy * dy <= r2) m[y * w + x] = v;
        }
      }
      prec = p;
    }
  }
  return m;
}

/** Maschera → pixel RGBA in grigi (bianco = soggetto, nero = sfondo), per salvarla come maschera.png. */
export function mascheraInRgba(m, dst = null) {
  const d = dst ?? new Uint8ClampedArray(m.length * 4);
  for (let i = 0; i < m.length; i++) { const v = Math.round(m[i] * 255); d[4 * i] = d[4 * i + 1] = d[4 * i + 2] = v; d[4 * i + 3] = 255; }
  return d;
}
