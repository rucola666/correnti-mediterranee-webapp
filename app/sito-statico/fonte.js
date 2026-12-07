// Fonte dei dati del sito statico (sola lettura): un'unica richiesta ad archivio.json all'avvio.
// Tutti i percorsi sono relativi a questo file, così il sito funziona da qualsiasi sottocartella
// (https://<utente>.github.io/<repo>/) e da un server locale.

export const SITO = true;
const radice = new URL('../../', import.meta.url); // assets/archivio/fonte.js → cartella del sito
let dati = null;

export async function caricaDati() {
  const [archivio, motori] = await Promise.all([
    fetch(new URL('archivio.json', radice)).then((r) => r.json()),
    fetch(new URL('../shared/tassonomie/motori.json', import.meta.url)).then((r) => r.json()),
  ]);
  dati = archivio;
  return { indice: archivio.oggetti, campi: archivio.campi, motori, viste: archivio.viste, sito: archivio };
}

export const elencaViste = async () => dati?.viste ?? [];
export const urlTassonomia = (o, img, q) => new URL(`oggetti/${encodeURIComponent(o.cartella)}/web/${img.id}/${q}.webp?r=${o.revisione ?? 0}`, radice).href;
