// Rilevamento automatico dei metadati di un'immagine (cap. 3 §5) e preparazione del master (cap. 5 §2).
import { promises as fs, createReadStream } from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
import exifr from 'exifr';

export const LATO_MASTER = 4961;     // A3 a 300 dpi (D4)
export const LATO_WEB = 1600;        // anteprime web/ (cap. 5 §2)
export const ESTENSIONI = { jpeg: '.jpg', png: '.png', tiff: '.tif', webp: '.webp' };
export const FORMATI_AMMESSI = Object.keys(ESTENSIONI);

/** Il browser sa decodificare questo formato? (altrimenti serve un master PNG) */
export const decodificabileDalBrowser = (formato) => ['jpeg', 'png', 'webp'].includes(formato);

export function sha256File(file) {
  return new Promise((ok, ko) => {
    const h = crypto.createHash('sha256');
    createReadStream(file).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', ko);
  });
}

/** Classe di qualità dal lato lungo (cap. 3 §5). */
export function qualita(latoLungo) {
  if (latoLungo >= LATO_MASTER) return 'stampa';
  if (latoLungo >= 2500) return 'alta';
  if (latoLungo >= 1000) return 'media';
  return 'bassa';
}
export const stampaMaxCm = (latoLungo) => Math.round((latoLungo / 300) * 2.54 * 10) / 10;

const dataIso = (d) => {
  if (!d) return null;
  if (d instanceof Date && !Number.isNaN(d.getTime())) {
    // EXIF non ha fuso orario: si conserva l'ora locale dello scatto, senza "Z"
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }
  return typeof d === 'string' ? d : null;
};

/**
 * Legge un'immagine e restituisce il blocco `immagini[]` di nativi.json (senza id),
 * più il GPS letto (che NON va salvato di default, D6) e l'orientamento.
 * Lancia un errore leggibile se il file non è un'immagine supportata.
 */
export async function rileva(file) {
  let meta;
  try {
    meta = await sharp(file).metadata();
  } catch {
    throw Object.assign(new Error('Questo file non si apre: sostituiscilo o rimuovilo'), { status: 422 });
  }
  const formato = meta.format === 'jpg' ? 'jpeg' : meta.format;
  if (!FORMATI_AMMESSI.includes(formato)) {
    throw Object.assign(new Error('Formato non supportato: usa JPEG, PNG, TIFF o WebP'), { status: 422 });
  }
  const ruotata = (meta.orientation ?? 1) >= 5;
  const larghezza = ruotata ? meta.height : meta.width, altezza = ruotata ? meta.width : meta.height;
  const lato = Math.max(larghezza, altezza);

  let exif = {};
  try {
    exif = (await exifr.parse(file, { tiff: true, exif: true, gps: true, ifd1: false, xmp: false, icc: false, iptc: false })) ?? {};
  } catch { /* immagine senza EXIF leggibile */ }

  const [stat, sha256] = await Promise.all([fs.stat(file), sha256File(file)]);
  const fotocamera = [exif.Make, exif.Model].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  const gps = Number.isFinite(exif.latitude) && Number.isFinite(exif.longitude) ? { lat: exif.latitude, lon: exif.longitude } : null;

  return {
    nativi: {
      file_originale: path.basename(file),
      sha256,
      formato,
      larghezza,
      altezza,
      megapixel: Math.round((larghezza * altezza) / 1e4) / 100,
      peso_byte: stat.size,
      dpi_dichiarati: meta.density ?? null,
      canali: meta.channels,
      // MAI DateTime/ModifyDate: nelle ICCD Alto Adige è la data del ritocco (cap. 3 §5)
      data_ripresa: dataIso(exif.DateTimeOriginal ?? exif.CreateDate ?? null),
      fotocamera: fotocamera || null,
      qualita: qualita(lato),
      stampa_max_cm: stampaMaxCm(lato),
      derivata_da: null,
    },
    gps_letto: gps,
    orientamento: meta.orientation ?? 1,
  };
}

/**
 * Prepara il master di lavoro (D4): se il lato lungo supera 4961 px, o se il browser non sa
 * decodificare il formato (TIFF), scrive un PNG in lavoro/ con orientamento applicato,
 * profilo convertito in sRGB, senza EXIF. Altrimenti il master è l'originale.
 * Restituisce { file, lato_lungo, ridotto } con `file` relativo alla cartella oggetto.
 */
export async function preparaMaster(cartella, rel, id, { formato, larghezza, altezza }) {
  const lato = Math.max(larghezza, altezza);
  const ridotto = lato > LATO_MASTER;
  if (!ridotto && decodificabileDalBrowser(formato)) return { file: rel, lato_lungo: lato, ridotto: false };
  const out = `lavoro/${id}.png`;
  await fs.mkdir(path.join(cartella, 'lavoro'), { recursive: true });
  let p = sharp(path.join(cartella, rel)).rotate();
  if (ridotto) p = p.resize({ width: LATO_MASTER, height: LATO_MASTER, fit: 'inside', kernel: 'lanczos3', withoutEnlargement: true });
  const info = await p.toColourspace('srgb').png({ compressionLevel: 6 }).toFile(path.join(cartella, out));
  return { file: out, lato_lungo: Math.max(info.width, info.height), ridotto };
}

/**
 * Master inquadrato: l'originale ritagliato al rettangolo r (pixel dell'originale orientato),
 * ridotto oltre 4961 px. Scrive sempre lavoro/<id>.png; l'originale resta com'è.
 */
export async function preparaMasterInquadrato(cartella, rel, id, r) {
  const out = `lavoro/${id}.png`;
  await fs.mkdir(path.join(cartella, 'lavoro'), { recursive: true });
  const lato = Math.max(r.w, r.h), ridotto = lato > LATO_MASTER;
  let p = sharp(path.join(cartella, rel)).rotate().extract({ left: r.x, top: r.y, width: r.w, height: r.h });
  if (ridotto) p = p.resize({ width: LATO_MASTER, height: LATO_MASTER, fit: 'inside', kernel: 'lanczos3', withoutEnlargement: true });
  const tmp = path.join(cartella, `${out}.tmp`);
  const info = await p.toColourspace('srgb').png({ compressionLevel: 6 }).toFile(tmp);
  await fs.rename(tmp, path.join(cartella, out));
  return { file: out, lato_lungo: Math.max(info.width, info.height), ridotto };
}

/**
 * Riscrive un PNG prodotto dal browser in scala di grigi (+ trasparenza se presente), senza metadati,
 * e genera l'anteprima web (WebP, lato lungo ≤ 1600 px, mai ingrandita).
 */
export async function salvaTassonomia(buffer, filePng, fileWeb) {
  const img = sharp(buffer);
  const meta = await img.metadata();
  const { isOpaque } = await img.stats();
  await fs.mkdir(path.dirname(filePng), { recursive: true });
  await fs.mkdir(path.dirname(fileWeb), { recursive: true });
  let grigio = sharp(buffer).toColourspace('b-w');
  if (isOpaque) grigio = grigio.removeAlpha();
  const png = await grigio.png({ compressionLevel: 9, palette: false }).toBuffer();
  const tmp = `${filePng}.tmp`;
  await fs.writeFile(tmp, png);
  await fs.rename(tmp, filePng);
  await sharp(png).resize({ width: LATO_WEB, height: LATO_WEB, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82, alphaQuality: 90 }).toFile(fileWeb);
  return { larghezza: meta.width, altezza: meta.height, trasparente: !isOpaque };
}
