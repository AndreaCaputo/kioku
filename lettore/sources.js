// Sorgenti delle pagine: CBZ (ZIP), PDF (pdf.js) e conversione dei CBR (RAR, anche RAR5) in CBZ all'importazione.
import { openZip, readEntry, readEntryText, writeStoreZip, ComicError } from './zip.js';
import { naturalCompare, isImage, parseComicInfo, sniff } from './domain.js';

export { ComicError };

const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  bmp: 'image/bmp', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif' };
const mimeOf = (name) => MIME[name.split('.').pop().toLowerCase()] ?? '';

export async function sniffBlob(blob) {
  return sniff(new Uint8Array(await blob.slice(0, 16).arrayBuffer()));
}

/** Apre un volume salvato. Restituisce { pageCount, meta, page(i, maxW, maxH) → Blob, close() }. */
export async function openSource(blob, format) {
  const kind = format && format !== 'unknown' ? format : await sniffBlob(blob);
  let src;
  if (kind === 'cbz' || kind === 'cbr') src = await zipSource(blob); // i CBR sono già convertiti in ZIP
  else if (kind === 'pdf') src = await pdfSource(blob);
  else throw new ComicError('Formato non riconosciuto: servono CBZ, CBR o PDF.');
  if (src.pageCount === 0) { src.close(); throw new ComicError('Il file non contiene pagine leggibili.'); }
  return src;
}

async function zipSource(blob) {
  let zip;
  try { zip = await openZip(blob); } catch (e) {
    throw e instanceof ComicError ? e : new ComicError('Archivio CBZ danneggiato o non valido.');
  }
  const pages = zip.entries.filter((e) => !e.dir && isImage(e.name)).sort((a, b) => naturalCompare(a.name, b.name));
  let meta = null;
  const info = zip.entries.find((e) => /(^|\/)comicinfo\.xml$/i.test(e.name));
  if (info) { try { meta = parseComicInfo(await readEntryText(zip, info)); } catch { /* facoltativo */ } }
  return {
    pageCount: pages.length,
    meta,
    async page(i) { const e = pages[i]; return e ? readEntry(zip, e, mimeOf(e.name)) : null; },
    close() {},
  };
}

// ---------- PDF ----------
let pdfjsPromise = null;
function pdfjs() {
  pdfjsPromise ??= import('./vendor/pdf.min.mjs').then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;
    return lib;
  });
  return pdfjsPromise;
}

// Limite di pixel per pagina: iOS ha un tetto rigido alla memoria dei canvas.
const MAX_PIXELS = 4_000_000;

async function pdfSource(blob) {
  const lib = await pdfjs();
  let doc;
  const task = lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false });
  try {
    doc = await task.promise;
  } catch (e) {
    if (e?.name === 'PasswordException') throw new ComicError('PDF protetto da password: non supportato.');
    throw new ComicError('PDF danneggiato o non valido.');
  }
  return {
    pageCount: doc.numPages,
    meta: null,
    async page(i, maxW = 1200, maxH = 1800) {
      const page = await doc.getPage(i + 1);
      const base = page.getViewport({ scale: 1 });
      let scale = Math.min(maxW / base.width, maxH / base.height);
      if (base.width * base.height * scale * scale > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / (base.width * base.height));
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(vp.width)); canvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, canvas, viewport: vp }).promise;
      const out = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
      canvas.width = 0; canvas.height = 0; // libera subito la memoria del canvas (Safari)
      page.cleanup();
      return out;
    },
    close() { try { task.destroy(); } catch { /* già chiuso */ } },
  };
}

// ---------- CBR → CBZ ----------
let unrarPromise = null;
function unrar() {
  unrarPromise ??= Promise.all([
    import('./vendor/unrar.mjs'),
    fetch(new URL('./vendor/unrar.wasm', import.meta.url)).then((r) => r.arrayBuffer()),
  ]);
  return unrarPromise;
}

/** Converte un RAR in un CBZ "store" con le sole immagini (e ComicInfo). L'originale non serve più dopo. */
export async function rarToZip(blob) {
  const [lib, wasmBinary] = await unrar();
  let extractor;
  try {
    extractor = await lib.createExtractorFromData({ wasmBinary, data: await blob.arrayBuffer() });
  } catch {
    throw new ComicError('Archivio CBR non leggibile (danneggiato o cifrato).');
  }
  const files = [];
  try {
    const { files: it } = extractor.extract({
      files: (h) => !h.flags.directory && (isImage(h.name.replaceAll('\\', '/')) || /(^|[\\/])comicinfo\.xml$/i.test(h.name)),
    });
    for (const f of it) {
      if (f.fileHeader.flags.encrypted) throw new ComicError('Archivio protetto da password: non supportato.');
      if (f.extraction) files.push({ name: f.fileHeader.name.replaceAll('\\', '/'), data: f.extraction });
    }
  } catch (e) {
    if (e instanceof ComicError) throw e;
    throw new ComicError(/password/i.test(String(e?.reason ?? e?.message)) ? 'Archivio protetto da password: non supportato.'
      : 'Archivio CBR non leggibile (danneggiato o incompleto).');
  }
  return writeStoreZip(files);
}

// ---------- Immagini ----------

/** Carica un Blob immagine in un elemento <img> già decodificato. */
export function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new ComicError('Immagine non leggibile.')); };
    img.src = url;
  });
}

/** Miniatura JPEG (copertine) entro maxW×maxH. */
export async function thumbnail(blob, maxW = 360, maxH = 540) {
  const { img, url } = await loadImage(blob);
  try {
    const s = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * s));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * s));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const out = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    canvas.width = 0; canvas.height = 0;
    return out;
  } finally { URL.revokeObjectURL(url); }
}
