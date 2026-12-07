// Codice leggibile dell'oggetto (D15): <archivista>-<A|F>-<provenienza>-<NNN>, es. RO-A-ICCD-007.

/** Toglie accenti e apostrofi: "Niccolò D'Amico" → "Niccolo DAmico". */
const pulisci = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’`]/g, '');

/** Sigla di 2 lettere maiuscole dal nome dell'archivista. */
export function siglaArchivista(nome) {
  const parole = pulisci(nome ?? '').split(/[^A-Za-z]+/).filter(Boolean);
  if (!parole.length) return null;
  const s = parole.length >= 2 ? parole[0][0] + parole[1][0] : parole[0].slice(0, 2);
  return s.length === 2 ? s.toUpperCase() : null;
}

/** Compone il codice. `numero` è il progressivo dell'archivista (1–999). */
export function componiCodice({ sigla, tipo, provenienza, numero }) {
  const t = tipo === 'ObjF' ? 'F' : 'A';
  return `${sigla}-${t}-${provenienza}-${String(numero).padStart(3, '0')}`;
}

/** Slug del titolo per il nome della cartella: "Incontro per le scale, bambino" → "incontro-per-le-scale-bambino". */
export function slug(testo, max = 40) {
  const s = pulisci(testo ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s.slice(0, max).replace(/-+$/, '') || 'oggetto';
}

/** Nome della cartella registrata: <codice>_<slug-titolo>. */
export const nomeCartella = (codice, titolo) => `${codice}_${slug(titolo)}`;
