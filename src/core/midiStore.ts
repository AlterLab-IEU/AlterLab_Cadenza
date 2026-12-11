// Imported MIDI files persist in IndexedDB so the song list survives a reload.

const DB = 'cadenza';
const STORE = 'midis';

export interface StoredMidi {
  id: string;
  name: string;
  data: ArrayBuffer;
  added: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putMidi(m: StoredMidi): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(m);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function allMidis(): Promise<StoredMidi[]> {
  try {
    const db = await open();
    const out = await new Promise<StoredMidi[]>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result as StoredMidi[]);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return out.sort((a, b) => a.added - b.added);
  } catch {
    return [];
  }
}

export async function deleteMidi(id: string): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
