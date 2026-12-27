# Kioku for AniList

App web installabile (PWA) per tenere traccia di anime e manga: cerca, segna episodi e capitoli, scopri cosa guardare.
La lista è salvata sull'account AniList di chi accede. App non ufficiale, dati da [AniList](https://anilist.co).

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
