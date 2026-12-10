// Didascalie della tavola, generate dai dati del catalogo secondo lo stile APA 7 (opere e oggetti),
// in italiano e ridotte al minimo: autore, data, titolo in corsivo, [tipologia, materiale], luogo di conservazione.
// Senza autore il titolo passa al primo posto (regola APA). Niente URL: la didascalia deve restare corta.
// I termini di catalogo più comuni scritti in inglese si traducono con un piccolo glossario;
// il testo resta modificabile a mano nella colonna di destra. *testo* = corsivo.

const GLOSSARIO = {
  // tipologie
  amphora: 'anfora', amphorae: 'anfore', bowl: 'coppa', coin: 'moneta', coins: 'monete', cup: 'tazza', dish: 'piatto',
  plate: 'piatto', figurine: 'statuetta', statuette: 'statuetta', statue: 'statua', fragment: 'frammento', sherd: 'coccio',
  jar: 'giara', jug: 'brocca', lamp: 'lucerna', 'oil lamp': 'lucerna', vase: 'vaso', vessel: 'recipiente', textile: 'tessuto',
  relief: 'rilievo', mosaic: 'mosaico', tile: 'piastrella', seal: 'sigillo', ring: 'anello', brooch: 'fibula', fibula: 'fibula',
  mirror: 'specchio', helmet: 'elmo', sword: 'spada', inscription: 'iscrizione', tombstone: 'stele', stele: 'stele',
  photograph: 'fotografia', photo: 'fotografia', print: 'stampa', postcard: 'cartolina', drawing: 'disegno', painting: 'dipinto',
  manuscript: 'manoscritto', map: 'mappa', mask: 'maschera', pendant: 'pendente', bead: 'perlina', basket: 'cesto',
  // materiali e tecniche
  silver: 'argento', gold: 'oro', bronze: 'bronzo', copper: 'rame', iron: 'ferro', lead: 'piombo', brass: 'ottone',
  terracotta: 'terracotta', clay: 'argilla', ceramic: 'ceramica', pottery: 'ceramica', earthenware: 'terracotta', porcelain: 'porcellana',
  marble: 'marmo', limestone: 'calcare', stone: 'pietra', glass: 'vetro', wood: 'legno', bone: 'osso', ivory: 'avorio',
  linen: 'lino', wool: 'lana', silk: 'seta', cotton: 'cotone', leather: 'cuoio', paper: 'carta', parchment: 'pergamena',
  'gelatin silver print': 'stampa alla gelatina ai sali d\'argento', 'albumen print': 'stampa all\'albumina', 'black and white': 'bianco e nero',
  painted: 'dipinto', glazed: 'invetriato', carved: 'intagliato', cast: 'fuso', 'wheel-made': 'al tornio', 'hand-made': 'a mano',
  // date
  unknown: 'ignoto', anonymous: 'anonimo', undated: 's.d.',
};

const ROMANI = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
const romano = (n) => { let k = n, r = ''; for (const [v, c] of ROMANI) while (k >= v) { r += c; k -= v; } return r; };

/** Traduce in italiano i termini di catalogo più comuni (date comprese); il resto resta com'è. */
export function traduci(s) {
  let x = String(s ?? '').trim();
  if (!x) return '';
  x = x.replace(/\b(\d{1,2})(?:st|nd|rd|th)\s+century\b/gi, (_, n) => `${romano(Number(n))} sec.`)
    .replace(/\b(early|late|mid)\s+(?=[IVXLC]+ sec\.)/gi, (_, w) => ({ early: 'inizio ', late: 'fine ', mid: 'metà ' }[w.toLowerCase()]))
    .replace(/\b(\d+)\s*(?:BC|BCE|B\.C\.)/g, '$1 a.C.')
    .replace(/(sec\.)\s*(?:BC|BCE|B\.C\.)/g, '$1 a.C.')
    .replace(/\b(?:AD|CE|A\.D\.)\s*(\d+)/g, '$1 d.C.')
    .replace(/\b(\d+)\s*(?:AD|CE)\b/g, '$1 d.C.')
    .replace(/\bc(?:irca|a)?\.\s*(?=\d)/gi, 'ca. ')
    .replace(/\bn\.\s?d\.(?=\s|$)|\bno date\b/gi, 's.d.');
  // parole e locuzioni del glossario, dalla più lunga alla più corta; mantiene la maiuscola iniziale
  const voci = Object.keys(GLOSSARIO).sort((a, b) => b.length - a.length);
  for (const v of voci) {
    x = x.replace(new RegExp(`\\b${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), (m) => {
      const it = GLOSSARIO[v];
      return m[0] === m[0].toUpperCase() && m[0] !== m[0].toLowerCase() ? it[0].toUpperCase() + it.slice(1) : it;
    });
  }
  return x;
}

const maiuscola = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const punto = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);

/**
 * Didascalia APA 7 di un oggetto dell'indice (nativi compatti).
 * Oggetto: Autore. (Data). *Titolo* [Tipologia, materiale]. Conservazione.
 * Fotografia: Fotografo. (Data). *Titolo* [Fotografia, supporto]. Fonte.
 * Senza autore: *Titolo* [descrizione]. (Data). Conservazione.
 */
export function didascaliaApa(o) {
  const n = o.nativi ?? {};
  const foto = o.tipo === 'ObjF' || (!o.tipo && !!n.fotografo);
  const autore = traduci(foto ? n.fotografo : (n.autori ?? []).join(', '));
  const data = traduci(n.datazione?.valore) || 's.d.';
  const titolo = String(o.titolo ?? n.titolo ?? '').trim();
  const desc = [...new Set((foto ? ['fotografia', n.supporto] : [n.tipologia, (n.materiali ?? [])[0]])
    .map((x) => traduci(x).toLowerCase()).filter(Boolean))];
  const descrizione = desc.length ? ` [${maiuscola(desc.join(', '))}]` : '';
  const dove = traduci(n.luogo_conservazione || n.fonte?.nome || '');
  const coda = dove ? ` ${punto(dove)}` : '';
  if (autore && !/^(ignoto|anonimo)$/i.test(autore)) return `${punto(autore)} (${data}). *${titolo}*${descrizione}.${coda}`;
  return `*${titolo}*${descrizione}. (${data}).${coda}`;
}

/** Spezza "*corsivo*" in parti da disegnare: [{testo, corsivo}] */
export function partiDidascalia(s) {
  return String(s ?? '').split(/(\*[^*]+\*)/).filter(Boolean)
    .map((p) => (p.startsWith('*') && p.endsWith('*') ? { testo: p.slice(1, -1), corsivo: true } : { testo: p, corsivo: false }));
}
