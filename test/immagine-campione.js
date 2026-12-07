// Immagine di prova deterministica (nessun file binario nella repo): gradiente non uniforme,
// sagome scure, righe sottili, rumore pseudo-casuale con seme fisso.
export function immagineCampione(w = 240, h = 170, seme = 7) {
  let x = seme >>> 0;
  const rnd = () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = 4 * (j * w + i);
    let r = 230 - 120 * Math.hypot(i - w * 0.33, j - h * 0.37) / w, g = r - 8, b = r - 30;
    if (Math.hypot(i - w * 0.3, j - h * 0.36) < h * 0.1) { r = 58; g = 50; b = 38; }
    if (i > w * 0.17 && i < w * 0.43 && j > h * 0.48 && j < h * 0.9) { r = 60; g = 52; b = 40; }
    if (i > w * 0.56 && i < w * 0.9 && (j % 14) < 2 && j < h * 0.5) { r -= 70; g -= 70; b -= 70; }
    if (Math.abs(Math.hypot(i - w * 0.78, j - h * 0.86) - h * 0.07) < 2.5) { r = 42; g = 36; b = 27; }
    const n = (rnd() - 0.5) * 26;
    data[k] = r + n; data[k + 1] = g + n; data[k + 2] = b + n; data[k + 3] = 255;
  }
  return { width: w, height: h, data };
}
