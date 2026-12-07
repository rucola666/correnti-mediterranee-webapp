// Da dove l'archivio prende i dati. Nella webapp: le API del server locale.
// Nel sito statico questo file è sostituito da app/sito-statico/fonte.js (stesse funzioni, sola lettura).
import { api } from '/comune.js';

export const SITO = false;

export async function caricaDati() {
  const [indice, campi, motori, viste] = await Promise.all([
    api('GET', '/indice'),
    api('GET', '/campi').then((r) => r.campi),
    fetch('/shared/tassonomie/motori.json').then((r) => r.json()),
    api('GET', '/viste'),
  ]);
  return { indice, campi, motori, viste };
}

export const elencaViste = () => api('GET', '/viste');
export const urlTassonomia = (o, img, q) => `/file/${o.uid}/web/${img.id}/${q}.webp?r=${o.revisione ?? 0}`;
