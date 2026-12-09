// Salvataggio delle tassonomie di un'immagine (Registra e scheda dell'archivio): calcolo a piena
// risoluzione nell'editor, invio dei PNG (quadranti, varianti, maschera) e poi della ricetta.
import { api } from '/comune.js';

/** L'immagine di partenza (il master di lavoro), già orientata. */
export async function caricaMaster(o, voce) {
  const r = await fetch(`/file/${o.uid}/${voce.master.file}?r=${o.revisione}`);
  if (!r.ok) throw new Error(`Errore ${r.status}`);
  return createImageBitmap(await r.blob(), { imageOrientation: 'from-image' });
}

/** Calcola con l'editor dato e invia tutto al server. Risolve con l'oggetto aggiornato. */
export async function salvaTassonomie(o, voce, ed, avanza = () => {}) {
  Object.assign(ed.ricetta(), { immagine: voce.id, sorgente_sha256: voce.sha256 ?? null, master: { ...ed.ricetta().master, lato_lungo: voce.master.lato_lungo, ridotto: voce.master.ridotto } });
  const { file } = await ed.pieno(avanza);
  for (const [nome, blob] of Object.entries(file)) {
    const r = await fetch(`/api/oggetti/${o.uid}/tassonomie/${voce.id}/file/${nome}`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: blob });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).errore ?? `Errore ${r.status}`);
  }
  return api('PUT', `/oggetti/${o.uid}/tassonomie/${voce.id}`, ed.ricetta());
}
