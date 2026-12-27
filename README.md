# Kioku for AniList

App web installabile (PWA) per tenere traccia di anime e manga: cerca, segna episodi e capitoli, scopri cosa guardare.
La lista è salvata sull'account AniList di chi accede. App non ufficiale, dati da [AniList](https://anilist.co).

HTML, CSS e JavaScript semplici, senza build.

- `app.js`: tutta l'app
- `style.css`: grafica, chiaro e scuro, temi
- `sw.js`: uso offline
- `config.js`: ID del client AniList (è pubblico; Redirect URL `https://anilist.co/api/v2/oauth/pin`)

Per provarla in locale: `python -m http.server 8000`, poi apri http://localhost:8000.

Ogni push su `main` pubblica l'app su GitHub Pages. Se aggiungi un file, inseriscilo anche in `SHELL_FILES` dentro `sw.js`.
