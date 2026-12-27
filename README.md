# Kioku for AniList

App web installabile (PWA) per tenere traccia di anime, manga, serie TV e film: cerca, segna episodi e capitoli, scopri cosa guardare.
Anime e manga: la lista è salvata sull'account AniList di chi accede. App non ufficiale, dati da [AniList](https://anilist.co).
Serie TV e film: la lista resta sul dispositivo, senza accesso, e si esporta o importa dal Profilo.

HTML, CSS e JavaScript semplici, senza build.

- `app.js`: tutta l'app
- `style.css`: grafica, chiaro e scuro, temi
- `lettore/`: lettore di CBZ, CBR e PDF, caricato solo quando serve
- `sw.js`: uso offline
- `config.js`: ID del client AniList (è pubblico; Redirect URL `https://anilist.co/api/v2/oauth/pin`)

Per provarla in locale: `python -m http.server 8000`, poi apri http://localhost:8000.

Ogni push su `main` pubblica l'app su GitHub Pages. Se aggiungi un file, inseriscilo anche in `SHELL_FILES` dentro `sw.js`.

## Lettore

Nasce da **Tavola**, l'app di Davide Cataldo, adattata a Kioku. I file si aggiungono dal proprio dispositivo e restano lì (IndexedDB `kioku-lettore`): a fine capitolo Kioku aggiorna la lista su AniList.

In `lettore/vendor/` ci sono [pdf.js](https://mozilla.github.io/pdf.js/) (Apache 2.0) e [node-unrar-js](https://github.com/YuJianrong/node-unrar.js) (MIT), con le loro licenze. Se si aggiornano, aumentare il numero di `VENDOR` in `sw.js`.

## Serie TV e film

Nessuna chiave e nessun accesso. Serie da [TVmaze](https://www.tvmaze.com/api), film da [Wikipedia](https://it.wikipedia.org) (dati e testi CC BY-SA); locandine e date di uscita dei film vengono da quella inglese.

`serie.json` è l'elenco delle serie più seguite su TVmaze, usato per i consigliati e i generi: `[id, titolo, locandina, generi, anno, voto]`.
