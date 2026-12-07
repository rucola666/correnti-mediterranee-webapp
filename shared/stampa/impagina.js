// Impaginazione A3 di una vista (cap. 7 §2, D14). Solo geometria, senza PDF né DOM: si testa in Node.
// Le coordinate sono in punti tipografici, con l'origine in alto a sinistra (il PDF le capovolge dopo).
//
// Regola D7: un'immagine non si stampa mai più grande della sua risoluzione reale a 300 dpi
// (un'immagine di 400 px resta al massimo 400/300 pollici = 96 pt). Se la cella è più grande,
// l'immagine resta più piccola, centrata.

export const A3 = Object.freeze({ larghezza: 841.89, altezza: 1190.55 }); // ISO 216, in punti
export const DPI_STAMPA = 300;
export const LATO_MASTER = 4961;
const PT_PER_PX = 72 / DPI_STAMPA;

/** Dimensioni in pixel della tassonomia stampata (= master: l'originale ridotto a 4961 px se serve). */
export function pixelTassonomia(img) {
  const w = img?.larghezza ?? 1000, h = img?.altezza ?? 1000;
  const k = Math.min(1, LATO_MASTER / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** Lato massimo stampabile in punti per un'immagine: i suoi pixel a 300 dpi. */
export const massimoPt = (px) => ({ w: px.w * PT_PER_PX, h: px.h * PT_PER_PX });

/** Adatta un'immagine dentro un riquadro, senza mai superare la risoluzione reale. */
export function adatta(px, boxW, boxH) {
  const max = massimoPt(px);
  const k = Math.min(boxW / max.w, boxH / max.h, 1);
  return { w: max.w * k, h: max.h * k };
}

const PREDEFINITE = {
  orientamento: 'verticale',
  margine: 40,
  spazio: 10,
  didascalie: true,
  corpi: { titolo: 24, sottotitolo: 14, testo: 10, didascalia: 8, dato: 8 },
};

/**
 * @param {{titolo:string|null, elementi:object[]}[]} gruppi  risultato di applicaVista (elementi con .immagine e .oggetto)
 * @param {object} vista   cm-vista/1 (layout.tipo, layout.colonne)
 * @param {object} opz     { orientamento, didascalie, titolo, sottotitolo, piede, etichettaGruppo(g) }
 * @returns {{ larghezza:number, altezza:number, pagine: {pezzi: object[]}[] }}
 *   pezzi: { tipo:'testo', testo, x, y, stile, larghezzaMax } | { tipo:'immagine', elemento, px, x, y, w, h }
 *   (y del testo = linea di base)
 */
export function impagina(gruppi, vista, opz = {}) {
  const o = { ...PREDEFINITE, ...opz, corpi: { ...PREDEFINITE.corpi, ...opz.corpi } };
  const W = o.orientamento === 'orizzontale' ? A3.altezza : A3.larghezza;
  const H = o.orientamento === 'orizzontale' ? A3.larghezza : A3.altezza;
  const M = o.margine, S = o.spazio, C = o.corpi;
  const riga = (pt) => Math.round(pt * 1.3 * 10) / 10; // interlinea
  const larghezzaUtile = W - 2 * M;
  const piede = H - M; // linea di base del piede
  const fondo = piede - riga(C.dato) - S; // il contenuto si ferma qui
  const tipo = vista?.layout?.tipo ?? 'griglia';
  const colonne = Math.max(1, Math.min(12, vista?.layout?.colonne ?? 6));
  const hDidascalia = o.didascalie ? 4 + riga(C.dato) + riga(C.didascalia) : 0;

  const pagine = [];
  let pagina, y;
  const nuovaPagina = () => {
    pagina = { pezzi: [] };
    pagine.push(pagina);
    y = M;
    if (pagine.length === 1) {
      // intestazione della prima pagina: titolo e sottotitolo
      y += C.titolo;
      pagina.pezzi.push({ tipo: 'testo', testo: o.titolo ?? '', x: M, y, stile: 'titolo', larghezzaMax: larghezzaUtile });
      y += riga(C.titolo) - C.titolo;
      if (o.sottotitolo) {
        y += riga(C.testo);
        pagina.pezzi.push({ tipo: 'testo', testo: o.sottotitolo, x: M, y, stile: 'testo', larghezzaMax: larghezzaUtile });
      }
      y += S * 2;
    }
  };
  nuovaPagina();

  const didascalia = (e, x, yImg, w) => {
    if (!o.didascalie) return;
    const cod = e.immagine && (e.oggetto.immagini?.length > 1 || e.immagine.derivata_da) ? `${e.oggetto.codice} · ${e.immagine.id}` : e.oggetto.codice;
    pagina.pezzi.push({ tipo: 'testo', testo: cod, x, y: yImg + 4 + C.dato, stile: 'dato', larghezzaMax: w });
    pagina.pezzi.push({ tipo: 'testo', testo: e.oggetto.titolo ?? '', x, y: yImg + 4 + riga(C.dato) + C.didascalia, stile: 'didascalia', larghezzaMax: w });
  };
  const immagine = (e, px, x, yTop, w, h) => pagina.pezzi.push({ tipo: 'immagine', elemento: e, px, x, y: yTop, w, h });

  /** Mette un'intestazione di gruppo; se non c'è spazio per lei e per la prima riga, va a pagina nuova. */
  const intestazioneGruppo = (testo, primaRiga, x = M) => {
    const h = riga(C.sottotitolo) + S / 2;
    if (y + h + primaRiga > fondo && y > M + 1) nuovaPagina();
    pagina.pezzi.push({ tipo: 'testo', testo, x, y: y + C.sottotitolo, stile: 'sottotitolo', larghezzaMax: larghezzaUtile });
    y += h;
  };

  // --- griglia: celle quadrate uguali
  function griglia(elementi, x0, largh) {
    const cella = (largh - S * (colonne - 1)) / colonne;
    const hRiga = cella + hDidascalia;
    for (let i = 0; i < elementi.length; i += colonne) {
      if (y + hRiga > fondo) nuovaPagina();
      elementi.slice(i, i + colonne).forEach((e, j) => {
        const x = x0 + j * (cella + S);
        const px = pixelTassonomia(e.immagine);
        const d = adatta(px, cella, cella);
        immagine(e, px, x + (cella - d.w) / 2, y + (cella - d.h) / 2, d.w, d.h);
        didascalia(e, x, y + cella, cella);
      });
      y += hRiga + S;
    }
  }

  // --- tavola: stessa altezza di riga, larghezza secondo le proporzioni; allineate in basso
  function tavola(elementi, x0, largh) {
    const hRif = Math.min(largh / colonne * 1.2, fondo - M - hDidascalia);
    let fila = [], usata = 0;
    const chiudi = () => {
      if (!fila.length) return;
      const hImg = Math.max(...fila.map((f) => f.d.h));
      if (y + hImg + hDidascalia > fondo) nuovaPagina();
      let x = x0;
      for (const f of fila) {
        immagine(f.e, f.px, x, y + hImg - f.d.h, f.d.w, f.d.h);
        didascalia(f.e, x, y + hImg, Math.max(f.d.w, 40));
        x += f.d.w + S;
      }
      y += hImg + hDidascalia + S;
      fila = []; usata = 0;
    };
    for (const e of elementi) {
      const px = pixelTassonomia(e.immagine);
      const d = adatta(px, Math.min(largh, hRif * (px.w / px.h)), hRif);
      if (fila.length && usata + S + d.w > largh) chiudi();
      fila.push({ e, px, d });
      usata += (fila.length > 1 ? S : 0) + d.w;
    }
    chiudi();
  }

  const disponi = tipo === 'griglia' ? griglia : tavola;
  for (const g of gruppi) {
    if (!g.elementi.length) continue;
    if (tipo === 'sequenza') {
      // etichetta del tempo nella colonna di sinistra, immagini a destra
      const colonnaTempo = 64;
      if (y + riga(C.sottotitolo) > fondo) nuovaPagina();
      pagina.pezzi.push({ tipo: 'testo', testo: o.etichettaGruppo?.(g) ?? String(g.titolo ?? ''), x: M, y: y + C.dato + 2, stile: 'dato', larghezzaMax: colonnaTempo - S });
      tavola(g.elementi, M + colonnaTempo, larghezzaUtile - colonnaTempo);
      continue;
    }
    if (g.titolo != null || gruppi.length > 1) intestazioneGruppo(o.etichettaGruppo?.(g) ?? String(g.titolo ?? ''), tipo === 'griglia' ? 60 : 60);
    disponi(g.elementi, M, larghezzaUtile);
  }

  // piede di pagina: testo libero e numero
  pagine.forEach((p, i) => {
    p.pezzi.push({ tipo: 'testo', testo: o.piede ?? '', x: M, y: piede, stile: 'dato', larghezzaMax: larghezzaUtile - 60 });
    p.pezzi.push({ tipo: 'testo', testo: `${i + 1} / ${pagine.length}`, x: W - M, y: piede, stile: 'dato', allinea: 'destra' });
  });
  return { larghezza: W, altezza: H, pagine };
}
