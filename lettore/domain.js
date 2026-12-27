// Logica pura, senza browser: porting di domain/Naming.kt, domain/Spreads.kt e dell'ordine dei volumi.
// Testata con `node --test web/test` (stessi casi dei test Kotlin).

const EXTENSION = /\.(cbz|cbr|cb7|zip|rar|pdf)$/i;
const BRACKETS = /\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g;
const SPACES = /\s+/g;
const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const KEYWORD = new RegExp(
  String.raw`^(.*?)[\s,_-]*\b(?:volume|vol|v|tome|tomo|t|book|libro|numero|nr|no|n|chapter|capitolo|cap|ch|c)\.?\s*${NUM}\b\s*(?:[-–—:]\s*(.*))?$` +
    String.raw`|^(.*?)\s*#\s*${NUM}\b\s*(?:[-–—:]\s*(.*))?$`,
  'i',
);
const TRAILING = new RegExp(String.raw`^(.+?)\s+${NUM}\s*(?:[-–—:]\s*(.+))?$`);
const LEADING = new RegExp(String.raw`^${NUM}\s*(?:[-–—:.]\s*(.+))?$`);

const cleanSeries = (s) => s.trim().replace(/[-–—:,#. ]+$/u, '').trim();
const toNumber = (s) => {
  const n = Number(String(s).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/** Riconosce serie, numero e titolo dal nome del file. */
export function parseName(fileName) {
  let s = fileName.replace(EXTENSION, '').replaceAll('_', ' ');
  s = s.replace(BRACKETS, ' ').replace(SPACES, ' ').trim();
  if (!s) return { series: fileName.replace(EXTENSION, '').trim(), number: null, title: null };

  let m = KEYWORD.exec(s);
  if (m) {
    const [series, num, title] = m[2] !== undefined ? [m[1], m[2], m[3]] : [m[4], m[5], m[6]];
    const clean = cleanSeries(series ?? '');
    if (clean) return { series: clean, number: toNumber(num), title: (title ?? '').trim() || null };
  }
  m = TRAILING.exec(s);
  if (m) {
    const series = cleanSeries(m[1]);
    if (series) return { series, number: toNumber(m[2]), title: (m[3] ?? '').trim() || null };
  }
  m = LEADING.exec(s);
  if (m) {
    const title = (m[2] ?? '').trim();
    return { series: title ? cleanSeries(title) : s, number: toNumber(m[1]), title: null };
  }
  return { series: cleanSeries(s) || s, number: null, title: null };
}

/** Chiave di confronto: minuscole, senza accenti, senza spazi né punteggiatura. */
export function seriesKey(title) {
  return title.toLowerCase().normalize('NFD').replace(/\p{Mn}+/gu, '').replace(/[^\p{L}\p{N}]+/gu, '');
}

function levenshtein(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let cur = new Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[b.length];
}

export function similarity(a, b) {
  if (a === b) return 1;
  const max = Math.max(a.length, b.length);
  return max === 0 ? 1 : 1 - levenshtein(a, b) / max;
}

/** Serie esistente più adatta: chiave uguale, poi somiglianza ≥ 0.9 (solo chiavi di almeno 6 caratteri). */
export function bestMatch(key, candidates, keyOf) {
  if (!key) return null;
  const exact = candidates.find((c) => keyOf(c) === key);
  if (exact) return exact;
  if (key.length < 6) return null;
  let best = null, bestScore = 0;
  for (const c of candidates) {
    const s = similarity(key, keyOf(c));
    if (s >= 0.9 && s > bestScore) { best = c; bestScore = s; }
  }
  return best;
}

/** Ordinamento naturale: pagina2 prima di pagina10. */
export function naturalCompare(a, b) {
  const ca = a.toLowerCase().match(/\d+|\D+/g) ?? [];
  const cb = b.toLowerCase().match(/\d+|\D+/g) ?? [];
  for (let i = 0; i < Math.min(ca.length, cb.length); i++) {
    const x = ca[i], y = cb[i];
    let r;
    if (/\d/.test(x[0]) && /\d/.test(y[0])) {
      const nx = x.replace(/^0+/, ''), ny = y.replace(/^0+/, '');
      r = nx.length !== ny.length ? nx.length - ny.length : cmp(nx, ny);
    } else r = cmp(x, y);
    if (r !== 0) return r;
  }
  return ca.length - cb.length;
}
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function formatNumber(n) {
  if (n == null) return null;
  return Number.isInteger(n) ? String(n) : String(n);
}

/** Tavole: in doppia pagina la copertina resta sola, poi (1,2), (3,4)… */
export function buildSpreads(pageCount, double) {
  if (pageCount <= 0) return [];
  if (!double) return Array.from({ length: pageCount }, (_, i) => [i]);
  const out = [[0]];
  for (let i = 1; i < pageCount; i += 2) out.push(i + 1 < pageCount ? [i, i + 1] : [i]);
  return out;
}

export function spreadIndexOf(spreads, page) {
  const i = spreads.findIndex((s) => s.includes(page));
  return i >= 0 ? i : Math.max(spreads.length - 1, 0);
}

const nullsLast = (a, b) => (a == null ? (b == null ? 0 : 1) : b == null ? -1 : a - b);

/** Ordine dei volumi in una serie: ordine manuale, poi numero, poi nome del file. */
export function volumeOrder(a, b) {
  return nullsLast(a.sortOrder, b.sortOrder) || nullsLast(a.number, b.number) || naturalCompare(a.fileName, b.fileName);
}

/** Stato di lettura da un progresso (o null). */
export function readStatus(progress) {
  if (!progress) return 'new';
  return progress.completed ? 'done' : 'reading';
}

/**
 * Volume da leggere ora: quello in corso più recente, altrimenti il primo non letto dopo l'ultimo letto.
 * rows: [{ volume, progress }]
 */
export function nextToRead(rows) {
  const ordered = [...rows].sort((a, b) => volumeOrder(a.volume, b.volume));
  const reading = ordered.filter((r) => readStatus(r.progress) === 'reading');
  if (reading.length) return reading.reduce((a, b) => ((b.progress.updatedAt ?? 0) > (a.progress.updatedAt ?? 0) ? b : a));
  let lastDone = -1;
  ordered.forEach((r, i) => { if (readStatus(r.progress) === 'done') lastDone = i; });
  return ordered.slice(lastDone + 1).find((r) => readStatus(r.progress) === 'new')
    ?? ordered.find((r) => readStatus(r.progress) === 'new') ?? null;
}

/** Metadati da ComicInfo.xml (serie, numero, titolo, manga da destra). */
export function parseComicInfo(xml) {
  const tag = (name) => {
    const m = new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`, 'i').exec(xml);
    if (!m) return null;
    const v = m[1].replaceAll('&amp;', '&').replaceAll('&apos;', "'").replaceAll('&quot;', '"')
      .replaceAll('&lt;', '<').replaceAll('&gt;', '>');
    return v.trim() ? v : null;
  };
  const num = tag('Number') ?? tag('Volume');
  return {
    series: tag('Series'),
    number: num != null ? toNumber(num) : null,
    title: tag('Title'),
    rtl: (tag('Manga') ?? '').toLowerCase() === 'yesandrighttoleft',
  };
}

/** Formato dai primi byte, non dall'estensione. */
export function sniff(head) {
  const b = head;
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b) return 'cbz';
  if (b.length >= 4 && b[0] === 0x52 && b[1] === 0x61 && b[2] === 0x72 && b[3] === 0x21) return 'cbr';
  if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'pdf';
  return 'unknown';
}

const IMAGE = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;
export function isImage(path) {
  const base = path.split('/').pop();
  return IMAGE.test(path) && !path.startsWith('__MACOSX') && !base.startsWith('.');
}
export const COMIC_EXT = /\.(cbz|cbr|zip|rar|pdf)$/i;
export function isComicName(path) {
  const base = path.split('/').pop();
  return COMIC_EXT.test(path) && !path.startsWith('__MACOSX') && !base.startsWith('.');
}
