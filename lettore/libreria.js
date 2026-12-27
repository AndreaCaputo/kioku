// File da leggere: importazione, numero di capitolo o volume, progresso di pagina.
// Parte da library.js di Tavola (Davide Cataldo); qui ogni file è legato a un titolo AniList (mediaId, 0 = da collegare).
// I file scelti vengono copiati nell'app: gli originali non si toccano mai.
import { db } from './db.js';
import { parseName, naturalCompare, isComicName, COMIC_EXT } from './domain.js';
import { openSource, sniffBlob, rarToZip, ComicError } from './sources.js';
import { openZip, readEntry } from './zip.js';

const num = (s) => Number(String(s).replace(',', '.'));
const CAP = /(?:^|[^a-z])(?:capitol[oi]|cap|chapters?|ch|c|episodio|ep)\.?\s*(\d+(?:[.,]\d+)?)(?:(?:[-–](?:c|ch|cap)?\.?|\s+[-–]\s+(?:c|ch|cap)\.?\s*)(\d+(?:[.,]\d+)?))?(?!\d)/i;
const VOL = /(?:^|[^a-z])(?:volume|vol|v|tom[eo]|t|book|libro)\.?\s*(\d+(?:[.,]\d+)?)(?!\d)/i;

/** Dal nome del file: serie, capitolo o volume (kind null se non si capisce), numero, fine dell'intervallo. */
export function readName(fileName) {
  const p = parseName(fileName);
  const s = fileName.replace(COMIC_EXT, '').replaceAll('_', ' ').replace(/\[[^\]]*\]/g, ' ');
  const c = CAP.exec(s), v = VOL.exec(s);
  // "Naruto v03" → "Naruto"; se resta solo "Capitolo" o un numero, la serie non si conosce
  p.series = p.series.replace(/\s+(?:volume|vol|v)\.?\s*\d+$/i, '').trim();
  if (/^(?:capitol[oi]|cap|chapters?|ch|volume|vol|episodio|ep|\d+)?\.?$/i.test(p.series)) p.series = '';
  if (c) { const a = num(c[1]), b = c[2] ? num(c[2]) : null; return { series: p.series, kind: 'cap', number: a, to: b > a && !(b >= 1900 && b < 2100 && a < 1500) ? b : null }; }
  if (v) return { series: p.series, kind: 'vol', number: num(v[1]), to: null };
  const range = /(\d+)-(\d+)\s*$/.exec(s);
  const to = range && num(range[1]) === p.number && num(range[2]) > p.number && num(range[2]) < 1900 ? num(range[2]) : null;
  return { series: p.series, kind: null, number: p.number, to };
}

export const getVolume = (id) => db.get('volumes', id);
export const getFile = (id) => db.get('files', id);
export const getProgress = (id) => db.get('progress', id);
export const getPrefs = async (mediaId) => (await db.get('prefs', mediaId)) ?? {};
export const setPrefs = async (mediaId, patch) => db.put('prefs', { ...(await getPrefs(mediaId)), ...patch }, mediaId);

export const order = (a, b) => (a.kind === b.kind ? 0 : a.kind === 'cap' ? -1 : 1)
  || (a.number ?? Infinity) - (b.number ?? Infinity) || naturalCompare(a.fileName, b.fileName);
export const volumesOf = async (mediaId) => (await db.byIndex('volumes', 'mediaId', mediaId)).sort(order);

/** Elenco leggero per l'interfaccia: { mediaId: [{ id, kind, n, to, page, pages, done, at, err, name, series }] } */
export async function index() {
  const [vols, prog] = await Promise.all([db.all('volumes'), db.all('progress')]);
  const p = new Map(prog.map((x) => [x.volumeId, x])), out = {};
  for (const v of vols.sort(order)) {
    const r = p.get(v.id);
    (out[v.mediaId] ??= []).push({ id: v.id, kind: v.kind, n: v.number, to: v.to ?? null, page: r?.page ?? 0, pages: v.pageCount,
      done: !!r?.completed, at: r?.updatedAt ?? 0, err: v.error ?? null, name: v.fileName, series: v.series });
  }
  return out;
}

async function storeBlob(id, blob) {
  try { await db.put('files', blob, id); }
  catch { await db.put('files', new Blob([await blob.arrayBuffer()], { type: blob.type }), id); } // vecchie versioni di Safari
}

// Mancano i decodificatori di pdf.js per questi formati di scansione: le pagine uscirebbero bianche
async function hasBlankScans(blob) {
  const step = 4 * 1024 * 1024, dec = new TextDecoder('latin1');
  for (let i = 0; i < blob.size; i += step) {
    if (/\/(?:JPXDecode|JBIG2Decode|CCITTFaxDecode)/.test(dec.decode(await blob.slice(i, i + step + 32).arrayBuffer()))) return true;
  }
  return false;
}

/** Importa i file scelti. Restituisce { ids, dup, elsewhere: [id], bad: [{ name, why }] }. */
export async function importFiles(files, { mediaId = 0, defaultKind = null, onStep }) {
  navigator.storage?.persist?.().catch(() => {});
  const r = { ids: [], dup: 0, elsewhere: [], bad: [] };
  const queue = files.map((f) => ({ blob: f, name: f.name, depth: 0 }));
  let i = 0;
  while (queue.length) {
    const { blob, name, depth } = queue.shift();
    onStep?.(++i, i + queue.length);
    const twin = (await db.byIndex('volumes', 'fingerprint', [name, blob.size]))[0];
    if (twin) {
      // già presente ma mai collegato: ora si sa a quale titolo appartiene
      if (mediaId && !twin.mediaId) { await db.put('volumes', { ...twin, mediaId }); r.ids.push(twin.id); }
      else { r.dup++; if (mediaId && twin.mediaId !== mediaId) r.elsewhere.push(twin.id); }
      continue;
    }
    let id = null;
    try {
      let format = await sniffBlob(blob);
      if (format === 'unknown') throw new ComicError('Formato non riconosciuto: servono CBZ, CBR o PDF.');
      if (format === 'cbz' && depth < 3) {
        const zip = await openZip(blob);
        const inner = zip.entries.filter((e) => !e.dir && isComicName(e.name));
        if (inner.length) { // uno ZIP con dentro più volumi
          for (const e of inner) queue.push({ blob: await readEntry(zip, e), name: e.name.split('/').pop(), depth: depth + 1 });
          continue;
        }
      }
      if (format === 'pdf' && await hasBlankScans(blob)) throw new ComicError('PDF scansionato in un formato che non so ancora leggere. Prova la versione CBZ.');
      let data = blob;
      if (format === 'cbr') { data = await rarToZip(blob); format = 'cbz'; }
      const src = await openSource(data, format);
      const pageCount = src.pageCount, meta = src.meta;
      src.close();
      const n = readName(name);
      id = await db.add('volumes', {
        mediaId, fileName: name, fileSize: blob.size, format, pageCount, to: n.to, error: null, addedAt: Date.now(),
        series: meta?.series?.trim() || n.series, number: n.number ?? meta?.number ?? null,
        kind: n.kind ?? defaultKind ?? (pageCount > 100 ? 'vol' : 'cap'), // senza indicazioni decide la lunghezza
      });
      await storeBlob(id, data);
      r.ids.push(id);
    } catch (e) {
      if (id) await remove(id).catch(() => {});
      const full = e?.name === 'QuotaExceededError';
      r.bad.push({ name, why: full ? 'Spazio sul dispositivo esaurito.' : e instanceof ComicError ? e.message : 'File non leggibile.' });
      if (full) break;
    }
  }
  return r;
}

export async function link(ids, mediaId) {
  for (const id of ids) { const v = await getVolume(id); if (v) await db.put('volumes', { ...v, mediaId }); }
}
export async function edit(id, patch) { const v = await getVolume(id); if (v) await db.put('volumes', { ...v, ...patch }); }
export async function saveProgress(volumeId, page, pageCount, completed = false) {
  const old = await getProgress(volumeId);
  await db.put('progress', { volumeId, page, pageCount, completed: completed || old?.completed === true, updatedAt: Date.now() });
}
export const markUnread = (id) => db.del('progress', id);
export const remove = (id) => db.run(['volumes', 'files', 'progress'], 'readwrite', (t) => {
  t.objectStore('files').delete(id); t.objectStore('progress').delete(id); t.objectStore('volumes').delete(id);
});
