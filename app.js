/* Kioku for AniList — tracker di anime, manga, serie TV e film.
   Catalogo e liste: AniList GraphQL API (https://anilist.co). La lista di ogni utente è salvata sul suo account AniList.
   Serie TV e film: cataloghi TVmaze e Wikipedia, lista solo sul dispositivo. */
(() => {
  "use strict";

  /* ================= costanti ================= */
  const CFG = window.KIOKU_CONFIG || {};
  const API = "https://graphql.anilist.co";
  const AUTH_KEY = "kioku.auth.v1";
  const LEGACY_LIB_KEY = "kioku.library.v1";
  const UI_KEY = "kioku.ui.v1";
  const QUEUE_KEY = "kioku.queue.v1";
  const TV_KEY = "kioku.tv.v1";

  const MEDIA = `id type format status episodes chapters volumes duration averageScore popularity countryOfOrigin
    seasonYear startDate{year}
    title{romaji english native userPreferred}
    coverImage{large extraLarge color} bannerImage genres
    nextAiringEpisode{episode airingAt}`;

  const STATUS = {
    CURRENT:   { a: "Sto guardando", m: "Sto leggendo", color: "var(--accent)" },
    PLANNING:  { a: "Da vedere",      m: "Da leggere",   color: "var(--violet)" },
    COMPLETED: { a: "Completato",     m: "Completato",   color: "var(--ok)" },
    PAUSED:    { a: "In pausa",       m: "In pausa",     color: "var(--warn)" },
    DROPPED:   { a: "Abbandonato",    m: "Abbandonato",  color: "var(--dim)" },
    REPEATING: { a: "Lo riguardo",    m: "Lo rileggo",   color: "var(--violet)" },
  };
  const STATUS_ORDER = ["CURRENT", "PLANNING", "COMPLETED", "PAUSED", "DROPPED"];
  const statusesOf = type => type === "FILM" ? ["PLANNING", "COMPLETED"] : STATUS_ORDER; // un film o l'hai visto o no

  const FORMAT = { TV: "Serie TV", TV_SHORT: "Corto", MOVIE: "Film", SPECIAL: "Special", OVA: "OVA", ONA: "ONA", MUSIC: "Video musicale", SHOW: "Serie TV", MANGA: "Manga", NOVEL: "Light novel", ONE_SHOT: "One shot" };
  const MSTATUS = { FINISHED: "Concluso", RELEASING: "In corso", NOT_YET_RELEASED: "In arrivo", CANCELLED: "Cancellato", HIATUS: "In pausa" };
  const GENRE_IT = {
    Action: "Azione", Adventure: "Avventura", Comedy: "Commedia", Drama: "Drammatico", Ecchi: "Ecchi", Fantasy: "Fantasy",
    Horror: "Horror", "Mahou Shoujo": "Mahou Shoujo", Mecha: "Mecha", Music: "Musica", Mystery: "Mistero",
    Psychological: "Psicologico", Romance: "Romantico", "Sci-Fi": "Fantascienza", "Slice of Life": "Slice of life",
    Sports: "Sport", Supernatural: "Soprannaturale", Thriller: "Thriller",
  };
  const SEARCH_GENRES = ["Action", "Romance", "Fantasy", "Comedy", "Drama", "Sci-Fi", "Slice of Life", "Mystery", "Horror", "Sports", "Psychological", "Supernatural", "Adventure", "Thriller", "Mecha", "Music"];

  /* ================= ricompense: regole ================= */
  const XP = { episode: 10, chapter: 4, inList: 5, rated: 5, completed: 100, activeDay: 15 };
  const RANKS = [[1, "Spettatore curioso"], [3, "Apprendista otaku"], [5, "Divoratore di episodi"], [8, "Maratoneta"], [12, "Senpai della lista"], [16, "Sensei"], [20, "Leggenda vivente"], [30, "Kami di Kioku"]];
  const BADGES = [
    { id: "first", g: "初", name: "Primo passo", desc: "Aggiungi il primo titolo alla lista", val: s => s.c.titles, goal: 1 },
    { id: "done1", g: "完", name: "Fine della storia", desc: "Completa il primo titolo", val: s => s.c.completed, goal: 1 },
    { id: "done10", g: "十", name: "Dieci finali", desc: "Completa 10 titoli", val: s => s.c.completed, goal: 10 },
    { id: "done50", g: "極", name: "Completista", desc: "Completa 50 titoli", val: s => s.c.completed, goal: 50 },
    { id: "ep100", g: "百", name: "Cento episodi", desc: "Guarda 100 episodi", val: s => s.c.eps, goal: 100 },
    { id: "ep1000", g: "千", name: "Mille episodi", desc: "Guarda 1.000 episodi", val: s => s.c.eps, goal: 1000 },
    { id: "ch100", g: "読", name: "Lettore", desc: "Leggi 100 capitoli", val: s => s.c.chaps, goal: 100 },
    { id: "ch1000", g: "書", name: "Biblioteca vivente", desc: "Leggi 1.000 capitoli", val: s => s.c.chaps, goal: 1000 },
    { id: "streak3", g: "火", name: "Scintilla", desc: "Usa Kioku 3 giorni di fila", val: s => s.best, goal: 3 },
    { id: "streak7", g: "炎", name: "Fiamma", desc: "Usa Kioku 7 giorni di fila", val: s => s.best, goal: 7 },
    { id: "streak30", g: "焔", name: "Fuoco eterno", desc: "Usa Kioku 30 giorni di fila", val: s => s.best, goal: 30 },
    { id: "romance", g: "恋", name: "Cuore tenero", desc: "Completa 5 titoli romantici", val: s => s.c.gDone.Romance || 0, goal: 5 },
    { id: "horror", g: "怖", name: "Senza paura", desc: "Completa 5 horror", val: s => s.c.gDone.Horror || 0, goal: 5 },
    { id: "sports", g: "球", name: "Spirito di squadra", desc: "Completa 5 titoli sportivi", val: s => s.c.gDone.Sports || 0, goal: 5 },
    { id: "mecha", g: "機", name: "Pilota", desc: "Completa 3 mecha", val: s => s.c.gDone.Mecha || 0, goal: 3 },
    { id: "sol", g: "日", name: "Vita quotidiana", desc: "Completa 5 slice of life", val: s => s.c.gDone["Slice of Life"] || 0, goal: 5 },
    { id: "films", g: "映", name: "Serata cinema", desc: "Guarda 10 film", val: s => s.c.films, goal: 10 },
    { id: "manhwa", g: "韓", name: "Webtoon addict", desc: "Inizia 5 manhwa", val: s => s.c.manhwa, goal: 5 },
    { id: "critic", g: "評", name: "Critico", desc: "Dai un voto a 20 titoli", val: s => s.c.rated, goal: 20 },
    { id: "explorer", g: "旅", name: "Esploratore", desc: "Prova titoli di 10 generi diversi", val: s => s.c.genres, goal: 10 },
    { id: "collector", g: "蔵", name: "Collezionista", desc: "Metti 100 titoli in lista", val: s => s.c.titles, goal: 100 },
  ];
  BADGES.splice(BADGES.findIndex(b => b.id === "films") + 1, 0,
    { id: "films50", g: "銀", name: "Grande schermo", desc: "Guarda 50 film", val: s => s.c.films, goal: 50 },
    { id: "shows5", g: "幕", name: "Prima serata", desc: "Completa 5 serie TV", val: s => s.c.shows, goal: 5 });
  const SKINS = [
    { id: "sakura", name: "Sakura", sw: ["#BF2753", "#FF8FAB"] },
    { id: "oceano", name: "Oceano", sw: ["#095A8A", "#7CC8F5"], req: { level: 3 } },
    { id: "matcha", name: "Matcha", sw: ["#215F37", "#8FD6A0"], req: { level: 6 } },
    { id: "tramonto", name: "Tramonto", sw: ["#943D06", "#FFAA70"], req: { badge: "done10" } },
    { id: "neon", name: "Neon Tokyo", sw: ["#94179F", "#F08BFF"], req: { level: 10 } },
    { id: "luna", name: "Luna", sw: ["#4450AC", "#B9C2FF"], req: { badge: "streak7" } },
    { id: "lavanda", name: "Lavanda", sw: ["#6D28D9", "#B79CFF"], req: { level: 15 } },
    { id: "oro", name: "Oro imperiale", sw: ["#704E00", "#F2C658"], req: { level: 20 } },
  ];
  const FRAMES = [
    { id: "none", name: "Nessuna" },
    { id: "petali", name: "Petali", req: { level: 4 } },
    { id: "fiamma", name: "Fiamma", req: { badge: "streak3" } },
    { id: "stelle", name: "Stelle", req: { badge: "ep100" } },
    { id: "fulmine", name: "Fulmine", req: { level: 12 } },
    { id: "arcobaleno", name: "Arcobaleno", req: { badge: "done50" } },
  ];
  const MASCOT = [
    { level: 1, name: "Lanterna dormiente" },
    { level: 5, name: "Lanterna accesa" },
    { level: 10, name: "Lanterna danzante" },
    { level: 20, name: "Lanterna dorata" },
  ];

  /* ================= util ================= */
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nf = n => Number(n || 0).toLocaleString("it-IT");
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const titleOf = m => (m && m.title && (m.title.userPreferred || m.title.romaji || m.title.english)) || (m && m.titleText) || "Senza titolo";
  const coverOf = m => (m.coverImage && (m.coverImage.extraLarge || m.coverImage.large)) || m.cover || "";
  const shortTitle = e => e.titleText.length > 32 ? e.titleText.slice(0, 30).trim() + "…" : e.titleText;
  const isManga = m => m.type === "MANGA" || m.type === "MANHWA";
  // Per AniList è tutto MANGA: i titoli coreani e cinesi hanno una sezione propria
  const sections = () => [["ANIME", "Anime"], ["MANGA", "Manga"], ["MANHWA", "Manhwa"], ...(tvOn() ? [["SHOW", "Serie"], ["FILM", "Film"]] : [])];
  const secOf = m => m.type === "MANGA" && ["KR", "CN", "TW"].includes(m.countryOfOrigin) ? "MANHWA" : m.type;
  const segHTML = (attr, now) => `<div><div class="seg" role="group" aria-label="Tipo">${sections().map(([id, n]) => `<button type="button" data-${attr}="${id}" aria-pressed="${now === id}">${n}</button>`).join("")}</div></div>`;
  const unit = (m, n) => isManga(m) ? (n === 1 ? "capitolo" : "capitoli") : (n === 1 ? "episodio" : "episodi");
  const unitShort = m => isManga(m) ? "cap." : "ep.";
  const statusLabel = (st, m) => m.type === "FILM" && st === "COMPLETED" ? "Visto" : STATUS[st] ? (isManga(m) ? STATUS[st].m : STATUS[st].a) : "";
  const formatLabel = m => {
    if (m.type === "MANGA" && m.format === "MANGA") return m.countryOfOrigin === "KR" ? "Manhwa" : m.countryOfOrigin === "CN" ? "Manhua" : "Manga";
    return FORMAT[m.format] || (m.type === "MANGA" ? "Manga" : "Anime");
  };
  const totalOf = m => isManga(m) ? (m.chapters || null) : (m.episodes || null);
  const yearOf = m => m.seasonYear || (m.startDate && m.startDate.year) || "";
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const wait = ms => new Promise(r => setTimeout(r, ms));

  function countdown(sec) {
    if (sec <= 0) return "uscito ora";
    const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), mi = Math.floor(sec % 3600 / 60);
    if (d >= 7) return `tra ${d} giorni`;
    if (d > 0) return `tra ${d}g ${h}h`;
    if (h > 0) return `tra ${h}h ${mi}m`;
    return `tra ${Math.max(1, mi)}m`;
  }
  // Per serie e film si conosce il giorno, non l'ora
  function when(a) {
    if (!a.day) return countdown(a.airingAt - Date.now() / 1000);
    const n = Math.round((a.airingAt - new Date().setHours(0, 0, 0, 0) / 1000) / 86400);
    return n <= 0 ? "oggi" : n === 1 ? "domani" : `tra ${n} giorni`;
  }
  function airDate(ts, day) {
    const d = new Date(ts * 1000);
    if (day) return d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
    return d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" }) + " alle " + d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  }
  function currentSeason(date = new Date()) {
    const m = date.getMonth();
    const season = m < 3 ? "WINTER" : m < 6 ? "SPRING" : m < 9 ? "SUMMER" : "FALL";
    const it = { WINTER: "Inverno", SPRING: "Primavera", SUMMER: "Estate", FALL: "Autunno" }[season];
    return { season, year: date.getFullYear(), label: `${it} ${date.getFullYear()}` };
  }
  function cleanDesc(html) {
    if (!html) return "";
    const withBreaks = String(html).replace(/<br\s*\/?>/gi, "\n");
    const text = new DOMParser().parseFromString(withBreaks, "text/html").body.textContent || "";
    return text.replace(/\n{3,}/g, "\n\n").trim();
  }
  let toastTimer;
  function toast(msg, xp) {
    if (!$("#celebrate").hidden) return; // il premio dice già tutto
    const el = $("#toast");
    el.innerHTML = esc(msg) + (xp ? ` <b class="xp-pill">+${xp} XP</b>` : "");
    el.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2300);
  }
  const ICON = {
    check: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    back: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    close: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    chev: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
    plus: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    clock: '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    play: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>',
    search: '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
    share: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/></svg>',
    book: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13"/></svg>',
    dots: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/></svg>',
    lock: '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>',
    flame: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3c1 4 5 5.5 5 10a5 5 0 01-10 0c0-2 1-3.5 2-4.5.3 1.8 1.2 2.6 2 2.8C10.5 9 11 6 12 3z"/></svg>',
    cloud: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 18h10a4 4 0 00.6-7.95A6 6 0 006.2 9.1 4.5 4.5 0 007 18z"/></svg>',
    download: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14"/></svg>',
  };

  /* ================= stato ================= */
  let auth = load(AUTH_KEY, null);
  if (auth && auth.exp && Date.now() > auth.exp) auth = null;
  const libKey = () => auth ? `kioku.lib.v2.${auth.user.id}` : null;
  // Senza accesso livelli e premi valgono per le serie e i film di questo dispositivo
  const who = () => auth ? auth.user.id : "locale";
  const hasProfile = () => !!auth || Object.keys(tmLib()).length > 0;
  const daysKey = () => `kioku.days.v1.${who()}`;
  const newKey = () => `kioku.new.v1.${who()}`; // premi sbloccati e non ancora guardati
  const seenKey = () => `kioku.seen.v1.${who()}`;
  let lib = { ...(auth ? load(libKey(), {}) : {}), ...load(TV_KEY, {}) };
  // Modifiche non ancora inviate ad AniList: una coda per utente, così sopravvivono a un accesso scaduto.
  const queueKey = () => auth ? `kioku.queue.v2.${auth.user.id}` : null;
  let queue = auth ? load(queueKey(), {}) : {};
  if (auth) {
    const old = load(QUEUE_KEY, null); // coda della versione precedente
    if (old) {
      for (const [id, job] of Object.entries(old)) if (!queue[id]) queue[id] = { ...job, score: true, notes: true };
      if (store(queueKey(), queue)) localStorage.removeItem(QUEUE_KEY);
    }
  }
  const touched = new Map(); // id -> ultima modifica locale o invio, per scartare risposte del server già vecchie
  let syncState = auth ? "idle" : "off"; // off | idle | syncing | ok | offline | err | auth
  let legacyCount = 0;

  const ui = { tab: "discover", searchType: "ANIME", listType: "ANIME", listStatus: "CURRENT", q: "", genre: "", installHidden: false, skin: "sakura", frame: "none", mode: "auto", shelf: "trending", tv: true };
  Object.assign(ui, load(UI_KEY, {})); ui.q = ""; ui.genre = "";
  if (!["discover", "search", "list", "profile"].includes(ui.tab)) ui.tab = "discover";
  const saveUi = () => store(UI_KEY, { tab: ui.tab, searchType: ui.searchType, listType: ui.listType, listStatus: ui.listStatus, installHidden: ui.installHidden, skin: ui.skin, frame: ui.frame, mode: ui.mode, shelf: ui.shelf, tv: ui.tv });
  const scrollPos = {};
  // Sezioni richiudibili: lo stato vive qui perché le viste vengono ricostruite spesso
  const openFolds = new Set();
  const foldHTML = (id, title, info, body) => `<details class="fold" data-fold="${id}" ${openFolds.has(id) ? "open" : ""}><summary><b>${title}</b><span>${info}</span>${ICON.chev}</summary><div class="in">${body}</div></details>`;
  document.addEventListener("toggle", ev => {
    const id = ev.target.dataset && ev.target.dataset.fold; if (!id || !ev.target.isConnected) return;
    if (ev.target.open) openFolds.add(id); else openFolds.delete(id);
  }, true);

  function saveLib() {
    if (libKey() && !store(libKey(), Object.fromEntries(Object.entries(lib).filter(([id]) => !isTmId(id))))) toast("Memoria del telefono piena");
  }
  // Serie e film esistono solo qui: si riparte sempre da ciò che è salvato e si cambiano solo i titoli indicati,
  // così un'altra scheda rimasta aperta non cancella le aggiunte più recenti
  function saveTv(ids) {
    const all = load(TV_KEY, {});
    for (const id of ids) if (lib[id]) all[id] = lib[id]; else delete all[id];
    if (!store(TV_KEY, all)) toast("Memoria del telefono piena");
    reloadTv(all);
  }
  function reloadTv(all = load(TV_KEY, {})) {
    for (const id in lib) if (isTmId(id) && !all[id]) delete lib[id];
    Object.assign(lib, all);
  }
  const saveQueue = () => { if (queueKey()) store(queueKey(), queue); };
  const entries = () => Object.values(lib);

  /* ================= API AniList ================= */
  const memCache = new Map();
  const mediaCache = new Map();
  function remember(list) { (list || []).forEach(m => { if (m && m.id) mediaCache.set(m.id, { ...(mediaCache.get(m.id) || {}), ...m }); }); return list; }

  async function gql(query, variables = {}, opt = {}) {
    const ttl = opt.ttl ?? 10 * 60e3;
    const useAuth = !!opt.auth;
    const cacheable = !useAuth && !opt.mutation && ttl > 0;
    const key = query + JSON.stringify(variables);
    if (cacheable) {
      const hit = memCache.get(key);
      if (hit && Date.now() - hit.t < ttl) return hit.data;
      try {
        const s = JSON.parse(sessionStorage.getItem("q:" + key) || "null");
        if (s && Date.now() - s.t < ttl) { memCache.set(key, s); return s.data; }
      } catch {}
    }
    const token = opt.token || (auth && auth.token);
    if (useAuth && !token) throw new Error("auth");
    for (let attempt = 0; attempt < 3; attempt++) {
      let res;
      const headers = { "Content-Type": "application/json", Accept: "application/json" };
      if (useAuth) headers.Authorization = "Bearer " + token;
      try {
        res = await fetch(API, { method: "POST", headers, body: JSON.stringify({ query, variables }) });
      } catch {
        if (attempt === 2) throw new Error("offline");
        await wait(800 * (attempt + 1));
        continue;
      }
      if (res.status === 429) {
        const w = (parseInt(res.headers.get("Retry-After") || "3", 10) || 3) * 1000;
        await wait(Math.min(w, 10000));
        continue;
      }
      const json = await res.json().catch(() => null);
      const err = json && json.errors && json.errors[0];
      if (useAuth && (res.status === 401 || (err && (err.status === 401 || /invalid token|unauthorized/i.test(err.message || ""))))) {
        if (!opt.token) handleAuthExpired();
        throw new Error("auth");
      }
      if (!res.ok || !json || (json.errors && !json.data)) {
        const e = new Error((err && err.message) || "Errore " + res.status);
        e.status = (err && err.status) || res.status;
        throw e;
      }
      if (cacheable) {
        const entry = { t: Date.now(), data: json.data };
        memCache.set(key, entry);
        try { sessionStorage.setItem("q:" + key, JSON.stringify(entry)); } catch {}
      }
      return json.data;
    }
    throw new Error("Troppe richieste, riprova tra poco");
  }

  const Q_DISCOVER = `query($season: MediaSeason, $year: Int) {
    trending: Page(perPage: 20) { media(type: ANIME, sort: TRENDING_DESC, isAdult: false) { ${MEDIA} } }
    season: Page(perPage: 20) { media(type: ANIME, season: $season, seasonYear: $year, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA} } }
    manga: Page(perPage: 20) { media(type: MANGA, sort: TRENDING_DESC, isAdult: false, countryOfOrigin: JP) { ${MEDIA} } }
    manhwa: Page(perPage: 20) { media(type: MANGA, sort: TRENDING_DESC, isAdult: false, countryOfOrigin: KR) { ${MEDIA} } }
    topAnime: Page(perPage: 20) { media(type: ANIME, sort: SCORE_DESC, isAdult: false, format_in: [TV, MOVIE, ONA]) { ${MEDIA} } }
    topManga: Page(perPage: 20) { media(type: MANGA, sort: SCORE_DESC, isAdult: false) { ${MEDIA} } }
    upcoming: Page(perPage: 20) { media(type: ANIME, status: NOT_YET_RELEASED, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA} } }
  }`;
  const Q_SEARCH = `query($s: String, $type: MediaType, $genre: String, $sort: [MediaSort], $country: CountryCode) {
    Page(perPage: 36) { media(search: $s, type: $type, genre: $genre, sort: $sort, countryOfOrigin: $country, isAdult: false) { ${MEDIA} } }
  }`;
  const Q_SEARCH_MANHWA = `query($s: String, $genre: String, $sort: [MediaSort]) {
    ${["KR", "CN"].map(c => `${c}: Page(perPage: 30) { media(search: $s, type: MANGA, genre: $genre, sort: $sort, countryOfOrigin: ${c}, isAdult: false) { ${MEDIA} } }`).join(" ")}
  }`;
  async function searchMedia(sec, vars) {
    if (sec === "SHOW" || sec === "FILM") return tmSearch(sec, vars);
    if (sec !== "MANHWA") return (await gql(Q_SEARCH, { type: sec, ...(sec === "MANGA" ? { country: "JP" } : {}), ...vars })).Page.media || [];
    const d = await gql(Q_SEARCH_MANHWA, vars), all = [...((d.KR && d.KR.media) || []), ...((d.CN && d.CN.media) || [])];
    return vars.s ? all : all.sort((a, b) => (b.popularity || 0) - (a.popularity || 0)).slice(0, 36);
  }
  const Q_DETAIL = `query($id: Int) { Media(id: $id) { ${MEDIA}
    description(asHtml: false) source season
    studios(isMain: true) { nodes { name } }
    trailer { id site }
    siteUrl synonyms
    externalLinks { site url type language }
    characters(perPage: 12, sort: [ROLE, RELEVANCE]) { nodes { name { full } image { medium } } }
    relations { edges { relationType node { ${MEDIA} } } }
    recommendations(perPage: 15, sort: RATING_DESC) { nodes { mediaRecommendation { ${MEDIA} } } }
  } }`;
  const Q_RECS = `query($ids: [Int]) { Page(perPage: 10) { media(id_in: $ids) { id recommendations(perPage: 10, sort: RATING_DESC) { nodes { rating mediaRecommendation { isAdult ${MEDIA} } } } } } }`;
  const Q_REFRESH = `query($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids) { id status episodes chapters nextAiringEpisode { episode airingAt } } } }`;
  const Q_VIEWER = `query { Viewer { id name avatar { large medium } siteUrl } }`;
  const Q_COLLECTION = `query($uid: Int, $type: MediaType) { MediaListCollection(userId: $uid, type: $type) { lists { entries {
    id mediaId status progress progressVolumes score(format: POINT_10) notes updatedAt createdAt media { ${MEDIA} } } } } }`;
  const Q_ENTRY_ID = `query($uid: Int, $mid: Int) { MediaList(userId: $uid, mediaId: $mid) { id } }`;
  const Q_ACTIVITY = `query($uid: Int, $page: Int) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage }
    activities(userId: $uid, type: MEDIA_LIST, sort: ID_DESC) { ... on ListActivity { createdAt } } } }`;
  const M_SAVE = `mutation($mediaId: Int, $status: MediaListStatus, $progress: Int, $progressVolumes: Int, $scoreRaw: Int, $notes: String) {
    SaveMediaListEntry(mediaId: $mediaId, status: $status, progress: $progress, progressVolumes: $progressVolumes, scoreRaw: $scoreRaw, notes: $notes) { id mediaId } }`;
  const M_DELETE = `mutation($id: Int) { DeleteMediaListEntry(id: $id) { deleted } }`;

  /* ================= serie TV e film =================
     Serie da TVmaze, film da Wikipedia: nessuna chiave e nessun accesso. La lista sta solo su questo dispositivo
     (kioku.tv.v1). I titoli prendono la stessa forma di quelli AniList, con id spostati in avanti per non confondersi. */
  const SHOW0 = 1e9, FILM0 = 2e9;
  const isTm = m => m.type === "SHOW" || m.type === "FILM";
  const isTmId = id => +id >= SHOW0;
  const tvOn = () => ui.tv !== false;
  const tmLib = () => Object.fromEntries(Object.entries(lib).filter(([id]) => isTmId(id)));
  const withTv = other => ({ ...other, ...tmLib() }); // cambia la lista AniList senza toccare serie e film
  // Generi: dove esiste si usa lo stesso nome degli anime, così contano per medaglie e statistiche
  const SHOW_GENRE = { "Science-Fiction": "Sci-Fi", Family: "Famiglia", History: "Storia", Medical: "Medico", Legal: "Legale", Food: "Cucina", Children: "Bambini", War: "Guerra", Espionage: "Spionaggio", Nature: "Natura", Travel: "Viaggi" };
  const FILM_GENRE = [[/azione/, "Action"], [/avventura/, "Adventure"], [/commedia|comico/, "Comedy"], [/drammatic/, "Drama"], [/fantascienza/, "Sci-Fi"], [/fantastico|fantasy/, "Fantasy"], [/orrore|horror/, "Horror"], [/thriller/, "Thriller"], [/sentimental|romantic/, "Romance"], [/giallo/, "Mystery"], [/poliziesc|gangster|noir/, "Crime"], [/animazione/, "Animazione"], [/guerra/, "Guerra"], [/western/, "Western"], [/musical/, "Music"], [/documentari/, "Documentario"], [/storico/, "Storia"], [/biografic/, "Biografico"], [/sportiv/, "Sports"]];
  const TM_SEARCH = {
    SHOW: [["Drama", "Drammatico"], ["Comedy", "Commedia"], ["Crime", "Crime"], ["Sci-Fi", "Fantascienza"], ["Thriller", "Thriller"], ["Action", "Azione"], ["Fantasy", "Fantasy"], ["Mystery", "Mistero"], ["Romance", "Romantico"], ["Horror", "Horror"], ["Adventure", "Avventura"], ["Famiglia", "Famiglia"], ["Storia", "Storia"], ["Medico", "Medico"]],
    FILM: [["Film d'azione", "Azione"], ["Film commedia", "Commedia"], ["Film drammatici", "Drammatico"], ["Film thriller", "Thriller"], ["Film di fantascienza", "Fantascienza"], ["Film fantastici", "Fantastico"], ["Film horror", "Horror"], ["Film sentimentali", "Romantico"], ["Film d'avventura", "Avventura"], ["Film d'animazione statunitensi", "Animazione"], ["Film gialli", "Giallo"], ["Film polizieschi", "Poliziesco"], ["Film storici", "Storico"], ["Film biografici", "Biografico"], ["Film musicali", "Musical"], ["Film western", "Western"]],
  };
  const tmMemo = new Map();
  async function tm(url, ttl = 60 * 60e3) {
    const hit = tmMemo.get(url); if (hit && Date.now() - hit.t < ttl) return hit.data;
    for (let i = 0; ; i++) {
      let res;
      try { res = await fetch(url); } catch { if (i === 1) throw new Error("offline"); await wait(800); continue; }
      if (res.status === 429 && i < 2) { await wait(Math.min(8, +res.headers.get("retry-after") || 3) * 1000); continue; }
      if (res.status === 429) throw new Error("Troppe ricerche di seguito: riprova tra un minuto.");
      if (res.status === 404) throw new Error("Titolo non trovato");
      if (!res.ok) throw new Error("Errore " + res.status);
      const data = await res.json(); tmMemo.set(url, { t: Date.now(), data }); return data;
    }
  }
  const dayTs = d => d ? new Date(d + "T00:00:00").getTime() / 1000 : 0; // conta il giorno, non l'ora
  const uniq = list => [...new Map(list.map(m => [m.id, m])).values()];

  /* --- serie: TVmaze --- */
  const TVM = "https://api.tvmaze.com/";
  const tvGenres = g => [...new Set((g || []).map(x => SHOW_GENRE[x] || x))];
  // Gli anime stanno già nella loro sezione, con AniList
  const notAnime = x => !(x.genres || []).includes("Anime") && !(x.type === "Animation" && x.language === "Japanese");
  function showMedia(x) {
    const by = x.network || x.webChannel;
    return {
      id: SHOW0 + x.id, type: "SHOW", format: "SHOW", title: { userPreferred: x.name || "Senza titolo", native: "" },
      coverImage: { large: (x.image && x.image.medium) || "" }, bannerImage: "", genres: [...(x.type === "Animation" ? ["Animazione"] : []), ...tvGenres(x.genres)],
      seasonYear: x.premiered ? +x.premiered.slice(0, 4) : null, averageScore: (x.rating && Math.round(x.rating.average * 10)) || null,
      studios: { nodes: by ? [{ name: by.name }] : [] },
    };
  }
  // Le serie più seguite, già pronte in serie.json: [id, titolo, locandina, generi, anno, voto]
  async function showIndex() {
    return (await tm("serie.json", 24 * 3600e3)).map(([id, name, pic, genres, year, vote]) => showMedia({ id, name, image: { medium: `https://static.tvmaze.com/uploads/images/medium_portrait/${pic}` }, genres, premiered: year ? year + "-" : "", rating: { average: vote / 10 } }));
  }
  const similarShows = (all, genres, skip) => all.filter(m => !skip(m.id)).map((m, i) => [m, m.genres.reduce((n, g) => n + (genres[g] || 0), 0) / Math.sqrt(m.genres.length || 1) * (1 - i / all.length / 2)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).map(x => x[0]);

  /* --- film: Wikipedia italiana, con locandina e data di uscita da quella inglese --- */
  const wiki = (lang, params) => tm(`https://${lang}.wikipedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", formatversion: 2, origin: "*", ...params })}`);
  const pagesOf = d => ((d.query && d.query.pages) || []).filter(p => !p.missing).sort((a, b) => (a.index || 0) - (b.index || 0));
  const FILM_Q = { prop: "description|langlinks|pageimages", lllang: "en", lllimit: 500, piprop: "thumbnail", pithumbsize: 640, pilicense: "any", pilimit: 50 };
  const thumb = p => p && p.thumbnail ? p.thumbnail.source.split("?")[0] : "";
  const enTitle = p => p.langlinks && p.langlinks[0] ? p.langlinks[0].title : "";
  const isFilmPage = p => /^(?!personagg|att(?:ore|rice)|regista|serie\b|list|elenc|filmografi)(?:\S+\s){0,3}(?:film|cortometraggio|mediometraggio|lungometraggio|documentario)\b/i.test(p.description || ""); // "film del 2014…", non "attore di film"
  async function enFilms(titles, text) {
    const out = new Map(); if (!titles.length) return out;
    let d; try { d = await wiki("en", { prop: "pageimages" + (text ? "|revisions" : ""), titles: titles.slice(0, 50).join("|"), redirects: 1, piprop: "thumbnail", pithumbsize: 330, pilicense: "any", pilimit: 50, ...(text ? { rvprop: "content", rvslots: "main", rvsection: 0 } : {}) }); }
    catch { return out; } // senza locandina inglese resta l'immagine di quella italiana
    const by = new Map(pagesOf(d).map(p => [p.title, p])), to = new Map([...(d.query.normalized || []), ...(d.query.redirects || [])].map(x => [x.from, x.to]));
    for (const t of titles) { let x = t; for (let i = 0; i < 3 && to.has(x); i++) x = to.get(x); if (by.has(x)) out.set(t, by.get(x)); }
    return out;
  }
  function filmMedia(p, en) {
    const still = thumb(p), wide = p.thumbnail && p.thumbnail.width > p.thumbnail.height, y = (p.description || "").match(/\b(18|19|20)\d\d\b/);
    return {
      id: FILM0 + p.pageid, type: "FILM", format: "MOVIE", episodes: 1, page: p.title,
      title: { userPreferred: p.title.replace(/ \((?:[^()]*\b)?film\b[^()]*\)$/i, ""), native: "" },
      coverImage: { large: thumb(en) || still }, bannerImage: wide ? still : "", genres: [], seasonYear: y ? +y[0] : null, averageScore: null,
    };
  }
  async function filmList(pages) {
    const list = pages.filter(isFilmPage).slice(0, 50), en = await enFilms(list.map(enTitle).filter(Boolean));
    return uniq(list.map(p => filmMedia(p, en.get(enTitle(p)))));
  }
  const filmSearch = async (q, more) => filmList(pagesOf(await wiki("it", { ...FILM_Q, generator: "search", gsrnamespace: 0, gsrlimit: 40, gsrsearch: "hastemplate:Film " + q, ...more })));
  const plain = s => s.replace(/<!--[\s\S]*?-->|<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/g, "").replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/'{2,}|<[^>]+>|\{\{[^}]*\}\}/g, "").trim();
  const wikiField = (text, name) => { const m = text.match(new RegExp(`^\\s*\\|\\s*${name}\\s*=([\\s\\S]*?)(?=^\\s*\\|\\s*[^=|\\n]+=|^\\s*\\}\\})`, "im")); return m ? m[1] : ""; };
  // {{Film date|2026|12|2|Venezia|2026|12|18|Italy}}: vale la data italiana, altrimenti l'uscita nelle sale americane o l'ultima
  function filmDate(text) {
    const m = text.match(/\{\{\s*(?:film|release|start) date([^}]*)/i); if (!m) return "";
    const a = m[1].split("|").map(x => plain(x)).filter(x => x && !/^\w+\s*=/.test(x)), list = [];
    for (let i = 0; i < a.length; i++) if (/^(18|19|20)\d\d$/.test(a[i]) && /^\d{1,2}$/.test(a[i + 1] || "") && /^\d{1,2}$/.test(a[i + 2] || "")) { list.push({ d: `${a[i]}-${a[i + 1].padStart(2, "0")}-${a[i + 2].padStart(2, "0")}`, at: /^\d{4}$/.test(a[i + 3] || "") ? "" : a[i + 3] || "" }); i += 2; }
    const x = list.find(x => /ital/i.test(x.at)) || list.find(x => /united states|^us/i.test(x.at)) || list[list.length - 1];
    return x ? x.d : "";
  }

  async function tmSearch(type, { s, genre }) {
    if (type === "SHOW") {
      if (s) return (await tm(TVM + "search/shows?q=" + encodeURIComponent(s))).map(x => x.show).filter(notAnime).map(showMedia);
      return (await showIndex()).filter(m => !genre || m.genres.includes(genre)).slice(0, 60);
    }
    if (genre) return filmSearch(`incategory:"${genre}"`, { gsrsort: "incoming_links_desc", gsrlimit: 50 });
    if (!s) { // le pagine più lette ieri su Wikipedia, tenendo solo i film
      const d = await wiki("it", { prop: "description|langlinks", lllang: "en", lllimit: 500, generator: "mostviewed", gpvimlimit: 500, list: "mostviewed", pvimlimit: 500 });
      const seen = new Map(((d.query && d.query.mostviewed) || []).map(x => [x.title, x.count]));
      return filmList(pagesOf(d).sort((a, b) => (seen.get(b.title) || 0) - (seen.get(a.title) || 0)));
    }
    const q = s.replace(/["*?~:\\/|!()[\]{}<>]|(^|\s)-/g, " ").replace(/\s+/g, " ").trim(); if (!q) return [];
    const found = await filmSearch(q);
    if (found.length >= 5 || q.split(" ").pop().length < 3) return found;
    return uniq([...found, ...await filmSearch(q + "*").catch(() => [])]); // parola ancora incompleta
  }
  function seasonPos(e, n) {
    let left = n;
    for (const s of e.seasons || []) { if (left <= s.count) return { s: s.n, ep: left }; left -= s.count; }
    return null;
  }
  // "ep. 5", "cap. 12", "stag. 2 ep. 5"
  function progText(e, n) {
    const p = e.type === "SHOW" && n > 0 && (e.seasons || []).length > 1 && seasonPos(e, n);
    return p ? `stag. ${p.s} ep. ${p.ep}` : `${unitShort(e)} ${n}`;
  }
  function progLong(e, n) {
    const p = e.type === "SHOW" && n > 0 && (e.seasons || []).length > 1 && seasonPos(e, n);
    return p ? `Stagione ${p.s}, episodio ${p.ep}` : `${isManga(e) ? "Capitolo" : "Episodio"} ${n}`;
  }
  async function tmDetail(id, brief) {
    const now = Date.now() / 1000;
    if (+id < FILM0) {
      const d = await tm(`${TVM}shows/${+id - SHOW0}?embed[]=episodes&embed[]=cast`), m = showMedia(d), em = d._embedded || {};
      const eps = (em.episodes || []).filter(e => e.season > 0 && e.number), count = new Map(); // gli speciali non contano
      for (const e of eps) count.set(e.season, (count.get(e.season) || 0) + 1);
      m.seasons = [...count].sort((a, b) => a[0] - b[0]).map(([n, c]) => ({ n, count: c }));
      const out = e => e.airdate && dayTs(e.airdate) <= now, over = d.status === "Ended", next = eps.findIndex(e => e.airdate && dayTs(e.airdate) > now);
      m.aired = eps.reduce((last, e, i) => out(e) ? i + 1 : last, 0);
      m.episodes = over ? eps.length || null : null; // una serie in corso non si "finisce"
      m.status = over ? "FINISHED" : m.aired ? "RELEASING" : "NOT_YET_RELEASED";
      m.duration = d.averageRuntime || d.runtime || null;
      m.nextAiringEpisode = next >= 0 ? { episode: next + 1, airingAt: dayTs(eps[next].airdate), day: true } : null;
      m.description = plain(d.summary || "").replace(/&amp;/g, "&");
      m.characters = { nodes: [...new Map((em.cast || []).map(c => [c.person.id, c.person])).values()].slice(0, 12).map(p => ({ name: { full: p.name }, image: { medium: (p.image && p.image.medium) || "" } })) };
      m.siteUrl = /^https:\/\/www\.tvmaze\.com\//.test(d.url) ? d.url : "";
      const like = brief ? [] : similarShows(await showIndex().catch(() => []), Object.fromEntries(m.genres.map(g => [g, 1])), x => x === m.id).slice(0, 15);
      m.recommendations = { nodes: like.map(x => ({ mediaRecommendation: x })) };
      return m;
    }
    const p = pagesOf(await wiki("it", { ...FILM_Q, prop: FILM_Q.prop + "|extracts|revisions", pageids: +id - FILM0, exintro: 1, explaintext: 1, rvprop: "content", rvslots: "main", rvsection: 0 }))[0];
    if (!p) throw new Error("Titolo non trovato");
    const like = brief ? [] : filmSearch(`morelikethis:"${p.title.replace(/"/g, "")}"`, { gsrlimit: 16 }).catch(() => []);
    const en = (await enFilms([enTitle(p)].filter(Boolean), true)).get(enTitle(p)), src = x => (x && x.revisions && x.revisions[0].slots.main.content) || "";
    const m = filmMedia(p, en), a = src(p), b = src(en), out = dayTs(filmDate(b));
    const kinds = ["genere", "genere 2", "genere 3", "genere 4"].map(k => plain(wikiField(a, k)).toLowerCase()).join(" ");
    m.genres = FILM_GENRE.filter(([re]) => re.test(kinds)).map(x => x[1]);
    m.seasonYear = m.seasonYear || +(wikiField(a, "anno uscita").match(/\d{4}/) || [0])[0] || null;
    m.duration = +(wikiField(a, "durata").match(/\d+/) || wikiField(b, "runtime").match(/\d+/) || [0])[0] || null;
    m.status = (out ? out > now : m.seasonYear > new Date().getFullYear()) ? "NOT_YET_RELEASED" : "FINISHED";
    m.nextAiringEpisode = out > now ? { episode: 1, airingAt: out, day: true } : null;
    m.studios = { nodes: [] };
    m.description = (p.extract || "").trim().replace(/^(.{1,100}?)\s\(.*?\)\s(?=(?:è|sarà|fu)\s)/, "$1 "); // via la pronuncia tra parentesi
    m.cast = wikiField(a, "attori").split("\n").filter(l => /^\s*\*/.test(l)).map(l => plain(l.replace(/^\s*\*+/, "")).split(/:| \(/)[0].trim()).filter(Boolean).slice(0, 10);
    m.siteUrl = "https://it.wikipedia.org/wiki/" + encodeURIComponent(p.title.replace(/ /g, "_"));
    m.recommendations = { nodes: (await like).filter(x => x.id !== m.id).slice(0, 15).map(x => ({ mediaRecommendation: x })) };
    return m;
  }
  // Consigliati a partire dai titoli della lista, altrimenti quelli del momento
  async function tmRecs(type) {
    const seeds = recSeeds(type).map(id => lib[id]).filter(Boolean).slice(0, 5); let items = [];
    if (seeds.length && type === "SHOW") {
      const w = {}; for (const e of seeds) for (const g of e.genres || []) w[g] = (w[g] || 0) + 1;
      items = similarShows(await showIndex(), w, id => lib[id]);
    } else if (seeds.length) {
      const names = seeds.map(e => (e.page || "").replace(/["|]/g, "")).filter(Boolean);
      if (names.length) items = await filmSearch(`morelikethis:"${names.join("|")}"`).catch(e => { if (e.message === "offline") throw e; return []; });
    }
    items = items.filter(m => !lib[m.id]).slice(0, 30);
    const personal = items.length >= 6;
    if (items.length < 12) items = uniq([...items, ...(await tmSearch(type, {})).filter(m => !lib[m.id])]).slice(0, 40);
    return { items, personal };
  }
  // Serie in corso e film in arrivo: ogni 12 ore si guarda se c'è qualcosa di nuovo
  let tmBusy = false;
  function withDetail(e, m) {
    const n = { ...e, ...snapshotMedia(m) };
    if (n.type === "SHOW" && n.status === "COMPLETED" && !n.progress) n.progress = latestOf(n) || 0; // segnata completata prima che arrivassero gli episodi
    return n;
  }
  async function refreshTv(force) {
    if (!tvOn() || tmBusy) return;
    const list = entries().filter(e => isTm(e) && (force || Date.now() - (e.checked || 0) > 12 * 3600e3) && !(["FINISHED", "CANCELLED"].includes(e.mediaStatus))).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 20);
    if (!list.length) return;
    tmBusy = true; let any = false;
    for (const e of list) {
      try { const m = await tmDetail(e.id, true); await wait(400); remember([m]); if (lib[e.id]) { lib[e.id] = withDetail(lib[e.id], m); saveTv([e.id]); any = true; } }
      catch (err) { if (err.message !== "Titolo non trovato") break; }
    }
    tmBusy = false;
    if (any) { if ((ui.tab === "list" || ui.tab === "discover") && detailEl.hidden) refreshViews(); }
  }
  // Scaffali di Scopri, separati da quelli di AniList: se uno non risponde l'altro resta
  const tvShelf = {};
  async function loadTvShelf(type) {
    const s = tvShelf[type] = { loading: true };
    try { s.items = remember(await tmSearch(type, {})); } catch (e) { s.err = e; }
    s.loading = false;
    if (ui.tab === "discover" && ui.shelf === type && $("#shelf")) { const box = $("#shelf"), row = box.querySelector(".tabs"), x = row ? row.scrollLeft : 0; box.innerHTML = shelfHTML(); const r2 = box.querySelector(".tabs"); if (r2) r2.scrollLeft = x; settleTabs(); }
  }

  /* --- copia della lista: esporta e importa --- */
  function exportTv() {
    const list = Object.values(tmLib());
    if (!list.length) { toast("Non hai ancora serie o film"); return; }
    const name = `kioku-serie-e-film-${dayKey()}.json`, file = new File([JSON.stringify({ app: "kioku", version: 1, date: new Date().toISOString(), days: [...activeDays()], titles: list }, null, 1)], name, { type: "application/json" });
    if ((isIOS() || isAndroid()) && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file] }).then(() => markCopied(), () => {}); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10e3); markCopied(); toast("Copia scaricata");
  }
  function markCopied() { store("kioku.tv.copy", Date.now()); if (ui.tab === "profile" && detailEl.hidden) { const y = window.scrollY; render(); window.scrollTo(0, y); } }
  // Il file può essere stato modificato da chiunque: ogni titolo si ricostruisce campo per campo
  function cleanEntry(x) {
    if (!x || typeof x !== "object" || !["SHOW", "FILM"].includes(x.type)) return null;
    const film = x.type === "FILM", id = x.id;
    if (!Number.isInteger(id) || id <= (film ? FILM0 : SHOW0) || id >= (film ? FILM0 : SHOW0) + 1e9) return null;
    const num = (v, max) => typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), max) : 0;
    const str = (v, n) => typeof v === "string" ? v.slice(0, n) : "", pic = v => typeof v === "string" && /^https:\/\/(static\.tvmaze\.com|(upload|thumb)\.wikimedia\.org)\/[\w./%(),!:;=@+~-]+$/.test(v) ? v : "";
    const allowed = film ? ["PLANNING", "COMPLETED"] : STATUS_ORDER.concat("REPEATING");
    if (!allowed.includes(x.status) || !str(x.titleText, 300)) return null;
    const a = x.airing && typeof x.airing === "object" && num(x.airing.airingAt, 1e11) ? { episode: num(x.airing.episode, 1e5), airingAt: num(x.airing.airingAt, 1e11), day: true } : null;
    const total = film ? 1 : num(x.total, 1e5) || null, p = film ? +(x.status === "COMPLETED") : num(x.progress, 1e5);
    return {
      id, type: x.type, format: film ? "MOVIE" : "SHOW", titleText: str(x.titleText, 300), cover: pic(x.cover), banner: pic(x.banner),
      genres: (Array.isArray(x.genres) ? x.genres : []).filter(g => typeof g === "string").slice(0, 10).map(g => g.slice(0, 40)),
      total, progress: total ? Math.min(p, total) : p, status: x.status, score: num(x.score, 10), notes: str(x.notes, 5000),
      duration: num(x.duration, 1e4) || null, mediaStatus: MSTATUS[x.mediaStatus] ? x.mediaStatus : "FINISHED", year: num(x.year, 9999) || "", averageScore: num(x.averageScore, 100) || null, airing: a,
      ...(film ? {} : { aired: num(x.aired, 1e5), seasons: (Array.isArray(x.seasons) ? x.seasons : []).slice(0, 200).map(s => ({ n: num(s && s.n, 1e4), count: num(s && s.count, 1e4) })).filter(s => s.n && s.count) }),
      ...(film ? { page: str(x.page, 300) } : {}), volumes: 0, entryId: null, checked: 0, addedAt: num(x.addedAt, 9e15), updatedAt: Math.min(num(x.updatedAt, 9e15), Date.now()),
    };
  }
  async function importTv(file) {
    let list, days;
    try { if (file.size > 20e6) throw 0; const d = JSON.parse(await file.text()); if (d.app !== "kioku" || !Array.isArray(d.titles)) throw 0; list = d.titles; days = Array.isArray(d.days) ? d.days : []; }
    catch { toast("Questo file non è una copia di Kioku"); return; }
    reloadTv();
    const ids = [];
    let add = 0, upd = 0, same = 0, bad = 0;
    for (const x of list) {
      const e = cleanEntry(x); if (!e) { bad++; continue; }
      const old = lib[e.id];
      if (old && old.updatedAt >= e.updatedAt) { same++; continue; }
      if (old) upd++; else add++;
      lib[e.id] = e; ids.push(e.id);
    }
    const today = dayKey();
    store(daysKey(), [...new Set([...activeDays(), ...days.filter(x => typeof x === "string" && /^20\d\d-\d\d-\d\d$/.test(x) && x <= today)])].sort().slice(-800));
    saveTv(ids); keepStorage(); checkRewards(false); render(); refreshTv(false);
    toast([add ? `${add} ${add === 1 ? "titolo aggiunto" : "titoli aggiunti"}` : "", upd ? `${upd} ${upd === 1 ? "aggiornato" : "aggiornati"}` : "", bad ? `${bad} non validi` : ""].filter(Boolean).join(", ") || (same ? "La tua lista è già aggiornata" : "La copia è vuota"));
  }
  const keepStorage = () => { try { navigator.storage.persist().catch(() => {}); } catch {} };
  function tvFoldHTML() {
    const list = Object.values(tmLib()), last = load("kioku.tv.copy", 0);
    return foldHTML("tv", "Serie TV e film", list.length ? `${list.length} in lista` : "", `<p class="hint-small">Restano solo su questo dispositivo, senza accesso. Per non perderli o portarli su un altro, esporta una copia e importala lì.${isIOS() && !isStandalone() ? " Su iPhone installa prima Kioku nella schermata Home: Safari può cancellare i dati dei siti che non apri da un po'." : ""}</p>
      <div class="btnrow"><button type="button" class="btn mini-btn" data-action="tv-export">${ICON.share}Esporta</button><button type="button" class="btn mini-btn" data-action="tv-import">${ICON.download}Importa</button></div>
      ${list.length ? `<p class="hint-small">${last ? `Ultima copia: ${new Date(last).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" })}.` : "Non hai ancora fatto una copia."}</p>` : ""}
      <div class="btnrow"><button type="button" class="btn mini-btn ghost" data-action="tv-toggle">${ui.tv === false ? "Mostra serie e film" : "Nascondi serie e film"}</button></div>
      <p class="hint-small">Serie da <a href="https://www.tvmaze.com" target="_blank" rel="noopener">TVmaze</a>, film da <a href="https://it.wikipedia.org" target="_blank" rel="noopener">Wikipedia</a>, con licenza <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.it" target="_blank" rel="noopener">CC BY-SA</a>.</p>`);
  }

  /* ================= account AniList ================= */
  function authorizeUrl() {
    return CFG.anilistClientId ? `https://anilist.co/api/v2/oauth/authorize?client_id=${encodeURIComponent(CFG.anilistClientId)}&response_type=token` : "";
  }
  async function loginWithToken(raw) {
    let token = String(raw || "").trim();
    const m = token.match(/access_token=([^&\s]+)/); if (m) token = decodeURIComponent(m[1]);
    token = token.replace(/^Bearer\s+/i, "").replace(/\s+/g, "");
    if (token.length < 40) throw new Error("Il codice sembra incompleto: copialo tutto.");
    try {
      const d = await gql(Q_VIEWER, {}, { auth: true, token, ttl: 0 });
      const v = d.Viewer;
      auth = { token, exp: Date.now() + 360 * 864e5, user: { id: v.id, name: v.name, avatar: (v.avatar && (v.avatar.large || v.avatar.medium)) || "", url: v.siteUrl } };
      store(AUTH_KEY, auth);
      store(daysKey(), [...new Set([...activeDays(), ...load("kioku.days.v1.locale", [])])].sort().slice(-800)); // i giorni già contati senza accesso restano
    } catch (e) {
      throw new Error(e.message === "auth" ? "Codice non valido o scaduto. Riprova da \"Apri AniList\"." : "Non riesco a contattare AniList. Controlla la connessione.");
    }
    lib = withTv(load(libKey(), {}));
    queue = load(queueKey(), {}); touched.clear();
    syncState = "idle";
    await pullLibrary();
    checkLegacy();
    fetchActivity(true);
    initSeenSilently();
  }
  function logout() {
    auth = null; lib = withTv({}); queue = {};
    try { localStorage.removeItem(AUTH_KEY); } catch {}
    syncState = "off"; checkLegacy(); render();
  }
  function handleAuthExpired() {
    if (!auth) return;
    auth = null; lib = withTv({}); queue = {}; syncState = "off"; // la coda resta salvata per il prossimo accesso
    try { localStorage.removeItem(AUTH_KEY); } catch {}
    toast("Accesso scaduto: accedi di nuovo con AniList");
    setTimeout(render, 0);
  }

  function setSync(s) {
    syncState = s;
    document.querySelectorAll("[data-sync]").forEach(el => { el.dataset.sync = s; el.innerHTML = syncHTML(); });
  }
  function syncHTML() {
    const t = { syncing: "Sincronizzo…", ok: "Sincronizzato", idle: "Sincronizzato", offline: "Offline", err: "Riprovo a breve", auth: "Accedi di nuovo", off: "" }[syncState] || "";
    return `${ICON.cloud}<span>${esc(t)}</span>`;
  }

  const FRESH = 20e3; // per qualche istante AniList può rispondere con la lista di prima del salvataggio
  async function pullLibrary() {
    if (!auth) return;
    setSync("syncing");
    const uid = auth.user.id, startedAt = Date.now();
    try {
      const res = await Promise.all(["ANIME", "MANGA"].map(t => gql(Q_COLLECTION, { uid: auth.user.id, type: t }, { auth: true, ttl: 0 })));
      if (!auth || auth.user.id !== uid) return;
      const next = {};
      for (const d of res) for (const l of (d.MediaListCollection && d.MediaListCollection.lists) || []) for (const en of l.entries || []) {
        if (!en.media) continue;
        remember([en.media]);
        next[en.mediaId] = {
          ...snapshotMedia(en.media), entryId: en.id, status: en.status, progress: en.progress || 0, volumes: en.progressVolumes || 0,
          score: Math.round(en.score || 0), notes: en.notes || "", updatedAt: (en.updatedAt || 0) * 1000, addedAt: (en.createdAt || 0) * 1000,
        };
      }
      for (const [id, job] of Object.entries(queue)) {
        if (job.op === "save" && lib[id]) next[id] = { ...lib[id], entryId: (next[id] && next[id].entryId) || lib[id].entryId };
        if (job.op === "delete") delete next[id];
      }
      for (const [id, t] of touched) {
        if (t < startedAt - FRESH) continue;
        if (lib[id]) next[id] = { ...lib[id], entryId: lib[id].entryId || (next[id] && next[id].entryId) };
        else delete next[id];
      }
      // stesso caso dopo una ricarica: il titolo appena aggiunto non deve sparire
      for (const [id, e] of Object.entries(lib)) if (!next[id] && e.updatedAt > startedAt - FRESH) next[id] = e;
      lib = withTv(next); saveLib();
      setSync(Object.keys(queue).length ? "syncing" : "ok");
      if (Object.keys(queue).length) scheduleFlush(200);
      checkRewards(false);
    } catch (e) {
      setSync(e.message === "offline" ? "offline" : e.message === "auth" ? "auth" : "err");
    }
    refreshAfterPull();
  }
  // Non ricostruisce un campo in cui l'utente sta scrivendo
  function refreshAfterPull() {
    if (!detailEl.hidden) {
      const box = $("#d-track");
      if (!(box && box.contains(document.activeElement) && document.activeElement.matches("input,textarea"))) rerenderTrack();
    } else if (ui.tab === "search") { applySkin(); if (!ui.q && !ui.genre) renderSearchResults(); else updateBadges(); }
    else render();
  }

  // Richieste che AniList rifiuterà sempre: riprovarle bloccherebbe tutta la coda
  const isPermanent = e => [400, 404, 422].includes(e.status);
  let rejected = new Set();
  let flushTimer = null, flushing = false;
  function scheduleFlush(d = 900) { clearTimeout(flushTimer); flushTimer = setTimeout(flush, d); }
  async function flush() {
    if (flushing || !auth) return;
    if (!navigator.onLine) { setSync("offline"); return; }
    const ids = Object.keys(queue); if (!ids.length) return;
    flushing = true; setSync("syncing");
    let failed = null;
    for (const id of ids) {
      const job = queue[id]; if (!job) continue;
      try {
        if (job.op === "save") {
          const e = lib[id];
          if (e) {
            const vars = { mediaId: +id, status: e.status, progress: e.progress || 0 };
            // Voto e note solo se cambiati qui: il voto locale è arrotondato e rovinerebbe un 85/100
            if (job.score) vars.scoreRaw = Math.round((e.score || 0) * 10);
            if (job.notes) vars.notes = e.notes || "";
            if (job.volumes) vars.progressVolumes = e.volumes || 0;
            const r = await gql(M_SAVE, vars, { auth: true, mutation: true });
            if (r && r.SaveMediaListEntry && lib[id]) { lib[id].entryId = r.SaveMediaListEntry.id; saveLib(); }
          }
        } else if (job.op === "delete") {
          let eid = job.entryId;
          if (!eid) { const r = await gql(Q_ENTRY_ID, { uid: auth.user.id, mid: +id }, { auth: true, ttl: 0 }).catch(() => null); eid = r && r.MediaList && r.MediaList.id; }
          if (eid) await gql(M_DELETE, { id: eid }, { auth: true, mutation: true });
        }
        touched.set(id, Date.now());
        if (queue[id] === job) { delete queue[id]; saveQueue(); }
      } catch (e) {
        if (!isPermanent(e)) { failed = e; break; }
        if (queue[id] === job) { delete queue[id]; saveQueue(); }
        if (job.op === "save") { rejected.add(+id); toast(`AniList ha rifiutato la modifica a ${(lib[id] && lib[id].titleText) || "un titolo"}`); }
      }
    }
    flushing = false;
    if (failed) {
      setSync(failed.message === "offline" ? "offline" : failed.message === "auth" ? "auth" : "err");
      if (failed.message !== "auth") scheduleFlush(15000);
    } else if (Object.keys(queue).length) scheduleFlush(300);
    else setSync("ok");
  }
  function enqueue(id, op, extra = {}) {
    const prev = queue[id], job = { op, t: Date.now(), ...extra };
    if (op === "save" && prev) {
      job.score = job.score || prev.op === "delete" || !!prev.score;
      job.notes = job.notes || prev.op === "delete" || !!prev.notes;
      job.volumes = job.volumes || prev.op === "delete" || !!prev.volumes;
    }
    queue[id] = job; touched.set(String(id), Date.now()); saveQueue(); scheduleFlush();
  }

  /* --- lista salvata sul telefono dalla versione precedente --- */
  function legacyEntries() { const l = load(LEGACY_LIB_KEY, {}); return Object.values(l || {}).filter(e => e && e.id && STATUS[e.status]); }
  function checkLegacy() {
    const l = legacyEntries();
    legacyCount = auth ? l.filter(e => !lib[e.id]).length : l.length;
  }
  let importing = false;
  async function importLegacy() {
    if (!auth || importing) return;
    const todo = legacyEntries().filter(e => !lib[e.id]);
    if (!todo.length) { try { localStorage.removeItem(LEGACY_LIB_KEY); } catch {} checkLegacy(); render(); return; }
    importing = true; let n = 0, fails = 0; rejected = new Set();
    for (const e of todo) {
      lib[e.id] = { ...e, entryId: null, updatedAt: Date.now() };
      queue[e.id] = { op: "save", t: Date.now(), score: e.score > 0, notes: !!e.notes };
      n++;
    }
    saveLib(); saveQueue(); render();
    toast(`Importo ${n} titoli su AniList…`);
    await flush();
    while (Object.keys(queue).length && auth && syncState !== "auth") { await wait(1500); await flush(); if (syncState === "offline" || (syncState === "err" && ++fails > 20)) break; }
    importing = false;
    if (auth && !Object.keys(queue).length) {
      const left = todo.filter(e => rejected.has(+e.id)); // i titoli rifiutati restano sul telefono
      if (left.length) { left.forEach(e => delete lib[e.id]); saveLib(); store(LEGACY_LIB_KEY, Object.fromEntries(left.map(e => [e.id, e]))); }
      else try { localStorage.removeItem(LEGACY_LIB_KEY); } catch {}
      toast(`${n - left.length} titoli importati su AniList`);
    }
    checkLegacy(); checkRewards(false); render();
  }

  /* ================= libreria ================= */
  function snapshotMedia(m) {
    return {
      id: m.id, type: m.type, format: m.format, countryOfOrigin: m.countryOfOrigin, titleText: titleOf(m),
      cover: coverOf(m), banner: m.bannerImage || "", genres: m.genres || [], total: totalOf(m),
      duration: m.duration || null, mediaStatus: m.status, year: yearOf(m), averageScore: m.averageScore || null,
      airing: m.nextAiringEpisode ? { episode: m.nextAiringEpisode.episode, airingAt: m.nextAiringEpisode.airingAt, ...(m.nextAiringEpisode.day ? { day: true } : {}) } : null,
      ...(m.seasons ? { seasons: m.seasons, aired: m.aired } : {}), ...(m.page ? { page: m.page } : {}), ...(isTm(m) && m.description !== undefined ? { checked: Date.now() } : {}),
    };
  }
  function setEntry(m, patch, opts = {}) {
    if (!auth && !isTmId(m.id)) { openLoginSheet(); return null; }
    const before = opts.silent ? null : computeStats();
    const prev = lib[m.id];
    const base = prev || { ...(m.title ? snapshotMedia(m) : m), status: "PLANNING", progress: 0, volumes: 0, score: 0, notes: "", addedAt: Date.now(), entryId: null };
    const fresh = m.title ? snapshotMedia(m) : {};
    const e = { ...base, ...fresh, ...patch, updatedAt: Date.now() };
    if (e.total && e.progress > e.total) e.progress = e.total;
    if (e.progress < 0) e.progress = 0;
    lib[m.id] = e; if (isTmId(m.id)) saveTv([m.id]); else saveLib();
    if (isTmId(m.id)) { if (!prev) keepStorage(); } else if (!opts.noSync) enqueue(m.id, "save", { score: "score" in patch, notes: "notes" in patch, volumes: "volumes" in patch });
    markActiveToday();
    if (before) {
      const after = computeStats();
      e._xp = after.xp - before.xp;
      checkRewards(true, after);
    }
    return e;
  }
  function removeEntry(id) {
    const e = lib[id]; if (!e) return;
    delete lib[id]; if (isTmId(id)) saveTv([id]); else saveLib();
    if (!isTmId(id)) enqueue(id, "delete", { entryId: e.entryId || null });
    checkRewards(false);
  }

  function plusOne(id) {
    const e = lib[id]; if (!e) return;
    if (!canPlus(e)) {
      const last = latestOf(e);
      toast(e.total && e.progress >= e.total || e.status === "COMPLETED" ? "Lo hai già finito" : last ? `Sei in pari: è uscito fino ${isManga(e) ? "al " : progText(e, last).startsWith("stag") ? "a " : "all'"}${progText(e, last)}` : "Non è ancora uscito");
      return;
    }
    const next = (e.progress || 0) + 1;
    const patch = { progress: next };
    if (e.status === "PLANNING" || e.status === "PAUSED" || e.status === "DROPPED") patch.status = "CURRENT";
    if (e.total && next >= e.total) { patch.progress = e.total; patch.status = "COMPLETED"; }
    const ne = setEntry(e, patch); if (!ne) return;
    if (ne.status === "COMPLETED" && e.status !== "COMPLETED") toast(`${shortTitle(ne)} ${ne.type === "FILM" ? "visto" : "completato"}!`, ne._xp);
    else toast(`${shortTitle(ne)}, ${progText(ne, ne.progress)}`, ne._xp);
    refreshViews();
  }

  /* Ultimo episodio o capitolo uscito. Per i manga in corso AniList non lo dice:
     si guarda dove sono arrivati i lettori che hanno aggiornato di recente. */
  const LATEST_KEY = "kioku.latest.v1", LATEST_TTL = 3 * 3600e3;
  const latest = load(LATEST_KEY, {}); // id: { n, t }, n null se i dati non bastano
  function guessLatest(progress) {
    const p = progress.filter(n => n > 0).sort((a, b) => b - a);
    if (p.length < 8) return null;
    const n = p[2]; // i primi due possono essere numeri scritti a caso
    if (p.filter(x => Math.abs(x - n) <= 1).length < 4) return null;
    return p.includes(n + 1) ? n + 1 : n;
  }
  // null = non si sa
  function latestOf(e) {
    if (isTm(e)) {
      if (e.airing && e.airing.airingAt * 1000 <= Date.now()) return e.airing.episode;
      if (e.mediaStatus === "NOT_YET_RELEASED") return 0;
      return e.total || e.aired || null;
    }
    if (e.mediaStatus === "NOT_YET_RELEASED") return 0;
    if (e.type === "ANIME" && e.airing) return e.airing.airingAt * 1000 <= Date.now() ? e.airing.episode : e.airing.episode - 1;
    if (e.mediaStatus === "FINISHED" && e.total) return e.total;
    const g = latest[e.id]; return g && g.n ? (e.total ? Math.min(g.n, e.total) : g.n) : null;
  }
  const needsLatest = e => !isTm(e) && e.mediaStatus !== "NOT_YET_RELEASED" && !(e.type === "ANIME" && e.airing) && !(e.mediaStatus === "FINISHED" && e.total);
  async function fetchLatest(list, force) {
    const ids = list.filter(e => needsLatest(e) && (force || !latest[e.id] || Date.now() - latest[e.id].t > LATEST_TTL)).map(e => e.id).slice(0, 15);
    if (!ids.length) return false;
    const d = await gql(`query { ${ids.map(id => `m${id}: Page(perPage: 50) { mediaList(mediaId: ${id}, status: CURRENT, sort: UPDATED_TIME_DESC) { progress } }`).join(" ")} }`, {}, { ttl: 0 });
    for (const id of ids) if (d["m" + id]) latest[id] = { n: guessLatest((d["m" + id].mediaList || []).map(x => x.progress)), t: Date.now() };
    store(LATEST_KEY, latest);
    return true;
  }
  const airingRank = e => (e.status === "CURRENT" ? 0 : 2) + (e.mediaStatus === "RELEASING" ? 0 : 1);
  let latestBusy = false;
  async function refreshLatest(force) {
    if (latestBusy) return;
    latestBusy = true;
    try {
      const mine = entries().filter(e => e.status === "CURRENT" || e.status === "REPEATING").sort((a, b) => b.updatedAt - a.updatedAt);
      if (await fetchLatest(mine, force) && (ui.tab === "list" || ui.tab === "discover") && detailEl.hidden) refreshViews();
    } catch {}
    latestBusy = false;
  }
  async function refreshAiring(force) {
    refreshLatest(force); refreshTv(force);
    const ids = entries().filter(e => !isTm(e) && (e.status === "CURRENT" || e.status === "PLANNING" || e.mediaStatus === "RELEASING" || e.mediaStatus === "NOT_YET_RELEASED"))
      .sort((a, b) => airingRank(a) - airingRank(b) || b.updatedAt - a.updatedAt).map(e => e.id).slice(0, 50);
    if (!ids.length) return;
    const last = load("kioku.refresh", 0);
    if (!force && Date.now() - last < 30 * 60e3) return;
    try {
      const d = await gql(Q_REFRESH, { ids }, { ttl: 0 });
      (d.Page.media || []).forEach(m => {
        const e = lib[m.id]; if (!e) return;
        e.mediaStatus = m.status;
        e.total = (e.type === "MANGA" ? m.chapters : m.episodes) || e.total || null;
        e.airing = m.nextAiringEpisode ? { episode: m.nextAiringEpisode.episode, airingAt: m.nextAiringEpisode.airingAt } : null;
      });
      saveLib(); store("kioku.refresh", Date.now());
      if ((ui.tab === "list" || ui.tab === "discover") && detailEl.hidden) render();
    } catch {}
  }

  /* ================= ricompense: calcolo ================= */
  function activeDays() { return new Set(load(daysKey(), [])); }
  function markActiveToday() {
    const s = activeDays(); const k = dayKey();
    if (!s.has(k)) { s.add(k); store(daysKey(), [...s].sort().slice(-800)); }
  }
  async function fetchActivity(force) {
    if (!auth) return;
    const last = load("kioku.act." + auth.user.id, 0);
    if (!force && Date.now() - last < 60 * 60e3) return;
    try {
      const s = activeDays();
      for (let page = 1; page <= 4; page++) {
        const d = await gql(Q_ACTIVITY, { uid: auth.user.id, page }, { auth: true, ttl: 0 });
        (d.Page.activities || []).forEach(a => { if (a && a.createdAt) s.add(dayKey(new Date(a.createdAt * 1000))); });
        if (!d.Page.pageInfo.hasNextPage) break;
        await wait(400);
      }
      store(daysKey(), [...s].sort().slice(-800));
      store("kioku.act." + auth.user.id, Date.now());
      checkRewards(false);
      if (ui.tab === "profile" && detailEl.hidden) render();
    } catch {}
  }
  function streaks(days) {
    const has = d => days.has(dayKey(d));
    const d = new Date(); let cur = 0;
    if (!has(d)) d.setDate(d.getDate() - 1);
    while (has(d)) { cur++; d.setDate(d.getDate() - 1); }
    const sorted = [...days].sort(); let best = 0, run = 0, prev = null;
    for (const k of sorted) {
      const t = new Date(k + "T12:00:00");
      run = prev && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1;
      best = Math.max(best, run); prev = t;
    }
    return { cur, best: Math.max(best, cur) };
  }
  const xpForLevel = L => 50 * L * (L - 1);
  const levelFor = xp => Math.max(1, Math.floor((1 + Math.sqrt(1 + 4 * xp / 50)) / 2));
  function computeStats() {
    const c = { eps: 0, chaps: 0, titles: 0, completed: 0, films: 0, shows: 0, rated: 0, manhwa: 0, minutes: 0, gDone: {}, gAll: {}, genres: 0 };
    let xp = 0;
    const gset = new Set();
    for (const e of entries()) {
      c.titles++; xp += XP.inList;
      const p = e.progress || 0;
      if (e.type === "ANIME") { c.eps += p; xp += p * XP.episode; c.minutes += p * (e.duration || 24); }
      else if (isTm(e)) { if (e.type === "SHOW") c.eps += p; xp += p * XP.episode; c.minutes += p * (e.duration || (e.type === "FILM" ? 110 : 45)); }
      else { c.chaps += p; xp += p * XP.chapter; }
      if (e.score > 0) { c.rated++; xp += XP.rated; }
      if (e.type === "MANGA" && e.countryOfOrigin === "KR" && (p > 0 || e.status === "COMPLETED")) c.manhwa++;
      if (p > 0 || e.status === "COMPLETED") (e.genres || []).forEach(g => gset.add(g));
      (e.genres || []).forEach(g => { c.gAll[g] = (c.gAll[g] || 0) + 1; });
      if (e.status === "COMPLETED") {
        c.completed++; xp += XP.completed;
        if (e.format === "MOVIE") c.films++;
        if (e.type === "SHOW") c.shows++;
        (e.genres || []).forEach(g => { c.gDone[g] = (c.gDone[g] || 0) + 1; });
      }
    }
    c.genres = gset.size;
    const days = activeDays();
    xp += days.size * XP.activeDay;
    const st = streaks(days);
    const level = levelFor(xp);
    const s = { xp, level, c, streak: st.cur, best: st.best, activeDays: days.size };
    s.into = xp - xpForLevel(level);
    s.need = xpForLevel(level + 1) - xpForLevel(level);
    s.rank = RANKS.filter(r => level >= r[0]).pop()[1];
    s.kept = new Set((load(seenKey(), null) || {}).unlocks || []); // un premio guadagnato resta tuo
    s.badges = new Set(BADGES.filter(b => b.val(s) >= b.goal).map(b => b.id));
    s.unlocks = new Set([...SKINS, ...FRAMES].filter(u => isUnlocked(u, s)).map(u => u.id));
    s.mascot = MASCOT.filter(m => level >= m.level).length - 1;
    return s;
  }
  function isUnlocked(u, s) {
    if (!u.req || s.kept.has(u.id)) return true;
    if (u.req.level) return s.level >= u.req.level;
    if (u.req.badge) return s.badges.has(u.req.badge);
    return false;
  }
  function reqText(u) {
    if (!u.req) return "";
    if (u.req.level) return `Livello ${u.req.level}`;
    const b = BADGES.find(x => x.id === u.req.badge);
    return b ? `Medaglia "${b.name}"` : "";
  }

  // Cosa manca a un premio, in parole
  function missingText(u, s) {
    if (u.req.level) return `Si sblocca al livello ${u.req.level}: mancano ${nf(xpForLevel(u.req.level) - s.xp)} XP`;
    const b = BADGES.find(x => x.id === u.req.badge);
    return `${b.desc}: sei a ${nf(Math.min(b.val(s), b.goal))} su ${nf(b.goal)}`;
  }
  function nextRewardText(s) {
    const next = [...SKINS.map(u => [u, "tema"]), ...FRAMES.map(u => [u, "cornice"])].filter(([u]) => u.req && u.req.level && !isUnlocked(u, s)).sort((a, b) => a[0].req.level - b[0].req.level)[0];
    if (next) return `Al livello ${next[0].req.level} ricevi: ${next[1]} ${next[0].name}`;
    return s.unlocks.size < SKINS.length + FRAMES.length ? "I prossimi premi arrivano con le medaglie" : "Hai sbloccato tutti i temi e le cornici";
  }
  const newRewards = () => load(newKey(), []);
  function setNewRewards(ids) { store(newKey(), ids); markNew(); }
  function markNew() {
    const b = document.querySelector('.tabbar [data-tab="profile"]'), has = newRewards().length > 0;
    b.classList.toggle("has-new", has);
    if (has) b.setAttribute("aria-label", "Profilo, nuovi premi"); else b.removeAttribute("aria-label");
  }

  function initSeenSilently() {
    if (!load(seenKey(), null)) checkRewards(false);
  }
  function checkRewards(celebrate, s = computeStats()) {
    const seen = load(seenKey(), null);
    const now = { level: s.level, badges: [...s.badges], unlocks: [...s.unlocks], mascot: s.mascot };
    if (!seen) { store(seenKey(), now); setNewRewards([...SKINS, ...FRAMES].filter(u => u.req && s.unlocks.has(u.id)).map(u => u.id)); return; }
    const newBadges = BADGES.filter(b => s.badges.has(b.id) && !seen.badges.includes(b.id));
    const newUnlocks = [...SKINS, ...FRAMES].filter(u => s.unlocks.has(u.id) && !seen.unlocks.includes(u.id));
    const levelUp = s.level > seen.level;
    const evolved = s.mascot > (seen.mascot || 0);
    store(seenKey(), { level: Math.max(s.level, seen.level), badges: [...new Set([...seen.badges, ...now.badges])], unlocks: [...new Set([...seen.unlocks, ...now.unlocks])], mascot: Math.max(s.mascot, seen.mascot || 0) });
    if (newUnlocks.length) setNewRewards([...new Set([...newRewards(), ...newUnlocks.map(u => u.id)])]);
    if (celebrate && (levelUp || newBadges.length || newUnlocks.length)) celebrateRewards({ s, levelUp, newBadges, newUnlocks, evolved });
  }

  /* --- grafica: mascotte, avatar, medaglie --- */
  const skinVars = k => `--a:${k.sw[0]};--b:${k.sw[1]}`;
  // Miniatura dell'app con i colori veri del tema
  const previewHTML = k => `<span class="pv${k.id === "sakura" ? "" : k.id === "lavanda" ? " lavanda" : " tinted"}" style="${skinVars(k)}" aria-hidden="true"><i class="pv-t"></i><i class="pv-c"></i><i class="pv-l"></i><i class="pv-l"></i><i class="pv-b"></i></span>`;
  const frameNow = () => { const f = FRAMES.find(x => x.id === ui.frame); return f && hasProfile() && isUnlocked(f, computeStats()) ? f.id : "none"; };
  function mascotSVG(stage, size = 120) {
    const gold = stage >= 3;
    const body = stage === 0 ? "var(--card-2)" : gold ? "#FFC94A" : "var(--accent)";
    const rib = stage === 0 ? "var(--line)" : "rgba(0,0,0,.18)";
    const cap = "var(--cap)";
    const eyes = stage === 0
      ? '<path d="M44 74q6 5 12 0M64 74q6 5 12 0" stroke="#2A2235" stroke-width="3.2" fill="none" stroke-linecap="round"/>'
      : '<circle cx="50" cy="72" r="5.2" fill="#2A2235"/><circle cx="70" cy="72" r="5.2" fill="#2A2235"/><circle cx="51.8" cy="70.2" r="1.8" fill="#fff"/><circle cx="71.8" cy="70.2" r="1.8" fill="#fff"/>';
    const mouth = stage === 0 ? "" : '<path d="M55 83q5 5 10 0" stroke="#2A2235" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
    const cheeks = stage >= 2 ? '<ellipse cx="42" cy="82" rx="5" ry="3" fill="#FF8FB1" opacity=".75"/><ellipse cx="78" cy="82" rx="5" ry="3" fill="#FF8FB1" opacity=".75"/>' : "";
    const tassel = stage >= 2 ? `<path d="M60 124v10" stroke="${gold ? "#E0592B" : "var(--violet)"}" stroke-width="3" stroke-linecap="round"/><path d="M55 134h10l-2 8h-6z" fill="${gold ? "#E0592B" : "var(--violet)"}"/>` : '<path d="M60 124v6" stroke="#2A2235" stroke-width="3" stroke-linecap="round"/>';
    const glow = stage >= 1 ? `<circle cx="60" cy="74" r="56" fill="${gold ? "#FFC94A" : "var(--accent)"}" opacity=".16"/><circle cx="60" cy="74" r="44" fill="${gold ? "#FFC94A" : "var(--accent)"}" opacity=".14"/>` : "";
    const crown = gold ? '<path d="M44 20l5-11 6 8 5-11 5 11 6-8 5 11z" fill="#FFC94A" stroke="#B7791F" stroke-width="1.5" stroke-linejoin="round"/>' : "";
    const sparks = stage >= 2 ? `<g fill="${gold ? "#FFE08A" : "var(--accent)"}"><path d="M16 40l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M102 30l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z"/><path d="M104 98l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z"/></g>` : "";
    return `<svg class="mascot" viewBox="0 0 120 146" width="${size}" height="${size * 146 / 120}" aria-hidden="true">
      ${glow}${sparks}
      <path d="M60 0v20" stroke="var(--muted)" stroke-width="2"/>
      ${crown}
      <rect x="40" y="20" width="40" height="10" rx="3" fill="${cap}"/>
      <ellipse cx="60" cy="76" rx="40" ry="46" fill="${body}"/>
      <g stroke="${rib}" stroke-width="2" fill="none"><path d="M24 52q36 8 72 0"/><path d="M21 76q39 8 78 0"/><path d="M24 100q36 8 72 0"/></g>
      <ellipse cx="46" cy="56" rx="8" ry="14" fill="#fff" opacity="${stage === 0 ? 0.05 : 0.18}"/>
      ${eyes}${mouth}${cheeks}
      <rect x="42" y="117" width="36" height="9" rx="3" fill="${cap}"/>
      ${tassel}
    </svg>`;
  }
  function avatarHTML(size = 76) {
    const img = auth && auth.user && auth.user.avatar ? `<img src="${esc(auth.user.avatar)}" alt="">` : `<span class="ava-ph">${esc((auth && auth.user && auth.user.name || "Kioku").slice(0, 1).toUpperCase())}</span>`;
    return `<span class="ava" data-frame="${frameNow()}" style="--s:${size}px">${img}</span>`;
  }
  function badgeHTML(b, s) {
    const got = s.badges.has(b.id);
    const v = Math.min(b.val(s), b.goal);
    return `<div class="badge ${got ? "got" : ""}" title="${esc(b.desc)}">
      <span class="medal"><span>${b.g}</span></span>
      <b>${esc(b.name)}</b>
      <small>${got ? esc(b.desc) : `${nf(v)} / ${nf(b.goal)}`}</small>
    </div>`;
  }

  /* --- festeggiamenti --- */
  const celebEl = $("#celebrate");
  function celebrateRewards({ s, levelUp, newBadges, newUnlocks, evolved }) {
    const items = [];
    newBadges.forEach(b => items.push(`<div class="cel-item"><span class="medal got"><span>${b.g}</span></span><div><b>Medaglia: ${esc(b.name)}</b><small>${esc(b.desc)}</small></div></div>`));
    newUnlocks.forEach(u => {
      const isSkin = SKINS.includes(u);
      items.push(`<div class="cel-item">${isSkin ? `${previewHTML(u)}` : `<span class="ava mini" data-frame="${u.id}" style="--s:44px"><span class="ava-ph"></span></span>`}
        <div><b>${isSkin ? "Nuovo tema" : "Nuova cornice"}: ${esc(u.name)}</b><small>${isSkin ? "Colora tutta l'app" : "Per il tuo avatar"}</small></div>
        <button type="button" class="btn mini-btn" data-${isSkin ? "skin" : "frame"}="${u.id}" data-close-cel>Usa</button></div>`);
    });
    celebEl.innerHTML = `<div class="cel-card" role="dialog" aria-modal="true" aria-label="Ricompense">
      <canvas id="confetti" aria-hidden="true"></canvas>
      ${levelUp ? `<div class="cel-level"><span>Livello</span><b>${s.level}</b></div><h2>${esc(s.rank)}</h2><p>${evolved ? `La tua lanterna si è evoluta: <b>${esc(MASCOT[s.mascot].name)}</b>!` : `Hai raggiunto il livello ${s.level}. Continua così!`}</p>${evolved ? `<div class="cel-mascot">${mascotSVG(s.mascot, 96)}</div>` : ""}`
        : `<h2>${newBadges.length ? "Nuova medaglia!" : "Nuova ricompensa!"}</h2>`}
      ${items.length ? `<div class="cel-list">${items.join("")}</div>` : ""}
      <button type="button" class="btn primary" data-close-cel style="width:100%">Fantastico</button>
    </div>`;
    celebEl.hidden = false;
    if ("vibrate" in navigator) try { navigator.vibrate(30); } catch {}
    confetti($("#confetti"));
  }
  function confetti(canvas) {
    if (!canvas || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width = canvas.offsetWidth * 2, H = canvas.height = canvas.offsetHeight * 2;
    const cs = getComputedStyle(document.documentElement);
    const cols = [cs.getPropertyValue("--accent"), cs.getPropertyValue("--violet"), "#FFC94A", "#3FD69B", "#fff"].map(x => x.trim());
    const ps = Array.from({ length: 90 }, () => ({ x: W / 2, y: H * 0.32, vx: (Math.random() - .5) * 22, vy: -Math.random() * 20 - 6, r: Math.random() * 6 + 4, c: cols[Math.floor(Math.random() * cols.length)], a: Math.random() * 6, va: (Math.random() - .5) * .4 }));
    let f = 0;
    (function tick() {
      ctx.clearRect(0, 0, W, H);
      ps.forEach(p => { p.vy += .7; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.a += p.va; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore(); });
      if (++f < 110 && !celebEl.hidden) requestAnimationFrame(tick); else ctx.clearRect(0, 0, W, H);
    })();
  }
  celebEl.addEventListener("click", ev => {
    if (ev.target === celebEl || ev.target.closest("[data-close-cel]")) { celebEl.hidden = true; celebEl.innerHTML = ""; }
  });

  /* --- temi --- */
  const darkMq = window.matchMedia("(prefers-color-scheme: dark)");
  darkMq.addEventListener("change", () => applySkin());
  function applySkin() {
    document.documentElement.dataset.mode = ui.mode === "auto" ? (darkMq.matches ? "dark" : "light") : ui.mode;
    const s = hasProfile() ? computeStats() : null;
    const skin = SKINS.find(x => x.id === ui.skin);
    const ok = skin && (!skin.req || (s && isUnlocked(skin, s)));
    document.documentElement.dataset.skin = ok ? skin.id : "sakura";
    markNew();
    const c = (getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    const rgb = getComputedStyle(document.body).backgroundColor.startsWith("color(") ? c.map(x => Math.round(x * 255)) : c;
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta && rgb.length === 3) meta.setAttribute("content", `rgb(${rgb.join(",")})`);
  }

  /* ================= installazione (Android / iPhone) ================= */
  let deferredInstall = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredInstall = e; if (detailEl.hidden && (ui.tab === "discover" || ui.tab === "profile")) render(); });
  window.addEventListener("appinstalled", () => { deferredInstall = null; toast("Kioku installata!"); render(); });
  const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isAndroid = () => /android/i.test(navigator.userAgent);
  function installBanner(force) {
    if (isStandalone() || (!force && ui.installHidden)) return "";
    let body = "";
    if (deferredInstall) body = `<p>Kioku può stare nella schermata Home, come un'app.</p><button class="btn mini-btn" type="button" data-action="install">${ICON.download}Installa</button>`;
    else if (isIOS()) body = `<p>Per installarla tocca ${ICON.share.replace("<svg", '<svg class="inl"')} <b>Condividi</b>, poi <b>Aggiungi alla schermata Home</b>.</p>`;
    else if (isAndroid()) body = `<p>Per installarla apri il menu <b>⋮</b> di Chrome e scegli <b>Installa app</b>.</p>`;
    else return force ? `<div class="install"><p>Su iPhone apri Kioku in Safari, tocca Condividi e poi Aggiungi alla schermata Home. Su Android aprila in Chrome, apri il menu ⋮ e scegli Installa app.</p></div>` : "";
    return `<div class="install"><div>${body}</div>${force ? "" : `<button class="x" type="button" data-action="hide-install" aria-label="Chiudi">×</button>`}</div>`;
  }

  /* ================= componenti ================= */
  function posterHTML(m, opts = {}) {
    const e = lib[m.id];
    const cov = coverOf(m) || (e && e.cover) || "";
    const t = titleOf(m);
    const score = m.averageScore || (e && e.averageScore);
    const onlyProgress = opts.progress && e;
    const bar = onlyProgress && e.total ? `<span class="mini-bar"><span style="width:${Math.min(100, Math.round(e.progress / e.total * 100))}%"></span></span>` : "";
    const sub = onlyProgress && isTm(e) && e.airing && !canPlus(e) ? `${progText(e, e.airing.episode)} ${when(e.airing)}` : onlyProgress ? `${progText(e, e.progress)}${e.total && e.type !== "SHOW" ? " di " + e.total : ""}`
      : "";
    const meta = onlyProgress ? "" : [score ? "★\u00a0" + (score / 10).toFixed(1).replace(".", ",") : "", yearOf(m) || (e && e.year)].filter(Boolean).map(x => `<span>${x}</span>`).join("");
    return `<button type="button" class="poster" data-open="${m.id}">
      <span class="art">
        ${cov ? `<img src="${esc(cov)}" alt="" loading="lazy" decoding="async" style="background:${esc((m.coverImage && m.coverImage.color) || "var(--card)")}">` : ""}
        ${e && !onlyProgress && !opts.plain ? `<span class="badge-lib s-${e.status}" title="${esc(statusLabel(e.status, e))}">${ICON.check}</span>` : ""}
        ${bar}
      </span>
      <span class="t">${esc(t)}</span>
      ${sub || meta ? `<span class="s">${sub ? esc(sub) : meta}</span>` : ""}
    </button>`;
  }
  function railHTML(title, items, opts = {}) {
    if (!items || !items.length) return "";
    return `<section class="rail"><div class="rail-h"><h3>${esc(title)}</h3></div>
      <div class="scroller">${items.map(m => posterHTML(m, opts)).join("")}</div></section>`;
  }
  const skeletonGrid = n => `<div class="grid">${'<div class="sk" style="aspect-ratio:2/3"></div>'.repeat(n)}</div>`;
  function errorHTML(err, retry) {
    const offline = err && err.message === "offline";
    return `<div class="msg"><h3>${offline ? "Sei offline" : "Non riesco a caricare i dati"}</h3>
      <p>${offline ? "Controlla la connessione e riprova." : esc(err && err.message || "Errore sconosciuto")}</p>
      <button class="btn primary" type="button" data-action="${retry}">Riprova</button></div>`;
  }
  function loginCardHTML() {
    return `<div class="login-card">
      ${mascotSVG(1, 104)}
      <h3>Accedi con AniList</h3>
      <p>La tua lista viene salvata sul tuo account AniList, gratis. Così la ritrovi su ogni dispositivo.</p>
      ${legacyCount ? `<p class="hl">Hai ${legacyCount} titoli salvati su questo telefono: dopo l'accesso potrai importarli.</p>` : ""}
      <button class="btn primary" type="button" data-action="login">Accedi con AniList</button>
    </div>`;
  }

  /* ================= viste ================= */
  const view = $("#view");
  let discoverData = null, discoverErr = null, discoverLoading = false;

  async function loadDiscover() {
    if (discoverLoading) return;
    discoverLoading = true; discoverErr = null;
    try {
      const s = currentSeason();
      discoverData = await gql(Q_DISCOVER, { season: s.season, year: s.year });
      Object.values(discoverData).forEach(p => remember(p && p.media));
    } catch (e) { discoverErr = e; }
    discoverLoading = false;
    if (ui.tab === "discover") render();
  }

  function levelChip() {
    const s = hasProfile() ? computeStats() : null;
    const lantern = `<span class="hang">${mascotSVG(s ? s.mascot : 1, 54)}</span>`;
    if (!s) return `<button type="button" class="lvl-chip" data-action="login"><b class="link">Accedi</b>${lantern}</button>`;
    return `<button type="button" class="lvl-chip" data-tab-go="profile" aria-label="Livello ${s.level}, ${s.streak} giorni di fila, vai al profilo">
      ${s.streak ? `<span class="fl">${ICON.flame}${s.streak}</span>` : ""}<span>Livello ${s.level}</span>${lantern}</button>`;
  }
  // C'è un prossimo episodio già uscito (o un prossimo capitolo) da segnare?
  const canPlus = e => { const last = latestOf(e); return e.status !== "COMPLETED" && !(e.total && e.progress >= e.total) && !(last !== null && e.progress >= last); };
  const shelves = () => [["trending", "Di tendenza"], ["season", "Questa stagione"], ["upcoming", "In arrivo"], ["manga", "Manga"], ["manhwa", "Manhwa"], ["topAnime", "Anime più amati"], ["topManga", "Manga più amati"], ...(tvOn() ? [["SHOW", "Serie TV"], ["FILM", "Film"]] : [])];

  // In alto una cosa sola: il prossimo episodio da vedere, o un titolo da scoprire
  function homeTopHTML() {
    const mine = entries().filter(e => tvOn() || !isTm(e));
    const current = mine.filter(e => e.status === "CURRENT" || e.status === "REPEATING").sort((a, b) => b.updatedAt - a.updatedAt);
    const next = current.find(canPlus);
    const file = next && fileForNext(next);
    const others = current.filter(e => e !== next).slice(0, 15);
    let focus = "";
    if (next) {
      focus = `<section class="focus pad">
        <button type="button" class="cov" data-open="${next.id}" aria-label="Apri ${esc(next.titleText)}">${next.cover ? `<img src="${esc(next.cover)}" alt="">` : ""}</button>
        <div class="tx"><p class="why">Riprendi da qui</p><h2>${esc(next.titleText)}</h2>
          <p>${progLong(next, next.progress + 1)}${next.total && next.type !== "SHOW" ? " di " + next.total : ""}</p>
          ${file ? `<button type="button" class="btn primary" data-read="${file.id}">${ICON.book}${file.page > 0 ? "Riprendi" : "Leggi"}</button>` : `<button type="button" class="btn primary" data-plus="${next.id}">${ICON.check}Segna ${isManga(next) ? "letto" : "visto"}</button>`}</div>
      </section>`;
    } else {
      const m = ((discoverData && discoverData.trending && discoverData.trending.media) || []).find(x => !lib[x.id]);
      if (m) focus = `<section class="focus pad">
        <button type="button" class="cov" data-open="${m.id}" aria-label="Apri ${esc(titleOf(m))}"><img src="${esc(coverOf(m))}" alt=""></button>
        <div class="tx"><p class="why">Il più seguito ora</p><h2>${esc(titleOf(m))}</h2>
          <p>${(m.genres || []).slice(0, 3).map(g => esc(GENRE_IT[g] || g)).join(", ")}</p>
          <button type="button" class="btn primary" data-open="${m.id}">Scopri di più</button></div>
      </section>`;
    }
    const planned = mine.filter(e => e.status === "PLANNING").sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 15);
    return focus + railHTML("Continua anche", others.map(e => mediaCache.get(e.id) || e), { progress: true }) + railHTML("Da iniziare", planned.map(e => mediaCache.get(e.id) || e), { plain: true });
  }
  function shelfHTML() {
    if (!shelves().some(s => s[0] === ui.shelf)) ui.shelf = "trending";
    const tv = ui.shelf === "SHOW" || ui.shelf === "FILM", st = tv && tvShelf[ui.shelf];
    if (tv && !st) loadTvShelf(ui.shelf);
    const items = tv ? (st && st.items) || [] : (discoverData && discoverData[ui.shelf] && discoverData[ui.shelf].media) || [];
    const body = tv && st && st.err ? errorHTML(st.err, "retry-shelf") : tv && !(st && st.items) ? `<div class="pad" style="margin-top:20px">${skeletonGrid(9)}</div>` : `<div class="grid pad" style="margin-top:20px">${items.map(m => posterHTML(m)).join("")}</div>`;
    return `<div class="tabs" role="group" aria-label="Categoria">${shelves().map(([id, name]) => `<button type="button" data-shelf="${id}" aria-pressed="${ui.shelf === id}">${name}</button>`).join("")}</div>
      ${body}`;
  }
  function renderDiscover() {
    const top = `<header class="topbar home"><h1 class="logo">Kioku</h1>${levelChip()}</header>`;
    if (!discoverData && !discoverLoading && !discoverErr) loadDiscover();
    view.innerHTML = `${top}<div id="home-top">${homeTopHTML()}</div>
      <section id="shelf" class="rail">${discoverData ? shelfHTML() : discoverErr ? errorHTML(discoverErr, "retry-discover") : `<div class="pad">${skeletonGrid(9)}</div>`}</section>
      ${discoverData ? installBanner() : ""}`;
  }

  /* --- cerca --- */
  let searchResults = null, searchErr = null, searchSeq = 0, searchTimer = null;
  /* Consigliati: si parte dai titoli preferiti della lista e si sommano i suggerimenti di AniList */
  const recs = {}; // per tipo: { key, items, personal, err, loading }
  function recSeeds(type) {
    return entries().filter(e => secOf(e) === type && (e.status === "CURRENT" || e.status === "COMPLETED" || e.status === "REPEATING"))
      .sort((a, b) => (b.score || 0) - (a.score || 0) || b.updatedAt - a.updatedAt).slice(0, 10).map(e => e.id);
  }
  async function loadRecs(type) {
    const ids = recSeeds(type), key = (auth ? auth.user.id : "-") + ":" + [...ids].sort().join();
    const old = recs[type];
    if (old && old.key === key && (old.items || old.loading || old.err)) return; // dopo un errore si riprova solo dal pulsante o riaprendo Cerca
    const rec = recs[type] = { key, loading: true };
    try {
      if (type === "SHOW" || type === "FILM") { const x = await tmRecs(type); rec.personal = x.personal; rec.items = remember(x.items); }
      else {
      const points = new Map(), found = new Map();
      if (ids.length) {
        const d = await gql(Q_RECS, { ids }, { ttl: 60 * 60e3 }).catch(e => { if (e.message === "offline") throw e; return null; });
        for (const m of (d && d.Page.media) || []) for (const n of (m.recommendations && m.recommendations.nodes) || []) {
          const x = n.mediaRecommendation;
          if (!x || x.isAdult || secOf(x) !== type || lib[x.id]) continue;
          found.set(x.id, x); points.set(x.id, (points.get(x.id) || 0) + Math.log2(2 + Math.max(0, n.rating || 0)));
        }
      }
      const items = [...found.values()].sort((a, b) => points.get(b.id) - points.get(a.id)).slice(0, 30);
      rec.personal = items.length >= 6;
      if (items.length < 12) { // lista vuota o ancora corta: completa con i titoli del momento
        for (const x of await searchMedia(type, { sort: ["TRENDING_DESC"] })) if (!found.has(x.id) && !lib[x.id] && items.length < 30) items.push(x);
      }
      rec.items = remember(items);
      }
    } catch (e) { rec.err = e; }
    rec.loading = false;
    if (recs[type] === rec && ui.tab === "search" && ui.searchType === type && !ui.q && !ui.genre) renderSearchResults();
  }
  function renderGenres() {
    const box = $("#genres"); if (!box) return;
    box.hidden = !!ui.q;
    const x = box.firstElementChild ? box.firstElementChild.scrollLeft : 0;
    box.innerHTML = `<div class="tabs" role="group" aria-label="Genere">${[["", "Consigliati"], ...(TM_SEARCH[ui.searchType] || SEARCH_GENRES.map(g => [g, GENRE_IT[g] || g]))].map(([g, n]) => `<button type="button" data-genre="${esc(g)}" aria-pressed="${ui.genre === String(g)}">${esc(n)}</button>`).join("")}</div>`;
    box.firstElementChild.scrollLeft = x;
    settleTabs();
  }
  async function runSearch() {
    const seq = ++searchSeq;
    renderGenres();
    if (!ui.q && !ui.genre) { searchResults = null; searchErr = null; renderSearchResults(); return; }
    searchErr = null;
    const box = $("#results"); if (box) box.innerHTML = skeletonGrid(9);
    try {
      const vars = { sort: ui.q ? ["SEARCH_MATCH", "POPULARITY_DESC"] : ["POPULARITY_DESC"] };
      if (ui.q) vars.s = ui.q;
      if (ui.genre) vars.genre = ui.genre;
      const found = await searchMedia(ui.searchType, vars);
      if (seq !== searchSeq) return;
      searchResults = remember(found);
    } catch (e) { if (seq !== searchSeq) return; searchErr = e; }
    renderSearchResults();
  }
  function renderSearchResults() {
    const box = $("#results"); if (!box) return;
    if (searchErr) { box.innerHTML = errorHTML(searchErr, "retry-search"); return; }
    if (!searchResults) {
      loadRecs(ui.searchType);
      const rec = recs[ui.searchType];
      box.innerHTML = rec.err ? errorHTML(rec.err, "retry-recs") : `<div><h2 class="sec-t">${!rec.items ? "Cerco qualcosa per te" : rec.personal ? "Consigliati per te" : "Popolari adesso"}</h2>${rec.personal ? `<p class="hint-small">In base ai titoli della tua lista</p>` : ""}</div>${rec.items ? `<div class="grid">${rec.items.map(m => posterHTML(m)).join("")}</div>` : skeletonGrid(9)}`;
      return;
    }
    if (!searchResults.length) { box.innerHTML = `<div class="msg"><h3>Nessun risultato</h3><p>Prova con il titolo originale o in inglese, oppure cerca in un'altra sezione.</p><div class="ext-links">${sections().filter(x => x[0] !== ui.searchType).map(([id, n]) => `<button type="button" class="btn" data-stype="${id}">Cerca in ${n}</button>`).join("")}</div></div>`; return; }
    box.innerHTML = `<div class="grid">${searchResults.map(m => posterHTML(m)).join("")}</div>`;
  }
  function renderSearch() {
    if (!sections().some(x => x[0] === ui.searchType)) ui.searchType = "ANIME";
    for (const k in recs) if (recs[k].err) delete recs[k];
    view.innerHTML = `<header class="topbar col">
        <h1 class="page-title">Cerca</h1>
        <label class="searchbox">${ICON.search}<input id="q" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="${{ SHOW: "Breaking Bad, Dark, Gomorra…", FILM: "Interstellar, Perfetti sconosciuti…" }[ui.searchType] || "One Piece, Frieren, Solo Leveling…"}" value="${esc(ui.q)}"><span class="sr">Cerca un titolo</span></label>
        ${segHTML("stype", ui.searchType)}
      </header>
      <div id="genres"></div>
      <div class="pad stack-v" id="results" style="padding-top:16px"></div>`;
    renderGenres();
    const q = $("#q");
    q.addEventListener("input", () => { ui.q = q.value.trim(); if (ui.q) ui.genre = ""; clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 380); });
    q.addEventListener("keydown", e => { if (e.key === "Enter") { clearTimeout(searchTimer); runSearch(); q.blur(); } });
    if (searchResults || searchErr) renderSearchResults(); else if (ui.q || ui.genre) runSearch(); else renderSearchResults();
  }

  /* --- la mia lista --- */
  function renderList() {
    if (!sections().some(x => x[0] === ui.listType)) ui.listType = "ANIME";
    const local = !!TM_SEARCH[ui.listType];
    if (!auth && !local) {
      view.innerHTML = `<header class="topbar${tvOn() ? " col" : ""}"><h1 class="page-title">La mia lista</h1>${tvOn() ? segHTML("ltype", ui.listType) : ""}</header><div class="pad" style="padding-top:20px">${loginCardHTML()}</div>`;
      return;
    }
    const type = ui.listType;
    const all = entries().filter(e => secOf(e) === type);
    const counts = Object.fromEntries(Object.keys(STATUS).map(s => [s, all.filter(e => e.status === s).length]));
    const statuses = statusesOf(type).concat(counts.REPEATING ? ["REPEATING"] : []);
    if (!statuses.includes(ui.listStatus)) ui.listStatus = statuses[0];
    const list = all.filter(e => e.status === ui.listStatus).sort((a, b) => b.updatedAt - a.updatedAt);
    const now = Date.now() / 1000;
    const upcoming = type === "ANIME" || local ? entries().filter(e => e.type === type && (e.status === "CURRENT" || e.status === "PLANNING" || e.status === "REPEATING") && e.airing && e.airing.airingAt > now).sort((a, b) => a.airing.airingAt - b.airing.airingAt) : [];
    const mk = st => `<button type="button" data-lstatus="${st}" aria-pressed="${ui.listStatus === st}">${esc(statusLabel(st, { type }))}<b>${counts[st]}</b></button>`;

    const rows = list.map(e => {
      const denom = e.total || latestOf(e) || 0;
      const p = denom ? Math.min(100, Math.round(e.progress / denom * 100)) : 0;
      const last = latestOf(e);
      const behind = last !== null && (!isManga(e) || e.mediaStatus !== "FINISHED") ? last - e.progress : 0;
      const sub = [];
      if (behind > 0 && (e.status === "CURRENT" || e.status === "REPEATING")) sub.push(`<span class="new">${behind} ${behind === 1 ? "nuovo" : "nuovi"}</span>`);
      else if (e.airing && e.airing.airingAt > now) sub.push(e.type === "FILM" ? `esce ${when(e.airing)}` : `${progText(e, e.airing.episode)} ${when(e.airing)}`);
      if (e.score) sub.push(`★ ${e.score}`);
      return `<div class="entry">
        <button type="button" class="cov" data-open="${e.id}" aria-label="Apri ${esc(e.titleText)}">${e.cover ? `<img src="${esc(e.cover)}" alt="" loading="lazy">` : ""}</button>
        <button type="button" class="mid" data-open="${e.id}">
          <span class="t">${esc(e.titleText)}</span>
          <span class="sub">${[e.type === "FILM" ? [e.year, e.duration ? e.duration + " min" : ""].filter(Boolean).join(", ") : `${e.type === "SHOW" && !e.progress ? "Da iniziare" : progLong(e, e.progress)}${e.total && e.type !== "SHOW" ? " di " + e.total : ""}`, ...sub].filter(Boolean).join(", ")}</span>
          ${readingAt(e) ? `<span class="sub">${esc(readingAt(e))}</span>` : ""}
          ${denom && e.type !== "FILM" && e.status !== "COMPLETED" && e.status !== "PLANNING" ? `<span class="bar${p >= 100 ? " full" : ""}"><span style="width:${p}%"></span></span>` : ""}
        </button>
        ${canPlus(e) ? `<button type="button" class="plus" data-plus="${e.id}" aria-label="${e.type === "FILM" ? `Segna visto ${esc(e.titleText)}` : `Segna il prossimo ${esc(unit(e, 1))} di ${esc(e.titleText)}`}">${e.type === "FILM" ? ICON.check : "+1"}</button>` : `<span class="plus done" aria-hidden="true">${e.status === "COMPLETED" ? ICON.check : ICON.clock}</span>`}
      </div>`;
    }).join("");

    const emptyMsg = all.length === 0
      ? `<div class="msg"><h3>${type === "SHOW" ? "Nessuna serie" : "Nessun " + sections().find(x => x[0] === type)[1].toLowerCase()} nella lista</h3><p>Cerca un titolo o sfoglia Scopri, poi tocca "Aggiungi alla lista" nella sua scheda.</p><button class="btn primary" type="button" data-tab-go="search">Cerca un titolo</button></div>`
      : `<div class="msg"><h3>Niente qui</h3><p>Nessun titolo in "${esc(statusLabel(ui.listStatus, { type }))}".</p></div>`;

    view.innerHTML = `<header class="topbar col">
        <div class="row"><h1 class="page-title">La mia lista</h1>${local ? `<span class="hint-small">Su questo dispositivo</span>` : `<span class="sync" data-sync="${syncState}">${syncHTML()}</span>`}</div>
        ${segHTML("ltype", type)}
        <div class="tabs" role="group" aria-label="Stato">${statuses.map(mk).join("")}</div>
      </header>
      ${legacyCount && !local ? `<div class="install" style="margin-top:12px"><div><p><b>${legacyCount} titoli salvati solo su questo telefono</b></p><p>Importali sul tuo account AniList per non perderli.</p><button class="btn primary mini-btn" type="button" data-action="import-legacy">${importing ? "Importazione…" : "Importa ora"}</button></div></div>` : ""}
      <div class="pad" style="padding-top:8px">${upcoming.length && ui.listStatus === statuses[0] ? `<div class="fold-w" style="margin-bottom:26px">${foldHTML("upcoming", "Prossime uscite", when(upcoming[0].airing), upcoming.map(e => `<button type="button" class="up" data-open="${e.id}"><span>${esc(e.titleText)}</span><span>${e.type === "FILM" ? "" : progText(e, e.airing.episode) + " "}${when(e.airing)}</span></button>`).join(""))}</div>` : ""}</div>
      <div class="pad" style="padding-top:12px">${list.length ? `<div class="entries">${rows}</div>` : emptyMsg}</div>`;
    refreshAiring(false);
  }

  /* --- profilo --- */
  const MODES = { auto: "Automatico", light: "Chiaro", dark: "Scuro" };
  const modeHTML = () => `<div><div class="seg" role="group" aria-label="Luminosità">${Object.entries(MODES).map(([k, n]) => `<button type="button" data-mode-set="${k}" aria-pressed="${ui.mode === k}">${n}</button>`).join("")}</div></div>`;
  function renderProfile() {
    if (!hasProfile()) {
      view.innerHTML = `<header class="topbar"><h1 class="page-title">Profilo</h1></header>
        <div class="pad profile">${loginCardHTML()}
        ${foldHTML("look", "Aspetto", MODES[ui.mode], modeHTML())}${filesFoldHTML()}${tvFoldHTML()}${foldHTML("install", "Installa l'app", "", installBanner(true))}
        <p class="fine" style="margin-top:24px">Kioku for AniList è un'app non ufficiale. Catalogo e liste da <a href="https://anilist.co" target="_blank" rel="noopener">AniList</a>.</p></div>`;
      return;
    }
    const s = computeStats();
    const c = s.c, u = auth ? auth.user : { name: "Il tuo profilo" };
    const days = c.minutes / 1440;
    const rated = entries().filter(e => e.score > 0);
    const avg = rated.length ? (rated.reduce((a, e) => a + e.score, 0) / rated.length).toFixed(1).replace(".", ",") : "–";
    const gtop = Object.entries(c.gAll).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const gmax = gtop.length ? gtop[0][1] : 1;
    const pct = Math.min(100, Math.round(s.into / s.need * 100));
    const nextMascot = MASCOT[s.mascot + 1];
    const gotCount = s.badges.size;
    const badgeList = [...BADGES].sort((a, b) => (s.badges.has(b.id) - s.badges.has(a.id)));

    const medals = `<div class="badges">${badgeList.map(b => badgeHTML(b, s)).join("")}</div>`;
    const fresh = newRewards();
    const themes = `<div class="scroller themes" role="group" aria-label="Temi">${SKINS.map(k => {
      const ok = isUnlocked(k, s), on = document.documentElement.dataset.skin === k.id;
      return `<button type="button" class="theme ${on ? "on" : ""} ${ok ? "" : "locked"}" ${ok ? `data-skin="${k.id}" aria-pressed="${on}"` : `data-locked="${k.id}"`}>
        <span class="pv-w">${previewHTML(k)}${ok ? "" : `<span class="lk">${ICON.lock}</span>`}</span>
        <b>${esc(k.name)}</b><small>${on ? "In uso" : !ok ? esc(reqText(k)) : fresh.includes(k.id) ? '<span class="new">Nuovo</span>' : "Usa"}</small></button>`; }).join("")}</div>`;
    const frames = `<div class="swatches">${FRAMES.map(f => { const ok = isUnlocked(f, s), on = frameNow() === f.id; return `<button type="button" class="sw-btn ${on ? "on" : ""} ${ok ? "" : "locked"}" ${ok ? `data-frame="${f.id}" aria-pressed="${on}"` : `data-locked="${f.id}"`}>
      <span class="ava mini" data-frame="${f.id}" style="--s:52px">${u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : '<span class="ava-ph"></span>'}${ok ? "" : `<span class="lk">${ICON.lock}</span>`}</span>${esc(f.name)}<small>${on ? "In uso" : !ok ? esc(reqText(f)) : fresh.includes(f.id) ? '<span class="new">Nuova</span>' : "Usa"}</small></button>`; }).join("")}</div>`;
    const stats = `<div class="stats">
        <div class="big"><b>${nf(Math.floor(days))} giorni e ${Math.floor((days % 1) * 24)} ore</b>passati a guardare</div>
        <div><b>${nf(c.eps)}</b>episodi visti</div><div><b>${nf(c.chaps)}</b>capitoli letti</div>
        <div><b>${c.completed}</b>titoli completati</div><div><b>${avg}</b>voto medio su ${rated.length}</div>
      </div>
      ${gtop.length ? `<div><h4>I tuoi generi</h4>${gtop.map(([g, n]) => `<div class="gb"><span>${esc(GENRE_IT[g] || g)}</span><span class="bar"><span style="width:${n / gmax * 100}%"></span></span><b>${n}</b></div>`).join("")}</div>` : ""}`;
    const rules = `<p class="hint-small">${nextMascot ? `La tua lanterna si evolve al livello ${nextMascot.level}.` : "La tua lanterna ha raggiunto la forma finale."}</p><ul class="xp-rules">
        <li>Episodio visto<b>+${XP.episode}</b></li><li>Capitolo letto<b>+${XP.chapter}</b></li>
        <li>Titolo completato<b>+${XP.completed}</b></li><li>Voto a un titolo<b>+${XP.rated}</b></li>
        <li>Titolo aggiunto<b>+${XP.inList}</b></li><li>Ogni giorno in cui usi Kioku<b>+${XP.activeDay}</b></li></ul>`;
    const account = !auth ? `<p class="hint-small">Serve solo per anime, manga e manhwa: la lista si salva sul tuo account AniList, gratis. Serie e film restano qui.</p>
      <div class="btnrow"><button class="btn mini-btn" type="button" data-action="login">Accedi con AniList</button></div>` : `<p class="hint-small">La lista si sincronizza su tutti i dispositivi in cui accedi con questo account AniList.</p>
      <div class="btnrow"><button class="btn mini-btn" type="button" data-action="refresh">Aggiorna ora</button>
        ${auth.user.url ? `<a class="btn mini-btn ghost" href="${esc(auth.user.url)}" target="_blank" rel="noopener">Profilo AniList</a>` : ""}
        <button class="btn mini-btn danger" type="button" data-action="logout">Esci</button></div>`;

    const strip = view.querySelector(".themes"), stripX = strip ? strip.scrollLeft : 0;
    view.innerHTML = `<header class="topbar"><h1 class="page-title">Profilo</h1>${auth ? `<span class="sync" data-sync="${syncState}">${syncHTML()}</span>` : ""}</header>
      <div class="pad profile">
        <section class="me">
          ${mascotSVG(s.mascot, 132)}
          <div class="me-id">${avatarHTML(46)}<h2 class="me-name">${esc(u.name)}</h2></div>
          <div class="xpbar" role="progressbar" aria-valuemin="0" aria-valuemax="${s.need}" aria-valuenow="${s.into}" aria-label="Esperienza"><span style="width:${pct}%"></span></div>
          <p class="me-rank"><b>Livello ${s.level}</b>, ${esc(s.rank)}</p>
          <p class="me-next">${esc(nextRewardText(s))}</p>
          <div class="nums">
            <div><b>${s.streak}</b><span>${s.streak === 1 ? "giorno" : "giorni"} di fila</span></div>
            <div><b>${gotCount}</b><span>medaglie</span></div>
            <div><b>${c.completed}</b><span>completati</span></div>
          </div>
        </section>
        <section class="look">
          <div class="sec-h"><h2 class="sec-t">Temi</h2><span>${SKINS.filter(k => isUnlocked(k, s)).length} di ${SKINS.length}</span></div>
          ${themes}
          ${modeHTML()}
        </section>
        ${foldHTML("frames", "Cornici dell'avatar", `${FRAMES.filter(f => isUnlocked(f, s)).length} di ${FRAMES.length}`, frames)}
        ${foldHTML("medals", "Medaglie", `${gotCount} di ${BADGES.length}`, medals)}
        ${filesFoldHTML()}
        ${tvFoldHTML()}
        ${foldHTML("stats", "Statistiche", "", stats)}
        ${foldHTML("xp", "Punti e livelli", `${nf(s.into)} / ${nf(s.need)} XP`, `<p class="hint-small">${nf(s.xp)} XP in tutto. Il tuo record è di ${s.best} giorni di fila.</p>` + rules)}
        ${isStandalone() ? "" : foldHTML("install", "Installa l'app", "", installBanner(true))}
        ${foldHTML("account", "Account AniList", auth ? esc(u.name) : "Non collegato", account)}
        <p class="fine" style="margin-top:24px">Kioku for AniList è un'app non ufficiale. Catalogo, copertine e liste da <a href="https://anilist.co" target="_blank" rel="noopener">AniList</a>. Le trame di anime e manga sono in inglese.</p>
      </div>`;
    view.querySelector(".themes").scrollLeft = stripX;
  }

  /* ================= scheda dettaglio ================= */
  const detailEl = $("#detail");
  const detailStack = [];
  let detailData = null;

  function openDetail(id, push = true) {
    id = +id;
    if (push) { detailStack.push(id); history.pushState({ detail: id }, ""); }
    detailEl.hidden = false;
    document.body.style.overflow = "hidden";
    const basic = mediaCache.get(id) || (lib[id] ? { ...lib[id], title: null } : savedTitle(id));
    detailData = basic && basic.description !== undefined ? basic : null;
    renderDetail(id, basic, !detailData);
    detailEl.scrollTop = 0;
    if (!detailData) {
      (isTmId(id) ? tmDetail(id).then(m => ({ Media: m })) : gql(Q_DETAIL, { id }, { ttl: 60 * 60e3 })).then(d => {
        const m = d.Media; if (!m) throw new Error("Titolo non trovato");
        remember([m]);
        (m.relations && m.relations.edges || []).forEach(e => remember([e.node]));
        (m.recommendations && m.recommendations.nodes || []).forEach(n => n.mediaRecommendation && remember([n.mediaRecommendation]));
        mediaCache.set(m.id, m);
        if (lib[m.id] && isTmId(m.id)) { lib[m.id] = withDetail(lib[m.id], m); saveTv([m.id]); }
        else if (lib[m.id]) { lib[m.id] = { ...lib[m.id], ...snapshotMedia(m) }; saveLib(); }
        fetchLatest([snapshotMedia(m)]).then(ok => { if (ok && detailStack[detailStack.length - 1] === id && lib[id] && document.activeElement.id !== "d-prog" && document.activeElement.id !== "d-notes") rerenderTrack(); }).catch(() => {});
        if (detailStack[detailStack.length - 1] === id) { detailData = m; renderDetail(id, m, false); }
      }).catch(err => {
        if (detailStack[detailStack.length - 1] === id) { const box = $("#d-rest"); if (box) box.innerHTML = errorHTML(err, "retry-detail"); }
      });
    }
  }
  let ignorePop = 0;
  function hideDetail() {
    detailEl.hidden = true; detailEl.innerHTML = ""; detailData = null;
    document.body.style.overflow = "";
    if (ui.tab === "list" || ui.tab === "profile") { const y = window.scrollY; render(); window.scrollTo(0, y); }
    else updateBadges();
  }
  function closeDetail(fromPop) {
    if (!fromPop) { ignorePop++; history.back(); }
    detailStack.pop();
    if (detailStack.length) { openDetail(detailStack[detailStack.length - 1], false); return; }
    hideDetail();
  }
  function closeAllDetails() {
    const n = detailStack.length;
    if (n) { ignorePop++; history.go(-n); }
    detailStack.length = 0;
    hideDetail();
  }
  function updateBadges() {
    const home = $("#home-top"); if (home) { const sc = home.querySelector(".scroller"), x = sc ? sc.scrollLeft : 0; home.innerHTML = homeTopHTML(); const s2 = home.querySelector(".scroller"); if (s2) s2.scrollLeft = x; }
    document.querySelectorAll("#view .poster[data-open]").forEach(p => {
      const e = lib[+p.dataset.open];
      const art = p.querySelector(".art"); if (!art || p.closest("#home-top")) return;
      let b = art.querySelector(".badge-lib");
      if (!e) { if (b) b.remove(); return; }
      if (!b) { art.insertAdjacentHTML("beforeend", `<span class="badge-lib">${ICON.check}</span>`); b = art.querySelector(".badge-lib"); }
      b.className = "badge-lib s-" + e.status;
    });
    const chip = view.querySelector(".lvl-chip"); if (chip) chip.outerHTML = levelChip();
  }

  function trackBoxHTML(m) {
    const e = lib[m.id];
    const total = totalOf(m) || (e && e.total);
    if (!e) {
      return `<div class="track-box new"><button type="button" class="btn primary wide" data-action="pick-status">${ICON.plus}Aggiungi alla lista</button>
        ${auth || isTm(m) ? "" : `<p class="hint-small">Serve un account AniList gratuito.</p>`}</div>`;
    }
    const st = STATUS[e.status] || STATUS.CURRENT, last = latestOf(e);
    const extra = [e.score ? `${e.score}/10` : "", e.notes ? "con note" : ""].filter(Boolean).join(", ") || "Aggiungi";
    const vote = foldHTML("vote", "Voto e note", extra, `<div class="score-row" role="group" aria-label="Il tuo voto">${Array.from({ length: 10 }, (_, i) => `<button type="button" data-score="${i + 1}" class="${e.score === i + 1 ? "on" : ""}" aria-pressed="${e.score === i + 1}" aria-label="Voto ${i + 1}">${i + 1}</button>`).join("")}</div>
        <div><label class="lab" for="d-notes">Note personali</label><textarea id="d-notes" class="notes" placeholder="Dove lo guardi, cosa ne pensi…">${esc(e.notes || "")}</textarea></div>`);
    if (e.type === "FILM") return `<div class="track-box">
      <div class="t-top"><button type="button" class="status-btn" data-action="pick-status"><span class="dot" style="background:${st.color}"></span>${esc(statusLabel(e.status, e))}${ICON.chev}</button></div>
      ${e.status === "COMPLETED" ? "" : `<div class="film-cta">${last ? `<button type="button" class="btn primary wide" data-action="plus">${ICON.check}Segna visto</button>` : `<p class="hint-small">Non è ancora uscito.</p>`}</div>`}
      ${vote}</div>`;
    let from = 0;
    const seasons = e.type === "SHOW" && (e.seasons || []).length > 1 ? foldHTML("seasons", "Stagioni", `${e.seasons.length}`, `<div class="files">${e.seasons.map((s, i) => {
      const start = from, end = from += s.count, out = last === null ? end : Math.min(end, last), seen = Math.max(0, Math.min(e.progress, end) - start);
      return `<div class="link-row"><p><b>Stagione ${s.n}</b><span>${seen} di ${s.count} episodi</span></p>${out <= start ? `<span>Non ancora uscita</span>` : e.progress >= out && out < end ? `<span>In pari</span>` : e.progress >= out ? `<span class="ck" aria-label="Vista">${ICON.check}</span>` : `<button type="button" class="btn mini-btn" data-season="${out}" aria-label="Segna vista la stagione ${s.n}">Segna vista</button>`}</div>`; }).join("")}</div>`) : "";
    return `<div class="track-box">
      <div class="t-top">
        <button type="button" class="status-btn" data-action="pick-status"><span class="dot" style="background:${st.color}"></span>${esc(statusLabel(e.status, e))}${ICON.chev}</button>
        ${last !== null && e.progress > last && !e.total ? `<button type="button" class="link" data-action="catch-up">Riporta a ${last}</button>`
          : e.total && (last === null || last >= e.total) && e.progress < e.total ? `<button type="button" class="link" data-action="all-done">Tutto ${isManga(e) ? "letto" : "visto"}</button>`
          : last && e.progress < last ? `<button type="button" class="link" data-action="catch-up">Segna fino a ${last}</button>` : ""}
      </div>
      <div class="stepper">
        <button type="button" data-action="minus" aria-label="Meno uno">−</button>
        <div class="val"><input id="d-prog" type="number" inputmode="numeric" min="0" ${total ? `max="${total}"` : ""} value="${e.progress}" aria-label="${isManga(e) ? "Capitoli letti" : "Episodi visti"}, tocca per scrivere il numero"><div class="of">${total ? "di " + total + " " + unit(e, total) : last ? `${isManga(e) ? "su circa" : "su"} ${last} usciti` : unit(e, 2) + (isManga(e) ? " letti" : " visti")}</div>${e.type === "SHOW" && e.progress && (e.seasons || []).length > 1 ? `<div class="of">${progLong(e, e.progress)}</div>` : ""}</div>
        <button type="button" class="add" data-action="plus" aria-label="Più uno">+</button>
      </div>
      ${seasons}${vote}
    </div>`;
  }

  function renderDetail(id, m, loading) {
    if (!m) {
      detailEl.innerHTML = `<div class="d-top"><button class="icon-btn" type="button" data-action="close-detail" aria-label="Indietro">${ICON.back}</button></div>
        <div class="d-banner"></div><div class="pad" id="d-rest" style="padding-top:20px">${skeletonGrid(3)}</div>`;
      return;
    }
    const e = lib[id];
    const isFull = !!(m.title && m.description !== undefined);
    const t = m.title ? titleOf(m) : m.titleText;
    const banner = m.bannerImage || m.banner || coverOf(m);
    const alt = m.title ? [m.title.english, m.title.native].filter(x => x && x !== t).join(", ") : "";
    const total = m.title ? totalOf(m) : m.total;
    const facts = [
      formatLabel(m.title ? m : e || m), yearOf(m) || m.year,
      m.type === "FILM" && (m.status || m.mediaStatus) === "FINISHED" ? "" : (MSTATUS[m.title ? m.status : m.mediaStatus] || "").toLowerCase(),
      m.type === "FILM" ? "" : m.type === "SHOW" && (m.seasons || []).length ? `${m.seasons.length} ${m.seasons.length === 1 ? "stagione" : "stagioni"}` : total ? `${total} ${unit(m, total)}` : (isManga(m) && m.volumes ? `${m.volumes} volumi` : ""),
      m.duration && !isManga(m) ? `${m.duration} min` : "",
      m.averageScore ? `★\u00a0${(m.averageScore / 10).toFixed(1).replace(".", ",")} su ${isTm(m) ? "TVmaze" : "AniList"}` : "",
      m.studios && m.studios.nodes && m.studios.nodes.length ? m.studios.nodes.map(s => s.name).join(", ") : "",
    ].filter(Boolean).map(esc).join(", ");
    const now = Date.now() / 1000;
    const nae = m.nextAiringEpisode || m.airing;
    const airing = nae && nae.airingAt > now ? `<p class="airing"><b>${m.type === "FILM" ? "Esce" : progLong(m, nae.episode)} ${when(nae)}</b>, ${esc(airDate(nae.airingAt, nae.day))}</p>` : "";
    const desc = isFull ? cleanDesc(m.description) : "";

    let rest = "";
    if (loading && !isFull) rest = `<div class="d-sec"><div class="sk" style="height:110px"></div></div>`;
    else if (isFull) {
      const rels = (m.relations && m.relations.edges || []).filter(ed => ["SEQUEL", "PREQUEL", "ADAPTATION", "SOURCE", "SIDE_STORY", "SPIN_OFF", "PARENT", "ALTERNATIVE"].includes(ed.relationType)).map(ed => ed.node).filter(Boolean);
      const recs = (m.recommendations && m.recommendations.nodes || []).map(n => n.mediaRecommendation).filter(Boolean);
      const chars = (m.characters && m.characters.nodes || []).filter(c => c && c.name);
      const trailer = m.trailer && m.trailer.site === "youtube" ? `https://www.youtube.com/watch?v=${encodeURIComponent(m.trailer.id)}` : "";
      const lang = l => ({ Italian: 0, English: 1 })[l.language] ?? (l.language ? 3 : 2); // prima i siti in italiano, poi in inglese
      const watch = [...new Map((m.externalLinks || []).filter(l => l.type === "STREAMING" && /^https?:/.test(l.url)).sort((x, y) => lang(y) - lang(x)).map(l => [l.site, l])).values()].sort((x, y) => lang(x) - lang(y)).slice(0, 6);
      rest = `
        ${desc ? `<section class="d-sec"><h3>${m.type === "FILM" ? "Il film" : "Trama"}</h3><p class="desc clamp" id="desc">${esc(desc)}</p>${desc.length > 280 ? `<button class="link" type="button" data-action="more">Leggi tutto</button>` : ""}</section>` : ""}
        ${m.cast && m.cast.length ? `<section class="d-sec"><h3>Cast</h3><p>${esc(m.cast.join(", "))}</p></section>` : ""}
        ${trailer || watch.length ? `<section class="d-sec"><h3>${watch.length ? isManga(m) ? "Siti ufficiali" : "Dove guardarlo" : "Trailer"}</h3><div class="ext-links">
          ${trailer ? `<a class="btn mini-btn" href="${esc(trailer)}" target="_blank" rel="noopener">${ICON.play}Trailer</a>` : ""}
          ${watch.map(l => `<a class="btn mini-btn ghost" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.site)}</a>`).join("")}
        </div></section>` : ""}
        ${chars.length ? `<section class="d-sec bleed"><h3 class="pad">${isTm(m) ? "Cast" : "Personaggi"}</h3><div class="scroller chars">${chars.map(c => `<div class="ch">${c.image && c.image.medium ? `<img src="${esc(c.image.medium)}" alt="" loading="lazy">` : '<span class="sk"></span>'}<span>${esc(c.name.full)}</span></div>`).join("")}</div></section>` : ""}
        ${rels.length ? `<div class="bleed">${railHTML("Collegati", rels)}</div>` : ""}
        ${recs.length ? `<div class="bleed">${railHTML("Ti potrebbe piacere", recs)}</div>` : ""}
        ${e ? `<div class="d-sec"><button class="btn danger" type="button" data-action="remove" id="rm-btn">Rimuovi dalla lista</button></div>` : ""}
        ${m.siteUrl ? `<p class="fine" style="margin-top:24px"><a href="${esc(m.siteUrl)}" target="_blank" rel="noopener">Vedi su ${m.type === "SHOW" ? "TVmaze" : m.type === "FILM" ? "Wikipedia" : "AniList"}</a></p>` : ""}`;
    }

    detailEl.innerHTML = `<div class="detail-inner">
      <div class="d-top"><button class="icon-btn" type="button" data-action="close-detail" aria-label="Indietro">${ICON.back}</button><span class="d-title" aria-hidden="true">${esc(t)}</span>${detailStack.length > 1 ? `<button class="icon-btn" type="button" data-action="close-all" aria-label="Chiudi">${ICON.close}</button>` : ""}</div>
      <div class="d-banner" style="background-image:url('${esc(banner)}')"></div>
      <div class="pad" style="padding-bottom:calc(var(--safe-b) + 40px)">
        <div class="d-head">
          ${coverOf(m) ? `<img src="${esc(coverOf(m))}" alt="">` : ""}
          <div class="tx"><h1${t.length > 45 ? ' class="long"' : ""}>${esc(t)}</h1>${alt ? `<div class="alt">${esc(alt)}</div>` : ""}</div>
        </div>
        <p class="facts">${facts}</p>
        ${(m.genres || []).length ? `<p class="facts" style="margin-top:4px">${m.genres.map(g => esc(GENRE_IT[g] || g)).join(", ")}</p>` : ""}
        ${airing}
        <div id="d-track">${m.type ? trackBoxHTML(m) : ""}</div>
        <div id="d-read">${readBoxHTML(m)}</div>
        <div id="d-rest">${rest}</div>
      </div></div>`;
  }
  detailEl.addEventListener("scroll", () => {
    const head = detailEl.querySelector(".d-head"), top = detailEl.querySelector(".d-top");
    if (head && top) top.classList.toggle("stuck", head.getBoundingClientRect().top < 40);
  }, { passive: true });
  function currentDetailMedia() {
    const id = detailStack[detailStack.length - 1];
    return detailData && detailData.id === id ? detailData : (mediaCache.get(id) || lib[id] || savedTitle(id));
  }
  function rerenderTrack() {
    const m = currentDetailMedia(); if (!m) return;
    const box = $("#d-track"); if (box) box.innerHTML = trackBoxHTML(m);
  }

  /* --- sheet: stato e accesso --- */
  const sheet = $("#sheet"), scrim = $("#sheet-scrim");
  function showSheet(html) { sheet.innerHTML = `<div class="grab"></div>${html}`; sheet.hidden = false; scrim.hidden = false; }
  function closeSheet() { sheet.hidden = true; scrim.hidden = true; sheet.innerHTML = ""; }
  scrim.addEventListener("click", closeSheet);

  let wantAdd = null;
  function openStatusSheet() {
    const m = currentDetailMedia(); if (!m) return;
    if (!auth && !isTm(m)) { openLoginSheet(); wantAdd = detailStack[detailStack.length - 1]; return; }
    const e = lib[m.id];
    showSheet(`<h4>${esc(m.title ? titleOf(m) : m.titleText)}</h4>
      ${statusesOf(m.type).map(s => `<button type="button" class="opt ${e && e.status === s ? "on" : ""}" data-setstatus="${s}"><span class="dot" style="background:${STATUS[s].color}"></span>${esc(statusLabel(s, m))}${e && e.status === s ? `<span class="ck">${ICON.check}</span>` : ""}</button>`).join("")}
      ${e ? `<button type="button" class="opt remove" data-action="remove-now">Rimuovi dalla lista</button>` : ""}`);
  }
  function openLoginSheet() {
    const url = authorizeUrl();
    if (!url) {
      showSheet(`<h4>Accesso non ancora configurato</h4><p class="sheet-p">Chi gestisce l'app deve inserire l'ID client AniList nel file <b>config.js</b>.</p>`);
      return;
    }
    showSheet(`<h4>Accedi con AniList</h4>
      <ol class="steps">
        <li><span>1</span><div><b>Apri AniList</b> e accedi, oppure crea un account gratuito.</div></li>
        <li><span>2</span><div>Tocca <b>Authorize</b> per collegare Kioku.</div></li>
        <li><span>3</span><div>Copia il <b>codice</b> che appare e incollalo qui sotto.</div></li>
      </ol>
      <a class="btn primary" href="${esc(url)}" target="_blank" rel="noopener" style="width:100%">Apri AniList</a>
      <label for="tok" class="lab">Codice di accesso</label>
      <div class="tok-row">
        <textarea id="tok" rows="2" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Incolla qui il codice (eyJ0eXAi…)"></textarea>
        <button type="button" class="btn" data-action="paste-token">Incolla</button>
      </div>
      <p class="hint-small" id="tok-msg"></p>
      <button type="button" class="btn" data-action="submit-token" style="width:100%;margin-top:4px">Accedi</button>`);
  }
  async function submitToken() {
    const ta = $("#tok"), msg = $("#tok-msg"), btn = sheet.querySelector('[data-action="submit-token"]');
    if (!ta) return;
    btn.disabled = true; btn.textContent = "Accesso in corso…"; msg.textContent = ""; msg.classList.remove("err");
    try {
      await loginWithToken(ta.value);
      closeSheet(); applySkin();
      toast(`Ciao ${auth.user.name}! Lista sincronizzata`);
      if (!detailEl.hidden) {
        rerenderTrack();
        if (wantAdd && wantAdd === detailStack[detailStack.length - 1] && !lib[wantAdd]) openStatusSheet();
      } else render();
      wantAdd = null;
    } catch (e) {
      msg.textContent = e.message; msg.classList.add("err");
      btn.disabled = false; btn.textContent = "Accedi";
    }
  }

  function showInList(e) { ui.listType = secOf(e); ui.listStatus = e.status; scrollPos.list = 0; saveUi(); }
  // Se la linguetta è vuota ma ci sono titoli altrove, apre la prima piena
  function fillListTab() {
    const of = t => entries().filter(e => secOf(e) === t);
    if (!of(ui.listType).length) { const other = sections().find(x => of(x[0]).length); if (other) ui.listType = other[0]; }
    const all = of(ui.listType);
    if (all.length && !all.some(e => e.status === ui.listStatus)) ui.listStatus = [...statusesOf(ui.listType), "REPEATING"].find(s => all.some(e => e.status === s));
  }
  function applyStatus(st) {
    const m = currentDetailMedia(); if (!m) return;
    const e = lib[m.id];
    const total = (m.title ? totalOf(m) : m.total) || (e && e.total);
    const patch = { status: st };
    if (st === "COMPLETED" && total) patch.progress = total;
    if (m.type === "SHOW" && st === "COMPLETED" && !total) patch.progress = latestOf(e || snapshotMedia(m)) || (e ? e.progress : 0);
    if (m.type === "FILM") patch.progress = st === "COMPLETED" ? 1 : 0;
    const ne = setEntry(m.title ? m : e || m, patch); if (!ne) return;
    showInList(ne);
    closeSheet();
    toast(e ? `Spostato in "${statusLabel(st, m)}"` : `Aggiunto a "${statusLabel(st, m)}"`, ne._xp);
    if (detailData) renderDetail(m.id, detailData, false); else rerenderTrack();
  }

  /* ================= lettore: file da leggere =================
     Il lettore vive in lettore/ (da Tavola di Davide Cataldo) e si carica solo quando serve. */
  const readerEl = $("#reader"), fileInput = $("#file-input");
  const loadFilesLib = () => import("./lettore/libreria.js");
  const NOLINK = 0;
  let files = {}; // mediaId: [{ id, kind, n, to, page, pages, done, at, name, series }]
  const filesOf = id => files[id] || [];
  async function loadFiles() {
    try { files = await (await loadFilesLib()).index(); store("kioku.files", Object.keys(files).length ? 1 : 0); } catch {}
    rerenderRead();
    if (detailEl.hidden && readerEl.hidden) { if (ui.tab === "discover") updateBadges(); else if (ui.tab === "list") refreshViews(); else if (ui.tab === "profile") render(); }
  }
  const fileLabel = f => f.n == null ? f.name.replace(/\.[^.]+$/, "") : `${f.kind === "vol" ? "Volume" : "Capitolo"} ${f.n}${f.to ? "-" + f.to : ""}`;
  // Letto nel lettore, oppure già segnato nella lista
  const fileRead = (f, e) => f.done || !!(e && f.n != null && (f.kind === "cap" ? (f.to || f.n) <= e.progress : f.n <= (e.volumes || 0)));
  // Il file da aprire: quello lasciato a metà, poi il primo dopo l'ultimo letto
  function nextFile(id) {
    const e = lib[id], all = filesOf(id), todo = all.filter(f => !fileRead(f, e));
    const half = todo.filter(f => f.page > 0).sort((a, b) => b.at - a.at)[0];
    if (half) return half;
    const lastRead = all.reduce((k, f, i) => fileRead(f, e) ? i : k, -1);
    return all.slice(lastRead + 1).find(f => todo.includes(f)) || todo[0] || null;
  }
  // Il file che contiene il prossimo capitolo da leggere, per la home
  const fileForNext = e => { const f = isManga(e) && nextFile(e.id); return f && (f.kind === "vol" || f.page > 0 || (f.n <= e.progress + 1 && (f.to || f.n) > e.progress)) ? f : null; };

  function readBoxHTML(m) {
    if (!m || !isManga(m)) return "";
    const all = filesOf(m.id), e = lib[m.id];
    if (!all.length) return `<section class="d-sec"><h3>Leggi qui</h3><p class="hint-small">Aggiungi i tuoi file CBZ, CBR o PDF. A fine capitolo Kioku lo segna da solo nella lista.</p>
      <button type="button" class="btn" style="margin-top:12px" data-action="add-files">${ICON.plus}Aggiungi file</button></section>`;
    const next = nextFile(m.id);
    return `<section class="d-sec"><h3>Leggi qui</h3>
      ${next ? `<button type="button" class="btn primary wide" data-read="${next.id}">${ICON.book}${next.page > 0 ? "Riprendi" : "Leggi"} ${esc(fileLabel(next).replace(/^[CV]/, x => x.toLowerCase()))}</button>` : `<p class="hint-small">Hai letto tutti i file. Aggiungi i prossimi capitoli.</p>`}
      ${foldHTML("files", "I tuoi file", String(all.length), `<div class="files">${all.map(f => `<div class="file"><button type="button" class="f-open" data-read="${f.id}"><b>${esc(fileLabel(f))}</b><span>${fileRead(f, e) ? "Letto" : f.page > 0 ? `Pagina ${f.page + 1} di ${f.pages}` : `${f.pages} pagine`}</span></button>
        <button type="button" class="icon-btn" data-file="${f.id}" aria-label="Modifica ${esc(fileLabel(f))}">${ICON.dots}</button></div>`).join("")}</div>
        <button type="button" class="btn mini-btn" data-action="add-files">${ICON.plus}Aggiungi file</button>`)}</section>`;
  }
  function rerenderRead() { const box = $("#d-read"); if (box) box.innerHTML = readBoxHTML(currentDetailMedia()); }

  /* --- importazione --- */
  let pickFor = NOLINK, importBusy = false;
  function pickFiles(mediaId) { // il selettore va aperto subito, dentro il tocco: Safari non lo permette dopo un'attesa
    if (importBusy) { toast("Sto ancora preparando i file"); return; }
    pickFor = mediaId; fileInput.click();
  }
  fileInput.addEventListener("change", () => {
    const list = [...fileInput.files]; fileInput.value = "";
    if (list.length) importChosen(list, pickFor).catch(() => { closeSheet(); loadFiles(); toast("Importazione non riuscita, riprova"); }).finally(() => { importBusy = false; });
  });
  const plainKey = s => String(s || "").toLowerCase().normalize("NFD").replace(/\p{Mn}+/gu, "").replace(/[^\p{L}\p{N}]+/gu, "");
  const namesOf = m => [m.titleText, ...(m.title ? [m.title.romaji, m.title.english, m.title.native, m.title.userPreferred] : []), ...(m.synonyms || [])].filter(Boolean);
  // 1 = nome identico; un nome contenuto nell'altro vale solo se copre buona parte del titolo
  function nameScore(series, m, similarity) {
    const a = plainKey(series); if (!a) return 0;
    return Math.max(0, ...namesOf(m).map(n => { const b = plainKey(n); return !b ? 0 : similarity(a, b); }));
  }
  const Q_FIND = `query($s: String) { Page(perPage: 8) { media(search: $s, type: MANGA, isAdult: false) { ${MEDIA} synonyms } } }`;
  const findManga = async s => remember(((await gql(Q_FIND, { s })).Page.media) || []);

  async function importChosen(list, mediaId) {
    importBusy = true;
    const steps = (i, n) => { const p = $("#imp-step"); if (p) p.textContent = `${i} di ${n}`; };
    showSheet(`<h4>Preparo i file</h4><p class="sheet-p" id="imp-step" role="status">1 di ${list.length}</p><p class="hint-small" style="margin-top:10px">Li copio nell'app: gli originali restano dove sono.</p>`);
    let r, api, similarity;
    try {
      api = await loadFilesLib(); ({ similarity } = await import("./lettore/domain.js"));
      r = await api.importFiles(list, { mediaId, defaultKind: null, onStep: steps });
    } catch { importBusy = false; closeSheet(); toast("Non riesco ad aprire il lettore. Controlla la connessione."); return; }
    await loadFiles();
    const mine = Object.entries(files).flatMap(([mid, a]) => a.map(f => ({ ...f, mediaId: +mid })));
    const added = mine.filter(f => r.ids.includes(f.id));
    const notes = [r.bad.length ? r.bad.map(b => `${b.name}: ${b.why}`).slice(0, 4).join("\n") : ""];
    let groups = [];
    if (mediaId) {
      const m = mediaCache.get(mediaId) || lib[mediaId] || {};
      // Il nome del file dice un'altra serie: meglio chiedere, segnerebbe i capitoli sul titolo sbagliato
      const odd = added.filter(f => plainKey(f.series) && nameScore(f.series, m, similarity) < 0.6 && !plainKey(f.series).includes(plainKey(titleOf(m))));
      groups = groupBySeries(odd).map(g => ({ ...g, ask: true }));
      r.elsewhere.forEach(x => { const f = mine.find(y => y.id === x); if (f) notes.push(`${f.name}: è già in un altro titolo.`); });
    } else {
      for (const g of groupBySeries(added)) {
        const known = [...new Map([...entries(), ...mediaCache.values()].filter(m => m && m.id && isManga(m)).map(m => [m.id, m])).values()];
        const best = arr => arr.map(m => [nameScore(g.series, m, similarity), m]).sort((a, b) => b[0] - a[0] || (a[1].format === "NOVEL") - (b[1].format === "NOVEL"))[0]; // a parità di nome il manga, non il romanzo
        let hit = best(known);
        if (plainKey(g.series) && !g.unnamed && (!hit || hit[0] < 0.9 || hit[1].format === "NOVEL")) { try { const h = best(await findManga(g.series)); if (h && (!hit || h[0] > hit[0] || (h[0] === hit[0] && hit[1].format === "NOVEL"))) hit = h; } catch {} }
        if (hit && hit[0] >= 0.85) { await api.link(g.ids, hit[1].id); rememberTitle(hit[1]); g.media = hit[1]; }
        groups.push(g);
      }
      await loadFiles();
    }
    importBusy = false;
    if (!groups.length && !notes.some(Boolean)) {
      closeSheet(); openFolds.add("files"); rerenderRead();
      toast(added.length ? `${added.length} ${added.length === 1 ? "file aggiunto" : "file aggiunti"}` : r.dup ? "Questi file ci sono già" : "Nessun file aggiunto");
      return;
    }
    importResult(added.length, groups, notes.filter(Boolean).join("\n"), mediaId);
  }
  const groupBySeries = list => [...list.reduce((map, f) => { const k = plainKey(f.series) || f.name; if (!map.has(k)) map.set(k, { series: f.series || f.name.replace(/\.[^.]+$/, ""), unnamed: !f.series, ids: [] }); map.get(k).ids.push(f.id); return map; }, new Map()).values()];
  // I titoli con dei file servono anche offline e fuori dalla lista: si tiene una scheda minima
  function rememberTitle(m) { const t = load("kioku.titles", {}); t[m.id] = m.title ? { ...snapshotMedia(m), airing: null } : m; store("kioku.titles", t); }
  const savedTitle = id => load("kioku.titles", {})[id] || null;
  const fileTitle = id => (lib[id] && lib[id].titleText) || (mediaCache.get(id) && titleOf(mediaCache.get(id))) || (savedTitle(id) || {}).titleText || "Titolo";

  let linkGroups = [];
  function importResult(count, groups, notes, mediaId) {
    linkGroups = groups;
    showSheet(`<h4>${count === 1 ? "1 file aggiunto" : count + " file aggiunti"}</h4>
      ${groups.map((g, i) => `<div class="link-row"><p><b>${esc(g.series)}</b><span>${g.ids.length} file${g.media ? `, in ${esc(titleOf(g.media))}` : g.ask ? ". Il nome non somiglia a questo titolo: è giusto?" : ", da collegare a un titolo"}</span></p>
        <button type="button" class="btn mini-btn" data-link="${i}">${g.media || g.ask ? "Cambia" : "Collega"}</button></div>`).join("")}
      ${notes ? `<p class="sheet-p pre">${esc(notes)}</p>` : ""}
      <button type="button" class="btn primary wide" style="margin-top:16px" data-action="close-sheet">${groups.some(g => g.ask) ? "Va bene così" : "Fatto"}</button>`);
  }
  let linking = null, linkTimer = null, linkSeq = 0;
  function openLinkSheet(g) {
    linking = g;
    showSheet(`<h4>A quale titolo appartengono?</h4><label class="lab" for="link-q">${g.ids.length} file di ${esc(g.series)}</label>
      <input class="field" id="link-q" type="search" autocomplete="off" value="${esc(g.series)}"><div id="link-res" role="group" aria-label="Titoli trovati"></div>`);
    linkSearch(g.series);
  }
  async function linkSearch(q) {
    const seq = ++linkSeq, box = $("#link-res"); if (!box) return;
    if (!q.trim()) { box.innerHTML = ""; return; }
    let html;
    try { const list = await findManga(q.trim()); html = list.length ? list.map(m => `<button type="button" class="opt" data-linkto="${m.id}">${coverOf(m) ? `<img src="${esc(coverOf(m))}" alt="">` : ""}<span>${esc(titleOf(m))}<small>${esc([formatLabel(m), yearOf(m)].filter(Boolean).join(", "))}</small></span></button>`).join("") : `<p class="sheet-p">Nessun titolo trovato. Prova con il nome inglese o giapponese.</p>`; }
    catch (e) { html = `<p class="sheet-p">${e.message === "offline" ? "Per cercare un titolo serve la connessione." : "Ricerca non riuscita, riprova."}</p>`; }
    if (seq === linkSeq && $("#link-res")) $("#link-res").innerHTML = html;
  }
  async function linkTo(id) {
    const m = mediaCache.get(id); if (!linking || !m) return;
    await (await loadFilesLib()).link(linking.ids, id); rememberTitle(m);
    closeSheet(); await loadFiles(); toast(`Ora sono in ${titleOf(m)}`);
  }

  /* --- un file: correggere, rileggere, togliere --- */
  const findFile = id => { for (const [mid, a] of Object.entries(files)) { const f = a.find(x => x.id === id); if (f) return { ...f, mediaId: +mid }; } return null; };
  function openFileSheet(id) {
    const f = findFile(id); if (!f) return;
    showSheet(`<h4>${esc(f.name)}</h4><form id="file-form" data-id="${id}">
        <div class="f-edit"><div class="seg" role="group" aria-label="Che cosa contiene"><button type="button" data-fkind="cap" aria-pressed="${f.kind !== "vol"}">Capitolo</button><button type="button" data-fkind="vol" aria-pressed="${f.kind === "vol"}">Volume</button></div>
        <input class="field" id="f-n" type="number" inputmode="decimal" step="any" min="0" aria-label="Numero" placeholder="Numero" value="${f.n ?? ""}"></div>
        <button class="btn primary wide">Salva</button></form>
      ${f.done ? `<button type="button" class="opt" data-action="file-unread" data-id="${id}">Segna il file come da leggere</button>` : ""}
      <button type="button" class="opt" data-action="file-move" data-id="${id}">Sposta in un altro titolo</button>
      <button type="button" class="opt remove" data-action="file-remove" data-id="${id}">Togli dall'app</button>
      <p class="hint-small">Il file originale sul tuo dispositivo resta dov'è.</p>`);
  }
  sheet.addEventListener("submit", async ev => {
    ev.preventDefault();
    if (ev.target.id === "file-form") {
      const n = parseFloat($("#f-n").value), id = +ev.target.dataset.id, old = findFile(id);
      const number = Number.isFinite(n) && n >= 0 ? n : null;
      await (await loadFilesLib()).edit(id, { number, to: number === old.n ? old.to : null, kind: sheet.querySelector('[data-fkind][aria-pressed="true"]').dataset.fkind });
      closeSheet(); await loadFiles(); toast("File corretto");
    } else if (ev.target.id === "chap-form") {
      const n = parseInt($("#ask-n").value, 10); if (!(n > 0)) return;
      const r = markChapter(+ev.target.dataset.id, n); if (!r.ask) closeSheet(); toast(r.text);
    }
  });
  sheet.addEventListener("input", ev => { if (ev.target.id === "link-q") { clearTimeout(linkTimer); const q = ev.target.value; linkTimer = setTimeout(() => linkSearch(q), 400); } });

  /* --- lettura e capitoli segnati da soli --- */
  // Segna il capitolo n senza mai tornare indietro. Restituisce { text, ask, undo }.
  function markChapter(id, n) {
    const e = lib[id], m = mediaCache.get(id) || savedTitle(id);
    if (!auth) return { text: "Accedi con AniList per segnare i capitoli da soli." };
    if (!e && !m) return { text: "Aggiungi questo titolo alla lista per segnare i capitoli." };
    if (e && e.status === "COMPLETED") return { text: "Questo titolo è già completato." };
    if (e && n <= e.progress) return { text: `Era già segnato: sei al capitolo ${e.progress}.` };
    const base = e || (m.title ? snapshotMedia(m) : m), last = latestOf(base), max = last === null ? Infinity : last + (needsLatest(base) ? 5 : 0);
    if (n > max) return { text: `Qui risulta il capitolo ${n}, ma finora ne ${last === 1 ? "è uscito 1" : `sono usciti ${last}`}.`, ask: { value: e ? e.progress : "" } };
    const patch = { progress: n };
    if (!e || ["PLANNING", "PAUSED", "DROPPED"].includes(e.status)) patch.status = "CURRENT";
    if (base.total && n >= base.total) { patch.progress = base.total; patch.status = "COMPLETED"; }
    const ne = setEntry(m && m.title ? m : e || m, patch); if (!ne) return { text: "Non sono riuscito a segnare il capitolo." };
    const undo = () => {
      const now = lib[id];
      if (!now || now.progress !== ne.progress) return "La lista è cambiata nel frattempo: non ho toccato niente.";
      if (e) setEntry(now, { progress: e.progress, status: e.status }); else removeEntry(id);
      return "Fatto, non è più segnato.";
    };
    return { undo, text: (ne.status === "COMPLETED" ? "Titolo completato." : `Segnato: sei al capitolo ${ne.progress}.`) + (navigator.onLine ? "" : " Lo invio ad AniList quando torni online.") };
  }
  function finishFile(v) {
    if (v.kind !== "vol") return v.number == null || Math.floor(v.to ?? v.number) < 1 ? { text: "Il nome del file non dice quale capitolo è.", ask: { value: (lib[v.mediaId] || {}).progress || "" } } : markChapter(v.mediaId, Math.floor(v.to ?? v.number));
    // Un volume contiene più capitoli e AniList non dice quali: il volume si segna, il capitolo si chiede
    let e = lib[v.mediaId]; const m = mediaCache.get(v.mediaId) || savedTitle(v.mediaId), n = v.number == null ? 0 : Math.floor(v.number);
    if (!auth) return { text: "Accedi con AniList per segnare la lettura da soli." };
    if (e && e.status === "COMPLETED") return { text: "Questo titolo è già completato." };
    if (!e && !m) return { text: "Aggiungi questo titolo alla lista per segnare la lettura." };
    let marked = false;
    if (n > 0 && (!e || (e.volumes !== undefined && n > e.volumes))) { setEntry(m && m.title ? m : e || m, { volumes: n, ...(!e || e.status !== "REPEATING" ? { status: "CURRENT" } : {}) }); e = lib[v.mediaId]; marked = true; }
    return { text: marked ? `Volume ${n} segnato.` : "Volume letto.", ask: { value: (e && e.progress) || "" } };
  }

  let readerApi = null, unlockScroll = false;
  async function startReading(id) {
    const f = findFile(id); if (!f || !readerEl.hidden) return;
    if (!f.mediaId) { openLinkSheet({ series: f.series || f.name, ids: [f.id] }); return; }
    try { readerApi = await import("./lettore/reader.js"); } catch { toast("Non riesco ad aprire il lettore. Controlla la connessione."); return; }
    if (!readerEl.hidden) return;
    const m = mediaCache.get(f.mediaId) || lib[f.mediaId] || savedTitle(f.mediaId) || {};
    const strip = ["KR", "CN", "TW"].includes(m.countryOfOrigin);
    if (!detailEl.hidden || document.body.style.overflow !== "hidden") { unlockScroll = detailEl.hidden; document.body.style.overflow = "hidden"; }
    history.pushState({ reader: id }, "");
    readerApi.openReader(id, {
      title: fileTitle(f.mediaId), direction: strip ? "ltr" : "rtl", mode: strip ? "vertical" : "single", toast,
      onExit: () => closeReading(false), onFinish: finishFile, onChapter: (v, n) => markChapter(v.mediaId, n),
    });
  }
  async function closeReading(fromPop) {
    if (readerEl.hidden) return;
    if (!fromPop) { ignorePop++; history.back(); }
    const v = findFile(readerApi.readerVolume()), done = readerApi.closeReader();
    if (unlockScroll) document.body.style.overflow = "";
    unlockScroll = false;
    const r = await done;
    if (r && r.ask && v) showSheet(`<h4>${esc(fileLabel(v))} finito</h4><p class="sheet-p">${esc(r.text)}</p><form id="chap-form" data-id="${v.mediaId}"><label class="lab" for="ask-n">A che capitolo sei arrivato?</label>
      <input class="field" id="ask-n" type="number" inputmode="numeric" min="1" value="${r.ask.value}"><button class="btn primary wide">Segna</button></form>`);
    else if (r) toast(r.text);
    await loadFiles();
    if (!r && v) startedReading(findFile(v.id));
    if (detailEl.hidden) refreshViews(); else rerenderTrack();
  }
  // File lasciato a metà: il titolo va in "Sto leggendo", i capitoli si segnano solo a fine lettura
  let loginHint = false;
  function startedReading(f) {
    if (!f || !f.mediaId || f.done || !(f.page > 0)) return;
    if (!auth) { if (!loginHint) { loginHint = true; toast("Accedi con AniList per vederlo nella tua lista"); } return; }
    const e = lib[f.mediaId], m = mediaCache.get(f.mediaId) || savedTitle(f.mediaId);
    if (e ? !["PLANNING", "PAUSED", "DROPPED"].includes(e.status) || fileRead(f, e) : !m) return;
    if (setEntry(e || m, { status: "CURRENT" })) toast(`${shortTitle(e || lib[f.mediaId])} è in "Sto leggendo"`);
  }
  // "Volume 2, pagina 30 di 180" nella lista, per il file lasciato a metà
  const readingAt = e => { const f = isManga(e) && e.status !== "COMPLETED" && nextFile(e.id); return f && f.page > 0 ? `${fileLabel(f)}, pagina ${f.page + 1} di ${f.pages}` : ""; };

  function filesFoldHTML() {
    const ids = Object.keys(files).map(Number), tot = ids.reduce((n, id) => n + files[id].length, 0);
    const loose = groupBySeries(filesOf(NOLINK));
    return foldHTML("reading", "File da leggere", tot ? `${tot} file` : "", `<p class="hint-small">Aggiungi insieme tutti i tuoi CBZ, CBR o PDF: Kioku riconosce la serie dal nome e a fine capitolo aggiorna la lista. Restano solo su questo dispositivo.</p>
      <div class="files">${loose.map(g => `<div class="link-row"><p><b>${esc(g.series)}</b><span>${g.ids.length} file da collegare</span></p><button type="button" class="btn mini-btn" data-loose="${g.ids.join()}" data-series="${esc(g.series)}">Collega</button></div>`).join("")}
      ${ids.filter(Boolean).map(id => `<button type="button" class="up" data-open="${id}"><span>${esc(fileTitle(id))}</span><span>${files[id].length} file</span></button>`).join("")}</div>
      <div class="btnrow"><button type="button" class="btn mini-btn" data-action="add-files-any">${ICON.plus}Aggiungi file</button></div>
      <p class="hint-small">Il lettore nasce da Tavola, l'app di Davide Cataldo.</p>`);
  }

  /* ================= router + eventi ================= */
  const hookOf = el => {
    const at = el && [...el.attributes].find(a => a.name.startsWith("data-")); if (!at) return "";
    return `${el.tagName.toLowerCase()}[${at.name}="${CSS.escape(at.value)}"]`;
  };
  function keepFocus(el) {
    const box = el.closest("#sheet,#reader,#detail,#celebrate,.tabbar,#view"), sel = hookOf(el);
    if (!box || !sel) return;
    setTimeout(() => {
      if (el.isConnected || document.activeElement !== document.body) return;
      const same = box.querySelector(sel); (same || box).focus({ preventScroll: true });
    }, 0);
  }
  // Pannelli: il fuoco entra all'apertura, lo sfondo diventa inerte, alla chiusura si torna al punto di partenza
  const layers = [$("#celebrate"), $("#sheet"), readerEl, $("#detail")], openers = new Map();
  let lastFocus = null;
  document.addEventListener("focusin", ev => { lastFocus = ev.target; });
  document.addEventListener("pointerdown", ev => { const b = ev.target.closest("button,a,input,textarea,summary"); if (b) lastFocus = b; }, true);
  function syncLayers(changed) {
    const top = layers.find(l => !l.hidden);
    layers.forEach(l => { l.inert = !!top && l !== top; });
    $("#app").inert = !!top;
    $(".tabbar").inert = !!top && top !== $("#detail"); // nelle schede la barra resta usabile
    changed.forEach(l => {
      if (!l.hidden && !openers.has(l)) { openers.set(l, { el: lastFocus, sel: hookOf(lastFocus) }); if (l === top) l.focus({ preventScroll: true }); }
      else if (l.hidden && openers.has(l)) {
        const o = openers.get(l); openers.delete(l);
        const back = o.el && o.el.isConnected ? o.el : o.sel && (top || $("#view")).querySelector(o.sel);
        (back || top || $("#view")).focus({ preventScroll: true });
      }
    });
  }
  const layerWatch = new MutationObserver(ms => syncLayers(new Set(ms.map(m => m.target))));
  layers.forEach(l => { l.tabIndex = -1; layerWatch.observe(l, { attributes: true, attributeFilter: ["hidden"] }); });
  // La linguetta scelta resta visibile, con una sfumatura dove c'è altro
  function settleTabs() {
    document.querySelectorAll(".seg").forEach(row => { const on = row.querySelector('[aria-pressed="true"]'); if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2; });
    document.querySelectorAll(".tabs").forEach(row => {
      const on = row.querySelector('[aria-pressed="true"]');
      if (on) { const a = on.offsetLeft - row.offsetLeft, over = a + on.offsetWidth + 56 - row.clientWidth; if (over > row.scrollLeft) row.scrollLeft = over; if (a - 40 < row.scrollLeft) row.scrollLeft = Math.max(0, a - 40); }
      const edge = () => { row.classList.toggle("more", row.scrollLeft + row.clientWidth < row.scrollWidth - 4); row.classList.toggle("less", row.scrollLeft > 4); };
      row.addEventListener("scroll", edge, { passive: true }); edge();
    });
  }
  window.addEventListener("resize", settleTabs);
  const tabs = [...document.querySelectorAll(".tabbar button")];
  function render() {
    applySkin();
    tabs.forEach(b => b.setAttribute("aria-current", b.dataset.tab === ui.tab ? "page" : "false"));
    if (ui.tab === "discover") renderDiscover();
    else if (ui.tab === "search") renderSearch();
    else if (ui.tab === "list") renderList();
    else renderProfile();
    settleTabs();
  }
  function refreshViews() {
    if (!detailEl.hidden) { rerenderTrack(); return; }
    const y = window.scrollY;
    if (ui.tab === "list" || ui.tab === "profile") { render(); window.scrollTo(0, y); }
    else updateBadges();
  }
  function goTab(t) {
    if (!detailEl.hidden) {
      const seen = lib[detailStack[detailStack.length - 1]];
      closeAllDetails();
      if (ui.tab === t) return;
      if (t === "list" && seen) showInList(seen); // la lista si apre dove sta il titolo che si guardava
    }
    if (ui.tab === t) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    scrollPos[ui.tab] = window.scrollY;
    if (ui.tab === "profile") setNewRewards([]);
    ui.tab = t; if (t === "list") fillListTab(); saveUi(); render();
    window.scrollTo(0, scrollPos[t] || 0);
  }
  tabs.forEach(b => b.addEventListener("click", () => goTab(b.dataset.tab)));

  document.addEventListener("click", async ev => {
    commitNote();
    const el = ev.target.closest("[data-read],[data-file],[data-link],[data-linkto],[data-loose],[data-fkind],[data-season],[data-open],[data-plus],[data-action],[data-tab-go],[data-stype],[data-ltype],[data-lstatus],[data-genre],[data-setstatus],[data-score],[data-shelf],[data-mode-set],[data-locked],button[data-skin],button[data-frame]");
    if (!el || el.disabled) return;
    if (el.closest("#celebrate") && !el.matches("[data-skin],[data-frame]")) return;
    const d = el.dataset;
    keepFocus(el);
    if (d.locked) { const u = [...SKINS, ...FRAMES].find(x => x.id === d.locked); toast(missingText(u, computeStats())); return; }
    if (d.skin || d.frame) setNewRewards(newRewards().filter(id => id !== (d.skin || d.frame)));
    if (d.skin && el.tagName === "BUTTON") { ui.skin = d.skin; saveUi(); applySkin(); if (ui.tab === "profile" && detailEl.hidden) { const y = window.scrollY; render(); window.scrollTo(0, y); } toast(`Tema ${SKINS.find(k => k.id === d.skin).name} applicato`); return; }
    if (d.frame && el.tagName === "BUTTON") { ui.frame = d.frame; saveUi(); if (ui.tab === "profile" && detailEl.hidden) { const y = window.scrollY; render(); window.scrollTo(0, y); } toast("Cornice applicata"); return; }
    if (d.modeSet) { ui.mode = d.modeSet; saveUi(); const y = window.scrollY; render(); window.scrollTo(0, y); return; }
    if (d.shelf) { const box = $("#shelf"), x = box.querySelector(".tabs").scrollLeft; ui.shelf = d.shelf; saveUi(); box.innerHTML = shelfHTML(); box.querySelector(".tabs").scrollLeft = x; settleTabs(); return; }
    if (d.season) {
      const m = currentDetailMedia(), e = m && lib[m.id], n = +d.season; if (!e) return;
      const ne = setEntry(e, { progress: n, status: e.total && n >= e.total ? "COMPLETED" : ["PLANNING", "PAUSED", "DROPPED"].includes(e.status) ? "CURRENT" : e.status });
      if (ne) toast(`${shortTitle(ne)}, ${progText(ne, n)}`, ne._xp); rerenderTrack(); return;
    }
    if (d.read) { startReading(+d.read); return; }
    if (d.file) { openFileSheet(+d.file); return; }
    if (d.link) { openLinkSheet(linkGroups[+d.link]); return; }
    if (d.linkto) { linkTo(+d.linkto); return; }
    if (d.loose) { openLinkSheet({ series: d.series, ids: d.loose.split(",").map(Number) }); return; }
    if (d.fkind) { sheet.querySelectorAll("[data-fkind]").forEach(b => b.setAttribute("aria-pressed", b === el)); return; }
    if (d.plus) { plusOne(+d.plus); return; }
    if (d.open) { openDetail(d.open); return; }
    if (d.tabGo) { goTab(d.tabGo); return; }
    if (d.stype) { if (TM_SEARCH[d.stype] || TM_SEARCH[ui.searchType]) ui.genre = ""; ui.searchType = d.stype; saveUi(); searchResults = null; searchErr = null; render(); return; }
    if (d.ltype) { ui.listType = d.ltype; if (entries().some(e => secOf(e) === d.ltype)) fillListTab(); saveUi(); render(); return; }
    if (d.lstatus) { const x = el.parentNode.scrollLeft; ui.listStatus = d.lstatus; saveUi(); render(); const row = view.querySelector(".tabs"); row.scrollLeft = x; settleTabs(); return; }
    if ("genre" in d) { ui.genre = d.genre; ui.q = ""; const q = $("#q"); if (q) q.value = ""; runSearch(); window.scrollTo(0, 0); return; }
    if (d.setstatus) { applyStatus(d.setstatus); return; }
    if (d.score) {
      const m = currentDetailMedia(); const e = m && lib[m.id]; if (!e) return;
      const s = +d.score; const ne = setEntry(e, { score: e.score === s ? 0 : s });
      if (ne && ne._xp > 0) toast(`Voto ${s}/10`, ne._xp);
      rerenderTrack(); return;
    }
    const m = currentDetailMedia();
    const e = m && lib[m.id];
    switch (d.action) {
      case "close-detail": closeDetail(false); break;
      case "close-all": closeAllDetails(); break;
      case "pick-status": openStatusSheet(); break;
      case "add-files": rememberTitle(m); pickFiles(m.id); break;
      case "add-files-any": pickFiles(NOLINK); break;
      case "close-sheet": closeSheet(); break;
      case "tv-export": exportTv(); break;
      case "tv-import": $("#tv-input").click(); break;
      case "tv-toggle": { ui.tv = ui.tv === false; saveUi(); const y = window.scrollY; render(); window.scrollTo(0, y); toast(ui.tv ? "Serie e film di nuovo visibili" : "Serie e film nascosti, la lista resta salvata"); break; }
      case "retry-shelf": delete tvShelf[ui.shelf]; $("#shelf").innerHTML = shelfHTML(); settleTabs(); break;
      case "file-move": { const f = findFile(+d.id); if (f) openLinkSheet({ series: f.series || f.name, ids: [f.id] }); break; }
      case "file-unread": await (await loadFilesLib()).markUnread(+d.id); closeSheet(); loadFiles(); break;
      case "file-remove": {
        if (!el.classList.contains("armed")) { el.classList.add("armed"); el.textContent = "Tocca di nuovo per togliere"; break; }
        await (await loadFilesLib()).remove(+d.id); closeSheet(); loadFiles(); toast("File tolto dall'app"); break;
      }
      case "login": openLoginSheet(); break;
      case "paste-token": {
        try { const t = await navigator.clipboard.readText(); const ta = $("#tok"); if (ta && t) ta.value = t.trim(); }
        catch { const msg = $("#tok-msg"); if (msg) msg.textContent = "Tieni premuto nel riquadro e scegli Incolla."; }
        break;
      }
      case "submit-token": submitToken(); break;
      case "logout": {
        if (!el.classList.contains("armed")) { el.classList.add("armed"); el.textContent = "Tocca di nuovo per uscire"; break; }
        logout(); toast("Sei uscito"); break;
      }
      case "plus": if (e) plusOne(e.id); break;
      case "minus": if (e && e.progress > 0) { setEntry(e, { progress: e.progress - 1, status: e.status === "COMPLETED" ? "CURRENT" : e.status }); rerenderTrack(); } break;
      case "all-done": if (e && e.total) { const ne = setEntry(e, { progress: e.total, status: "COMPLETED" }); if (ne) toast(`${shortTitle(e)} completato!`, ne._xp); rerenderTrack(); } break;
      case "catch-up": { const last = e && latestOf(e); if (!last) break; const ne = setEntry(e, { progress: last, ...(e.status === "PLANNING" ? { status: "CURRENT" } : {}) }); if (ne) toast(`${shortTitle(ne)}, ${progText(ne, last)}`, ne._xp); rerenderTrack(); break; }
      case "more": { const p = $("#desc"); if (p) { p.classList.remove("clamp"); el.remove(); } break; }
      case "remove": {
        if (!el.classList.contains("armed")) { el.classList.add("armed"); el.textContent = "Tocca di nuovo per rimuovere"; break; }
        if (e) { removeEntry(e.id); toast("Rimosso dalla lista"); renderDetail(m.id, detailData || m, false); }
        break;
      }
      case "remove-now": if (e) { removeEntry(e.id); closeSheet(); toast("Rimosso dalla lista"); renderDetail(m.id, detailData || mediaCache.get(m.id) || m, false); } break;
      case "retry-discover": discoverErr = null; loadDiscover(); render(); break;
      case "retry-search": runSearch(); break;
      case "retry-detail": { const id = detailStack[detailStack.length - 1]; if (id) openDetail(id, false); break; }
      case "retry-recs": delete recs[ui.searchType]; renderSearchResults(); break;
      case "hide-install": ui.installHidden = true; saveUi(); el.closest(".install").remove(); break;
      case "install": if (deferredInstall) { deferredInstall.prompt(); deferredInstall.userChoice.finally(() => { deferredInstall = null; render(); }); } break;
      case "import-legacy": importLegacy(); break;
      case "refresh": await pullLibrary(); refreshAiring(true); fetchActivity(true); toast("Dati aggiornati"); break;
    }
  });

  $("#tv-input").addEventListener("change", ev => { const f = ev.target.files[0]; ev.target.value = ""; if (f) importTv(f); });

  let noteTimer, pendingNote = null;
  function commitNote() {
    clearTimeout(noteTimer);
    const n = pendingNote; pendingNote = null;
    if (n && lib[n.id]) setEntry(lib[n.id], { notes: n.val }, { silent: true });
  }
  window.addEventListener("pagehide", commitNote);
  document.addEventListener("change", ev => {
    commitNote();
    if (ev.target.id === "d-prog") {
      const m = currentDetailMedia(); const e = m && lib[m.id]; if (!e) return;
      let v = parseInt(ev.target.value, 10); if (!Number.isFinite(v) || v < 0) v = 0;
      // Per i manga il numero è una stima: si lascia margine per un capitolo appena uscito
      const last = latestOf(e), max = last === null ? Infinity : last + (needsLatest(e) ? 5 : 0);
      if (v > max && !(e.total && v > e.total && max >= e.total)) { v = max; toast(`Finora è uscito fino ${isManga(e) ? "al cap." : "all'ep."} ${last}`); }
      const patch = { progress: v };
      if (e.total && v >= e.total) { patch.progress = e.total; patch.status = "COMPLETED"; }
      else if (v > 0 && (e.status === "PLANNING" || e.status === "COMPLETED")) patch.status = "CURRENT";
      const ne = setEntry(e, patch); if (ne && ne._xp > 0) toast(`${shortTitle(ne)}, ${progText(ne, ne.progress)}`, ne._xp);
      rerenderTrack();
    }
  });
  document.addEventListener("input", ev => {
    if (ev.target.id === "d-notes") {
      const m = currentDetailMedia(); const e = m && lib[m.id]; if (!e) return;
      clearTimeout(noteTimer);
      pendingNote = { id: e.id, val: ev.target.value.slice(0, 5000) };
      noteTimer = setTimeout(commitNote, 600);
    }
  });
  window.addEventListener("popstate", () => {
    if (ignorePop > 0) { ignorePop--; return; }
    commitNote();
    if (!sheet.hidden) {
      closeSheet(); // "indietro" chiude solo il pannello, la scheda resta aperta
      if (!detailEl.hidden || !readerEl.hidden) history.pushState({ detail: detailStack[detailStack.length - 1] }, "");
      return;
    }
    if (!readerEl.hidden) { closeReading(true); return; }
    if (!detailEl.hidden) closeDetail(true);
  });
  document.addEventListener("keydown", ev => {
    if (ev.key !== "Escape") return;
    if (!celebEl.hidden) { celebEl.hidden = true; celebEl.innerHTML = ""; }
    else if (!sheet.hidden) closeSheet();
    else if (!readerEl.hidden) { const over = readerEl.querySelector(".r-scrim") || readerEl.querySelector(".endcard"); if (over) over.remove(); else closeReading(false); }
    else if (!detailEl.hidden) closeDetail(false);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { commitNote(); return; }
    reloadTv();
    refreshAiring(false);
    if (auth) { const last = load("kioku.pull", 0); if (Date.now() - last > 2 * 60e3) { store("kioku.pull", Date.now()); pullLibrary(); } }
  });
  window.addEventListener("storage", ev => { if (ev.key !== TV_KEY) return; reloadTv(); if (detailEl.hidden && sheet.hidden && readerEl.hidden && ui.tab !== "search") { const y = window.scrollY; render(); window.scrollTo(0, y); } });
  window.addEventListener("online", () => { if (auth) scheduleFlush(300); });

  setInterval(() => { if (ui.tab === "list" && detailEl.hidden && sheet.hidden && readerEl.hidden) { const y = window.scrollY, row = view.querySelector(".tabs"), x = row ? row.scrollLeft : 0; renderList(); const row2 = view.querySelector(".tabs"); if (row2) row2.scrollLeft = x; settleTabs(); window.scrollTo(0, y); } }, 60e3);

  /* ================= avvio ================= */
  (function handleRedirectToken() {
    const h = location.hash || "";
    if (/access_token=/.test(h)) {
      history.replaceState(null, "", location.pathname + location.search);
      loginWithToken(h).then(() => { toast(`Ciao ${auth.user.name}!`); render(); }).catch(e => toast(e.message));
    }
  })();
  checkLegacy();
  render();
  initSeenSilently();
  if (auth) {
    store("kioku.pull", Date.now());
    pullLibrary().then(() => { if (Object.keys(queue).length) scheduleFlush(300); });
    fetchActivity(false);
  }
  refreshAiring(false);
  if (load("kioku.files", 0)) loadFiles();
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
})();
