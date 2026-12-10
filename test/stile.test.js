// Cap. 11.4: font, corpi, interlinee, pesi, spaziature e colori si dichiarano SOLO in shared/stile/stile.css.
// (Controllo equivalente alla regola stylelint prevista, senza dipendenze in più.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STILE = path.join(RADICE, 'shared/stile/stile.css');
const CARTELLE = ['app', 'shared'];
const PROPRIETA = /(^|[\s;{])(font(-size|-family|-weight)?|line-height|letter-spacing|color|background-color)\s*:/;
const COLORE = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

function* file(dir) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) yield* file(p);
    else if (/\.(css|html)$/.test(n)) yield p;
  }
}

function css(p) {
  const testo = readFileSync(p, 'utf8');
  if (p.endsWith('.css')) return testo;
  // in HTML: blocchi <style> e attributi style="…"
  return [...testo.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1])
    .concat([...testo.matchAll(/\sstyle="([^"]*)"/g)].map((m) => m[1])).join('\n');
}

test('nessuno stile tipografico o colore fuori da stile.css', () => {
  const violazioni = [];
  for (const d of CARTELLE) for (const p of file(path.join(RADICE, d))) {
    if (p === STILE) continue;
    css(p).split('\n').forEach((riga, i) => {
      const r = riga.replace(/\/\*.*?\*\//g, '');
      if (PROPRIETA.test(r) || COLORE.test(r)) violazioni.push(`${path.relative(RADICE, p)}:${i + 1}: ${riga.trim()}`);
    });
  }
  assert.deepEqual(violazioni, []);
});

// Gli stili tipografici sono quelli della styleguide (docs/styleguide.md), consolidati dalla bozza grafica.
// Aggiungerne uno è una scelta di progetto: va aggiornata anche la guida, non solo questo elenco.
test('solo i sei stili tipografici della styleguide', () => {
  const classi = new Set([...readFileSync(STILE, 'utf8').matchAll(/^\.t-([a-z]+)\s*\{\s*font:/gm)].map((m) => m[1]));
  assert.deepEqual([...classi].sort(), ['didascalia', 'display', 'etichetta', 'sottotitolo', 'testo', 'titolo']);
});

// L'arancio è pieno, mai in trasparenza: un solo token.
test("l'arancio di stato compare solo nel token --stato", () => {
  const css = readFileSync(STILE, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const arancio = css.split('\n').filter((r) => /#FF5A00|255 90 0/i.test(r));
  assert.deepEqual(arancio.map((r) => r.trim().split(':')[0]), ['--stato']);
});
