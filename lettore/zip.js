// Lettura ZIP ad accesso casuale su un Blob: si legge solo l'indice centrale e poi la singola voce richiesta,
// senza caricare l'archivio intero in memoria (importante su iPhone). Decompressione con DecompressionStream
// ('deflate-raw', iOS 16.4+). Contiene anche uno scrittore ZIP minimo "store" usato per convertire i CBR.

export class ComicError extends Error {}

const u16 = (v, o) => v.getUint16(o, true);
const u32 = (v, o) => v.getUint32(o, true);
const u64 = (v, o) => Number(v.getBigUint64(o, true));

async function bytes(blob, start, end) {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

const utf8 = new TextDecoder('utf-8');
// Nomi senza flag UTF-8: spesso CP437, ma nei fumetti quasi sempre ASCII/UTF-8; si prova UTF-8 e poi latin1.
function decodeName(raw, isUtf8) {
  if (isUtf8) return utf8.decode(raw);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { return new TextDecoder('latin1').decode(raw); }
}

/** Apre un Blob ZIP e restituisce l'elenco delle voci (senza leggerne i dati). */
export async function openZip(blob) {
  const size = blob.size;
  const tailLen = Math.min(size, 65557);
  const tail = await bytes(blob, size - tailLen, size);
  const tv = new DataView(tail.buffer);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ComicError('Archivio ZIP danneggiato o non valido.');
  let count = u16(tv, eocd + 10);
  let cdSize = u32(tv, eocd + 12);
  let cdOffset = u32(tv, eocd + 16);
  // ZIP64
  if (cdOffset === 0xffffffff || count === 0xffff) {
    const locAt = eocd - 20;
    if (locAt >= 0 && u32(tv, locAt) === 0x07064b50) {
      const z64Off = u64(tv, locAt + 8);
      const z = new DataView((await bytes(blob, z64Off, z64Off + 56)).buffer);
      count = u64(z, 32); cdSize = u64(z, 40); cdOffset = u64(z, 48);
    }
  }
  const cd = await bytes(blob, cdOffset, cdOffset + cdSize);
  const v = new DataView(cd.buffer);
  const entries = [];
  let p = 0;
  for (let i = 0; i < count && p + 46 <= cd.length; i++) {
    if (u32(v, p) !== 0x02014b50) break;
    const flags = u16(v, p + 8), method = u16(v, p + 10);
    let compSize = u32(v, p + 20), uncompSize = u32(v, p + 24);
    const nameLen = u16(v, p + 28), extraLen = u16(v, p + 30), commentLen = u16(v, p + 32);
    let offset = u32(v, p + 46 - 4);
    const name = decodeName(cd.subarray(p + 46, p + 46 + nameLen), (flags & 0x800) !== 0);
    // campo extra ZIP64
    let e = p + 46 + nameLen;
    const eEnd = e + extraLen;
    while (e + 4 <= eEnd) {
      const id = u16(v, e), len = u16(v, e + 2);
      if (id === 0x0001) {
        let q = e + 4;
        if (uncompSize === 0xffffffff) { uncompSize = u64(v, q); q += 8; }
        if (compSize === 0xffffffff) { compSize = u64(v, q); q += 8; }
        if (offset === 0xffffffff) { offset = u64(v, q); q += 8; }
      }
      e += 4 + len;
    }
    entries.push({ name: name.replaceAll('\\', '/'), method, compSize, size: uncompSize, offset, encrypted: (flags & 1) !== 0, dir: name.endsWith('/') });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return { blob, entries };
}

/** Dati di una voce come Blob (decompressi in streaming). */
export async function readEntry(zip, entry, type = '') {
  if (entry.encrypted) throw new ComicError('Archivio protetto da password: non supportato.');
  const head = new DataView((await bytes(zip.blob, entry.offset, entry.offset + 30)).buffer);
  if (u32(head, 0) !== 0x04034b50) throw new ComicError('Archivio ZIP danneggiato.');
  const start = entry.offset + 30 + u16(head, 26) + u16(head, 28);
  const raw = zip.blob.slice(start, start + entry.compSize);
  if (entry.method === 0) return new Blob([raw], { type });
  if (entry.method !== 8) throw new ComicError('Compressione ZIP non supportata (serve "deflate").');
  const stream = raw.stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const out = await new Response(stream).blob();
  return type ? new Blob([out], { type }) : out;
}

export async function readEntryText(zip, entry) {
  return (await readEntry(zip, entry)).text();
}

// ---------- Scrittura ZIP "store" (senza compressione: le immagini sono già compresse) ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** files: [{ name, data: Uint8Array }] → Blob ZIP (store, nomi UTF-8). Limite 4 GB, sufficiente per un volume. */
export function writeStoreZip(files) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x800, true);
    lh.setUint16(8, 0, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, f.data.length, true); lh.setUint32(22, f.data.length, true); lh.setUint16(26, name.length, true);
    parts.push(lh, name, f.data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x800, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, f.data.length, true); ch.setUint32(24, f.data.length, true);
    ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
    central.push(ch, name);
    offset += 30 + name.length + f.data.length;
  }
  const cdSize = central.reduce((s, p) => s + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: 'application/vnd.comicbook+zip' });
}
