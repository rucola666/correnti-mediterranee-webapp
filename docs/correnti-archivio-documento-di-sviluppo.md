# Archivio visivo Correnti Mediterranee
## Documento di sviluppo

Versione 1.2, 7 dicembre 2026 (motori ristretti ai 7 del brief, aggiunto lo stile visivo). Punto di partenza per costruire la repo della web app del laboratorio.

---

## Come usare questo documento

Questo file riunisce in un unico punto tutta la progettazione: architettura, formati dei dati, regole di elaborazione delle immagini, interfaccia, export, installazione e piano di sviluppo. Tutte le decisioni prese con Rocco sono già incorporate e sono elencate nel registro (capitolo 9).

- **Parte A** spiega il contesto: cosa si costruisce, per chi, su quali dispositivi.
- **Parte B (capitoli 1–11)** è la specifica, compreso lo stile visivo (cap. 11). I capitoli si richiamano tra loro con "cap. N".
- **Parte C** dice in che ordine sviluppare, con i criteri per considerare finita ogni tappa.
- **Appendici:** file JSON di esempio completi e script di installazione.

Convenzioni:
- `DECISO (Dn)` indica una scelta presa con Rocco: non va cambiata senza riparlarne.
- `Scelta di progetto` indica una scelta tecnica ragionevole, modificabile durante lo sviluppo se serve.
- Tutti i formati JSON hanno un campo `formato` con nome e versione (es. `cm-oggetto/1`), così si possono far evolvere senza rompere gli archivi esistenti.

### Glossario

| Termine | Significato |
|---|---|
| **Oggetto** | L'unità dell'archivio: una cartella con immagini e metadati. Può essere un ObjA o un ObjF |
| **ObjA (A)** | Artefatto: le immagini documentano una cosa (vaso, statuetta, ventaglio) |
| **ObjF (F)** | Foto: l'immagine è essa stessa l'artefatto |
| **Metadati nativi** | Ciò che l'oggetto ha già o che si fissa alla registrazione (scheda di catalogo, EXIF, tipo, archivista). File `nativi.json` |
| **Metadati aggiunti** | I tag dei partecipanti, su oggetto o su singola immagine. File `aggiunti.json` |
| **Candidato** | Cartella che aspira alla registrazione (pre-registrazione) |
| **Registrato** | Oggetto entrato in archivio, con tassonomie |
| **Pubblicato** | Versione alleggerita per il sito: niente originali, solo tassonomie |
| **Tassonomia visiva** | Le quattro elaborazioni threshold di un'immagine: silhouette piena, silhouette contorno, mezzitoni, tratto |
| **Ricetta** | La descrizione JSON di come è stata prodotta una tassonomia (motore + parametri) |
| **Master di lavoro** | Copia dell'originale ridotta a 4961 px di lato lungo, solo se l'originale è più grande |
| **uid** | Identificativo tecnico unico dell'oggetto (ULID) |
| **Codice** | Identificativo leggibile, es. `RO-A-ICCD-007` |
| **Vista** | Filtro + ordinamento + quadrante + layout, salvabile in JSON |

---

# PARTE A. Contesto

## A1. Che cosa si costruisce

Un laboratorio in cui ogni partecipante, sul proprio computer, costruisce un archivio visivo di reperti archeologici, oggetti etno-antropologici, fotografie e materiali personali. Lo strumento è una **web app locale** che permette di:

1. **Registrare** un oggetto (da una cartella o a mano), passando per quattro passi: (a) immagini, (b) metadati nativi, (c) tassonomia visiva, (d) primi tag.
2. **Visualizzare** l'archivio con filtri su metadati nativi e aggiunti, cambiando la tassonomia visiva mostrata.
3. **Esportare** la vista corrente come PDF A3.
4. **Esportare** le cartelle oggetto e un sito statico del proprio archivio.

A fine laboratorio gli archivi di tutti vengono uniti in un archivio collettivo, da cui si genera un **sito statico pubblicato su GitHub Pages**: sola consultazione, solo immagini threshold, nessun originale.

Dal momento in cui un oggetto è registrato, l'utente lo vede **sempre attraverso le tassonomie visive**, mai attraverso l'originale (l'unica eccezione è l'interfaccia di ritaglio).

## A2. Contesto d'uso

Il contesto condiziona molte scelte tecniche. Queste sono le condizioni da cui partire:

| Condizione | Conseguenza per lo sviluppo |
|---|---|
| **Aula con 10–25 partecipanti**, ognuno con il proprio computer | Nessun server centrale. Ogni installazione è indipendente e deve funzionare da sola |
| **Partecipanti non tecnici** (archeologia, antropologia, arti visive) | Installazione con doppio clic (cap. 10), interfaccia in italiano, errori spiegati in linguaggio semplice, nessun terminale da usare oltre alla finestra che si apre da sola |
| **Rete dell'aula incerta** | Dopo l'installazione tutto funziona **offline**: nessuna risorsa da CDN, font, librerie e worker inclusi nel pacchetto. Il pacchetto da GitHub Releases si può distribuire anche su chiavetta |
| **Tempo di laboratorio limitato** | Registrare un oggetto deve richiedere pochi minuti: campi obbligatori minimi e precompilati (cap. 3 §4), preset di tassonomia accettabili con un clic (cap. 5 §4) |
| **Materiali personali dei partecipanti** | Privacy: GPS non salvato di default (cap. 3 §5.1), niente originali nel sito, diritti dichiarati prima di pubblicare |
| **Cartelle che circolano tra persone** (chiavette, zip, AirDrop) | Ogni cartella deve essere autosufficiente e leggibile anche fuori dalla webapp, con disambiguazione e unione (cap. 6) |
| **Lavoro interrotto e ripreso** (pause, chiusure del portatile) | Salvataggio su disco a ogni passo, ripresa dal punto in cui ci si era fermati (cap. 1, cap. 2) |
| **Uso prolungato su più giornate** | Aggiornare la webapp non deve toccare i dati: l'archivio vive in `archivio/`, separato dal codice |

## A3. Dispositivi e browser

### Dispositivi da supportare (webapp)

| Sistema | Architettura | Note |
|---|---|---|
| macOS 12 o successivo | Apple Silicon (M1…) e Intel | Pacchetti separati (cap. 10) |
| Windows 10 / 11 | x64 | Windows ARM in emulazione, da verificare |
| Linux | x64 | Non prioritario: funziona con `installa`/`avvia` da terminale, senza pacchetto dedicato |

Tablet e telefoni **non** sono supportati per la webapp, perché serve il server locale Node. Il sito finale, invece, sì (vedi sotto).

**Requisiti minimi indicativi:** 8 GB di RAM, 2 GB liberi su disco (più lo spazio delle immagini), schermo da 13" (1280 × 800 px utili).

La varietà di computer in aula è il rischio principale per le prestazioni. Le regole per gestirla:

- **Elaborazione immagini fuori dal thread principale.** I motori threshold girano in un **Web Worker con `OffscreenCanvas`**, così l'interfaccia non si blocca mai. Il calcolo interattivo avviene su un'anteprima di 900–1200 px; il calcolo a piena risoluzione (fino a 4961 px, circa 17–25 megapixel) parte solo al salvataggio, con barra di avanzamento.
- **Memoria.** Un'immagine di 4961 × 3508 px occupa circa 70 MB in RGBA e i motori usano diversi buffer `Float32Array` della stessa dimensione. Bisogna: liberare i buffer appena possibile, elaborare un'immagine per volta a piena risoluzione, non tenere in memoria più di un master per volta. **Criterio:** salvare le quattro tassonomie di un'immagine da 4961 px su un computer con 8 GB di RAM senza errori di memoria.
- **Elenchi lunghi.** Le viste dell'archivio usano le anteprime `web/` (max 1600 px) e il caricamento pigro (`loading="lazy"`, o virtualizzazione della griglia oltre ~300 immagini).
- **Schermi diversi.** Interfaccia fluida da 1280 px di larghezza in su; sotto i 1280 px resta utilizzabile con pannelli impilati. Supporto ai display ad alta densità (anteprime disegnate con `devicePixelRatio`).
- **Input.** Mouse e trackpad come riferimento; le azioni principali hanno anche una scorciatoia da tastiera. Il ritaglio funziona anche con trackpad (trascinamento, maniglie grandi).

### Browser

**La webapp è ottimizzata per i browser Chromium**: Google Chrome, Microsoft Edge, Brave, Arc (versioni degli ultimi 12 mesi). Questo permette di usare senza alternative:

- `OffscreenCanvas` e Web Worker per i threshold;
- `createImageBitmap` con `imageOrientation: "from-image"` per rispettare l'orientamento EXIF;
- trascinamento di **cartelle intere** nella finestra (`DataTransferItem.webkitGetAsEntry` / `getAsFileSystemHandle`);
- il visualizzatore pdf.js e la generazione pdf-lib senza differenze di resa;
- CSS moderno (container queries, `:has()`, nesting) senza polyfill.

Firefox e Safari: la webapp all'avvio mostra un avviso ("Questa applicazione è pensata per Chrome o Edge") ma non blocca l'uso. Nessuno sforzo di compatibilità oltre questo.

`avvia` apre `http://localhost:5173` nel browser predefinito. **Scelta di progetto:** se il browser predefinito non è Chromium, lo script prova ad aprire Chrome o Edge se installati; il README per i partecipanti chiede di installare Chrome prima del laboratorio.

### Sito finale (GitHub Pages)

Il sito è pubblico, quindi vale il contrario: **deve funzionare su tutti i browser moderni** (Chromium, Firefox, Safari) **e su telefono e tablet**. È sola consultazione: niente worker, niente elaborazione, solo HTML, CSS, JS leggero e immagini `web/`. Layout responsivo da 360 px in su.

## A4. Requisiti non funzionali

| Requisito | Criterio |
|---|---|
| **Offline** | Dopo l'installazione, nessuna richiesta di rete. Verificabile staccando il wi-fi |
| **Solo locale** | Il server ascolta solo su `127.0.0.1`, mai sulla rete dell'aula. Se la porta 5173 è occupata, usa la successiva libera e lo dice |
| **Nessun dato perso** | Ogni passo della registrazione scrive su disco. Scritture atomiche (file temporaneo + rinomina) per non corrompere un JSON se il computer si spegne |
| **Originali intatti** | Nessuna funzione scrive in `originali/` dopo la copia iniziale. Lo sha256 lo verifica |
| **Lingua** | Interfaccia in italiano. Testi raccolti in un file unico (`app/testi/it.json`) per poterli correggere senza toccare il codice |
| **Accessibilità di base** | Contrasto leggibile, focus visibile, tutte le azioni raggiungibili da tastiera, etichette sui controlli |
| **Prestazioni** | Anteprima threshold aggiornata in meno di 300 ms a 1000 px su un portatile di fascia media |
| **Trasparenza** | Le cartelle oggetto sono leggibili da una persona senza la webapp: JSON indentato, nomi di file parlanti |

## A5. Le scelte principali in breve

1. **Un oggetto è una cartella.** Dentro: `oggetto.json` (identità e stato), `nativi.json`, `aggiunti.json`, le immagini originali, le tassonomie visive.
2. **Tre stati della stessa cartella:** `candidato` (aspira alla registrazione), `registrato` (in archivio, completo), `pubblicato` (versione alleggerita per il sito, senza originali).
3. **Nativi e aggiunti restano in file separati**, così l'archivio li può combinare nei filtri senza mai mescolarli.
4. **Campi obbligatori per registrare: quattro** (immagine, tipo, titolo, archivista), e solo il tipo richiede davvero un clic: gli altri sono precompilati. I diritti sono obbligatori solo per pubblicare.
5. **ObjA vs ObjF:** in un ObjA le immagini documentano una cosa fisica; in un ObjF l'immagine *è* essa stessa l'artefatto. Da qui discende quale data va dove (es. la data EXIF è la data dell'oggetto solo per un ObjF).
6. **L'originale non si tocca mai.** Il threshold lavora su un "master di lavoro" limitato in pixel (lato lungo 4961 px = A3 a 300 dpi), non in MB.
7. **Ogni tassonomia è una ricetta** (effetto + parametri + rimozione sfondo sì/no) salvata in JSON: l'immagine si può sempre rigenerare, e due versioni si possono unire confrontando ricette.
8. **Identità a tre livelli** per la disambiguazione: `uid` assegnato alla registrazione, chiave di fonte (es. `iccd:0900342189`), impronta sha256 di ogni immagine originale.
9. **Unione delle versioni:** i tag si uniscono per insieme, le tassonomie per ricetta, i nativi in conflitto vanno all'utente.
10. **Webapp e sito condividono lo stesso codice delle viste;** il sito è la stessa interfaccia in sola lettura, con le sole immagini threshold.
11. **Le immagini non si ingrandiscono mai:** per isolare un dettaglio si fa un ritaglio dall'originale.
12. **Ogni oggetto ha un codice leggibile**, es. `RO-A-ICCD-007` (archivista, tipo, provenienza, numero).

---

# PARTE B. Specifica


## 1. Architettura: webapp locale e sito statico

### Due prodotti, una sola base di codice

| | **Webapp (strumento)** | **Sito (documentazione)** |
|---|---|---|
| Chi la usa | Ogni partecipante, sul proprio computer | Pubblico, online su GitHub Pages |
| Cosa fa | Registra, elabora, tagga, visualizza, esporta PDF A3, esporta cartelle e sito | Solo visualizza, filtra e ordina |
| Immagini | Originali + master di lavoro + tassonomie | **Solo tassonomie visive (threshold)** in risoluzione web |
| Dati | Cartelle oggetto complete su disco | Un unico `archivio.json` + cartelle `pubblicato` |
| Server | Piccolo server Node locale (`npm start`) | Nessuno: file statici |

Il modulo delle **viste** (filtri, ordinamenti, griglia, cambio di tassonomia) è scritto una volta sola e usato da entrambi. Nel sito viene caricato in modalità sola lettura: spariti i pulsanti di registrazione, modifica e PDF.

### Stack

> **DECISO (D1): Node.js + server locale minimo**, installabile con un doppio clic (vedi cap. 10). Frontend in JavaScript semplice (o Svelte), elaborazione immagini nel browser.

Motivi:

- **Il codice dei threshold esiste già in JavaScript** (il playground `threshold-playground.html`, tutto su canvas, nessuna dipendenza). Si estrae in un modulo condiviso `shared/tassonomie/` e si riusa così com'è. Quello che si vede nell'anteprima è esattamente quello che viene salvato.
- **Il server Node serve solo a leggere e scrivere cartelle** su disco (`archivio/`), calcolare hash ed EXIF, e fare il downsampling dell'originale. È questo che permette di "esportare le cartelle man mano": l'archivio *è* già una cartella di cartelle sul disco, salvata a ogni passaggio.
- Il downloader esistente è già un progetto Node (`type: module`), quindi i partecipanti e voi avete un solo ambiente.

Librerie suggerite (tutte usabili offline):

| Scopo | Libreria | Note |
|---|---|---|
| Server locale | `express` o `fastify` | Solo API su `archivio/` |
| Frontend | Vite + JS (o Svelte) | `npm start` apre `http://localhost:5173` |
| EXIF e metadati immagine | `exifr` | Data di scatto, fotocamera, orientamento, GPS |
| Ridimensionamento, hash, conversione | `sharp` | Master di lavoro, preview web |
| Validazione schemi | `zod` | Già usato nel downloader (`src/schema.js`) |
| Zip delle cartelle | `archiver` / `jszip` | Download di un oggetto come cartella |
| PDF A3 | `pdf-lib` (genera) + `pdf.js` (anteprima) | Decisione D14 |

### Struttura della repo

```
correnti-archivio/
├── README.md                 # installazione e uso per i partecipanti
├── installa.command / .bat   # installazione con doppio clic (cap. 10)
├── avvia.command / .bat      # avvio con doppio clic
├── package.json              # npm start | npm run sito | npm run unisci | npm run importa
├── docs/                     # questo documento + tipi-di-threshold.md
├── shared/                   # codice usato sia dalla webapp sia dal sito
│   ├── schema/               # zod: oggetto, nativi, aggiunti, ricette, viste
│   │   ├── campi-iniziali.json   # campi dei tag di partenza (da allungare a mano)
│   │   └── provenienze.json      # sigle delle provenienze (ICCD, MdL, BM…)
│   ├── tassonomie/           # motori threshold estratti dal playground
│   │   ├── motori.json           # nomi, famiglie, parametri, spiegazioni
│   │   └── preset.json           # ricette pronte (Standard, Stampa sbiadita, Toni)
│   ├── viste/                # filtri, ordinamenti, layout griglia/tavola
│   ├── stile/                # stile.css (font, colori, 5 stili), font/ in woff2 (cap. 11)
│   └── merge/                # regole di disambiguazione e unione
├── server/                   # API locali su archivio/ (solo webapp)
│   ├── registrazione.js      # candidato → registrato
│   ├── rilevamento.js        # EXIF, dimensioni, hash, qualità
│   └── esporta.js            # zip oggetto, export sito personale
├── app/                      # interfaccia della webapp
│   ├── registra/             # flusso a passi a → d
│   ├── archivio/             # viste
│   ├── stampa/               # layout A3, pdf-lib, anteprima pdf.js
│   └── testi/it.json         # tutti i testi dell'interfaccia
├── scripts/
│   ├── importa-candidati.js  # da cartelle esterne (o dal downloader) a in-arrivo/
│   ├── unisci-archivi.js     # unione degli archivi dei partecipanti
│   └── costruisci-sito.js    # genera sito/ per GitHub Pages
├── archivio/                 # DATI DELL'UTENTE (ignorato da git)
│   ├── in-arrivo/            # cartelle candidato
│   ├── registrati/           # cartelle oggetto registrate
│   ├── campi.json            # vocabolario dei campi dei tag (vedi cap. 4)
│   └── impostazioni.json     # nome archivista, preferenze
└── sito/                     # output di costruisci-sito (ignorato o su gh-pages)
```

`archivio/` è nel `.gitignore`: ognuno scarica la repo e il proprio archivio resta locale.

### Flusso del laboratorio

```
 [downloader cataloghi]──► cartelle candidato ──┐
 [materiali personali] ──► cartelle candidato ──┤
                                                ▼
                         WEBAPP (ogni partecipante)
          a. immagini → b. nativi → c. tassonomie → d. primi tag
                                                │
                       archivio/registrati/  (salvato a ogni passo)
                         │            │              │
                    zip oggetto   PDF A3 vista   sito personale
                                                │
                    FINE LABORATORIO: raccolta di tutti gli archivi
                                                ▼
                 npm run unisci  →  archivio collettivo (webapp unica)
                                                ▼
                 npm run sito    →  sito/ → GitHub Pages (sola lettura)
```

### Salvataggio continuo ("esportare le cartelle man mano")

Ogni passo della registrazione scrive subito su disco nella cartella dell'oggetto. Un oggetto interrotto a metà resta in `archivio/registrati/` con `stato: "in-registrazione"` e il passo raggiunto (vedi cap. 2), e si riprende da lì. Non serve un'azione "esporta" per non perdere il lavoro; il pulsante "Scarica cartella" produce solo uno zip comodo da far circolare.

## 2. La cartella oggetto

Un oggetto (artefatto o foto) è una cartella. La stessa cartella attraversa tre stati, e lo stato si legge sempre da un solo campo: `oggetto.json → stato`.

| Stato | Dove vive | Chi la produce | Originali | Tassonomie |
|---|---|---|---|---|
| `candidato` | `archivio/in-arrivo/` o ovunque | Downloader, partecipante, a mano | Sì | No |
| `in-registrazione` | `archivio/registrati/` | Webapp, registrazione interrotta | Sì | Parziali |
| `registrato` | `archivio/registrati/` | Webapp | Sì | Sì |
| `pubblicato` | `sito/oggetti/` | `costruisci-sito` | **No** | Sì, solo web |

### 2.1 Cartella candidato (pre-registrazione)

Deve essere **facilissima da produrre**, anche a mano. La regola minima: **una cartella con almeno un'immagine è un candidato valido.** Tutto il resto è facoltativo e serve solo a precompilare.

```
qualsiasi-nome/
├── candidato.json        # FACOLTATIVO: scheda d'ingresso (vedi sotto)
├── *.jpg | *.png | *.tif # le immagini, anche nella radice
├── allegati/             # FACOLTATIVO: es. scheda PDF ICCD
└── fonte/                # FACOLTATIVO: dati grezzi della fonte (raw.json, pagina.html)
```

`candidato.json` contiene gli stessi blocchi di `nativi.json` (vedi cap. 3), tutti facoltativi, più un'indicazione di tipo:

```jsonc
{
  "formato": "cm-candidato/1",
  "tipo_proposto": "ObjA",            // facoltativo: la webapp lo propone, l'utente conferma
  "nativi": { /* stesso schema di nativi.json, parziale */ },
  "immagini": [                        // facoltativo: ordine e ruoli
    { "file": "ICCD10024949_0.jpg", "ruolo": "principale" },
    { "file": "ICCD10024949_1.jpg" }
  ]
}
```

Se `candidato.json` manca, la webapp usa: nome della cartella come titolo proposto, ordine alfabetico delle immagini, nessuna fonte (= `personale`).

> **Scelta di progetto:** un candidato non contiene mai `uid` né `stato`. Questo è il modo più semplice per distinguere a colpo d'occhio una cartella pre-registrazione da una registrata: c'è `candidato.json` (o niente) invece di `oggetto.json`.

### 2.2 Cartella registrata

```
RO-A-ICCD-007_incontro-per-le-scale/    ← <codice>_<slug-titolo> (vedi "Codice dell'oggetto")
├── oggetto.json          # identità, stato, revisione, elenco immagini
├── nativi.json           # metadati nativi (protocollo unificato, vedi cap. 3)
├── aggiunti.json         # tag dell'utente (vedi cap. 4)
├── registro.jsonl        # una riga per ogni modifica (vedi cap. 6)
├── originali/            # immagini di partenza, MAI modificate, MAI pubblicate
│   ├── img01.jpg
│   └── img02.jpg
├── lavoro/               # master di lavoro e ritagli (rigenerabili)
│   ├── img01.png         # solo se l'originale supera il limite (vedi cap. 5)
│   └── img01-r01.png     # ritaglio di img01
├── tassonomie/           # risultati threshold, uno per immagine e quadrante
│   ├── img01/
│   │   ├── ricette.json
│   │   ├── maschera.png          # rimozione sfondo (se attiva)
│   │   ├── silhouette-piena.png
│   │   ├── silhouette-contorno.png
│   │   ├── mezzitoni.png
│   │   └── tratto.png
│   └── img01-r01/ ...
├── web/                  # anteprime leggere delle tassonomie per le viste e il sito
│   └── img01/silhouette-piena.webp ...
├── allegati/             # es. scheda-iccd.pdf
└── fonte/                # raw.json della fonte, così nessun dato va perso
```

Regole:

- **Le immagini vengono rinominate** `img01`, `img02`… alla registrazione. Il nome originale si conserva in `nativi.json → immagini[].file_originale`. Questo rende stabili i riferimenti di tag e ritagli anche se due versioni hanno nomi di file diversi.
- **I ritagli** si chiamano `<immagine>-r<NN>` (es. `img01-r01`) e sono trattati come immagini a tutti gli effetti: hanno tassonomie e tag propri.
- `lavoro/` e `web/` sono **rigenerabili** da `originali/` + `ricette.json`. Si possono omettere da uno zip per alleggerirlo.

#### `oggetto.json`

```jsonc
{
  "formato": "cm-oggetto/1",
  "uid": "01JF3K8Q2Z7M4N6P0R5S9T1V3W",   // ULID, assegnato alla registrazione, non cambia mai
  "codice": "RO-A-ICCD-007",             // leggibile: archivista-tipo-provenienza-numero (vedi sotto)
  "codici_precedenti": [],
  "tipo": "ObjA",                        // ObjA | ObjF
  "titolo": "Incontro per le scale, bambino con cane",
  "stato": "registrato",                 // in-registrazione | registrato
  "passo": "d",                          // ultimo passo completato (a|b|c|d), utile se interrotto
  "chiavi_fonte": ["iccd:0900342189"],   // per riconoscere lo stesso oggetto (vedi cap. 6)
  "revisione": 4,
  "creato_il": "2027-01-15T10:12:00Z",
  "modificato_il": "2027-01-15T11:40:00Z",
  "modificato_da": "Rocco",
  "app": "correnti-archivio@0.1.0",
  "immagini": [
    { "id": "img01", "file": "originali/img01.jpg", "sha256": "9f2c…", "ruolo": "principale" },
    { "id": "img02", "file": "originali/img02.jpg", "sha256": "41aa…" },
    { "id": "img01-r01", "derivata_da": "img01", "ritaglio": { "x": 210, "y": 88, "w": 400, "h": 520 } }
  ],
  "copertina": { "immagine": "img01", "quadrante": "silhouette-piena" }
}
```

#### Codice dell'oggetto (D15, decisa)

Oltre all'`uid` tecnico, ogni oggetto riceve alla registrazione un **codice leggibile** da usare in aula, nei PDF e nei nomi delle cartelle:

```
RO-A-ICCD-007
│  │  │    └── numero progressivo dell'archivista, 3 cifre
│  │  └─────── sigla della provenienza
│  └────────── tipo: A = artefatto (ObjA), F = foto (ObjF)
└───────────── sigla dell'archivista, 2 lettere
```

**Sigla dell'archivista (2 lettere maiuscole):**

| Nome inserito | Regola | Sigla |
|---|---|---|
| Due o più parole (es. "Mario Rossi") | Iniziali delle prime due parole | `MR` |
| Una parola (es. "Rocco") | Prime due lettere | `RO` |

Accenti e apostrofi vengono tolti ("Niccolò D'Amico" → `ND`). La sigla viene calcolata al primo avvio, quando si inserisce il nome, e mostrata per conferma. Si può correggere, ma resta di due lettere.

**Sigla della provenienza:**

| Sigla | Provenienza |
|---|---|
| `ICCD` | Catalogo Generale dei Beni Culturali (ICCD) |
| `MdL` | Musée du Louvre |
| `BM` | British Museum |
| `NAM` | Museo Archeologico Nazionale di Atene |
| `GEM` | Grand Egyptian Museum |
| `SC` | SearchCulture.gr |
| `CP` | Collezione privata (oggetti personali dei partecipanti) |
| `NA` | Non applicabile / provenienza sconosciuta |

Le sigle stanno in `shared/schema/provenienze.json`: una fonte nuova si aggiunge lì. Ogni oggetto salva la sua anche in `nativi.json → fonte.sigla`. Per un oggetto registrato a mano la webapp propone `CP`, e l'utente può scegliere `NA`.

**Numero progressivo (3 cifre, `001`–`999`):**

- È **per archivista**: ogni partecipante conta i propri oggetti registrati, qualunque sia il tipo o la provenienza.
- Il contatore sta in `archivio/impostazioni.json` e **non si riusa mai**, nemmeno se un oggetto viene cancellato.
- Il numero viene assegnato quando l'oggetto passa da `candidato` a `in-registrazione`.

**Stabilità e unicità:**

- **Sigla dell'archivista + numero non cambiano mai.** Se poi si corregge il tipo o la provenienza, si aggiornano solo le lettere corrispondenti (es. da `RO-A-NA-012` a `RO-F-CP-012`), e il codice precedente si conserva in `codici_precedenti`.
- Due partecipanti con la stessa sigla (es. due `MR`) producono codici uguali. Nel proprio archivio non succede, ma può succedere nell'archivio collettivo: `npm run unisci` li segnala in `conflitti.md` e propone di cambiare la sigla di uno dei due. **Consiglio:** controllare le sigle all'inizio del laboratorio, così non capita. Per la macchina vale comunque l'`uid`, quindi un codice doppio non mescola mai due oggetti.

**Nome della cartella:** `<codice>_<slug-titolo>`, es. `RO-A-ICCD-007_incontro-per-le-scale`.

### 2.3 Cartella pubblicata (sito)

Prodotta solo da `costruisci-sito`, mai a mano:

```
RO-A-ICCD-007_incontro-per-le-scale/
├── oggetto.json          # senza percorsi verso originali/lavoro
├── nativi.json           # filtrato: niente fonte/raw, niente percorsi locali (GPS solo se scelto, D6)
├── aggiunti.json
└── web/                  # SOLO tassonomie, risoluzione web
```

Niente `originali/`, `lavoro/`, `allegati/`, `fonte/`, `registro.jsonl`. Questo risponde anche a un vincolo di licenza: le immagini ICCD sono sotto termini "Beni Culturali Standard" e i musei stranieri hanno termini propri, quindi non ripubblicare gli originali è anche la scelta prudente. L'attribuzione della fonte resta sempre visibile nel sito.

### 2.4 Come la webapp riconosce cosa le viene dato

Quando l'utente trascina una cartella:

| Trova | Interpreta come | Azione |
|---|---|---|
| Solo immagini | Candidato minimo | Avvia registrazione |
| `candidato.json` | Candidato precompilato | Avvia registrazione con campi pieni |
| `oggetto.json` con `uid` già presente in archivio | Altra versione di un oggetto esistente | Propone unione (vedi cap. 6) |
| `oggetto.json` con `uid` nuovo | Oggetto registrato altrove | Importa così com'è (controllando hash e chiavi fonte per possibili doppioni) |
| Cartella che contiene più cartelle | Lotto | Ripete la tabella per ciascuna |

## 3. Metadati nativi: protocollo unificato

I metadati nativi sono quelli che **l'oggetto ha già** (dentro le immagini, nella scheda di catalogo) o che vengono **fissati al momento della registrazione** (tipo, archivista). Si distinguono dai metadati aggiunti (tag, vedi cap. 4) perché descrivono *cos'è e da dove viene* l'oggetto, non *come lo leggiamo noi*.

Principio guida: **il meno possibile a mano, tutto ciò che si può rilevare si rileva, e ogni valore dice da dove arriva.**

### 3.1 Il problema di partenza

Oggi il downloader produce due formati diversi (vedi `struttura-dati.md` del downloader):

- **ICCD** → `data/artifacts.json`, schema "storico" (`title`, `date`, `coverage`, `materialAndTechnique`, `subject`, `iconclassCode`, …).
- **Multi-fonte** (Louvre, British Museum, NAM Atene, GEM, SearchCulture) → `data/artifacts-unified.json`, schema `CulturalObject` (`object_id`, `period`, `materials[]`, `dimensions{}`, `provenance{}`, `source{}`…).

A questi si aggiungono gli oggetti **personali** dei partecipanti, che non hanno nessuna scheda, solo file.

Il protocollo unificato qui sotto copre i tre casi con **un solo schema**, organizzato in blocchi. Ogni blocco è facoltativo tranne `registrazione` e il tipo.

### 3.2 Ogni valore porta la sua origine

Ogni campo rilevabile in più modi si salva come valore + origine:

```jsonc
"data": { "valore": "1884-1886", "da": 1884, "a": 1886, "origine": "catalogo" }
```

`origine` può essere: `catalogo` (scheda della fonte), `exif` (letto dal file), `file` (dimensioni, hash, data del file), `utente` (inserito a mano), `calcolato` (derivato dalla webapp). Questo serve a tre cose: mostrare all'utente cosa è stato rilevato, risolvere i conflitti nell'unione (cap. 6), e non confondere mai una data EXIF con una data storica.

### 3.3 ObjA e ObjF: la differenza che conta

> **DECISO (D2):** la distinzione non è "fisico vs non fisico", perché anche una foto d'archivio è un oggetto fisico (un positivo all'albumina ha un materiale e delle misure). La distinzione utile è **il rapporto tra l'oggetto e le sue immagini**.

| | **ObjA, artefatto** | **ObjF, foto** |
|---|---|---|
| Cosa sono le immagini | **Documentazione** di una cosa: più viste, dettagli | **L'artefatto stesso**: la fotografia è l'opera, non la documentazione di altro |
| Numero tipico di immagini | Molte (fronte, retro, dettagli) | Una (a volte recto/verso, o la stampa e la sua scansione) |
| Data dell'oggetto | Data di produzione dell'artefatto (da catalogo o a mano) | **Data di scatto**: per una foto digitale viene dall'EXIF |
| La data EXIF delle immagini va in… | `immagini[].data_ripresa` (quando è stata fotografata la cosa) | `datazione` dell'oggetto (se è la foto originale) |
| Campi materiali | Materiale, tecnica, dimensioni, tipologia | Supporto, tecnica fotografica, formato (facoltativi) |
| Autore | Autore/manifattura/cultura | Fotografo |
| Soggetto | Ciò che l'oggetto raffigura | Ciò che la foto ritrae, luogo di ripresa |
| Esempi | Vaso, statuetta, catena in bronzo, ventaglio di famiglia | Foto di famiglia, positivo Alinari, scatto del partecipante |
| Da ICCD | `ArchaeologicalProperty`, `HistoricOrArtisticProperty`, `DemoEthnoAnthropologicalHeritage` | `PhotographicHeritage` |

Caso limite: una **foto di un artefatto** fatta dal partecipante (es. il vaso della nonna fotografato col telefono) è un **ObjA**: la foto è documentazione. Una **foto di famiglia** stampata e poi scansionata è un **ObjF**: l'immagine è il contenuto. Questa regola si spiega ai partecipanti con una domanda sola: *"Ti interessa la cosa fotografata o la fotografia?"*

Caso visto nei dati: il record ICCD "Archivio Milillo" descrive un intero archivio fotografico. È comunque un **ObjF**, perché ObjF indica solo che l'oggetto è una fotografia. La tipologia ICCD ("archivio professionale") si conserva in `descrizione.tipologia` e resta disponibile per i filtri (D5, decisa).

### 3.4 Campi minimi obbligatori

Per **registrare** servono quattro cose, e l'utente ne deve davvero decidere una sola:

| Campo | Obbligatorio | Come si riempie | Azione dell'utente |
|---|---|---|---|
| Almeno 1 immagine | Sì | Upload | Trascina |
| `tipo` (ObjA / ObjF) | Sì | Proposto da candidato o fonte (ICCD `PhotographicHeritage` → ObjF) | **Un clic di conferma** |
| `titolo` | Sì | Dalla fonte, oppure dal nome cartella/file | Nessuna (modificabile) |
| `registrazione.archivista` | Sì | Da `impostazioni.json`, chiesto una volta all'avvio | Nessuna |

Tutto il resto è facoltativo.

> **DECISO (D3):** quattro campi obbligatori per registrare, più i diritti obbligatori solo per pubblicare (`fonte.diritti_immagini`: licenza, oppure "proprietà del partecipante, uso consentito per il laboratorio"). La registrazione resta veloce, e il sito finale non pubblica nulla senza una dichiarazione dei diritti. L'interfaccia guida il partecipante con dei vincoli (§4.1).

#### 3.4.1 Come l'interfaccia guida i campi obbligatori

Principio: **l'interfaccia non fa andare avanti finché manca un dato obbligatorio, ma non chiede mai di scrivere qualcosa che può proporre da sola.** Ogni campo obbligatorio arriva già compilato quando possibile, e il partecipante deve solo confermarlo.

**Prima di tutto, all'avvio della webapp:**

| Vincolo | Comportamento |
|---|---|
| Nome dell'archivista | Al primo avvio compare una finestra che non si può chiudere: "Come ti chiami?" (min. 2 caratteri). Il nome viene salvato in `impostazioni.json`, resta sempre visibile in alto ("Archivista: Rocco") e si cambia da lì. Senza nome non si accede alla registrazione |

**Durante la registrazione (passi a → d):**

| Passo | Campo | Vincolo nell'interfaccia | Messaggio se manca |
|---|---|---|---|
| a | Almeno 1 immagine | Il pulsante "Avanti" è disattivato finché non c'è un'immagine valida. Sono accettati solo JPEG, PNG, TIFF e WebP: gli altri file vengono rifiutati subito con il motivo | "Aggiungi almeno un'immagine per continuare" |
| a | Immagine leggibile | Un file corrotto o vuoto viene segnato con l'avviso di errore (cap. 11.2) e non conta come immagine valida | "Questo file non si apre: sostituiscilo o rimuovilo" |
| b | Tipo ObjA / ObjF | Due grandi pulsanti con la domanda guida: *"Ti interessa la cosa fotografata (Artefatto) o la fotografia in sé (Foto)?"* e un esempio per ciascuno. Se la fonte suggerisce un tipo, quel pulsante è evidenziato, ma serve **comunque un clic di conferma**: il tipo non si accetta mai in silenzio | "Scegli se è un artefatto o una foto" |
| b | Titolo | Precompilato (dalla fonte, oppure dal nome della cartella o del file, ripulito da trattini e numeri di serie). Non può essere vuoto né composto solo da spazi o numeri (es. "IMG_4821" viene segnalato). Lunghezza 3–120 caratteri | "Dai un titolo riconoscibile all'oggetto" |
| b | Archivista | Compilato automaticamente, in sola lettura nel modulo | (non può mancare) |

**Regole comuni:**

- **Indicatore di completezza** sempre visibile in alto: "Obbligatori: 3 di 4" e, per gli oggetti già registrati, "Pronto per il sito: sì/no".
- I campi obbligatori hanno un **bordo e un asterisco**. Quelli compilati in automatico mostrano un'etichetta di origine ("dal catalogo", "dal file", "dalla foto (EXIF)"), così il partecipante sa cosa sta confermando.
- **Errori sul campo, non in un popup**: il messaggio compare sotto il campo, in italiano semplice, e dice cosa fare, non cosa è sbagliato.
- **Mai perdere il lavoro**: se il partecipante esce a metà, l'oggetto resta `in-registrazione` con i dati già inseriti (vedi cap. 2), e al ritorno la webapp riparte dal primo campo obbligatorio mancante.
- I campi facoltativi stanno in una sezione **"Altri dati (facoltativi)"**, chiusa per default, perché non rallentino chi deve solo registrare.

**Diritti (obbligatori solo per pubblicare):**

| Momento | Comportamento |
|---|---|
| Registrazione | Il campo diritti c'è ma è facoltativo. Se la fonte è un catalogo viene precompilato. Per un oggetto personale c'è una casella pronta da spuntare: "Questo materiale è mio (o della mia famiglia) e acconsento a pubblicarne le tassonomie visive nel sito del laboratorio" |
| Nell'archivio | Gli oggetti senza diritti hanno un **segno di avviso** "Non pubblicabile" (stile in cap. 11.2) e un filtro "Da completare per il sito" |
| Export del sito | L'export elenca gli oggetti senza diritti e offre di completarli uno per uno. Se il partecipante prosegue senza completarli, quegli oggetti vengono **esclusi** dal sito, non pubblicati in silenzio |

I vincoli si implementano una sola volta nello schema `zod` condiviso (`shared/schema/`), con due livelli di validazione (`registrabile` e `pubblicabile`). Interfaccia, importazione da cartella e export del sito usano lo stesso controllo, così una cartella che arriva da fuori viene verificata con le stesse regole.

### 3.5 Cosa si rileva in automatico

#### Per ogni immagine (sempre, ObjA e ObjF)

| Campo | Come | Note |
|---|---|---|
| `sha256` | Hash dei byte dell'originale | Identità dell'immagine, base della disambiguazione (cap. 6) |
| `formato`, `larghezza`, `altezza`, `megapixel` | Lettura file | |
| `peso_byte` | File | |
| `dpi_dichiarati` | JFIF/EXIF | Spesso inaffidabile, solo informativo |
| `canali` | File | Es. 1 = scala di grigi (frequente nelle lastre ICCD) |
| `orientamento` | EXIF Orientation | Applicato prima del threshold |
| `data_ripresa` | EXIF `DateTimeOriginal`, poi `CreateDate` | **Non** usare EXIF `DateTime`/`ModifyDate`: nei file ICCD Alto Adige vale "2008:07:28", cioè la data di ritocco in Photoshop, non lo scatto |
| `fotocamera` | EXIF Make + Model | |
| `gps` | EXIF GPS | **Non salvato e non pubblicato di default.** Si salva solo se l'utente attiva l'interruttore (vedi §5.1, D6) |
| `qualita` | Calcolato dal lato lungo | Vedi sotto |
| `stampa_max_cm` | Calcolato | Lato lungo in pixel / 300 dpi × 2,54 |

Classi di qualità proposte, sulle immagini già scaricate (che vanno da 400 px a 2500 px di lato lungo):

| Classe | Lato lungo | Esempi nei dati attuali | A3 a 300 dpi? |
|---|---|---|---|
| `bassa` | < 1000 px | NAM Atene (miniature 400 px), molte ICCD (~770–1000 px) | No: max ~8 cm |
| `media` | 1000–2499 px | ICCD a 1280 px, Louvre 1500 px, GEM 1300 px | Fino a ~21 cm |
| `alta` | 2500–4960 px | British Museum 2500 px | Fino a ~42 cm |
| `stampa` | ≥ 4961 px | Foto da fotocamera dei partecipanti | A3 intero |

#### 3.5.1 Posizione GPS (D6, decisa)

La posizione è un dato personale: una foto scattata a casa dice dove abita il partecipante. Per questo:

| Regola | Comportamento |
|---|---|
| Default | La webapp legge il GPS ma **non lo salva e non lo pubblica** |
| Quando compare l'interruttore | Solo se almeno un'immagine contiene il GPS. Testo: "Questa foto contiene la posizione in cui è stata scattata. Vuoi aggiungerla ai metadati?" e una piccola mappa o le coordinate, così si vede cosa si sta condividendo |
| Livello | **Un interruttore per immagine**, spento di default. Un pulsante "applica a tutte" per comodità |
| Precisione | Se l'interruttore è acceso si sceglie tra **"zona" (arrotondata a ~1 km, 2 decimali) e "esatta"**. Il default è "zona" |
| Salvataggio | Solo se acceso: `immagini[].gps = { "lat", "lon", "precisione": "zona" \| "esatta", "origine": "exif" }` |
| Sito | Il GPS salvato viene pubblicato, perché è stato scelto esplicitamente. L'export del sito ricorda quanti oggetti hanno una posizione, prima di procedere |
| Originali | L'originale resta intatto e quindi contiene ancora il GPS nell'EXIF. Non finisce mai nel sito, ma quando si scarica una cartella come zip la webapp **toglie il GPS dalle copie degli originali**, salvo che l'interruttore sia acceso |
| Immagini derivate | Tassonomie, master di lavoro e anteprime web vengono salvati **senza EXIF** |

#### Per l'oggetto

- **ObjF digitale:** `datazione` ← `data_ripresa` della prima immagine, con `origine: "exif"`.
- **Da fonte:** tutto ciò che la scheda contiene, tramite il mapping (§7).
- **Sempre:** `registrazione.data`, `registrazione.app`, `registrazione.archivista`.

### 3.6 Lo schema di `nativi.json`

```jsonc
{
  "formato": "cm-nativi/1",
  "tipo": "ObjA",

  "registrazione": {                    // OBBLIGATORIO, tutto automatico
    "archivista": "Rocco",
    "data": "2027-01-15T10:12:00Z",
    "app": "correnti-archivio@0.1.0",
    "modo": "cartella"                  // cartella | manuale | lotto
  },

  "fonte": {                            // da dove viene l'oggetto
    "tipo": "catalogo",                 // catalogo | personale | altro
    "sigla": "ICCD",                    // sigla della provenienza, usata nel codice (vedi cap. 2)
    "nome": "Catalogo Generale dei Beni Culturali (ICCD)",
    "id": "0900342189",                 // NCT per ICCD, object_id per le altre
    "codice_sistema": "ICCD10024949",
    "url": "https://catalogo.beniculturali.it/detail/HistoricOrArtisticProperty/0900342189",
    "diritti_metadati": "CC-BY 4.0",
    "diritti_immagini": "Beni Culturali Standard (BCS)",
    "attribuzione": "ICCD — Ministero della Cultura",
    "estratto_il": "2026-12-05T20:11:33Z",
    "categoria_fonte": "HistoricOrArtisticProperty"   // il tipo originale, conservato
  },

  "descrizione": {                      // COMUNE a ObjA e ObjF, tutto facoltativo
    "titolo": { "valore": "Incontro per le scale, bambino con cane (scultura)", "origine": "catalogo" },
    "tipologia": { "valore": "scultura", "origine": "catalogo" },
    "descrizione": { "valore": "Figure: bambino. Animali: cane. …", "origine": "catalogo" },
    "autori": [ { "nome": "Cecioni Adriano", "date": "1836-1886", "ruolo": "autore", "uri": "https://w3id.org/arco/resource/Agent/77f9…" } ],
    "datazione": { "valore": "1884-1886", "da": 1884, "a": 1886, "origine": "catalogo" },
    "periodo": null,
    "cultura": null,                    // cultura di origine (ICCD: ambito culturale, solo nel PDF)
    "luogo_rinvenimento": null,         // ruolo "provenienza" se il catalogo non dice che è un rinvenimento
    "luogo_conservazione": { "valore": "Firenze (FI)", "origine": "catalogo" },
    "soggetti_fonte": [ "bambino con cane", "Incontro per le scale" ],   // NATIVI, non sono tag!
    "iconclass": [ "31 D 11 22 1 (+5)", "33 A 13", "41 A 34 B 11" ],
    "notizie_storiche": "Il modello in gesso …",
    "bibliografia": [ "Somarè E - 1932", "Vitali L - 1953" ],
    "inventario": null,
    "collezione": null
  },

  "artefatto": {                        // SOLO ObjA, tutto facoltativo
    "materiali": [ "marmo" ],
    "tecniche": [ "scultura" ],
    "materia_tecnica_testo": "marmo/ scultura",       // testo originale conservato
    "dimensioni": { "altezza_cm": null, "larghezza_cm": null, "profondita_cm": null, "diametro_cm": null, "testo": null },
    "provenienza": null,                // luogo di ritrovamento / produzione
    "categoria": "storico-artistico"    // archeologico | storico-artistico | demoetnoantropologico | personale
  },

  "foto": {                             // SOLO ObjF, tutto facoltativo
    "fotografo": null,
    "supporto": null,                   // positivo | negativo | lastra | diapositiva | digitale | stampa
    "tecnica": null,                    // gelatina ai sali d'argento, albumina, digitale…
    "formato": null,
    "luogo_ripresa": null,
    "nativa_digitale": false            // true se l'immagine è lo scatto originale
  },

  "immagini": [                         // un blocco per ogni immagine, tutto rilevato
    {
      "id": "img01",
      "file_originale": "ICCD10024949_0.jpg",
      "sha256": "9f2c…",
      "formato": "jpeg", "larghezza": 817, "altezza": 1280, "megapixel": 1.05,
      "peso_byte": 214332, "dpi_dichiarati": 300, "canali": 3,
      "data_ripresa": null, "fotocamera": null,
      "qualita": "media", "stampa_max_cm": 10.8,
      "derivata_da": null
    }
  ]
}
```

**Nota importante:** i `soggetti_fonte` (es. "bambino", "cane" dalla scheda ICCD) sono **nativi**. Quando l'utente scrive "cane" nel campo `soggetto` di `aggiunti.json`, quello è un tag. Le viste possono filtrare su entrambi insieme ("cane" ovunque) o separatamente ("cane secondo il catalogo" vs "cane secondo noi"). È questa separazione che il brief chiede.

### 3.7 Mapping dalle fonti al protocollo unificato

#### ICCD (`data/artifacts.json`)

| Campo ICCD | → Campo unificato | Pulizia necessaria |
|---|---|---|
| `type` | `fonte.categoria_fonte`; `tipo` = ObjF se `PhotographicHeritage`, altrimenti ObjA; `artefatto.categoria` | |
| `nct` | `fonte.id`; chiave `iccd:<nct>` | |
| `systemRecordCode` | `fonte.codice_sistema` | Può essere `null` (record regionali) |
| `catalogUrl` | `fonte.url` | |
| `region` | `fonte.nome` = "Catalogo Generale (regione …)" | |
| `title` | `descrizione.titolo` | Per le foto vale spesso "positivo"/"Positivo": usare `subject` come titolo se il titolo è uguale a `objectType` |
| `objectType` | `descrizione.tipologia` (ObjA) o `foto.supporto` (ObjF) | |
| `authors[]` | `descrizione.autori[]` (ObjA) o `foto.fotografo` (ObjF) | Separare nome e date: "Cecioni Adriano (1836/ 1886)" |
| `creator` | `autori[].uri` | È un URI, non un nome |
| `date` | `descrizione.datazione` | Formati eterogenei: "1884-1886", "ca 1944/00/00-ca 1944/00/00", "post 1975-ante 1990", "1950/01/01-1969/12/31". Conservare il testo, estrarre `da`/`a` in anni |
| `coverage` | nel candidato `descrizione.luogo` (ruolo: conservazione); alla registrazione diventa `descrizione.luogo_conservazione` | Ripulire " (BZ)" senza città |
| `materialAndTechnique` | `artefatto.materia_tecnica_testo` + split su "/" in `materiali`/`tecniche`; per ObjF → `foto.tecnica` | |
| `description` | `descrizione.descrizione` | Spesso vuota |
| `subject[]` | `descrizione.soggetti_fonte` | Separare su " ; " e ", " (es. "veduta ; Jäger ; cane, Jäger mit Jagdhund…": la parte dopo l'ultima virgola è una didascalia → `descrizione`) |
| `iconclassCode` | `descrizione.iconclass[]` | Split su " : " |
| `historicalInformation` | `descrizione.notizie_storiche` | |
| `bibliography[]` | `descrizione.bibliografia` | Togliere il prefisso "bibliografia specifica: " |
| `rights` | `fonte.diritti_metadati` | Attenzione: a volte contiene la condizione giuridica ("proprietà Stato"), non la licenza → in quel caso va in `descrizione.condizione_giuridica` e `diritti_metadati` = "CC-BY 4.0" (licenza dei metadati ICCD) |
| `images[]` | file in `originali/` | Da `files/images/` |
| `pdf` | `allegati/scheda-iccd.pdf` | |
| `rdfUrl`, `pdfUrl` | `fonte.uri_lod`, `fonte.url_pdf` | |
| `fetchedAt` | `fonte.estratto_il` | |
| (manca) | `artefatto.dimensioni` | Il downloader oggi non estrae le misure: ArCo le espone, da aggiungere (vedi cap. 8) |

#### Multi-fonte (`CulturalObject`)

| Campo `CulturalObject` | → Campo unificato |
|---|---|
| `object_id` | `fonte.id`; chiave `<slug-fonte>:<object_id>` (es. `louvre:RF_2281`) |
| `object_number` | `descrizione.inventario` |
| `title` | `descrizione.titolo` |
| `description` | `descrizione.descrizione` |
| `collection`, `department` | `descrizione.collezione` |
| `period`, `dynasty` | `descrizione.periodo` (dinastia aggiunta tra parentesi) |
| `culture` | `descrizione.cultura` |
| `created_date_display` / `_earliest` / `_latest` | `descrizione.datazione` (`valore` / `da` / `a`) |
| `materials[]` | `artefatto.materiali` |
| `subjects[]` | `descrizione.soggetti_fonte` |
| `dimensions{}` | `artefatto.dimensioni` (convertire in cm quando possibile, conservare `testo`) |
| `provenance{}` | `artefatto.provenienza` |
| `source.*` | `fonte.*` (`license` → `diritti_immagini`) |
| `local_images[]` con `status: downloaded` | `originali/`, **escludendo** `local_thumbnail_path` (miniatura duplicata) |
| `raw_source_data` | `fonte/raw.json` |
| `raw_source_data.completeness = "low"` (NAM) | segnalato in webapp come "scheda povera" |
| `raw_source_data.terms_warning` (GEM) | `fonte.avviso_termini = true`, mostrato prima della pubblicazione |

Tutte queste fonti producono ObjA (sono musei di oggetti), salvo indicazione contraria nel candidato.

#### Oggetto personale (registrazione manuale)

| Campo | Valore |
|---|---|
| `fonte.tipo` | `personale` |
| `fonte.nome` | Nome del partecipante (o "famiglia X", testo libero) |
| `fonte.diritti_immagini` | Chiesto solo all'export del sito (vedi §4) |
| Tutto il resto | Rilevato dai file + quello che l'utente vuole scrivere |

## 4. Metadati aggiunti (tag)

I metadati aggiunti sono la lettura dell'oggetto fatta dai partecipanti. Vivono **solo** in `aggiunti.json`, separati dai nativi.

### Due livelli: oggetto e immagine

Come nel brief:

```
Obj1            → tagObj1          (vale per tutto l'oggetto)
 ├─ img1        → tagObj1Img1      (vale per quella foto: figura intera, dettaglio…)
 ├─ img2        → tagObj1Img2
 ├─ img3        → tagObj1Img3      (es. soggetto: ventaglio, visibile solo qui)
 └─ img3-r01    → tagObj1Img3R01   (ritaglio di img3, tag propri)
```

### Campi e voci

- Un **campo** è un nome (es. `soggetto`, `inquadratura`, `gesto`, `colore`).
- Una **voce** è un valore dentro un campo (es. `cane`, `bambino`).
- Un campo contiene **un insieme di voci** (niente duplicati, ordine non significativo). Questa scelta rende l'unione di due versioni banale: si fa l'unione degli insiemi (vedi cap. 6).

#### `aggiunti.json`

```jsonc
{
  "formato": "cm-aggiunti/1",
  "oggetto": {
    "soggetto": ["cane", "bambino"],
    "uso": ["gioco"]
  },
  "immagini": {
    "img01":     { "inquadratura": ["figura intera"] },
    "img03":     { "inquadratura": ["dettaglio"], "soggetto": ["ventaglio"] },
    "img03-r01": { "soggetto": ["ventaglio"], "motivo": ["palmetta"] }
  },
  "rimossi": [                                   // vedi cap. 6: evita che un'unione "resusciti" una voce cancellata
    { "dove": "oggetto", "campo": "soggetto", "voce": "gatto", "il": "2027-01-15T11:02:00Z", "da": "Rocco" }
  ]
}
```

### Vocabolario condiviso dei campi

I campi si definiscono liberamente, ma per poter filtrare tutto l'archivio insieme serve coerenza. Proposta:

> **DECISO (D13):** un file `archivio/campi.json` con l'elenco dei campi conosciuti, a quale livello si usano e le voci già usate (per l'autocompletamento). La repo parte con un set iniziale deciso da voi; i partecipanti possono aggiungere campi nuovi, che vengono segnalati come "nuovi" all'unione finale.

```jsonc
{
  "formato": "cm-campi/1",
  "campi": {
    "soggetto":     { "etichetta": "Soggetto",     "livelli": ["oggetto", "immagine"], "iniziale": true },
    "inquadratura": { "etichetta": "Inquadratura", "livelli": ["immagine"], "voci_suggerite": ["figura intera", "dettaglio", "retro", "fronte", "particolare"], "iniziale": true },
    "evoca":        { "etichetta": "Evoca",        "livelli": ["oggetto", "immagine"], "iniziale": true },
    "uso":          { "etichetta": "Uso",          "livelli": ["oggetto"] }
  }
}
```

#### Dove allungare la lista dei campi iniziali

I campi iniziali sono in **`shared/schema/campi-iniziali.json`** nella repo (stesso formato di `campi.json`, con `"iniziale": true`). Per aggiungere un campo basta aggiungere una riga in quel file. Al primo avvio la webapp copia questi campi in `archivio/campi.json` del partecipante. Negli archivi già creati, i campi iniziali nuovi vengono aggiunti all'avvio successivo, senza toccare quelli creati dai partecipanti.

Campi iniziali per ora: `soggetto`, `inquadratura`, `evoca`.

Le voci sono normalizzate al salvataggio: minuscole, spazi ripuliti, niente varianti accentate doppie. Sinonimi (es. "cane"/"cani") non vengono uniti in automatico; si possono fondere a mano dalla schermata del vocabolario.

### Ritagli

- Un ritaglio si definisce **sulle coordinate dell'immagine originale**, non sulla tassonomia: `{ "x", "y", "w", "h" }` in pixel dell'originale (rotazione facoltativa).
- La webapp genera `lavoro/img03-r01.png` dall'originale, poi il ritaglio passa di nuovo dal passo c (tassonomie) e d (tag), come chiede il brief.
- Il ritaglio è registrato in `oggetto.json → immagini[]` con `derivata_da` e il rettangolo, e in `nativi.json → immagini[]` con le proprie caratteristiche (dimensioni, qualità). Dato che è definito da numeri, due versioni dello stesso oggetto possono riconoscere lo stesso ritaglio (stessa immagine sorgente + stesso rettangolo, con tolleranza di qualche pixel).

> **DECISO (D9):** l'interfaccia di ritaglio è l'unico punto in cui si vede l'originale, solo durante il ritaglio, perché per scegliere un dettaglio serve vedere l'immagine vera. Fuori da quel momento l'utente vede sempre le tassonomie, come da linee guida.

## 5. Immagini: originale, downsampling e tassonomie visive

### 5.1 Tre livelli di immagine

| Livello | Cartella | Si modifica? | Va nel sito? | Scopo |
|---|---|---|---|---|
| **Originale** | `originali/` | **Mai** | **Mai** | Fonte di verità, ritagli, ricalcolo |
| **Master di lavoro** | `lavoro/` | Rigenerabile | No | Input del threshold, limitato in pixel |
| **Tassonomie** | `tassonomie/` (piena risoluzione) e `web/` (leggere) | Rigenerabili da ricetta | Solo `web/` | Visualizzazione, stampa |

### 5.2 Downsampling

Il brief dice: preservare la qualità, a meno che il file superi 1 MB. Il limite in MB però non misura la qualità: un JPEG da 1 MB può essere 3000 px o 1200 px a seconda della compressione, e un PNG da 600 KB della scheda SearchCulture è più piccolo di un JPEG British Museum da 1,2 MB ma ha metà dei pixel. Per un threshold conta il numero di pixel.

> **DECISO (D4): soglia in pixel, legata al formato di stampa A3.** Il punto di partenza è sempre l'immagine ricevuta: non si può ottenere più qualità di quella che ha. Si può invece averne meno, quando l'immagine è più grande di quanto serve per la qualità di destinazione, e in quel caso si fa un downsampling sensato. Nessuna immagine viene mai ingrandita per "migliorarla".
>
> - L'**originale** si copia in `originali/` byte per byte, sempre.
> - Se il **lato lungo ≤ 4961 px** (A3 a 300 dpi: 297 × 420 mm = 3508 × 4961 px) il master di lavoro **è** l'originale: nessun file in `lavoro/`.
> - Se il **lato lungo > 4961 px** (tipico delle fotocamere e dei telefoni dei partecipanti) si genera `lavoro/imgNN.png` ridotto a 4961 px di lato lungo (Lanczos, profilo colore convertito in sRGB, orientamento EXIF applicato).
> - Il threshold finale si calcola **sempre sul master di lavoro**, quindi un'immagine sufficiente per un A3 intero non viene mai degradata.

Due livelli di risoluzione in più servono solo all'interfaccia:

| Uso | Lato lungo | Formato | Perché |
|---|---|---|---|
| Anteprima interattiva mentre si regolano i cursori | 900–1200 px | in memoria | Come nel playground (`Preview size`): il calcolo resta istantaneo |
| Tassonomia finale (stampa) | = master (mai ingrandito) | PNG 1 bit o 8 bit grigi | Massima qualità; un PNG bianco/nero comprime molto |
| Tassonomia web (`web/`) | max 1600 px | WebP o PNG | Viste veloci e sito leggero (tipicamente 50–300 KB) |

#### Nessun ingrandimento (D7, decisa)

**Le immagini non vengono mai ingrandite**, in nessun passaggio. La dimensione di partenza è quella dell'immagine ricevuta (eventualmente ridotta dal downsampling, se troppo grande). Quello che si può fare è **tagliare**: un ritaglio (vedi cap. 4) isola un dettaglio mantenendo la stessa qualità dei pixel di partenza, senza ingrandirli.

Conseguenze pratiche:

- I ritagli si fanno **sull'originale**, non sul master di lavoro. Se l'originale era più grande di 4961 px, il ritaglio recupera la definizione piena di quella zona, e poi passa dalla stessa regola di downsampling.
- Tutte le dimensioni della tabella qui sopra sono **massimi**: un'immagine di 400 px resta di 400 px anche in `web/` e in stampa.
- Per le immagini piccole (classe `bassa`, es. NAM Atene a 400 px) la webapp mostra la dimensione massima di stampa consigliata (`stampa_max_cm`), senza fare altro.

### 5.3 Rimozione dello sfondo

Deve essere semplice e attivabile/disattivabile.

> **DECISO (D8): solo rimozione "a riempimento dai bordi", niente modelli di machine learning.** Si campiona il colore dei bordi dell'immagine, si riempie (flood fill) tutto ciò che è simile entro una tolleranza regolabile, si ripulisce la maschera (apertura/chiusura morfologica, già presenti nel playground come `morph`) e si sfuma di 1–2 px. Funziona bene sulle foto da catalogo, quasi sempre su fondo neutro, gira nel browser e non richiede modelli. Il playground non include una rimozione dello sfondo perché i metodi diffusi sono lenti o richiedono librerie pesanti; il riempimento dai bordi rispetta invece gli stessi criteri dei motori (JavaScript puro, veloce, pochi parametri: tolleranza e sfumatura).
>
> In più, un pennello "aggiungi/togli" per correggere a mano la maschera.

La maschera si salva come `tassonomie/imgNN/maschera.png`, così è un dato riusabile e confrontabile tra versioni. L'interruttore sfondo on/off fa parte della ricetta.

Per ora non si usano modelli di machine learning. Se in futuro servissero (foto personali con sfondi complessi), andrebbero valutati a parte, anche per la licenza.

### 5.4 I quattro quadranti della tassonomia visiva

Ogni immagine (e ogni ritaglio) produce **quattro immagini**, una per quadrante. I motori sono quelli del playground (`threshold-playground.html`). Il documento di Rocco `tipi-di-threshold.md` descrive tutti i motori del playground e va copiato nella repo come `docs/tipi-di-threshold.md`, come riferimento.

#### Perché questi motori

Valgono tre criteri, anche per eventuali motori aggiunti in futuro:

1. **Veloci nel browser:** JavaScript puro, nessuna libreria, pochi millisecondi su un'anteprima di 900 px. Lo slider deve rispondere in tempo reale anche su computer modesti. Per questo non si usano OpenCV.js né modelli di machine learning.
2. **Utili per le immagini d'archivio:** coprono sagome e contorni, e reggono illuminazione non uniforme, carta ingiallita, macchie.
3. **Pochi parametri, con effetto visibile:** uno o due slider che cambiano davvero il risultato, così i partecipanti capiscono cosa stanno facendo.

#### Motori per quadrante

> **DECISO:** per lo sviluppo si portano nel modulo `shared/tassonomie/` **solo i 7 motori indicati nel brief**. Gli altri motori del playground (Otsu, Triangle, Multi-level, Bradley, Niblack, Sobel, DoG, XDoG, Bayer, Floyd–Steinberg) restano fuori; si potranno integrare in seguito se servirà, senza cambiare il formato delle ricette.

| # | Quadrante | File | Motori (chiave) | Default |
|---|---|---|---|---|
| 1 | **Silhouette piena** | `silhouette-piena.png` | Fixed threshold (`fixed`) | `fixed`, T = 128 |
| 2 | **Silhouette contorno** | `silhouette-contorno.png` | Silhouette outline (`outline`) | `outline`, T = −1 (soglia automatica), spessore 2 |
| 3 | **Mezzitoni** | `mezzitoni.png` | Adaptive mean (`amean`), Adaptive Gaussian (`agauss`), Sauvola (`sauvola`), Atkinson dither (`atk`) | `agauss` |
| 4 | **Disegno al tratto** | `tratto.png` | Canny (`canny`) | `canny` |

Le chiavi tra parentesi sono i nomi dei motori nel playground e nelle ricette. Il motore `outline` con T = −1 calcola la soglia in automatico con il metodo di Otsu: è una funzione interna di `outline` (istogramma + `otsu()`), non un motore a sé.

#### Parametri e valori iniziali

I valori iniziali sono quelli del playground. Nell'interfaccia sono **visibili solo i parametri principali** (in grassetto); gli altri stanno sotto "Regolazioni avanzate".

| Motore | Parametri (chiave: intervallo, valore iniziale) |
|---|---|
| `fixed` | **T** (`t`: 0–255, 128) |
| `outline` | **T** (`t`: −1…255, −1 = automatica), **Spessore linea** (`d`: 1–8, 2) |
| `amean`, `agauss` | **Finestra** (`w`: 3–201 px, 25), **Offset C** (`c`: −30…40, 8) |
| `sauvola` | **Finestra** (`w`: 3–201, 31), **k** (`k`: 0,02–0,8, 0,3), R (`r`: 32–200, 128) |
| `atk` | **Luminosità** (`br`: −100…100, 0), **Contrasto** (`ct`: 0,2–3, 1) |
| `canny` | Sfocatura (`b`: 0–5, 1,4), **Soglia bassa** (`lo`: 1–150, 15), **Soglia alta** (`hi`: 1–250, 40), spessore linea (`d`: 0–4, 0) |

Parametri globali, comuni a tutti i quadranti di un'immagine e salvati nella ricetta: canale (luminanza / R / G / B), pre-sfocatura (nessuna, leggera, media, forte), colore inchiostro e carta, inversione (per quadrante).

I parametri in pixel (finestre, raggi, spessori) sono espressi **alla scala dell'anteprima** e il motore li riscala in proporzione quando calcola a piena risoluzione, come fa già il playground (funzione `R(c, px)` e fattore `c.s`). Così l'anteprima e il file salvato hanno lo stesso aspetto.

#### Spiegazioni nell'interfaccia

I partecipanti devono capire cosa fanno i cursori. Ogni motore ha nell'interfaccia una riga di spiegazione e un suggerimento d'uso, presi da `tipi-di-threshold.md`, e ogni parametro principale ha un breve aiuto (es. per **Finestra**: "piccola = linee sottili e texture; grande = forme piene"). Testi e metadati dei motori stanno in `shared/tassonomie/motori.json`:

```jsonc
{
  "agauss": {
    "nome": "Adaptive Gaussian",
    "quadranti": ["mezzitoni"],
    "descrizione": "Confronta ogni pixel con una media sfumata della sua zona: linee morbide e naturali.",
    "quando": "Il miglior punto di partenza per i mezzitoni, anche con luce non uniforme.",
    "parametri": [
      { "k": "w", "nome": "Finestra", "min": 3, "max": 201, "passo": 2, "iniziale": 25, "principale": true,
        "aiuto": "Piccola = linee sottili e texture; grande = forme piene, vicine a una sagoma." },
      { "k": "c", "nome": "Offset C", "min": -30, "max": 40, "passo": 1, "iniziale": 8, "principale": true,
        "aiuto": "Alzandolo sparisce la grana della carta." }
    ]
  }
}
```

#### Guida rapida alla scelta dei mezzitoni

Da mostrare come aiuto nel passo c, ristretta ai motori disponibili:

- **Adaptive Gaussian:** il punto di partenza; finestra piccola per linee e texture, grande per forme piene.
- **Adaptive mean:** linee più nitide, leggermente "a blocchi".
- **Sauvola:** documenti, stampe e fotografie sbiadite, carta ingiallita.
- **Atkinson:** quando si vogliono conservare i toni senza grigi.

> **DECISO (D10):** il quadrante 3 salva **una** variante scelta dall'utente (quella "principale"), ma la ricetta può contenere anche le altre come alternative, generate solo su richiesta. Così il quadrante resta uno, ma la vista "mezzitoni" può essere ulteriormente filtrata per tipo (es. "solo Atkinson").

#### Ricette

Ogni risultato è descritto da una ricetta in `tassonomie/imgNN/ricette.json`. La ricetta è la chiave di tutto: rende il risultato riproducibile dall'originale, permette di cambiare inchiostro e carta senza rifare il lavoro, e rende possibile l'unione di versioni diverse (cap. 6).

```jsonc
{
  "formato": "cm-ricette/1",
  "immagine": "img01",
  "sorgente_sha256": "9f2c…",              // hash dell'originale da cui si parte
  "master": { "lato_lungo": 1280, "ridotto": false },
  "sfondo": { "attivo": true, "metodo": "riempimento-bordi", "tolleranza": 18, "maschera": "maschera.png" },
  "globali": { "canale": "l", "pre_sfocatura": 0.7, "inchiostro": "#0F1215", "carta": "#FFFFFF" },
  "quadranti": {
    "silhouette-piena":    { "motore": "fixed",   "parametri": { "t": 132 },                 "inverti": false, "file": "silhouette-piena.png" },
    "silhouette-contorno": { "motore": "outline", "parametri": { "t": -1, "d": 2 },          "inverti": false, "file": "silhouette-contorno.png" },
    "mezzitoni":           { "motore": "sauvola", "parametri": { "w": 31, "k": 0.3, "r": 128 }, "inverti": false, "file": "mezzitoni.png",
                             "alternative": [ { "motore": "atk", "parametri": { "br": 0, "ct": 1.2 } } ] },
    "tratto":              { "motore": "canny",   "parametri": { "b": 1.4, "lo": 15, "hi": 40, "d": 0 }, "inverti": false, "file": "tratto.png" }
  },
  "versione_motori": "tassonomie@1",       // se cambia l'algoritmo, si sa con quale versione è stato prodotto
  "creato_da": "Rocco",
  "creato_il": "2027-01-15T10:40:00Z"
}
```

#### Preset

Per non obbligare ogni partecipante a regolare quattro quadranti per ogni immagine, la webapp parte con **preset**: ricette complete accettabili con un clic. L'utente regola solo dove serve. I preset vivono in `shared/tassonomie/preset.json`. Proposta iniziale:

| Preset | Silhouette piena | Contorno | Mezzitoni | Tratto | Quando usarlo |
|---|---|---|---|---|---|
| **Standard** (default) | `fixed` (T 128) | `outline` (T automatica) | `agauss` (finestra 25) | `canny` | La maggior parte delle foto da catalogo |
| **Stampa sbiadita** | `fixed` (T 128) | `outline` (T automatica) | `sauvola` | `canny` | Fotografie d'epoca, documenti, carta ingiallita |
| **Toni** | `fixed` (T 128) | `outline` (T automatica) | `atk` | `canny` | Quando si vogliono conservare i toni senza grigi |

I tempi di calcolo dipendono dal computer. Il playground mostra i millisecondi di ogni motore: vanno misurati sui computer del laboratorio (Canny è il più lento dei sette).

### 5.5 Cosa vede l'utente

Come da linee guida: **dal momento della registrazione (passo c) l'oggetto si vede solo attraverso le tassonomie**. La copertina predefinita è il quadrante scelto in `oggetto.json → copertina`. **L'originale riappare solo nell'interfaccia di ritaglio** (D9, decisa): non c'è nessun altro modo per vederlo, nemmeno il "tieni premuto" del playground.

## 6. Disambiguazione e unione delle versioni

Durante il laboratorio circoleranno molte cartelle: candidati, oggetti registrati, copie dello stesso oggetto modificate da persone diverse (un tag in più, tassonomie diverse). Serve un modo per (1) capire se due cartelle sono lo stesso oggetto e (2) unirle senza perdere niente.

### 6.1 Identità: tre livelli

| Livello | Campo | Quando esiste | Affidabilità |
|---|---|---|---|
| **uid** | `oggetto.json → uid` (ULID) | Dalla registrazione | Certa: stesso uid = stesso oggetto |
| **Chiave di fonte** | `oggetto.json → chiavi_fonte` (es. `iccd:0900342189`, `louvre:RF_2281`, `bm:EA24`) | Oggetti da catalogo, anche prima della registrazione | Alta: due partecipanti che registrano lo stesso vaso ICCD hanno uid diversi ma la stessa chiave |
| **Impronta immagini** | `sha256` di ogni originale | Sempre | Alta se coincide; non dice nulla se le immagini sono state riesportate |

> **DECISO (D12):** nessun controllo di somiglianza visiva e nessun avviso. Se due immagini si assomigliano troppo, è l'utente a decidere se rimuoverne una.

### 6.2 Esiti del confronto

Quando una cartella entra nell'archivio (o all'unione finale), la webapp la confronta con quelle presenti:

| Caso | Esito | Cosa fa la webapp |
|---|---|---|
| Stesso `uid` | **Stesso oggetto, altra versione** | Unione (§3) |
| `uid` diverso, stessa chiave di fonte | **Doppione**: stesso oggetto registrato da due persone | Propone unione, l'uid del più vecchio sopravvive, l'altro va in `uid_fusi` |
| Nessuna chiave in comune, ≥ 1 sha256 in comune | **Probabile doppione** | Chiede all'utente |
| Nulla in comune | **Oggetto nuovo** | Importa |

Un oggetto fuso ricorda gli uid assorbiti (`oggetto.json → uid_fusi: [...]`), così una terza copia con il vecchio uid viene riconosciuta. Allo stesso modo il codice leggibile del più vecchio sopravvive, e quello dell'altro va in `codici_precedenti`.

### 6.3 Regole di unione per blocco

L'unione è progettata perché quasi tutto si risolva da solo. Solo i nativi in conflitto vanno all'utente.

| Blocco | Regola | Conflitto possibile? |
|---|---|---|
| **Immagini originali** | Unione per `sha256`. Un'immagine nuova riceve il primo `imgNN` libero; se due versioni usano lo stesso `imgNN` per immagini diverse, la seconda viene rinumerata e i suoi riferimenti (tag, ritagli, ricette) aggiornati | No |
| **Ritagli** | Stessa immagine sorgente + stesso rettangolo (tolleranza ±2% del lato) = stesso ritaglio; altrimenti si tengono entrambi | No |
| **Tag (`aggiunti.json`)** | Unione degli insiemi, campo per campo, livello per livello. Una voce presente in `rimossi` con data più recente dell'aggiunta resta rimossa | No |
| **Campi nuovi** | Si aggiungono al vocabolario, segnalati come "nuovi" | No |
| **Tassonomie** | Per ogni immagine e quadrante: ricette identiche → una sola; ricette diverse → si tengono entrambe come **alternative**, la principale resta quella della versione di destinazione (D11, decisa). L'utente può poi scegliere | Solo di preferenza |
| **Nativi rilevati** (`origine: file/exif/calcolato`) | Si ricalcolano dall'originale: non possono divergere | No |
| **Nativi da catalogo** (`origine: catalogo`) | Vince l'`estratto_il` più recente (come fa già il downloader) | No |
| **Nativi inseriti a mano** (`origine: utente`) | Se uguali, nulla; se diversi, **conflitto** | **Sì** |
| **Tipo ObjA/ObjF** | Se diverso, **conflitto** | **Sì** |
| **Titolo** | Se diverso, conflitto; il titolo scartato si conserva in `descrizione.titoli_alternativi` | **Sì** |

#### Schermata dei conflitti

Per ogni conflitto la webapp mostra i due valori affiancati, chi li ha inseriti e quando, e l'utente sceglie (o scrive un terzo valore). In un'unione in lotto (`npm run unisci`), i conflitti non bloccano: vince la versione più recente, e un `conflitti.md` elenca tutte le scelte automatiche da rivedere.

### 6.4 Il registro delle modifiche

`registro.jsonl`: una riga JSON per modifica, solo in aggiunta.

```jsonl
{"il":"2027-01-15T10:12:00Z","da":"Rocco","azione":"registra","rev":1}
{"il":"2027-01-15T10:40:00Z","da":"Rocco","azione":"tassonomia","immagine":"img01","quadrante":"mezzitoni","rev":2}
{"il":"2027-01-15T11:02:00Z","da":"Rocco","azione":"tag-rimuovi","dove":"oggetto","campo":"soggetto","voce":"gatto","rev":3}
{"il":"2027-01-16T09:15:00Z","da":"Giulia","azione":"unisci","con_uid":"01JF3K…","con_rev":5,"conflitti":1,"rev":4}
```

Serve a capire chi ha fatto cosa, a ricostruire la storia di un oggetto unito, e a decidere i casi limite (una voce rimossa da una persona e aggiunta da un'altra). Non va nel sito.

### 6.5 Unione degli archivi a fine laboratorio

```
npm run unisci -- percorso/archivio-anna percorso/archivio-marco … --dest archivio-collettivo/
```

1. Legge tutte le cartelle `registrati/` (ignora i candidati, oppure li elenca a parte).
2. Applica §2 e §3 oggetto per oggetto.
3. Unisce i `campi.json` in un vocabolario unico.
4. Scrive `archivio-collettivo/` (stessa struttura di un archivio personale, quindi apribile dalla webapp) e `conflitti.md`.
5. Da lì: `npm run sito` (vedi cap. 7).

## 7. Visualizzazioni, PDF A3 e sito statico

### 7.1 Visualizzazioni web dell'archivio

Una **vista** è la combinazione di: filtro + ordinamento + raggruppamento + quadrante di tassonomia + layout. Si descrive in JSON, così si può salvare, condividere e riusare identica nel sito.

```jsonc
{
  "formato": "cm-vista/1",
  "titolo": "Cani, in silhouette",
  "filtro": {
    "tutti": [
      { "campo": "tipo", "uguale": "ObjA" },
      { "qualsiasi": [
          { "campo": "aggiunti.soggetto", "contiene": "cane" },
          { "campo": "nativi.soggetti_fonte", "contiene": "cane" }
      ] }
    ]
  },
  "ordina": [ { "campo": "nativi.datazione.da", "verso": "crescente" } ],
  "raggruppa": "nativi.fonte.nome",
  "quadrante": "silhouette-piena",       // cambia la "pelle" di tutta la vista
  "livello": "immagini",                 // oggetti (una copertina per oggetto) | immagini (tutte, ritagli compresi)
  "layout": { "tipo": "griglia", "colonne": 6 }
}
```

Punti chiave:

- **Filtri su nativi, aggiunti o entrambi**, con la distinzione visibile all'utente ("secondo il catalogo" / "secondo noi").
- **Livello oggetti o immagini:** il brief prevede tag sulle singole immagini (es. il ventaglio solo su img3), quindi una vista deve poter mostrare le singole immagini e i ritagli che hanno un certo tag, non solo gli oggetti.
- **Il quadrante è un parametro della vista:** la stessa selezione si può guardare come silhouette, contorni, mezzitoni o tratto.

Layout proposti per partire: `griglia` (uniforme), `tavola` (le immagini mantengono le proporzioni relative, utile per confronti di forme), `sequenza` (ordinata per data, con l'asse del tempo). Altri si aggiungono dopo.

### 7.2 Export PDF A3

Per ora serve solo esportare **la vista che si sta guardando** come PDF A3.

> **Richiesta di Rocco: usare [pdf.js](https://github.com/mozilla/pdf.js).** pdf.js però **legge e mostra** i PDF, non li crea. Quindi serve una seconda libreria per generarli.
>
> **DECISO (D14):**
> - **Generazione con `pdf-lib`** (nel browser, nessun server): pagina A3 esatta (841,89 × 1190,55 punti, verticale o orizzontale), le tassonomie inserite come PNG alla loro risoluzione reale, mai ingrandite (D7), posizionate secondo il layout della vista.
> - **Anteprima con pdf.js:** il PDF generato si apre in un visualizzatore pdf.js dentro la webapp, così il partecipante vede esattamente cosa verrà stampato prima di salvarlo.
>
> Scartate: la stampa del browser (meno controllo su margini e risoluzione) e Playwright (troppo pesante da includere nei pacchetti).

La futura parte di **impaginazione** si innesta qui: una "pagina" diventa una vista con layout libero. Lo schema `cm-vista` è pensato per poter crescere in quella direzione senza cambiare formato.

### 7.3 Export del sito

Due usi, stesso comando:

- **Sito personale:** ogni partecipante esporta il proprio archivio (pulsante "Esporta sito" nella webapp).
- **Sito collettivo:** dopo `npm run unisci`, `npm run sito` sull'archivio collettivo, poi pubblicazione su GitHub Pages.

```
sito/
├── index.html            # viste in sola lettura (stesso codice di shared/viste/)
├── assets/               # JS e CSS
├── archivio.json         # indice compatto di tutti gli oggetti: nativi filtrati + aggiunti + percorsi web/
├── viste/                # viste predefinite salvate (cm-vista)
└── oggetti/
    └── <cartella pubblicata>/   # vedi cap. 2 §3: solo json + web/
```

Cosa fa `costruisci-sito`:

1. Per ogni oggetto `registrato`: copia `oggetto.json`, `nativi.json` filtrato, `aggiunti.json`, `web/`.
2. **Esclude** originali, master, allegati, dati grezzi della fonte, registro, percorsi locali. Il GPS è incluso solo per le immagini in cui l'utente lo ha attivato (D6).
3. **Controlla i requisiti di pubblicazione** (D3): diritti dichiarati, avviso termini GEM. Gli oggetti che non li soddisfano vengono esclusi ed elencati in un rapporto, non pubblicati in silenzio.
4. Genera `archivio.json` (indice unico, così il sito fa una sola richiesta all'avvio) e lo copia insieme all'app in modalità sola lettura.
5. Tutti i percorsi sono relativi: il sito funziona sia da `https://<utente>.github.io/<repo>/` sia aprendo `index.html` da un server locale.

Nel sito: niente registrazione, niente modifica, niente PDF. Solo viste, filtri, ordinamenti, cambio di quadrante, scheda dell'oggetto (nativi + aggiunti + attribuzione della fonte).

## 8. Adattare il downloader per produrre cartelle candidato

Il downloader (`Correnti-mediterranee-download`) funziona per scaricare, ma i suoi output non sono cartelle oggetto. Questo è quello che manca, in ordine di priorità.

### Stato attuale (verificato sui file)

- `data/artifacts.json`: 65 record ICCD (31 archeologici, 26 storico-artistici, 7 fotografici, 1 demoetnoantropologico). 6 record sono vuoti (niente titolo né immagini: download falliti).
- Immagini ICCD **in una cartella piatta** `files/images/<id>_<n>.jpg` (134 file), PDF in `files/pdfs/` (56): il legame con il record esiste solo dentro `artifacts.json`.
- Immagini multi-fonte già **per oggetto** in `files/<Fonte>/<id>/N.jpg`, ma **includono la miniatura** come file in più (es. NAM Atene: `0.jpg` 1170 px + `1.jpg` 400 px; GEM: `2.jpeg` 240 × 160).
- **I metadati multi-fonte non esistono su disco.** Il file `data/artifacts-unified.json` non è mai stato salvato (verificato con Rocco): esiste solo `artifacts.json`, che contiene i 65 record ICCD. Le immagini di Louvre, British Museum, NAM Atene, GEM e SearchCulture in `files/<Fonte>/<id>/` sono quindi **solo immagini, senza scheda**.
- Il downloader ICCD non estrae le **misure** dell'oggetto, che per un ObjA sono importanti.

### Prima di tutto: recuperare i metadati multi-fonte

Due strade per le fonti non ICCD:

1. **Consigliata:** rilanciare `npm run scrape` prima di generare i candidati, verificando che scriva davvero `data/artifacts-unified.json`. Così i candidati di Louvre, BM, ecc. arrivano con titolo, datazione, materiali e licenza.
2. **Ripiego:** generare candidati con le sole immagini. Dal nome della cartella si ricavano comunque la sigla della provenienza (es. `Louvre_Collections` → `MdL`) e l'id nella fonte (es. `RF_2281`). Il resto lo compila il partecipante, come per un oggetto personale.

Il mapping `CulturalObject` → protocollo unificato nel cap. 3 §7 è scritto sullo schema del downloader (`src/schema.js`) e andrà verificato sul primo `artifacts-unified.json` reale.

### Nuovo script: `npm run candidati`

`scripts/esporta-candidati.js`, legge `data/artifacts.json` e `data/artifacts-unified.json` e produce una cartella candidato per record:

```
candidati/
├── iccd_0900342189_incontro-per-le-scale/
│   ├── candidato.json          # nativi già nel protocollo unificato (cap. 3), tipo_proposto
│   ├── ICCD10024949_0.jpg …    # copiate da files/images/
│   ├── allegati/scheda-iccd.pdf
│   └── fonte/raw.json          # il record originale così com'era
└── louvre_RF_2281_…/
    ├── candidato.json
    ├── 0.jpg … 7.jpg           # SENZA la miniatura (local_thumbnail_path)
    └── fonte/raw.json
```

Regole:

1. **Saltare** i record senza immagini scaricate (li elenca in `candidati/scartati.md` con il motivo).
2. **Escludere le miniature** (`local_thumbnail_path`) e le immagini con `status` diverso da `downloaded`.
3. **Applicare il mapping** di 03 §7, comprese le pulizie (date, autori, soggetti, titoli "positivo").
4. **Proporre il tipo:** `PhotographicHeritage` → ObjF, tutto il resto ObjA.
5. Nome cartella: `<fonte>_<id>_<slug-titolo>`, così si capisce cos'è senza aprirla.
6. Se lo stesso oggetto è già stato esportato, sovrascrive solo se `estratto_il` è più recente (stessa logica dello storage attuale).

Opzione utile per il laboratorio: `--lotti N` per dividere i candidati in N sottocartelle bilanciate, una per partecipante.

### Miglioramenti consigliati, non bloccanti

- **Misure ICCD:** aggiungere in `fetch-artifacts.js` l'estrazione delle misure dal modulo *denotative description* di ArCo (proprietà del tipo `a-dd:hasMeasurementCollection` → misure con tipo, valore, unità; nome esatto della proprietà da verificare sul record RDF).
- **Immagini alla risoluzione massima:** molte immagini ICCD sono la versione `liv1` (≈ 770–1280 px). Se il servizio espone un livello più alto, vale la pena prenderlo, perché la qualità di partenza limita la stampa A3 (vedi cap. 5).
- **Correggere `rights`:** oggi mescola licenza dei metadati e condizione giuridica ("proprietà Stato").

## 9. Registro delle decisioni

Tutte le decisioni prese con Rocco il 7 dicembre 2026. Sono tutte chiuse (✅) e sono già incorporate nei capitoli.

| # | Decisione | Esito | Note | Dove |
|---|---|---|---|---|
| ✅ D1 | Stack e installazione | **DECISO: Node + server locale**, con installazione da doppio clic (`installa.command` / `installa.bat`) | Installa anche Node in locale se manca | cap. 1, 10 |
| ✅ D2 | Criterio ObjA/ObjF | **DECISO: (b)**. ObjA: le immagini documentano una cosa. ObjF: l'immagine è essa stessa l'artefatto | Decide anche dove va la data EXIF | cap. 3 §3 |
| ✅ D3 | Campi obbligatori | **DECISO: (a)** 4 per registrare + diritti obbligatori solo per pubblicare, con vincoli guidati nell'interfaccia | Vincoli dettagliati nel cap. 3 §4.1 | cap. 3 §4 |
| ✅ D4 | Soglia di downsampling | **DECISO: (b)** lato lungo 4961 px (A3 a 300 dpi). Si parte sempre dall'immagine ricevuta: mai più qualità, solo un downsampling sensato se è troppo grande | Misura la qualità, non la compressione | cap. 5 §2 |
| ✅ D5 | Record ICCD "archivio" (es. Archivio Milillo) | **DECISO:** è un ObjF come gli altri, perché ObjF indica solo che l'oggetto è una fotografia. La tipologia ICCD si conserva in `descrizione.tipologia` | Nessuna esclusione | cap. 3 §3 |
| ✅ D6 | GPS delle foto personali | **DECISO:** di default né salvato né pubblicato. Interruttore per immagine; se acceso, precisione "zona" (~1 km) o "esatta" | Vincoli nel cap. 3 §5.1 | cap. 3 §5.1 |
| ✅ D7 | Ingrandimento delle immagini piccole | **DECISO: no.** Le immagini non si ingrandiscono mai; per isolare un dettaglio si taglia (ritaglio) | Nessun ingrandimento | cap. 5 §2 |
| ✅ D8 | Rimozione sfondo | **DECISO:** solo riempimento dai bordi (con pennello di correzione), niente ML per ora | | cap. 5 §3 |
| ✅ D9 | Accesso all'originale dopo la registrazione | **DECISO:** solo nell'interfaccia di ritaglio | | cap. 4, 5 §5 |
| ✅ D10 | Quadrante mezzitoni | **DECISO:** una variante principale + alternative su richiesta | | cap. 5 §4 |
| ✅ D11 | Unione tassonomie in conflitto | **DECISO:** vince la destinazione, l'altra resta come alternativa | | cap. 6 §3 |
| ✅ D12 | Somiglianza percettiva per doppioni | **DECISO: no.** Nessun avviso; l'utente rimuove a mano le immagini che ritiene troppo simili | | cap. 6 §1 |
| ✅ D13 | Vocabolario dei campi | **DECISO:** set iniziale + campi liberi (segnalati come nuovi all'unione) | | cap. 4 |
| ✅ D14 | PDF A3 | **DECISO:** generazione con pdf-lib nel browser, anteprima con pdf.js | | cap. 7 §2 |
| ✅ D15 | Codice leggibile dell'oggetto | **DECISO:** `<archivista>-<A\|F>-<provenienza>-<NNN>`, es. `RO-A-ICCD-007`. L'uid resta la chiave per la macchina | Sigle NAM, GEM, SC confermate | cap. 2 |
| ✅ D16 | Pacchetto locale | **DECISO:** pacchetti pronti all'uso (Mac Apple Silicon, Mac Intel, Windows) scaricabili dalle Releases di GitHub, costruiti da GitHub Actions; si usano poi solo in locale | | 10 |

## 10. Installazione per i partecipanti (doppio clic)

**Decisione D1: Node.js**, con un comando che i partecipanti possono lanciare con un doppio clic per installare tutto.

### Cosa trova il partecipante nella repo

```
correnti-archivio/
├── installa.command   ← Mac: doppio clic, una volta sola
├── installa.bat       ← Windows: doppio clic, una volta sola
├── avvia.command      ← Mac: doppio clic ogni volta che si vuole usare l'archivio
├── avvia.bat          ← Windows: idem
└── …
```

Le bozze dei quattro script sono in Appendice B, e vanno copiati nella radice della repo.

### Cosa fa `installa`

1. **Controlla se Node.js è già installato** (versione ≥ 24). Se c'è, usa quello.
2. **Se manca, scarica una copia di Node.js dentro la cartella della repo** (`.node/`), dal sito ufficiale `nodejs.org`, e ne **verifica il checksum** SHA-256. Non serve la password di amministratore, non tocca il sistema e per disinstallare basta cancellare la cartella.
3. Lancia **`npm ci`**, che installa esattamente le versioni scritte nel `package-lock.json`. Così tutti i partecipanti hanno la stessa installazione e `sharp` scarica da solo il binario giusto per Mac Intel, Mac Apple Silicon o Windows.
4. Crea `archivio/in-arrivo/` e `archivio/registrati/`.

`avvia` usa il Node locale se esiste, lancia `npm start` e apre il browser su `http://localhost:5173`. Chiudendo la finestra del terminale si spegne l'archivio.

La versione di Node è fissata nello script (`NODE_MAJOR=24`, la LTS). Va aggiornata in un solo punto se decidete di passare a una versione più recente prima del laboratorio.

### Ostacoli prevedibili e come aggirarli

| Problema | Dove | Soluzione da scrivere nel README per i partecipanti |
|---|---|---|
| "Impossibile aprire perché proviene da uno sviluppatore non identificato" | Mac (file scaricati da internet) | Impostazioni di Sistema → Privacy e sicurezza → "Apri comunque". In alternativa: apri il Terminale, trascina dentro `installa.command` e premi Invio |
| Lo script non parte con un doppio clic, si apre in un editor di testo | Mac, se lo zip ha perso i permessi | Stesso rimedio: trascinarlo nel Terminale (`bash installa.command`) |
| "Windows ha protetto il PC" (SmartScreen) | Windows | "Ulteriori informazioni" → "Esegui comunque" |
| Wi-fi dell'aula lenta o assente | Tutti | Vedi sotto, "pacchetto offline" |
| Windows su processore ARM | Windows | Lo script scarica la versione x64, che funziona in emulazione; da testare se ci sono macchine ARM |

### Pacchetto locale scaricabile da GitHub (D16, decisa)

Oltre agli script, la repo pubblica **pacchetti pronti all'uso** nella pagina *Releases* di GitHub. Il partecipante scarica lo zip del proprio sistema, lo scompatta e fa doppio clic su `avvia`. Da quel momento lavora **completamente in locale**, senza bisogno di rete né di installare altro.

| Pacchetto | Per chi |
|---|---|
| `correnti-archivio-mac-applesilicon.zip` | Mac con processore M1, M2, M3… |
| `correnti-archivio-mac-intel.zip` | Mac con processore Intel |
| `correnti-archivio-windows.zip` | PC Windows |

Ogni zip contiene la repo + `.node/` (Node.js per quel sistema) + `node_modules/` già installati. Pesa indicativamente 100–200 MB. Lo stesso zip si può copiare su chiavetta USB per chi in aula non ha rete.

**Come si producono (automaticamente):** un workflow GitHub Actions (bozza in Appendice B, da mettere in `.github/workflows/`) parte quando pubblicate una nuova versione (un tag `v*`, es. `v1.0.0`). Su tre macchine virtuali di GitHub (macOS Apple Silicon, macOS Intel, Windows) esegue `installa`, comprime il risultato e lo allega alla Release. Ogni pacchetto è quindi costruito sul sistema giusto, con le dipendenze native corrette (in particolare `sharp`).

**Due canali, stessi script:**

- **Pacchetto (consigliato ai partecipanti):** scarica, scompatta, `avvia`. Nessun download in più.
- **Repo (per chi sviluppa):** `git clone` o "Download ZIP", poi `installa` e `avvia`.

**Mac e Gatekeeper.** I file scaricati da internet sono marcati "in quarantena" da macOS. Node.js ufficiale è firmato da Apple, ma alcune librerie native potrebbero essere bloccate. Per questo `avvia.command`, alla prima esecuzione, toglie la quarantena da tutta la cartella del pacchetto (`xattr -dr com.apple.quarantine`). Basta autorizzare `avvia.command` una volta da Impostazioni di Sistema → Privacy e sicurezza → "Apri comunque". Da verificare su un Mac reale.

**Aggiornamenti.** Una nuova versione è un nuovo pacchetto. L'archivio dell'utente sta in `archivio/`: per aggiornare basta copiare quella cartella dentro il nuovo pacchetto. La webapp può offrire un pulsante "Importa archivio da un'altra cartella" che fa la stessa cosa.

### Da fare prima del laboratorio

- Testare gli script su almeno un Mac Apple Silicon, un Mac Intel e un PC Windows "pulito" (senza Node). Lo script Windows in particolare è una bozza non ancora eseguita.
- Committare gli script `.command` con il permesso di esecuzione (`git update-index --chmod=+x installa.command avvia.command`), così restano eseguibili anche nello zip scaricato da GitHub.
- Aggiungere `.node/` al `.gitignore`.
- Fare una Release di prova (`v0.0.1`) e scaricare i tre pacchetti su computer reali prima del laboratorio.


## 11. Stile visivo e tipografia

Vale per la webapp, per il sito finale e per i PDF A3: stesso sistema, stessi file. L'obiettivo è che Rocco possa controllare **ogni aspetto tipografico e cromatico da un solo posto**, senza cercare valori sparsi nel codice.

### 11.1 Font

| Uso | Font | Fonte | Licenza |
|---|---|---|---|
| **Tutto il testo** (default) | **Inter** (versione variabile, `InterVariable`) | https://rsms.me/inter/ | SIL Open Font License |
| **Dati tecnici**, solo dove è appropriato un mono | **JetBrains Mono** | https://www.jetbrains.com/lp/mono/ | SIL Open Font License |

- I font sono **inclusi nella repo** (`shared/stile/font/`, formato `woff2`), mai caricati da internet: la webapp deve funzionare offline (cap. A4) e il sito non deve dipendere da servizi esterni.
- Inter usa le dimensioni ottiche automatiche (`font-optical-sizing: auto`), così i titoli grandi prendono il disegno "Display".
- **Quando si usa il mono:** codici degli oggetti (`RO-A-ICCD-007`), valori dei parametri dei cursori, dimensioni e pesi delle immagini, coordinate, date in formato tecnico, sha256. Mai per testi, etichette o titoli.

### 11.2 Colori

Solo **bianco, nero e grigi, tutti con dominante fredda** (tinta intorno a 210°, saturazione molto bassa). Nessun colore d'accento.

| Token | Valore | Uso |
|---|---|---|
| `--nero` | `#0F1215` | Testo principale, inchiostro di default delle tassonomie |
| `--grigio-90` | `#22272D` | Superfici scure, pulsante principale |
| `--grigio-70` | `#444B54` | Testo secondario, didascalie |
| `--grigio-50` | `#6E7781` | Icone, testo disattivato, bordi attivi |
| `--grigio-30` | `#A9B1BA` | Bordi, separatori |
| `--grigio-15` | `#D3D8DE` | Linee sottili, sfondi dei campi |
| `--grigio-05` | `#EEF1F4` | Superficie dei pannelli |
| `--bianco` | `#FFFFFF` | Sfondo, carta di default delle tassonomie |

Regole:
- Il testo sta sempre almeno su `--grigio-70` su sfondo chiaro, così il contrasto supera 4,5:1. `--grigio-50` solo per elementi non testuali o disattivati.
- Inchiostro e carta di default delle ricette diventano `--nero` e `--bianco` (cap. 5 §4). Restano modificabili per immagine, ma il default segue la palette.
- **Stati dell'interfaccia senza colore.** Errori, avvisi e "non pubblicabile" (cap. 3 §4.1) non usano rosso o arancione: si distinguono con un'icona, un bordo pieno `--nero` e il testo del messaggio.
- Le immagini delle tassonomie sono contenuto: la palette dell'interfaccia non le modifica.

### 11.3 I cinque stili tipografici

> **DECISO:** al massimo **cinque stili** in tutto il progetto. Ogni testo della webapp, del sito e dei PDF usa uno di questi, e nient'altro.

| # | Stile | Classe / token | Font | Peso | Corpo / interlinea (schermo) | Spaziatura | Usi |
|---|---|---|---|---|---|---|---|
| 1 | **Titolo** | `.t-titolo` | Inter | 600 | 32 / 36 px | −0,02 em | Titolo della pagina, titolo di un oggetto nella scheda, titolo del sito |
| 2 | **Sottotitolo** | `.t-sottotitolo` | Inter | 600 | 20 / 26 px | −0,01 em | Titoli di sezione, passi a → d della registrazione, gruppi nelle viste |
| 3 | **Testo** | `.t-testo` | Inter | 400 | 15 / 22 px | 0 | Testo corrente, campi dei moduli, pulsanti, voci di menu |
| 4 | **Didascalia** | `.t-didascalia` | Inter | 400 | 12 / 16 px | +0,01 em | Didascalie delle immagini, etichette dei campi, aiuti, messaggi sotto i campi, metadati nelle griglie |
| 5 | **Dato** | `.t-dato` | JetBrains Mono | 400 | 12 / 16 px | 0 | Codici, valori dei parametri, misure, coordinate (vedi §11.1) |

Il grassetto dentro un testo (es. un'etichetta in evidenza) usa lo stesso stile con peso 600: è una variante dello stile, non uno stile nuovo.

**Sito su telefono:** solo il Titolo si riduce (da 32 a 24 px, con `clamp()`); gli altri stili restano uguali.

**PDF A3:** gli stessi cinque stili, con corpi in punti tipografici definiti negli stessi token (proposta iniziale: Titolo 24 pt, Sottotitolo 14 pt, Testo 10 pt, Didascalia 8 pt, Dato 8 pt).

### 11.4 Dove si controlla (implementazione)

Tutto lo stile vive in **un solo file**: `shared/stile/stile.css`, condiviso da webapp, sito e layout di stampa.

```css
:root {
  /* Font */
  --font-testo: "InterVariable", system-ui, sans-serif;
  --font-dato:  "JetBrains Mono", ui-monospace, monospace;

  /* Colori (§11.2) */
  --nero: #0F1215;  --grigio-90: #22272D;  --grigio-70: #444B54;  --grigio-50: #6E7781;
  --grigio-30: #A9B1BA;  --grigio-15: #D3D8DE;  --grigio-05: #EEF1F4;  --bianco: #FFFFFF;

  /* Stili tipografici (§11.3): corpo, interlinea, peso, spaziatura */
  --titolo-corpo: 32px;       --titolo-interlinea: 36px;       --titolo-peso: 600; --titolo-spaziatura: -0.02em;
  --sottotitolo-corpo: 20px;  --sottotitolo-interlinea: 26px;  --sottotitolo-peso: 600; --sottotitolo-spaziatura: -0.01em;
  --testo-corpo: 15px;        --testo-interlinea: 22px;        --testo-peso: 400; --testo-spaziatura: 0;
  --didascalia-corpo: 12px;   --didascalia-interlinea: 16px;   --didascalia-peso: 400; --didascalia-spaziatura: 0.01em;
  --dato-corpo: 12px;         --dato-interlinea: 16px;         --dato-peso: 400; --dato-spaziatura: 0;
}

.t-titolo      { font: var(--titolo-peso) var(--titolo-corpo)/var(--titolo-interlinea) var(--font-testo); letter-spacing: var(--titolo-spaziatura); }
.t-sottotitolo { font: var(--sottotitolo-peso) var(--sottotitolo-corpo)/var(--sottotitolo-interlinea) var(--font-testo); letter-spacing: var(--sottotitolo-spaziatura); }
.t-testo       { font: var(--testo-peso) var(--testo-corpo)/var(--testo-interlinea) var(--font-testo); letter-spacing: var(--testo-spaziatura); }
.t-didascalia  { font: var(--didascalia-peso) var(--didascalia-corpo)/var(--didascalia-interlinea) var(--font-testo); letter-spacing: var(--didascalia-spaziatura); color: var(--grigio-70); }
.t-dato        { font: var(--dato-peso) var(--dato-corpo)/var(--dato-interlinea) var(--font-dato); letter-spacing: var(--dato-spaziatura); font-variant-numeric: tabular-nums; }
```

Regole per lo sviluppo, perché il controllo resti in quel file:
- **Nessun componente dichiara `font-size`, `font-family`, `font-weight`, `line-height`, `letter-spacing` o colori propri.** Usa una delle cinque classi e i token dei colori.
- Un controllo automatico (`stylelint`) fallisce se trova queste proprietà fuori da `shared/stile/stile.css`.
- Una pagina interna `/stile` della webapp mostra i cinque stili e la palette con testi di esempio, così ogni modifica ai token si verifica a colpo d'occhio.
- Il generatore PDF (pdf-lib) legge corpi e font dagli stessi valori, esportati da `shared/stile/stile.json`, che viene generato da `stile.css` al build.

---

# PARTE C. Sviluppo

## C1. API del server locale

Il server Node espone solo API su `archivio/` e serve i file statici della webapp. Tutte le risposte sono JSON, tutti i percorsi sono relativi ad `archivio/`, e il server rifiuta qualsiasi percorso che esca da lì.

| Metodo e percorso | Cosa fa |
|---|---|
| `GET /api/impostazioni` · `PUT /api/impostazioni` | Nome, sigla dell'archivista, contatore |
| `GET /api/oggetti` | Indice di tutti gli oggetti registrati e in registrazione (dati compatti per le viste) |
| `GET /api/oggetti/:uid` | `oggetto.json` + `nativi.json` + `aggiunti.json` |
| `POST /api/candidati` | Riceve una cartella (multipart) o immagini singole, la mette in `in-arrivo/`, restituisce cosa ha riconosciuto (tabella in cap. 2 §4) |
| `POST /api/oggetti` | Avvia la registrazione di un candidato: assegna uid e codice, copia gli originali, calcola hash ed EXIF, crea i master se servono |
| `PATCH /api/oggetti/:uid/nativi` · `PATCH …/aggiunti` | Aggiorna i metadati (con riga nel registro) |
| `PUT /api/oggetti/:uid/tassonomie/:img` | Salva le quattro immagini, la maschera e `ricette.json` prodotte dal browser |
| `POST /api/oggetti/:uid/ritagli` | Crea un ritaglio dall'originale |
| `GET /api/oggetti/:uid/zip` | Scarica la cartella oggetto (GPS tolto dalle copie degli originali, salvo scelta contraria) |
| `POST /api/unisci` | Confronta una cartella o un archivio esterno con quello locale e restituisce esiti e conflitti (cap. 6); una seconda chiamata applica le scelte |
| `GET /api/campi` · `PUT /api/campi` | Vocabolario dei campi dei tag |
| `POST /api/esporta-sito` | Genera `sito/` e restituisce il rapporto degli oggetti esclusi |
| `GET /file/*` | Serve immagini da `archivio/` (originali solo per l'interfaccia di ritaglio) |

Gli stessi controlli dello schema `zod` (`shared/schema/`) valgono nel browser e nel server.

## C2. Piano di sviluppo per tappe

Ogni tappa produce qualcosa di usabile. Le prime tre bastano per un primo test in aula.

| Tappa | Contenuto | Fatta quando… |
|---|---|---|
| **0. Fondamenta** | Repo, `package.json`, struttura cartelle, server su `127.0.0.1`, Vite, schemi `zod` di tutti i formati, script `installa`/`avvia`, `shared/stile/` con font locali, palette, cinque stili e pagina `/stile` | `avvia` apre una pagina vuota offline su Mac e Windows; gli esempi dell'appendice passano la validazione |
| **1. Motori di tassonomia** | Estrazione dei 7 motori del brief dal playground in `shared/tassonomie/` (cap. 5 §4: fixed, outline, amean, agauss, sauvola, atk, canny) con morfologia e riscalatura dei parametri, `motori.json` con testi e parametri, worker con `OffscreenCanvas`, ricette, preset, rimozione sfondo a riempimento dai bordi + pennello | Data un'immagine e una ricetta, il risultato è identico pixel per pixel a quello del playground con gli stessi parametri; ogni motore aggiorna l'anteprima a 900 px in tempo reale sul computer più lento del laboratorio |
| **2. Registrazione** | Flusso a → d: caricamento (cartella o file), rilevamento nativi (EXIF, dimensioni, hash, qualità), campi obbligatori con vincoli (cap. 3 §4.1), tassonomie, primi tag, salvataggio a ogni passo, ripresa, codice dell'oggetto | Un partecipante registra un oggetto ICCD e una foto personale in meno di 5 minuti ciascuno, senza aiuto |
| **3. Archivio e viste** | Indice, griglia, filtri su nativi e aggiunti, livello oggetti/immagini, cambio di quadrante, viste salvabili | Filtrare "cane" mostra insieme i soggetti da catalogo e i tag, distinguendoli |
| **4. Tag e ritagli** | Editor dei tag su oggetto e immagine, vocabolario `campi.json` con `campi-iniziali.json`, ritagli dall'originale con nuova tassonomia | Un ritaglio ha tassonomie e tag propri e compare nelle viste a livello immagini |
| **5. PDF A3** | Layout di stampa della vista, generazione con pdf-lib, anteprima con pdf.js | Il PDF è A3 esatto, le immagini non sono mai ingrandite oltre la risoluzione reale |
| **6. Scambio e unione** | Zip di un oggetto, importazione di cartelle registrate, riconoscimento per uid / chiave di fonte / sha256, regole di unione, schermata dei conflitti, `npm run unisci` | Due copie dello stesso oggetto con tag diversi si uniscono senza perdere nulla; i conflitti sui nativi chiedono all'utente |
| **7. Sito** | `costruisci-sito`, modalità sola lettura delle viste, controllo dei requisiti di pubblicazione, sito responsivo multi-browser | Il sito si apre su GitHub Pages da telefono, non contiene originali né GPS non autorizzati |
| **8. Candidati dal downloader** | Script `esporta-candidati` nel downloader (cap. 8), recupero dei metadati multi-fonte | I candidati ICCD si registrano con tutti i campi precompilati |
| **9. Pacchetti** | Workflow GitHub Actions, Release di prova, test sui tre sistemi | Un PC Windows senza Node scarica, scompatta e usa la webapp senza rete |

La tappa 8 è indipendente dalle altre e può procedere in parallelo, nel progetto del downloader.

## C3. Test

- **Motori di tassonomia:** test automatici su immagini campione, confrontando l'output con quello del playground (impronta dei pixel).
- **Schemi e unione:** test automatici con `node --test` (come nel downloader) sulle regole del cap. 6, usando gli esempi dell'appendice e varianti costruite apposta (tag in più, ricette diverse, titolo in conflitto, voce rimossa).
- **Rilevamento nativi:** un set di immagini reali con e senza EXIF, con orientamento ruotato, con GPS, in scala di grigi, PNG e TIFF.
- **Manuale, su dispositivi reali:** prima del laboratorio, su un Mac Apple Silicon, un Mac Intel e un PC Windows senza Node, seguendo il percorso completo: installazione, registrazione, vista, PDF, export del sito.

## C4. Punti ancora da completare (non bloccanti)

- **Campi iniziali dei tag:** per ora `soggetto`, `inquadratura`, `evoca`. Rocco li completerà a mano in `shared/schema/campi-iniziali.json`.
- **Metadati multi-fonte:** non sono mai stati salvati (esiste solo `artifacts.json`, ICCD). Da recuperare rilanciando lo scraper (cap. 8). Il mapping `CulturalObject` del cap. 3 §7 va verificato su quei dati.
- **Misure ICCD:** da aggiungere al downloader (cap. 8).
- **Impaginazione:** la preparazione libera dell'impaginato verrà definita in seguito. Lo schema delle viste (cap. 7) è pensato per estendersi in quella direzione.
- **Test su dispositivi:** da fare non appena c'è un prototipo funzionante.

---

# APPENDICE A. Esempi completi

Gli sha256 abbreviati (`9f2c…`) sono segnaposto; dimensioni e hash dei file sono illustrativi. I record ICCD sono reali.


## `RO-A-ICCD-007_incontro-per-le-scale/`


### `aggiunti.json`

```json
{
  "formato": "cm-aggiunti/1",
  "oggetto": {
    "soggetto": [
      "cane",
      "bambino",
      "scala"
    ],
    "gesto": [
      "incontro"
    ]
  },
  "immagini": {
    "img01": {
      "inquadratura": [
        "figura intera",
        "fronte"
      ]
    },
    "img02": {
      "inquadratura": [
        "profilo"
      ]
    },
    "img01-r01": {
      "inquadratura": [
        "dettaglio"
      ],
      "soggetto": [
        "cane"
      ]
    }
  },
  "rimossi": [
    {
      "dove": "oggetto",
      "campo": "soggetto",
      "voce": "gatto",
      "il": "2027-01-15T11:02:00Z",
      "da": "Rocco"
    }
  ]
}
```


### `nativi.json`

```json
{
  "formato": "cm-nativi/1",
  "tipo": "ObjA",
  "registrazione": {
    "archivista": "Rocco",
    "data": "2027-01-15T10:12:00Z",
    "app": "correnti-archivio@0.1.0",
    "modo": "cartella"
  },
  "fonte": {
    "tipo": "catalogo",
    "sigla": "ICCD",
    "nome": "Catalogo Generale dei Beni Culturali (ICCD)",
    "id": "0900342189",
    "codice_sistema": "ICCD10024949",
    "url": "https://catalogo.beniculturali.it/detail/HistoricOrArtisticProperty/0900342189",
    "uri_lod": "https://w3id.org/arco/resource/HistoricOrArtisticProperty/0900342189",
    "url_pdf": "http://sigecweb.beniculturali.it/sigec/item/print/ICCD10024949",
    "diritti_metadati": "CC-BY 4.0",
    "diritti_immagini": "Beni Culturali Standard (BCS)",
    "attribuzione": "ICCD — Ministero della Cultura",
    "estratto_il": "2026-12-05T20:11:33.120Z",
    "categoria_fonte": "HistoricOrArtisticProperty"
  },
  "descrizione": {
    "titolo": {
      "valore": "Incontro per le scale, bambino con cane (scultura)",
      "origine": "catalogo"
    },
    "titoli_alternativi": [],
    "tipologia": {
      "valore": "scultura",
      "origine": "catalogo"
    },
    "descrizione": {
      "valore": "Figure: bambino. Animali: cane. Elementi architettonici: scala. Oggetti: giocattolo",
      "origine": "catalogo"
    },
    "autori": [
      {
        "nome": "Cecioni Adriano",
        "date": "1836-1886",
        "ruolo": "autore",
        "uri": "https://w3id.org/arco/resource/Agent/77f940c4c749dd13046936ec0f4fecb0"
      }
    ],
    "datazione": {
      "valore": "1884-1886",
      "da": 1884,
      "a": 1886,
      "origine": "catalogo"
    },
    "luogo": {
      "valore": "Firenze (FI)",
      "ruolo": "conservazione",
      "origine": "catalogo"
    },
    "condizione_giuridica": "proprietà Stato",
    "soggetti_fonte": [
      "bambino con cane",
      "Incontro per le scale"
    ],
    "iconclass": [
      "31 D 11 22 1 (+5)",
      "33 A 13",
      "41 A 34 B 11"
    ],
    "notizie_storiche": "Il modello in gesso di \"Incontro per le scale\" fu esposto a Torino nel 1880 … (testo completo dalla scheda)",
    "bibliografia": [
      "Somarè E - 1932",
      "Vitali L - 1953",
      "Cecioni A - 1905"
    ]
  },
  "artefatto": {
    "materiali": [
      "marmo"
    ],
    "tecniche": [
      "scultura"
    ],
    "materia_tecnica_testo": "marmo/ scultura",
    "dimensioni": {
      "altezza_cm": null,
      "larghezza_cm": null,
      "profondita_cm": null,
      "diametro_cm": null,
      "testo": null
    },
    "provenienza": null,
    "categoria": "storico-artistico"
  },
  "immagini": [
    {
      "id": "img01",
      "file_originale": "ICCD10024949_0.jpg",
      "sha256": "9f2c…",
      "formato": "jpeg",
      "larghezza": 817,
      "altezza": 1280,
      "megapixel": 1.05,
      "peso_byte": 214332,
      "dpi_dichiarati": 300,
      "canali": 3,
      "data_ripresa": null,
      "fotocamera": null,
      "qualita": "media",
      "stampa_max_cm": 10.8,
      "derivata_da": null
    },
    {
      "id": "img02",
      "file_originale": "ICCD10024949_1.jpg",
      "sha256": "41aa…",
      "formato": "jpeg",
      "larghezza": 853,
      "altezza": 1280,
      "megapixel": 1.09,
      "peso_byte": 198001,
      "dpi_dichiarati": 300,
      "canali": 3,
      "data_ripresa": null,
      "fotocamera": null,
      "qualita": "media",
      "stampa_max_cm": 10.8,
      "derivata_da": null
    },
    {
      "id": "img01-r01",
      "file_originale": null,
      "sha256": null,
      "formato": "png",
      "larghezza": 400,
      "altezza": 520,
      "megapixel": 0.21,
      "qualita": "bassa",
      "stampa_max_cm": 4.4,
      "derivata_da": "img01"
    }
  ]
}
```


### `oggetto.json`

```json
{
  "formato": "cm-oggetto/1",
  "uid": "01JF3K8Q2Z7M4N6P0R5S9T1V3W",
  "uid_fusi": [],
  "codice": "RO-A-ICCD-007",
  "codici_precedenti": [],
  "tipo": "ObjA",
  "titolo": "Incontro per le scale, bambino con cane",
  "stato": "registrato",
  "passo": "d",
  "chiavi_fonte": [
    "iccd:0900342189"
  ],
  "revisione": 4,
  "creato_il": "2027-01-15T10:12:00Z",
  "modificato_il": "2027-01-15T11:40:00Z",
  "modificato_da": "Rocco",
  "app": "correnti-archivio@0.1.0",
  "immagini": [
    {
      "id": "img01",
      "file": "originali/img01.jpg",
      "sha256": "9f2c…",
      "ruolo": "principale"
    },
    {
      "id": "img02",
      "file": "originali/img02.jpg",
      "sha256": "41aa…"
    },
    {
      "id": "img01-r01",
      "derivata_da": "img01",
      "file": "lavoro/img01-r01.png",
      "ritaglio": {
        "x": 210,
        "y": 88,
        "w": 400,
        "h": 520
      }
    }
  ],
  "copertina": {
    "immagine": "img01",
    "quadrante": "silhouette-piena"
  }
}
```


## `RO-F-CP-012_giornata-al-mare/`


### `aggiunti.json`

```json
{
  "formato": "cm-aggiunti/1",
  "oggetto": {
    "soggetto": [
      "donna",
      "mare",
      "ventaglio"
    ]
  },
  "immagini": {
    "img01": {
      "inquadratura": [
        "figura intera"
      ]
    }
  },
  "rimossi": []
}
```


### `nativi.json`

```json
{
  "formato": "cm-nativi/1",
  "tipo": "ObjF",
  "registrazione": {
    "archivista": "Rocco",
    "data": "2027-01-15T15:00:00Z",
    "app": "correnti-archivio@0.1.0",
    "modo": "manuale"
  },
  "fonte": {
    "tipo": "personale",
    "sigla": "CP",
    "nome": "Archivio di famiglia (esempio)",
    "diritti_immagini": "Proprietà del partecipante, uso consentito per il laboratorio e il sito"
  },
  "descrizione": {
    "titolo": {
      "valore": "Giornata al mare",
      "origine": "utente"
    },
    "datazione": {
      "valore": "2019-08-14",
      "da": 2019,
      "a": 2019,
      "origine": "exif"
    },
    "luogo": {
      "valore": "Polignano a Mare",
      "ruolo": "ripresa",
      "origine": "utente"
    }
  },
  "foto": {
    "fotografo": "Rocco",
    "supporto": "digitale",
    "tecnica": "digitale",
    "nativa_digitale": true,
    "luogo_ripresa": "Polignano a Mare"
  },
  "immagini": [
    {
      "id": "img01",
      "file_originale": "IMG_4821.JPG",
      "sha256": "c07e…",
      "formato": "jpeg",
      "larghezza": 4032,
      "altezza": 3024,
      "megapixel": 12.19,
      "peso_byte": 3120554,
      "dpi_dichiarati": 72,
      "canali": 3,
      "data_ripresa": "2019-08-14T17:32:05",
      "fotocamera": "Apple iPhone 11",
      "gps": null,
      "qualita": "alta",
      "stampa_max_cm": 34.1,
      "derivata_da": null
    }
  ]
}
```


### `oggetto.json`

```json
{
  "formato": "cm-oggetto/1",
  "uid": "01JF4A2B9C3D4E5F6G7H8J9K0M",
  "uid_fusi": [],
  "codice": "RO-F-CP-012",
  "codici_precedenti": [],
  "tipo": "ObjF",
  "titolo": "Giornata al mare",
  "stato": "registrato",
  "passo": "d",
  "chiavi_fonte": [],
  "revisione": 2,
  "creato_il": "2027-01-15T15:00:00Z",
  "modificato_il": "2027-01-15T15:20:00Z",
  "modificato_da": "Rocco",
  "app": "correnti-archivio@0.1.0",
  "immagini": [
    {
      "id": "img01",
      "file": "originali/img01.jpg",
      "sha256": "c07e…",
      "ruolo": "principale"
    }
  ],
  "copertina": {
    "immagine": "img01",
    "quadrante": "mezzitoni"
  }
}
```


### `tassonomie_img01_ricette.json`

```json
{
  "formato": "cm-ricette/1",
  "immagine": "img01",
  "sorgente_sha256": "c07e…",
  "master": {
    "lato_lungo": 4032,
    "ridotto": false
  },
  "sfondo": {
    "attivo": false
  },
  "globali": {
    "canale": "l",
    "pre_sfocatura": 0.7,
    "inchiostro": "#0F1215",
    "carta": "#FFFFFF"
  },
  "quadranti": {
    "silhouette-piena": {
      "motore": "fixed",
      "parametri": {
        "t": 128
      },
      "inverti": false,
      "file": "silhouette-piena.png"
    },
    "silhouette-contorno": {
      "motore": "outline",
      "parametri": {
        "t": -1,
        "d": 2
      },
      "inverti": false,
      "file": "silhouette-contorno.png"
    },
    "mezzitoni": {
      "motore": "atk",
      "parametri": {
        "br": 0,
        "ct": 1.1
      },
      "inverti": false,
      "file": "mezzitoni.png",
      "alternative": [
        {
          "motore": "agauss",
          "parametri": {
            "w": 25,
            "c": 8
          }
        }
      ]
    },
    "tratto": {
      "motore": "canny",
      "parametri": {
        "b": 1.4,
        "lo": 15,
        "hi": 40,
        "d": 1
      },
      "inverti": false,
      "file": "tratto.png"
    }
  },
  "versione_motori": "tassonomie@1",
  "creato_da": "Rocco",
  "creato_il": "2027-01-15T15:10:00Z"
}
```


## `candidato_iccd_120073710_ritratto-bambino-con-cane/`


### `candidato.json`

```json
{
  "formato": "cm-candidato/1",
  "tipo_proposto": "ObjF",
  "nativi": {
    "fonte": {
      "tipo": "catalogo",
      "sigla": "ICCD",
      "nome": "Catalogo Generale dei Beni Culturali (ICCD), Alto Adige",
      "id": "120073710",
      "url": "https://catalogo.beniculturali.it/detail/AltoAdige/PhotographicHeritage/120073710",
      "diritti_metadati": "CC BY 4.0",
      "attribuzione": "ICCD — Ministero della Cultura",
      "estratto_il": "2026-12-05T20:13:54.380Z",
      "categoria_fonte": "PhotographicHeritage"
    },
    "descrizione": {
      "titolo": {
        "valore": "Ritratto di un bambino con cappello, bastone e cane",
        "origine": "catalogo"
      },
      "descrizione": {
        "valore": "Ripresa in studio. Ritratto di un bambino in piedi con cappello e capelli lunghi. Tiene un bastone. Vicino a lui un cane.",
        "origine": "catalogo"
      },
      "datazione": {
        "valore": "1896-1905",
        "da": 1896,
        "a": 1905,
        "origine": "catalogo"
      },
      "soggetti_fonte": [
        "ritratto",
        "bambino",
        "bambina",
        "cappello",
        "cane",
        "bastone",
        "costume"
      ]
    },
    "foto": {
      "fotografo": "Fotostudio Waldmüller",
      "supporto": "lastra di vetro",
      "tecnica": "fotografato (lastra di vetro)",
      "nativa_digitale": false
    }
  },
  "immagini": [
    {
      "file": "120073710_0.jpg",
      "ruolo": "principale"
    }
  ]
}
```


# APPENDICE B. Script di installazione (bozze da testare)


## `installa.command`

```bash
#!/bin/bash
# Correnti Mediterranee: installazione con doppio clic (macOS)
# Installa Node.js in una cartella locale (.node/) se manca, poi tutte le dipendenze.
# Non serve la password di amministratore e non modifica il sistema.
set -e
cd "$(dirname "$0")"
NODE_MAJOR=24          # versione LTS fissata per tutto il laboratorio

echo "== Correnti Mediterranee: installazione =="

usa_node_di_sistema() {
  command -v node >/dev/null 2>&1 || return 1
  local v; v=$(node -p 'process.versions.node.split(".")[0]')
  [ "$v" -ge "$NODE_MAJOR" ]
}

if usa_node_di_sistema; then
  echo "Node.js già presente: $(node -v)"
else
  if [ ! -x .node/bin/node ]; then
    ARCH=$(uname -m); [ "$ARCH" = "x86_64" ] && ARCH=x64
    BASE="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x"
    echo "Scarico Node.js ${NODE_MAJOR} per macOS ($ARCH)…"
    SUMS=$(curl -fsSL "$BASE/SHASUMS256.txt")
    FILE=$(echo "$SUMS" | awk '{print $2}' | grep "darwin-${ARCH}.tar.gz$")
    curl -fL --progress-bar "$BASE/$FILE" -o "/tmp/$FILE"
    echo "$SUMS" | grep " $FILE\$" | (cd /tmp && shasum -a 256 -c -) || { echo "Download corrotto, riprova."; exit 1; }
    rm -rf .node && mkdir .node
    tar xzf "/tmp/$FILE" -C .node --strip-components 1
    rm "/tmp/$FILE"
  fi
  export PATH="$PWD/.node/bin:$PATH"
  echo "Node.js locale: $(node -v)"
fi

echo "Installo le dipendenze (può richiedere qualche minuto)…"
npm ci --no-audit --no-fund
mkdir -p archivio/in-arrivo archivio/registrati

echo
echo "Fatto. Per aprire l'archivio fai doppio clic su avvia.command"
read -n 1 -s -r -p "Premi un tasto per chiudere."
```


## `avvia.command`

```bash
#!/bin/bash
# Correnti Mediterranee: avvio con doppio clic (macOS)
cd "$(dirname "$0")"
# Pacchetto scaricato da internet: toglie la quarantena macOS dalla cartella (una volta sola)
if [ ! -f .sbloccato ]; then xattr -dr com.apple.quarantine . 2>/dev/null; touch .sbloccato; fi
[ -x .node/bin/node ] && export PATH="$PWD/.node/bin:$PATH"
command -v node >/dev/null 2>&1 && [ -d node_modules ] || { echo "Prima fai doppio clic su installa.command"; read -n 1 -s -r; exit 1; }
echo "Archivio in avvio su http://localhost:5173 (chiudi questa finestra per fermarlo)"
( sleep 3; open "http://localhost:5173" ) &
npm start
```


## `installa.bat`

```bat
@echo off
rem Correnti Mediterranee: installazione con doppio clic (Windows)
rem Installa Node.js in una cartella locale (.node\) se manca, poi tutte le dipendenze.
cd /d "%~dp0"
set NODE_MAJOR=24
echo == Correnti Mediterranee: installazione ==

set USA_SISTEMA=0
where node >nul 2>nul && for /f %%v in ('node -p "process.versions.node.split('.')[0]"') do if %%v GEQ %NODE_MAJOR% set USA_SISTEMA=1

if "%USA_SISTEMA%"=="1" (
  echo Node.js gia' presente.
) else (
  if not exist ".node\node.exe" (
    echo Scarico Node.js %NODE_MAJOR% per Windows...
    powershell -NoProfile -ExecutionPolicy Bypass -Command ^
      "$ErrorActionPreference='Stop';" ^
      "$base='https://nodejs.org/dist/latest-v%NODE_MAJOR%.x';" ^
      "$sums=(Invoke-WebRequest -UseBasicParsing \"$base/SHASUMS256.txt\").Content -split \"`n\";" ^
      "$line=$sums | Where-Object { $_ -match 'win-x64\.zip$' } | Select-Object -First 1;" ^
      "$hash,$file=($line -split '\s+');" ^
      "$zip=Join-Path $env:TEMP $file;" ^
      "Invoke-WebRequest -UseBasicParsing \"$base/$file\" -OutFile $zip;" ^
      "if((Get-FileHash $zip -Algorithm SHA256).Hash -ne $hash.ToUpper()){throw 'Download corrotto, riprova.'};" ^
      "Expand-Archive $zip -DestinationPath $env:TEMP\cm-node -Force;" ^
      "if(Test-Path .node){Remove-Item .node -Recurse -Force};" ^
      "Move-Item (Get-ChildItem $env:TEMP\cm-node -Directory | Select-Object -First 1).FullName .node;" ^
      "Remove-Item $zip, $env:TEMP\cm-node -Recurse -Force"
    if errorlevel 1 ( echo Installazione di Node.js non riuscita. & pause & exit /b 1 )
  )
  set "PATH=%~dp0.node;%PATH%"
)

echo Installo le dipendenze (puo' richiedere qualche minuto)...
call npm ci --no-audit --no-fund
if errorlevel 1 ( echo Installazione delle dipendenze non riuscita. & pause & exit /b 1 )
if not exist archivio\in-arrivo mkdir archivio\in-arrivo
if not exist archivio\registrati mkdir archivio\registrati
echo.
echo Fatto. Per aprire l'archivio fai doppio clic su avvia.bat
pause
```


## `avvia.bat`

```bat
@echo off
rem Correnti Mediterranee: avvio con doppio clic (Windows)
cd /d "%~dp0"
if exist ".node\node.exe" set "PATH=%~dp0.node;%PATH%"
if not exist node_modules ( echo Prima fai doppio clic su installa.bat & pause & exit /b 1 )
echo Archivio in avvio su http://localhost:5173 (chiudi questa finestra per fermarlo)
start "" cmd /c "timeout /t 3 >nul & start http://localhost:5173"
call npm start
```


## `pacchetti.yml` (da mettere in `.github/workflows/`)

```yaml
# Bozza: .github/workflows/pacchetti.yml
# Quando si pubblica un tag v* (es. v1.0.0) costruisce tre pacchetti pronti all'uso
# e li allega alla Release di GitHub.
name: Pacchetti locali

on:
  push:
    tags: ['v*']

permissions:
  contents: write

jobs:
  pacchetto:
    strategy:
      matrix:
        include:
          - os: macos-14          # Apple Silicon
            nome: mac-applesilicon
          - os: macos-13          # Intel
            nome: mac-intel
          - os: windows-latest
            nome: windows
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4

      - name: Installa (Mac)
        if: runner.os == 'macOS'
        run: |
          # usa il Node locale in .node/, come farebbe un partecipante senza Node
          PATH="/usr/bin:/bin:/usr/sbin:/sbin" bash installa.command < /dev/null

      - name: Installa (Windows)
        if: runner.os == 'Windows'
        shell: cmd
        run: |
          set "PATH=C:\Windows\system32;C:\Windows;C:\Windows\System32\WindowsPowerShell\v1.0"
          echo. | call installa.bat

      - name: Togli i file di sviluppo
        shell: bash
        run: rm -rf .git .github

      - name: Comprimi (Mac)
        if: runner.os == 'macOS'
        run: |
          cd ..
          ditto -c -k --keepParent "$GITHUB_WORKSPACE" "correnti-archivio-${{ matrix.nome }}.zip"
          mv "correnti-archivio-${{ matrix.nome }}.zip" "$GITHUB_WORKSPACE/"

      - name: Comprimi (Windows)
        if: runner.os == 'Windows'
        shell: pwsh
        run: Compress-Archive -Path * -DestinationPath "correnti-archivio-${{ matrix.nome }}.zip"

      - name: Allega alla Release
        uses: softprops/action-gh-release@v2
        with:
          files: correnti-archivio-${{ matrix.nome }}.zip
```
