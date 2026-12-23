// The song library lives in this browser's IndexedDB: nothing is uploaded.
const DB_NAME = 'seesound-library';
const STORE = 'songs';
const VERSION = 1;

function openDb(indexedDb = globalThis.indexedDB, name = DB_NAME) {
  return new Promise((resolve, reject) => {
    const request = indexedDb.open(name, VERSION);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function run(db, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Library storage was aborted (is the disk full?)'));
  });
}

/** The optional chart lives with the fingerprint. Older records lack it, null means analysis failed. name: another collection. */
export function createLibraryStore(indexedDb, name) {
  const dbPromise = openDb(indexedDb, name);
  return {
    all: async () => run(await dbPromise, 'readonly', (store) => store.getAll()),
    put: async (song) => run(await dbPromise, 'readwrite', (store) => store.put(song)),
    remove: async (id) => run(await dbPromise, 'readwrite', (store) => store.delete(id)),
  };
}
