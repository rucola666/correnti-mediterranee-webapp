# Styleguide Correnti Mediterranee

Linguaggio visivo preso dalla bozza grafica `Correnti-Mediterranee_draft00.html`: registro d'archivio, carta grigia,
tutto disegnato a filo con un solo inchiostro scuro. La bozza definisce **solo l'aspetto**: logica, nomi delle sezioni
e filtri restano quelli della webapp.

Tutti i valori vivono in **`shared/stile/stile.css`** (token CSS + classi). Nessun altro file dichiara font, corpi,
interlinee, pesi o colori: `npm test` lo controlla. Per vedere l'effetto di una modifica apri **`/stile/`**.

## Tipografia

Pesi: Inter è variabile, si usano pesi intermedi. Sulla carta grigia il 400 risulta sottile, quindi il testo sta a 440;
i corpi piccoli salgono (didascalia 460, etichetta 650), i titoli grandi restano leggeri (titolo 520, display 500).

**Spaziatura delle lettere: sempre 0.** Si usa quella disegnata nel font, in nessuno stile si allarga o si stringe.

Una sola famiglia: **Inter** (variabile, inclusa nella repo). Su tutto il testo: cifre tabellari (`tnum`) e set
alternativo `ss01`, come nella bozza. Niente più JetBrains Mono nella webapp (resta solo nel PDF).

**Sei stili** (la bozza ne usava una dozzina di corpi diversi; consolidati così):

| # | Classe | Corpo / interlinea | Peso | Spaziatura | Uso | Corpi della bozza confluiti |
|---|---|---|---|---|---|---|
| 1 | `.t-display` | clamp(34–76 px) / 0.92 | 500 | 0 | Solo il marchio nella testata | h1 testata |
| 2 | `.t-titolo` | 30 px / 1.05 | 520 | 0 | Titolo di pagina e di scheda | 30 (scheda), 28–52 (tavola) |
| 3 | `.t-sottotitolo` | 20 px / 1.2 | 560 | 0 | Sezioni, gruppi, testo d'apertura | 18 (grappolo), 22 (info), 26 (contatori) |
| 4 | `.t-testo` | 15 px / 1.4 | 440 | 0 | Testo corrente, campi, pulsanti (14 px, peso 580) | 15, 14 |
| 5 | `.t-etichetta` | 13 px / 1.3, MAIUSCOLO | 650 | 0 | Etichette dei campi, `dt`, voci dell'indice | 11, 10 |
| 6 | `.t-didascalia` | 13 px / 1.3 | 460 | 0 | Didascalie, aiuti, conteggi, colore grigio | 13, 12, 9 |

Varianti, **non** stili nuovi: `.t-evidenza` (peso 580 dentro qualsiasi stile) e `.t-dato` (= didascalia con cifre
tabellari, per codici, dimensioni, numeri d'inventario).

Sono **6, cioè uno oltre il limite di 5** del documento di sviluppo. I due in più rispetto ai cinque di prima sono
**Display** (il marchio grande della testata) ed **Etichetta** (il maiuscoletto spaziato dei campi): sono i due tratti
più riconoscibili della bozza. Per tornare a 5 si può togliere Display e usare Titolo per il marchio, perdendo la testata
a tutta altezza.

## Colore

**Quattro colori**, nient'altro: carta (grigio chiaro), grigio scuro, nero, arancio.

| Token | Valore | Uso |
|---|---|---|
| `--carta` | `#DCDCDC` | Fondo di tutte le pagine; testo sopra l'arancio pieno |
| `--grigio-scuro` | `#5C5C5C` | L'unico grigio: etichette, didascalie, testi secondari e disattivati |
| `--nero` | `#151515` | Inchiostro: testo, filetti, pulsanti pieni |
| `--bianco` | `#FFFFFF` | Solo scacchiera della trasparenza e riquadro di ritaglio (funzionale) |
| `--grigio-90 … --grigio-05`, `--carta-chiara` | alias | Restano solo come nomi: puntano a nero, grigio scuro o carta |
| `--stato` | `#FF5A00` | **Solo stati**: scheda attiva, pulsante premuto, voce dell'indice attiva, casella spuntata, maniglie e soglia nei canvas |

Regola: l'arancio non porta contenuto. Se un elemento è arancio, vuol dire che è **scelto/attivo** (pieno),
**sotto il puntatore** (filetto o testo arancio) oppure che segna il **percorso** (passi numerati della home, avanzamento, conteggi,
filetto della scheda compilativa). Su un fondo arancio pieno il testo è sempre nel grigio della carta, mai nero. L'arancio non si usa mai in trasparenza. Le scelte che mostrano un'immagine, da selezionate, restano sul fondo carta con filetto e testo arancio. Avvisi ed errori restano senza colore: icona ⚠ + bordo pieno + testo.
Le immagini delle tassonomie in archivio sono in `mix-blend-mode: multiply`, così il bianco della carta diventa il grigio
della pagina.

## Forme

- Filetto `--linea` 1.5 px nero (`--bordo`); separatori sottili `--bordo-sottile` 1 px grigio.
- Raggi: `--raggio` 6 px (campi, pulsanti, schede del menu), `--raggio-grande` 16 px (riquadri, pannelli, finestre).
- Pillole (`button.pillola`, `.chip`, marche): raggio pieno, filetto 1 px.
- Pulsanti: trasparenti con filetto; `primario` pieno nero; `aria-pressed="true"` pieno arancio.
- Gruppi a segmenti (`.segmenti`): pulsanti accostati, raggio solo alle estremità.

## Componenti di impaginazione

- **Testata** (`app/comune.js` → `testata()`, layout in `app/base.css`): riquadro del marchio con il sottotitolo,
  riquadro informazioni (archivista), menu a schede numerate `01 Registra · 02 Archivio · 03 Esporta ·
  04 Laboratorio tassonomie · 05 Stile · 06 Info`. Ritaglia e PDF A3 accendono la scheda Archivio. Il sito statico
  mostra solo il riquadro del marchio.
- **Archivio** (`app/archivio/archivio.css`): filtri in barre orizzontali (cerca + filtri; come guardarli; indice
  delle voci a pillole; filtri attivi; viste salvate), poi la griglia a celle con filetti. La logica dei filtri è
  invariata.

## Tavola (03 Visualizzazione)

- Pagine A4 (fronte e retro alternati, si aggiungono una alla volta), forate per il faldone (ISO 838, due fori a 80 mm). Margine di 27 mm dalla parte dei fori,
  12 mm dalle altre: sul retro il margine largo e i fori passano a destra, così stampando fronte-retro coincidono.
- Griglia di 6 colonne con 4 mm fra le colonne. Le colonne si vedono solo nell'editor (si possono nascondere); i segni di registro agli incroci,
  se accesi, si stampano. Le immagini si dimensionano solo in colonne (1–6) e tengono sempre le proporzioni.
- Solo nero su bianco. Inter per titolo (22 pt), nomi e didascalie (6,5 pt); JetBrains Mono in piccolo (5,5–6,5 pt) solo
  per codici, numeri di rimando [01], tag, conteggi e righe di servizio.
- Didascalie in stile APA 7, in italiano, generate dai dati (`app/visualizzazione/didascalie.js`), non modificabili:
  stanno in fondo a ogni pagina, richiamate dal numero [01] sotto l'immagine.
- Le immagini sono sempre elaborazioni grafiche (le tre tassonomie dell'archivio o una regolazione dal vivo con gli stessi
  motori), mai fotografie.
- Classi in `stile.css`, sezione "Tavola"; impaginazione in `app/visualizzazione/visualizzazione.css`.

## Costellazione (03 Visualizzazione, solo a schermo)

- Vista interattiva dei legami tra i record: tag ricorrenti (in almeno due record, la stessa parola in campi diversi
  conta una volta) come pillole, record come immagini elaborate tinte d'arancio, fili arancio. Stessi criteri di scelta
  della tavola (Cerca + Tag a sinistra). Non si stampa e non si scarica.
- Passando sopra un nodo ciò che non gli è legato passa al grigio scuro; clic per fissarlo e leggerne i dati a destra.
- Si accende o si spegne in `app/visualizzazione/impostazioni.json` (`"costellazione": true / false`).
