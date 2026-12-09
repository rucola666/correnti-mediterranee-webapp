// Schemi zod di tutti i formati dell'archivio (cap. 2, 3, 4, 5, 7 del documento di sviluppo).
// Usati sia dal server (Node) sia dal browser (import map "zod" → /vendor/zod/index.js).
//
// Regola generale: gli oggetti sono "loose" (accettano campi in più), così un archivio
// prodotto da una versione più recente resta leggibile. I campi noti sono controllati.

import * as z from 'zod';

// ---------- mattoni comuni ----------

export const ORIGINI = ['catalogo', 'exif', 'file', 'utente', 'calcolato'];
export const QUADRANTI = ['mezzitoni', 'tratto', 'silhouette-piena'];
// quadranti di versioni precedenti: si leggono ancora (copertine e viste salvate), non si producono più
const QUADRANTI_LEGGIBILI = [...QUADRANTI, 'silhouette-contorno'];
export const TIPI = ['ObjA', 'ObjF'];

const testo = z.string();
const dataIso = z.string().min(4); // ISO 8601, anche solo data
const origine = z.enum(ORIGINI);
const tipo = z.enum(TIPI);
const idImmagine = z.string().regex(/^img\d{2,}(-r\d{2,})?$/, 'id immagine non valido (es. img01, img01-r01)');
const colore = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'colore esadecimale #RRGGBB');

/** Valore con la sua origine (cap. 3 §2). */
export const valoreConOrigine = z.looseObject({
  valore: z.union([testo, z.number(), z.null()]),
  origine: origine.optional(),
});
const datazione = valoreConOrigine.extend({
  da: z.number().int().nullable().optional(),
  a: z.number().int().nullable().optional(),
});
const luogo = valoreConOrigine.extend({ ruolo: testo.optional() });
const autore = z.looseObject({
  nome: testo,
  date: testo.nullable().optional(),
  ruolo: testo.nullable().optional(),
  uri: testo.nullable().optional(),
});
const rettangolo = z.looseObject({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
  rotazione: z.number().optional(),
});

// ---------- nativi.json (cap. 3 §6) ----------

const fonte = z.looseObject({
  tipo: z.enum(['catalogo', 'personale', 'altro']),
  sigla: testo.optional(),
  nome: testo.optional(),
  id: testo.nullable().optional(),
  codice_sistema: testo.nullable().optional(),
  url: testo.nullable().optional(),
  uri_lod: testo.nullable().optional(),
  url_pdf: testo.nullable().optional(),
  diritti_metadati: testo.nullable().optional(),
  diritti_immagini: testo.nullable().optional(),
  attribuzione: testo.nullable().optional(),
  estratto_il: dataIso.nullable().optional(),
  categoria_fonte: testo.nullable().optional(),
  avviso_termini: z.boolean().optional(),
});

const descrizione = z.looseObject({
  titolo: valoreConOrigine.optional(),
  titoli_alternativi: z.array(z.any()).optional(),
  tipologia: valoreConOrigine.nullable().optional(),
  descrizione: valoreConOrigine.nullable().optional(),
  autori: z.array(autore).optional(),
  datazione: datazione.nullable().optional(),
  periodo: z.any().optional(),
  cultura: z.any().optional(),
  luogo_rinvenimento: luogo.nullable().optional(),
  luogo_conservazione: luogo.nullable().optional(),
  luogo: luogo.nullable().optional(), // prima di dicembre 2026; resta solo se scritto a mano e ancora da assegnare
  soggetti_fonte: z.array(testo).optional(),
  iconclass: z.array(testo).optional(),
  notizie_storiche: testo.nullable().optional(),
  bibliografia: z.array(testo).optional(),
  inventario: testo.nullable().optional(),
  collezione: testo.nullable().optional(),
  condizione_giuridica: testo.nullable().optional(),
});

const artefatto = z.looseObject({
  materiali: z.array(testo).optional(),
  tecniche: z.array(testo).optional(),
  materia_tecnica_testo: testo.nullable().optional(),
  dimensioni: z.looseObject({}).nullable().optional(),
  provenienza: z.any().optional(),
  categoria: testo.nullable().optional(),
});

const foto = z.looseObject({
  fotografo: testo.nullable().optional(),
  supporto: testo.nullable().optional(),
  tecnica: testo.nullable().optional(),
  formato: testo.nullable().optional(),
  luogo_ripresa: testo.nullable().optional(),
  nativa_digitale: z.boolean().optional(),
});

const gps = z.looseObject({
  lat: z.number(),
  lon: z.number(),
  precisione: z.enum(['zona', 'esatta']),
  origine: z.literal('exif').optional(),
});

export const immagineNativa = z.looseObject({
  id: idImmagine,
  file_originale: testo.nullable().optional(),
  sha256: testo.nullable().optional(),
  formato: testo.optional(),
  larghezza: z.number().int().positive().optional(),
  altezza: z.number().int().positive().optional(),
  megapixel: z.number().optional(),
  peso_byte: z.number().int().optional(),
  dpi_dichiarati: z.number().nullable().optional(),
  canali: z.number().int().optional(),
  data_ripresa: testo.nullable().optional(),
  fotocamera: testo.nullable().optional(),
  gps: gps.nullable().optional(),
  qualita: z.enum(['bassa', 'media', 'alta', 'stampa']).optional(),
  stampa_max_cm: z.number().optional(),
  derivata_da: idImmagine.nullable().optional(),
});

const registrazione = z.looseObject({
  archivista: testo.min(2),
  data: dataIso,
  app: testo,
  modo: z.enum(['cartella', 'manuale', 'lotto']),
});

export const nativi = z.looseObject({
  formato: z.literal('cm-nativi/1'),
  tipo,
  registrazione,
  fonte: fonte.optional(),
  descrizione: descrizione.optional(),
  artefatto: artefatto.nullable().optional(),
  foto: foto.nullable().optional(),
  immagini: z.array(immagineNativa),
});

// ---------- candidato.json (cap. 2 §1) ----------

export const candidato = z.looseObject({
  formato: z.literal('cm-candidato/1'),
  tipo_proposto: tipo.optional(),
  nativi: z.looseObject({
    fonte: fonte.optional(),
    descrizione: descrizione.optional(),
    artefatto: artefatto.nullable().optional(),
    foto: foto.nullable().optional(),
  }).optional(),
  immagini: z.array(z.looseObject({ file: testo, ruolo: testo.optional() })).optional(),
});

// ---------- oggetto.json (cap. 2 §2) ----------

export const CODICE_RE = /^[A-Z]{2}-[AF]-[A-Za-z]{2,6}-\d{3}$/;

export const oggetto = z.looseObject({
  formato: z.literal('cm-oggetto/1'),
  uid: testo.min(10),
  uid_fusi: z.array(testo).optional(),
  codice: testo.regex(CODICE_RE, 'codice non valido (es. RO-A-ICCD-007)'),
  codici_precedenti: z.array(testo).optional(),
  tipo,
  titolo: testo,
  stato: z.enum(['in-registrazione', 'registrato']),
  passo: z.enum(['a', 'b', 'c', 'd']).nullable().optional(),
  chiavi_fonte: z.array(testo).optional(),
  revisione: z.number().int().nonnegative(),
  creato_il: dataIso,
  modificato_il: dataIso,
  modificato_da: testo,
  app: testo,
  immagini: z.array(z.looseObject({
    id: idImmagine,
    file: testo.optional(),
    sha256: testo.optional(),
    ruolo: testo.optional(),
    derivata_da: idImmagine.optional(),
    ritaglio: rettangolo.optional(),
  })),
  copertina: z.looseObject({ immagine: idImmagine, quadrante: z.enum(QUADRANTI_LEGGIBILI) }).nullable().optional(),
});

// ---------- aggiunti.json (cap. 4) ----------

const insiemeVoci = z.record(testo, z.array(testo));
export const aggiunti = z.looseObject({
  formato: z.literal('cm-aggiunti/1'),
  oggetto: insiemeVoci,
  immagini: z.record(idImmagine, insiemeVoci),
  rimossi: z.array(z.looseObject({
    dove: testo, campo: testo, voce: testo, il: dataIso, da: testo,
  })).optional(),
});

// ---------- campi.json / campi-iniziali.json (cap. 4) ----------

export const campi = z.looseObject({
  formato: z.literal('cm-campi/1'),
  campi: z.record(testo, z.looseObject({
    etichetta: testo,
    livelli: z.array(z.enum(['oggetto', 'immagine'])).min(1),
    voci_suggerite: z.array(testo).optional(),
    voci_usate: z.array(testo).optional(),
    iniziale: z.boolean().optional(),
    nuovo: z.boolean().optional(),
  })),
});

// ---------- ricette.json (cap. 5 §4) ----------

const quadranteRicetta = z.looseObject({
  motore: testo, // stringa libera: motori futuri non rompono il formato
  parametri: z.record(testo, z.number()),
  inverti: z.boolean().optional(),
  file: testo.optional(),
  alternative: z.array(z.looseObject({ id: z.string().regex(/^v\d+$/).optional(), motore: testo, parametri: z.record(testo, z.number()), inverti: z.boolean().optional() })).optional(),
});

export const ricette = z.looseObject({
  formato: z.literal('cm-ricette/1'),
  immagine: idImmagine,
  sorgente_sha256: testo.nullable().optional(),
  master: z.looseObject({ lato_lungo: z.number().int().positive(), ridotto: z.boolean() }).optional(),
  sfondo: z.looseObject({
    attivo: z.boolean(),
    metodo: z.literal('riempimento-bordi').optional(),
    tolleranza: z.number().optional(),
    sfumatura: z.number().optional(),
    pulizia: z.number().optional(),
    maschera: testo.optional(),
    trasparente: z.boolean().optional(),
  }),
  globali: z.looseObject({
    canale: z.enum(['l', 'r', 'g', 'b']),
    pre_sfocatura: z.number().nonnegative(),
    inchiostro: colore,
    carta: colore,
  }),
  quadranti: z.looseObject(Object.fromEntries(QUADRANTI.map((q) => [q, quadranteRicetta.optional()]))),
  versione_motori: testo.optional(),
  creato_da: testo.optional(),
  creato_il: dataIso.optional(),
});

// ---------- vista (cap. 7 §1) ----------

const condizione = z.lazy(() => z.union([
  z.looseObject({ tutti: z.array(condizione) }),
  z.looseObject({ qualsiasi: z.array(condizione) }),
  z.looseObject({ non: condizione }),
  z.looseObject({ campo: testo }), // uguale | contiene | da | a …
]));

export const vista = z.looseObject({
  formato: z.literal('cm-vista/1'),
  titolo: testo.optional(),
  filtro: condizione.optional(),
  ordina: z.array(z.looseObject({ campo: testo, verso: z.enum(['crescente', 'decrescente']) })).optional(),
  raggruppa: testo.nullable().optional(),
  quadrante: z.enum(QUADRANTI_LEGGIBILI),
  livello: z.enum(['oggetti', 'immagini']),
  layout: z.looseObject({ tipo: z.enum(['griglia', 'tavola', 'sequenza']), colonne: z.number().int().positive().optional() }),
});

// ---------- impostazioni.json ----------

export const SIGLA_RE = /^[A-Z]{2}$/;
export const impostazioni = z.looseObject({
  formato: z.literal('cm-impostazioni/1'),
  archivista: testo.min(2).nullable(),
  sigla: testo.regex(SIGLA_RE).nullable(),
  contatore: z.number().int().nonnegative(), // ultimo numero assegnato, mai riusato
});

// ---------- riconoscimento del formato ----------

export const SCHEMI = {
  'cm-candidato/1': candidato,
  'cm-oggetto/1': oggetto,
  'cm-nativi/1': nativi,
  'cm-aggiunti/1': aggiunti,
  'cm-campi/1': campi,
  'cm-ricette/1': ricette,
  'cm-vista/1': vista,
  'cm-impostazioni/1': impostazioni,
};

/** Valida un JSON in base al suo campo `formato`. Restituisce { ok, errori[] }. */
export function valida(dati) {
  const schema = SCHEMI[dati?.formato];
  if (!schema) return { ok: false, errori: [`formato sconosciuto: ${dati?.formato}`] };
  const r = schema.safeParse(dati);
  return r.success
    ? { ok: true, errori: [] }
    : { ok: false, errori: r.error.issues.map((i) => `${i.path.join('.') || '(radice)'}: ${i.message}`) };
}

// ---------- i due livelli di validazione (cap. 3 §4.1) ----------

/** Titolo accettabile: 3–120 caratteri, non solo spazi/numeri, non un nome di file tipo IMG_4821. */
export function titoloValido(t) {
  const s = (t ?? '').trim();
  if (s.length < 3 || s.length > 120) return false;
  if (/^[\d\s\W_]+$/u.test(s)) return false;
  if (/^(img|dsc|dscn|dcim|p|pic|photo|scan|image)[\s_-]?\d+$/i.test(s)) return false;
  return true;
}

/** Livello "registrabile": i quattro campi obbligatori (D3). Restituisce l'elenco di ciò che manca. */
export function mancantiPerRegistrare({ immagini = [], tipo: t, titolo, archivista }) {
  const m = [];
  if (!immagini.length) m.push('immagine');
  if (!TIPI.includes(t)) m.push('tipo');
  if (!titoloValido(titolo)) m.push('titolo');
  if (!archivista || archivista.trim().length < 2) m.push('archivista');
  return m;
}

/**
 * Livello "pubblicabile": registrabile + link alla scheda originale, così il sito riporta i lettori
 * alla fonte. Il materiale personale (foto proprie, di famiglia) non ha una scheda da citare.
 */
export function mancantiPerPubblicare(ogg, nat) {
  const m = mancantiPerRegistrare({
    immagini: ogg?.immagini ?? [], tipo: ogg?.tipo, titolo: ogg?.titolo, archivista: nat?.registrazione?.archivista,
  });
  if (nat?.fonte?.tipo !== 'personale' && !nat?.fonte?.url?.trim()) m.push('link');
  return m;
}
