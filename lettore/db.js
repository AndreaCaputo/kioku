// Archivio locale del lettore su IndexedDB (da Tavola di Davide Cataldo, adattato a Kioku).
// Cambi allo schema: aumentare DB_VERSION e aggiungere la migrazione, mai cancellare i dati.
const DB_NAME = 'kioku-lettore';
const DB_VERSION = 1;
let dbPromise = null;

function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      if (e.oldVersion < 1) {
        const v = req.result.createObjectStore('volumes', { keyPath: 'id', autoIncrement: true });
        v.createIndex('mediaId', 'mediaId');
        v.createIndex('fingerprint', ['fileName', 'fileSize']);
        req.result.createObjectStore('progress', { keyPath: 'volumeId' });
        req.result.createObjectStore('files'); // volumeId → Blob
        req.result.createObjectStore('prefs'); // mediaId → { direction, mode }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbPromise = null; reject(req.error); };
  });
  return dbPromise;
}
async function run(stores, mode, fn) {
  const d = await open();
  return new Promise((resolve, reject) => {
    const t = d.transaction(stores, mode), req = fn(t);
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new Error('Operazione annullata.'));
  });
}
export const db = {
  get: (s, k) => run([s], 'readonly', (t) => t.objectStore(s).get(k)),
  all: (s) => run([s], 'readonly', (t) => t.objectStore(s).getAll()),
  put: (s, v, k) => run([s], 'readwrite', (t) => (k === undefined ? t.objectStore(s).put(v) : t.objectStore(s).put(v, k))),
  add: (s, v) => run([s], 'readwrite', (t) => t.objectStore(s).add(v)),
  del: (s, k) => run([s], 'readwrite', (t) => t.objectStore(s).delete(k)),
  byIndex: (s, i, k) => run([s], 'readonly', (t) => t.objectStore(s).index(i).getAll(k)),
  run,
};
