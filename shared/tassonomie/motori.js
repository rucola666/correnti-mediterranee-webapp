// Motori delle tassonomie visive (cap. 5 §4).
//
// Estratti da threshold-playground.html SENZA modifiche agli algoritmi: i 7 motori del brief
// (fixed, outline, amean, agauss, sauvola, atk, canny) più le funzioni di supporto che usano
// (sfocature, istogramma, Otsu, morfologia, Sobel, diffusione dell'errore).
// Un test (test/motori.test.js) confronta l'uscita pixel per pixel con il playground.
//
// Puro JavaScript, nessuna dipendenza dal DOM: gira nel Web Worker, nel browser e in Node.
// Convenzione: immagine in grigi = Float32Array 0..255; uscita = Float32Array 0..1 (1 = carta).

export const VERSIONE_MOTORI = 'tassonomie@1';

/* ---------- matematica delle immagini ---------- */

/** Sfocatura a box separabile, bordi bloccati, O(n). */
export function blur1(src, w, h, r) {
  const tmp = new Float32Array(src.length), dst = new Float32Array(src.length), d = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const o = y * w; let a = 0;
    for (let i = -r; i <= r; i++) a += src[o + Math.min(w - 1, Math.max(0, i))];
    for (let x = 0; x < w; x++) { tmp[o + x] = a / d; a += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; }
  }
  for (let x = 0; x < w; x++) {
    let a = 0;
    for (let i = -r; i <= r; i++) a += tmp[Math.min(h - 1, Math.max(0, i)) * w + x];
    for (let y = 0; y < h; y++) { dst[y * w + x] = a / d; a += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; }
  }
  return dst;
}

/** Gaussiana approssimata con tre box (sigma s). */
export function gauss(src, w, h, s) {
  if (s < 0.3) return src;
  const n = 3, wi = Math.sqrt(12 * s * s / n + 1); let wl = Math.floor(wi); if (wl % 2 == 0) wl--;
  const m = Math.round((12 * s * s - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4)); let o = src;
  for (let i = 0; i < n; i++) { const sz = i < m ? wl : wl + 2; o = blur1(o, w, h, (sz - 1) / 2); }
  return o;
}

export function histo(src) {
  const H = new Float64Array(256);
  for (let i = 0; i < src.length; i++) H[Math.max(0, Math.min(255, src[i] | 0))]++;
  return H;
}

/** Soglia automatica di Otsu (usata da `outline` con T = −1). */
export function otsu(H) {
  let tot = 0, sum = 0; for (let i = 0; i < 256; i++) { tot += H[i]; sum += i * H[i]; }
  let wB = 0, sB = 0, best = 0, T = 128;
  for (let t = 0; t < 256; t++) {
    wB += H[t]; if (!wB) continue; const wF = tot - wB; if (!wF) break; sB += t * H[t];
    const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; T = t + 1; }
  }
  return T;
}

/** Dilatazione (max) / erosione (min) binaria, finestra quadrata di raggio r. */
export function morph(m, w, h, r, isMax) {
  if (r < 1) return m; let o = m;
  for (let pass = 0; pass < 2; pass++) {
    const n = new Float32Array(o.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = isMax ? 0 : 1;
      for (let i = -r; i <= r; i++) {
        const xx = pass ? x : Math.min(w - 1, Math.max(0, x + i)), yy = pass ? Math.min(h - 1, Math.max(0, y + i)) : y;
        const q = o[yy * w + xx]; v = isMax ? Math.max(v, q) : Math.min(v, q);
      }
      n[y * w + x] = v;
    }
    o = n;
  }
  return o;
}

export function sobel(g, w, h) {
  const gx = new Float32Array(g.length), gy = new Float32Array(g.length), mag = new Float32Array(g.length);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const a = g[i - w - 1], b = g[i - w], c = g[i - w + 1], d = g[i - 1], f = g[i + 1], G = g[i + w - 1], H = g[i + w], I = g[i + w + 1];
    const X = (c + 2 * f + I) - (a + 2 * d + G), Y = (G + 2 * H + I) - (a + 2 * b + c); gx[i] = X; gy[i] = Y; mag[i] = Math.hypot(X, Y) / 4;
  }
  return { gx, gy, mag };
}

export const map = (src, f) => { const o = new Float32Array(src.length); for (let i = 0; i < src.length; i++) o[i] = f(src[i], i); return o; };

function diffuse(c, p, K) {
  const { w, h } = c, g = map(c.src, (v) => (v - 128) * p.ct + 128 + p.br), o = new Float32Array(g.length);
  for (let y = 0; y < h; y++) {
    const rev = y & 1;
    for (let k = 0; k < w; k++) {
      const x = rev ? w - 1 - k : k, i = y * w + x, v = g[i] >= 128 ? 255 : 0, er = g[i] - v; o[i] = v ? 1 : 0;
      for (const [dx, dy, f] of K) { const xx = x + (rev ? -dx : dx), yy = y + dy; if (xx >= 0 && xx < w && yy < h) g[yy * w + xx] += er * f; }
    }
  }
  return { out: o };
}

/* ---------- motori: run(c, p) → { out: Float32Array 0..1 (1 = carta), T? } ---------- */

/** Raggio in pixel riscalato: i parametri sono alla scala dell'anteprima, `c.s` li porta a piena risoluzione. */
export const R = (c, px) => Math.max(1, Math.round(px * c.s / 2));

export const MOTORI = {
  fixed: (c, p) => ({ out: map(c.src, (v) => (v >= p.t ? 1 : 0)), T: p.t }),

  outline: (c, p) => {
    const T = p.t < 0 ? otsu(c.hist) : p.t, m = map(c.src, (v) => (v >= T ? 0 : 1)),
      er = morph(m, c.w, c.h, Math.max(1, Math.round(p.d * c.s)), false);
    return { out: map(m, (v, i) => (v && !er[i] ? 0 : 1)), T };
  },

  amean: (c, p) => { const m = c.box(R(c, p.w)); return { out: map(c.src, (v, i) => (v > m[i] - p.c ? 1 : 0)) }; },

  agauss: (c, p) => { const m = c.gauss(p.w * c.s / 6); return { out: map(c.src, (v, i) => (v > m[i] - p.c ? 1 : 0)) }; },

  sauvola: (c, p) => {
    const r = R(c, p.w), m = c.box(r), q = c.box2(r);
    return { out: map(c.src, (v, i) => (v > m[i] * (1 + p.k * (Math.sqrt(Math.max(0, q[i] - m[i] * m[i])) / p.r - 1)) ? 1 : 0)) };
  },

  atk: (c, p) => diffuse(c, p, [[1, 0, 1 / 8], [2, 0, 1 / 8], [-1, 1, 1 / 8], [0, 1, 1 / 8], [1, 1, 1 / 8], [0, 2, 1 / 8]]),

  canny: (c, p) => {
    const { w, h } = c, { gx, gy, mag } = sobel(c.gauss(p.b * c.s), w, h), nm = new Float32Array(mag.length), e = new Uint8Array(mag.length), st = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, m = mag[i]; if (!m) continue; let a = Math.atan2(gy[i], gx[i]) * 180 / Math.PI; if (a < 0) a += 180;
      const o = a < 22.5 || a >= 157.5 ? 1 : a < 67.5 ? w + 1 : a < 112.5 ? w : w - 1; if (m >= mag[i + o] && m >= mag[i - o]) nm[i] = m;
    }
    for (let i = 0; i < nm.length; i++) if (nm[i] >= p.hi) { e[i] = 1; st.push(i); }
    while (st.length) {
      const i = st.pop();
      for (const o of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) { const j = i + o; if (j >= 0 && j < e.length && !e[j] && nm[j] >= p.lo) { e[j] = 1; st.push(j); } }
    }
    let out = map(e, (v) => v); out = morph(out, w, h, Math.round(p.d * c.s), true);
    return { out: map(out, (v) => 1 - v) };
  },
};

/* ---------- contesto: uno per dimensione d'immagine, memorizza le sfocature ---------- */

/**
 * @param {{width:number,height:number,data:Uint8ClampedArray}} id  pixel RGBA
 * @param {number} s  fattore di scala rispetto all'anteprima (1 in anteprima)
 * @param {{canale?:'l'|'r'|'g'|'b', preSfocatura?:number, maschera?:Float32Array|null}} opz
 *   maschera: 0..1 (1 = soggetto). Lo sfondo viene portato a carta (255) prima dei motori.
 */
export function creaContesto(id, s, { canale = 'l', preSfocatura = 0, maschera = null } = {}) {
  const w = id.width, h = id.height, d = id.data, ch = canale; const raw = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) { const r = d[4 * i], g = d[4 * i + 1], b = d[4 * i + 2]; raw[i] = ch == 'l' ? 0.299 * r + 0.587 * g + 0.114 * b : ch == 'r' ? r : ch == 'g' ? g : b; }
  let src = gauss(raw, w, h, preSfocatura * s);
  if (maschera) {
    if (src === raw) src = new Float32Array(raw);
    for (let i = 0; i < src.length; i++) src[i] = src[i] * maschera[i] + 255 * (1 - maschera[i]);
  }
  const cache = new Map(), memo = (k, f) => { if (!cache.has(k)) { if (cache.size > 40) cache.clear(); cache.set(k, f()); } return cache.get(k); };
  let sq;
  return {
    w, h, s, src, hist: histo(src),
    box: (r) => memo('b' + r, () => blur1(src, w, h, r)),
    box2: (r) => memo('q' + r, () => blur1(sq || (sq = map(src, (v) => v * v)), w, h, r)),
    gauss: (sg) => memo('g' + sg.toFixed(2), () => gauss(src, w, h, sg)),
    libera: () => { cache.clear(); sq = null; },
  };
}

export function esegui(ctx, motore, parametri) {
  const f = MOTORI[motore];
  if (!f) throw new Error(`Motore sconosciuto: ${motore}`);
  return f(ctx, parametri);
}

export const esadecimaleInRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/**
 * Colora il risultato con inchiostro e carta. Restituisce i pixel RGBA.
 * `alfa` (facoltativo): maschera 0..1 dello sfondo; dove vale 0 il pixel è trasparente.
 */
export function dipingi(res, inv, inchiostro = '#0F1215', carta = '#FFFFFF', dst = null, alfa = null) {
  const o = res.out, d = dst ?? new Uint8ClampedArray(o.length * 4), I = esadecimaleInRgb(inchiostro), P = esadecimaleInRgb(carta);
  for (let i = 0; i < o.length; i++) { const v = inv ? 1 - o[i] : o[i]; for (let k = 0; k < 3; k++) d[4 * i + k] = I[k] + (P[k] - I[k]) * v; d[4 * i + 3] = alfa ? Math.round(alfa[i] * 255) : 255; }
  return d;
}
