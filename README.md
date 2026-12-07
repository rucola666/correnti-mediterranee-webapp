# Archivio visivo Correnti Mediterranee

Webapp locale del laboratorio: registra oggetti, li mostra attraverso le quattro tassonomie visive
(silhouette piena, silhouette contorno, mezzitoni, tratto), esporta PDF A3, cartelle e sito.
La specifica completa è in [`docs/correnti-archivio-documento-di-sviluppo.md`](docs/correnti-archivio-documento-di-sviluppo.md).

## Per i partecipanti

1. Installa Google Chrome (o usa Edge).
2. **Mac:** doppio clic su `installa.command` (una volta sola), poi `avvia.command` ogni volta.
   **Windows:** `installa.bat`, poi `avvia.bat`.
3. Il browser si apre da solo. Per spegnere l'archivio chiudi la finestra nera.

Il tuo archivio vive nella cartella `archivio/`: aggiornare la webapp non la tocca.

Se il Mac dice "sviluppatore non identificato": Impostazioni di Sistema → Privacy e sicurezza → "Apri comunque".
Su Windows, se compare "Windows ha protetto il PC": "Ulteriori informazioni" → "Esegui comunque".

## Per chi sviluppa

```bash
npm install
npm start        # http://localhost:5173 (o la prima porta libera), solo su 127.0.0.1
npm test         # schemi ed esempi, motori identici al playground, stile, server
```

Variabili utili: `CM_ARCHIVIO=/percorso` usa un altro archivio; `PORT=5180` cambia porta; `CM_APRI=1` apre il browser.

### Struttura

| Cartella | Contenuto |
|---|---|
| `server/` | Server Express locale: API su `archivio/`, scritture atomiche, file statici |
| `app/` | Interfaccia (moduli ES senza build). Testi in `app/testi/it.json` |
| `shared/schema/` | Schemi zod di tutti i formati, codice oggetto, provenienze, campi iniziali dei tag |
| `shared/tassonomie/` | I 7 motori (`motori.js`), testi e parametri (`motori.json`), preset, ricette, rimozione sfondo, Web Worker |
| `shared/stile/` | **L'unico** file di stile (`stile.css`) e i font in woff2 |
| `docs/` | Documento di sviluppo, `tipi-di-threshold.md`, il playground originale, esempi JSON |
| `test/` | `node --test` |

### Regole

- Font, corpi, pesi, interlinee e colori si dichiarano **solo** in `shared/stile/stile.css` (un test lo controlla). Verifica le modifiche su `/stile`.
- Nessuna risorsa da internet: font e librerie sono serviti dal server locale.
- I motori in `shared/tassonomie/motori.js` sono quelli del playground senza modifiche: `test/motori.test.js` li confronta pixel per pixel con `docs/threshold-playground.html`.
