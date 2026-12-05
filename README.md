# PianoTeacher

Web app per imparare a suonare il pianoforte collegando il piano digitale con un cavo MIDI. Interfaccia in italiano e inglese.

**Online:** https://raxp122.github.io/PianoTeacher/ (pubblicata automaticamente da `main` con GitHub Pages).

## Requisiti
- **Chrome o Edge** su Mac, Windows o Android: il collegamento MIDI usa la Web MIDI API.
- Su **iPad/iPhone** tutti i browser usano il motore di Safari, che non supporta Web MIDI: il cavo non funziona, ma il resto dell'app sì.
- Senza piano si può usare la **tastiera del computer** (vedi sotto) o toccare i tasti a schermo.

## Funzioni

### Percorso guidato
- 24 lezioni in 5 unità, da principiante in su, con un inizio molto graduale per le due mani (mani a turno, mani allo specchio, nota lunga e melodia, Twinkle facile). Ogni lezione ha una breve spiegazione e alcuni passi (un brano con mani, modalità, velocità di partenza e obiettivo, oppure un esercizio).
- I passi si sbloccano in ordine e i brani vanno superati più volte (2-3) sopra la soglia prima di andare avanti.
- **Inizia** apre l'attività già configurata; i passi si spuntano da soli quando raggiungi l'obiettivo.
- A fine attività **Prossimo** apre il passo successivo ancora da fare.

### Brani
- Libreria inclusa di brani di pubblico dominio ed esercizi (Inno alla gioia, Minuetto in Sol, Per Elisa, Preludio in Do di Bach, scale, pedale legato…).
- **Caricamento MIDI** (trascina il file o sceglilo; lo stesso file, anche con un altro nome, non viene aggiunto due volte) con **separazione automatica delle mani**, correggibile da "Mani e tracce".
- **Caricamento MusicXML** (`.musicxml`, `.mxl`, l'export di MuseScore): mani, battute, legature e diteggiature presi dalla partitura.

### Allenamento
- Note che cadono sulla tastiera, colorate per mano, con diteggiatura quando c'è, oppure **vista spartito**: doppio pentagramma che scorre sotto una linea di lettura.
- **Parti suonando**: non serve premere Play, basta suonare la prima nota (o il primo accordo) evidenziata sulla tastiera.
- A fine brano, oltre ad **Ancora**, c'è **Prossimo**: il brano successivo della libreria, la tonalità successiva nelle scale, una nuova melodia nella lettura a prima vista.
- Modalità **Attesa** (il brano aspetta le note giuste, con scorrimento fluido senza scatti), **Ritmo** (punteggio sul tempo) e **Ascolta**.
- **Mani separate**: l'altra mano la suona l'app o resta muta.
- Accordi tutti insieme, con tolleranza regolabile, o una nota alla volta.
- Velocità dal 25% al 150% e **tempo adattivo** (sale quando suoni pulito, scende quando fai fatica).
- **Loop** su una o più battute (trascina sulla barra in alto) e mappa degli errori per battuta.
- **Metronomo** con battuta di conteggio iniziale.
- **Pedale: Auto / Tu / Spento** (opzioni del player). La barra a destra delle note mostra quando tenerlo giù, con una tacca dove va rilasciato e ripremuto. *Auto*: lo fa l'app (anche sul piano). *Tu*: lo fai tu, con indicazioni e punteggio, ma non ferma mai il brano. *Spento*: niente pedale.
- **Dinamica**: avvisa se suonare più forte o più piano (serve il cavo).
- **Adatta alle tue mani**: in *Impostazioni → La tua mano* misuri sul piano l'apertura pollice-mignolo di ogni mano. Se un brano chiede a una mano più di quanto arriva (succede spesso nei MIDI che mettono melodia e accompagnamento nella stessa traccia), le note in eccesso passano all'altra mano quando è libera; quello che resta impossibile viene segnalato con le battute.
- **Diteggiatura suggerita** per le note che non ce l'hanno (1 = pollice … 5 = mignolo); quella della partitura resta intatta.
- Riepilogo a fine brano, con le battute più difficili da ripassare.
- **Comandi dal piano** (senza staccare le mani): Do più acuto (C8) = avvia/pausa, La più grave (A0) due volte = ricomincia; a fine brano un tasto qualsiasi 2 volte = Ancora, 3 volte = Prossimo. Si disattivano da soli se il brano usa quei tasti; interruttore in Impostazioni.
- Uscita MIDI: l'accompagnamento può suonare direttamente sul piano.
- **Calibrazione della latenza** (Impostazioni → Dispositivi → Misura): suona un tasto su ogni clic e l'app compensa il ritardo di audio e cavo, così la modalità Ritmo e la lettura ritmica non ti danno in ritardo quando sei a tempo.

### Editor MIDI
- Piano roll per **creare o modificare brani col mouse**: aggiungi, sposta, allunga ed elimina note, annulla/ripeti, mani, griglia, BPM e tempo in chiave.
- **Scrivi suonando**: posiziona il cursore e suona note o accordi.
- Salva in libreria, esporta in `.mid`, oppure apri un MIDI caricato per **semplificarlo**. I brani inclusi si aprono come copia.

### Esercizi
- **Lettura delle note**: chiave di violino o di basso, linee addizionali, alterazioni.
- **Intervalli** e **accordi con rivolti**: riconoscili sul pentagramma oppure suonali.
- **Orecchio**: riconosci intervalli e accordi ascoltandoli.
- **Lettura a prima vista**: melodie sempre nuove generate per il tuo livello (5 livelli, una o due mani), da leggere sullo spartito e suonare subito.
- **Lettura ritmica**: leggi un ritmo e battilo a tempo col metronomo; vedi quali note hai mancato e se tendi ad anticipare o ritardare.
- **Armature e circolo delle quinte**: cerchio interattivo (armatura, relativa minore, accordo, scala da allenare) e quiz per riconoscere le armature.
- **Scale e arpeggi** in tutte le tonalità (maggiori, minori naturali/armoniche/melodiche, cromatica), 1 o 2 ottave, col metronomo e la diteggiatura.
- Ripetizione spaziata: ciò che sbagli torna più spesso.

### Suona libero
- Nomi di note, intervalli e accordi (con il rivolto) in tempo reale.
- Metronomo.
- **Registrazione**: riascolta, esporta in `.mid` o allenati su quello che hai suonato.

### Progressi
- Tempo di pratica, giorni di fila, grafico delle ultime due settimane.
- Padronanza negli esercizi.
- Stelle per brano (★ 70%, ★★ 85%, ★★★ 95%).

### Altro
- **App installabile e utilizzabile offline** (PWA). In Chrome: icona "Installa" nella barra degli indirizzi.
- **Profili**: più persone sullo stesso browser, ognuna coi propri brani, progressi e impostazioni (menu con l'iniziale in alto a destra).
- **Backup**: esporta e importa tutti i dati in un file (Impostazioni → Backup). I dati restano solo nel browser.
- Tema chiaro/scuro, colori, nomi delle note Do Re Mi oppure C D E.
- Lo schermo resta acceso mentre suoni.

## Tastiera del computer
Una zona per mano, disposta come un pianoforte (tasti bianchi su una fila, neri sulla fila sopra). Usa le posizioni fisiche dei tasti, quindi funziona anche con la tastiera italiana.

| | Neri | Bianchi | Ottava iniziale |
|---|---|---|---|
| Mano sinistra | `2 3 5 6 7 9 0` | `Q W E R T Y U I O P` | Do3–Mi4 |
| Mano destra | `S D G H J L ò` | `Z X C V B N M , . -` | Do4–Mi5 |

- `Shift + ↓/↑`: ottava della mano sinistra. `Shift + ←/→`: ottava della mano destra.
- `Spazio`: pedale.
- Nei brani ogni zona suona le note attese della sua mano all'ottava giusta (si può disattivare nelle impostazioni).
- Nel player: `Invio` avvia o mette in pausa, `Backspace` ricomincia, `←/→` cambiano battuta.

## Sviluppo
Vite + React + TypeScript, test con Vitest.

```bash
npm install
```
```bash
npm run dev
```
```bash
npm test
```
```bash
npm run build
```

- Ogni pull request passa dalla CI (controllo dei tipi, test, build). A ogni merge su `main` l'app viene pubblicata su GitHub Pages.
- Il riconoscimento col **microfono** è disattivato (non era abbastanza affidabile su un piano vero). Il codice resta in `src/audio/micAnalyzer.ts` ed è spento da `src/features.ts`; il banco di prova si lancia con `npm run bench`.

Prossimi passi: vedi [ROADMAP.md](ROADMAP.md).
