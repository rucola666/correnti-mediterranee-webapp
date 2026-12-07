# Tipi di threshold nel playground

Una threshold (soglia) trasforma un'immagine in bianco e nero: ogni pixel diventa "inchiostro" o "carta" a seconda che sia più scuro o più chiaro di un valore T. I metodi si differenziano per **come** scelgono T, e se lo calcolano **per tutta l'immagine** o **punto per punto**.

## Perché questi effetti

Ho scelto gli effetti che rispondono a tre criteri, pensando al workshop:

1. **Veloci nel browser**: girano in JavaScript puro, senza librerie, in pochi millisecondi su un'anteprima di 900 px, quindi lo slider risponde in tempo reale anche su computer modesti.
2. **Utili per le immagini d'archivio**: coprono i due obiettivi del progetto, le **sagome** (silhouette) e i **contorni**, e reggono illuminazione non uniforme, carta ingiallita, macchie.
3. **Pochi parametri, con effetto visibile**: uno o due slider che cambiano davvero il risultato, così i partecipanti capiscono cosa stanno facendo.

Sono rimasti fuori i metodi lenti o complicati da spiegare (segmentazione con machine learning, rimozione dello sfondo, metodi che richiedono librerie pesanti come OpenCV.js).

## 1. Threshold globali: una soglia per tutta l'immagine

Funzionano bene per le **sagome** quando soggetto e sfondo hanno luminosità diverse. Falliscono se la luce non è uniforme (angoli scuri, vignettatura).

| Effetto | Come funziona | Perché è nel playground |
|---|---|---|
| **Fixed threshold** | Scegli T a mano con uno slider. | Il più diretto: si vede il taglio muoversi mentre trascini. |
| **Otsu** | Calcola T da solo, separando l'istogramma in due gruppi (chiari e scuri). | È il pulsante "automatico" ideale; poi si ritocca con "Nudge T". |
| **Triangle** | Calcola T guardando il picco dell'istogramma. | Meglio di Otsu quando un tono domina, per esempio un disegno sottile su tanta carta. |
| **Multi-level (posterize)** | Più soglie, quindi 3–6 toni piatti invece di 2. | Effetto serigrafia: tiene un po' di forma dentro la sagoma. |

## 2. Threshold adattive: una soglia diversa per ogni pixel

Ogni pixel viene confrontato con la media della sua zona (la "finestra"). Così le variazioni lente di luce vengono ignorate e restano i dettagli locali. Il risultato sembra un disegno a penna o un'incisione: è la famiglia più espressiva e quella che risolve le foto d'archivio illuminate male.

Due controlli contano in tutte:

- **Window (finestra)**: piccola = linee sottili e texture; grande = forme piene, vicine a una sagoma.
- **Offset / k**: quanto deve essere più scuro un pixel per diventare inchiostro. Alzandolo sparisce la grana della carta.

| Effetto | Come funziona | Perché è nel playground |
|---|---|---|
| **Adaptive mean** | Confronto con la media della zona. | Linee nitide, leggermente "a blocchi". Il più semplice da spiegare. |
| **Adaptive Gaussian** | Confronto con una media sfumata (gaussiana). | Linee più morbide e naturali: il miglior punto di partenza. |
| **Bradley** | Inchiostro se il pixel è X% più scuro della media. | Si comporta in modo uniforme tra zone chiare e scure. |
| **Niblack** | Usa media e contrasto locale. | Molto dettaglio ma anche molto rumore: aspetto granuloso, inciso. |
| **Sauvola** | Variante di Niblack pensata per documenti. | Lascia pulita la carta e piene le linee: ideale per stampe sbiadite, lettere, mappe. |

## 3. Contorni: soglia sui bordi, non sulla luminosità

Questi metodi misurano quanto velocemente cambia la luminosità e disegnano solo le **linee di contorno**, mai le forme piene.

| Effetto | Come funziona | Perché è nel playground |
|---|---|---|
| **Sobel** | Calcola la forza dei bordi e applica una soglia. | Contorni spessi, da schizzo. Velocissimo. |
| **Canny** | Sobel + assottiglia le linee a 1 pixel + tiene solo i bordi collegati. | Il contorno più pulito, come un ricalco. Il più lento del gruppo, ma ancora interattivo. |
| **DoG (Difference of Gaussians)** | Differenza tra due versioni sfocate. | Linee di spessore variabile, effetto illustrazione. |
| **XDoG** | DoG con contrasto spinto e soglia morbida. | Effetto inchiostro/fumetto: aggiunge masse scure alle linee. |
| **Silhouette outline** | Fa una sagoma (Otsu o T manuale) e ne disegna solo il bordo. | Collega i due obiettivi: sagoma e contorno insieme. |

## 4. Dithering: bianco e nero che conserva i toni

Non è una threshold in senso stretto, ma produce lo stesso risultato a 1 bit simulando i grigi con la densità dei punti. L'ho inclusa come alternativa "tonale" al bianco e nero netto.

| Effetto | Come funziona | Perché è nel playground |
|---|---|---|
| **Bayer** | Griglia regolare di soglie ripetute. | Trama geometrica, look da stampa retrò; "Dot size" la rende più grossa. |
| **Floyd–Steinberg** | L'errore di ogni pixel viene distribuito ai vicini. | Grana fine da giornale. |
| **Atkinson** | Come Floyd–Steinberg, ma disperde solo parte dell'errore. | Più contrasto e bianchi puliti, look da primo Macintosh. |

## Come scegliere, in breve

- **Sagome**: Otsu (o Fixed), poi Adaptive Gaussian con finestra grande se la luce non è uniforme.
- **Contorni e disegno**: Adaptive Gaussian con finestra piccola, Canny per linee pulite, XDoG per un look da inchiostro.
- **Documenti e stampe sbiadite**: Sauvola.
- **Toni senza grigi**: Atkinson o Bayer.

I tempi in millisecondi mostrati nel playground sono misurati sul computer che lo apre: conviene controllarli sui computer del workshop.
