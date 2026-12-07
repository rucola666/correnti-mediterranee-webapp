// Genera le quattro tassonomie di un'immagine da riga di comando, con la stessa ricetta della webapp.
// Uso: node scripts/esempio-tassonomie.js <immagine> <cartella-uscita> [--sfondo] [--preset standard]
import sharp from 'sharp';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { creaContesto, esegui, dipingi } from '../shared/tassonomie/motori.js';
import { calcolaMaschera, mascheraInRgba } from '../shared/tassonomie/sfondo.js';
import { ricettaDaPreset } from '../shared/tassonomie/ricette.js';

const [ingresso, uscita, ...opz] = process.argv.slice(2);
if (!ingresso || !uscita) { console.error('Uso: node scripts/esempio-tassonomie.js <immagine> <cartella> [--sfondo] [--preset nome]'); process.exit(1); }
const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const motori = json('../shared/tassonomie/motori.json'), preset = json('../shared/tassonomie/preset.json');
const ip = opz.indexOf('--preset');
const ricetta = ricettaDaPreset(motori, preset, ip >= 0 ? opz[ip + 1] : undefined);
ricetta.sfondo.attivo = opz.includes('--sfondo');

const LATO_ANTEPRIMA = 1000, LATO_MASTER = 4961;
const meta = await sharp(ingresso).rotate().metadata();
const W = meta.autoOrient?.width ?? meta.width, H = meta.autoOrient?.height ?? meta.height;
const k = Math.min(1, LATO_MASTER / Math.max(W, H));
const { data, info } = await sharp(ingresso).rotate().resize(Math.round(W * k), Math.round(H * k), { kernel: 'lanczos3' })
  .toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const id = { width: info.width, height: info.height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length) };
const s = Math.max(info.width, info.height) / Math.min(LATO_ANTEPRIMA, Math.max(info.width, info.height));
ricetta.master = { lato_lungo: Math.max(info.width, info.height), ridotto: k < 1 };

mkdirSync(uscita, { recursive: true });
const salva = (nome, rgba, canali = 4) => sharp(Buffer.from(rgba.buffer), { raw: { width: info.width, height: info.height, channels: 4 } })
  .toColourspace(canali === 2 ? 'b-w' : 'srgb').png({ compressionLevel: 9 }).toFile(path.join(uscita, nome));

const m = ricetta.sfondo.attivo ? calcolaMaschera(id, s, ricetta.sfondo) : null;
if (m) await salva('maschera.png', mascheraInRgba(m), 2);
const ctx = creaContesto(id, s, { canale: ricetta.globali.canale, preSfocatura: ricetta.globali.pre_sfocatura, maschera: m });
const alfa = ricetta.sfondo.attivo && ricetta.sfondo.trasparente !== false ? m : null;
for (const [q, r] of Object.entries(ricetta.quadranti)) {
  const rgba = dipingi(esegui(ctx, r.motore, r.parametri), r.inverti, ricetta.globali.inchiostro, ricetta.globali.carta, null, alfa);
  await salva(r.file, rgba, 2); // scala di grigi (+ trasparenza se c'è)
  ctx.libera();
}
writeFileSync(path.join(uscita, 'ricette.json'), JSON.stringify(ricetta, null, 2) + '\n');
console.log(`Scritto in ${uscita}`);
