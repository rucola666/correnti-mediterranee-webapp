# Styleguide Correnti Mediterranee

Linguaggio visivo preso dalla bozza grafica `Correnti-Mediterranee_draft00.html`: registro d'archivio, carta grigia,
tutto disegnato a filo con un solo inchiostro scuro. La bozza definisce **solo l'aspetto**: logica, nomi delle sezioni
e filtri restano quelli della webapp.

Tutti i valori vivono in **`shared/stile/stile.css`** (token CSS + classi). Nessun altro file dichiara font, corpi,
interlinee, pesi o colori: `npm test` lo controlla. Per vedere l'effetto di una modifica apri **`/stile/`**.

## Tipografia

Una sola famiglia: **Inter** (variabile, inclusa nella repo). Su tutto il testo: cifre tabellari (`tnum`) e set
alternativo `ss01`, come nella bozza. Niente più JetBrains Mono nella webapp (resta solo nel PDF).

**Sei stili** (la bozza ne usava una dozzina di corpi diversi; consolidati così):

| # | Classe | Corpo / interlinea | Peso | Spaziatura | Uso | Corpi della bozza confluiti |
|---|---|---|---|---|---|---|
| 1 | `.t-display` | clamp(34–76 px) / 0.92 | 500 | −0.035em | Solo il marchio nella testata | h1 testata |
| 2 | `.t-titolo` | 30 px / 1.05 | 500 | −0.02em | Titolo di pagina e di scheda | 30 (scheda), 28–52 (tavola) |
| 3 | `.t-sottotitolo` | 20 px / 1.2 | 500 | −0.01em | Sezioni, gruppi, testo d'apertura | 18 (grappolo), 22 (info), 26 (contatori) |
| 4 | `.t-testo` | 15 px / 1.4 | 400 | 0 | Testo corrente, campi, pulsanti (14 px, peso 500) | 15, 14 |
| 5 | `.t-etichetta` | 11 px / 1.3, MAIUSCOLO | 500 | +0.08em | Etichette dei campi, `dt`, voci dell'indice | 11, 10 |
| 6 | `.t-didascalia` | 13 px / 1.3 | 400 | 0 | Didascalie, aiuti, conteggi, colore grigio | 13, 12, 9 |

Varianti, **non** stili nuovi: `.t-evidenza` (peso 500 dentro qualsiasi stile) e `.t-dato` (= didascalia con cifre
tabellari, per codici, dimensioni, numeri d'inventario).

Sono **6, cioè uno oltre il limite di 5** del documento di sviluppo. I due in più rispetto ai cinque di prima sono
**Display** (il marchio grande della testata) ed **Etichetta** (il maiuscoletto spaziato dei campi): sono i due tratti
più riconoscibili della bozza. Per tornare a 5 si può togliere Display e usare Titolo per il marchio, perdendo la testata
a tutta altezza.

## Colore

| Token | Valore | Uso |
|---|---|---|
| `--carta` | `#D2D2D2` | Fondo di tutte le pagine (più chiaro del `#B7B7B7` della bozza) |
| `--carta-chiara` | `#E0E0E0` | Cella o riga sotto il puntatore |
| `--nero` | `#151515` | Inchiostro: testo, filetti, pulsanti pieni |
| `--grigio-90 … --grigio-05` | `#262626 … #C8C8C8` | Secondari, disattivati, filetti sottili, segnaposto |
| `--bianco` | `#FFFFFF` | Solo scacchiera della trasparenza e riquadro di ritaglio |
| `--stato` | `#FF5A00` | **Solo stati**: scheda attiva, pulsante premuto, voce dell'indice attiva, casella spuntata, maniglie e soglia nei canvas |
| `--stato-tenue` | `#FF5A00` al 32% | Sotto il puntatore (hover), zona di rilascio attiva |

Regola: l'arancio non decora e non porta contenuto. Se un elemento è arancio, vuol dire che è **scelto/attivo** (pieno)
o **sotto il puntatore** (tenue). Avvisi ed errori restano senza colore: icona ⚠ + bordo pieno + testo.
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
