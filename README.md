# Archivio visivo Correnti Mediterranee

Webapp locale del laboratorio: registra oggetti, li mostra attraverso le quattro tassonomie visive
(silhouette piena, silhouette contorno, mezzitoni, tratto), esporta PDF A3, cartelle e sito.
La specifica completa è in [`docs/correnti-archivio-documento-di-sviluppo.md`](docs/correnti-archivio-documento-di-sviluppo.md).

## Per i partecipanti

**Con il pacchetto pronto (consigliato, funziona senza rete):**

1. Dalla pagina *Releases* della repo scarica lo zip del tuo sistema:
   `correnti-archivio-mac-applesilicon.zip` (Mac M1/M2/M3/M4), `correnti-archivio-mac-intel.zip` o `correnti-archivio-windows.zip`.
   Lo stesso zip si può passare su chiavetta.
2. Scompattalo dove vuoi (per esempio in Documenti).
3. Doppio clic su `avvia.command` (Mac) o `avvia.bat` (Windows). Non serve installare nulla: Node.js e le librerie sono già dentro.

**Dalla repo (serve la rete la prima volta):**

1. Installa Google Chrome (o usa Edge).
2. **Mac:** doppio clic su `installa.command` (una volta sola), poi `avvia.command` ogni volta.
   **Windows:** `installa.bat`, poi `avvia.bat`.
3. Il browser si apre da solo. Per spegnere l'archivio chiudi la finestra nera.

**Aggiornare a una nuova versione:** scarica il nuovo pacchetto e copia dentro la tua cartella `archivio/`.

Il tuo archivio vive nella cartella `archivio/`: aggiornare la webapp non la tocca.

Se il Mac dice "sviluppatore non identificato": Impostazioni di Sistema → Privacy e sicurezza → "Apri comunque".
Su Windows, se compare "Windows ha protetto il PC": "Ulteriori informazioni" → "Esegui comunque".

## Per chi sviluppa

```bash
npm install
npm start        # http://localhost:5173 (o la prima porta libera), solo su 127.0.0.1
npm test         # schemi ed esempi, motori identici al playground, stile, server
```

Comandi del laboratorio:

```bash
npm run unisci -- archivio-anna archivio-marco --dest archivio-collettivo   # unione di fine laboratorio, scrive conflitti.md
npm run sito                                    # sito statico in archivio/sito/ (anche: npm run sito -- archivio-collettivo)
```

I candidati dal downloader si producono nella repo `Correnti-mediterranee-download` con `npm run candidati` (`--lotti N` per dividerli fra i partecipanti).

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

### Pacchetti (GitHub Releases)

Il workflow `.github/workflows/pacchetti.yml` costruisce i tre pacchetti su macchine GitHub (macOS Apple Silicon,
macOS Intel, Windows): esegue `installa` senza il Node di sistema, così Node.js finisce in `.node/`, fa girare i test
e comprime tutto. Per pubblicare una versione:

```bash
git tag v1.0.0
git push origin v1.0.0
```

Gli zip compaiono nella Release `v1.0.0`. Per una prova senza Release: Actions → *Pacchetti locali* → *Run workflow*
(gli zip restano scaricabili come artifact dell'esecuzione). Prima del laboratorio scarica i tre pacchetti e provali
su computer veri, scollegati dalla rete.
