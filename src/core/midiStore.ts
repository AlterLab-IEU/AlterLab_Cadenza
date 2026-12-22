// Imported MIDI files and your takes persist in IndexedDB, so both survive a reload.

const DB = 'cadenza';
const STORE = 'midis';
const TAKES = 'takes';

/** How an imported file is read: which tracks each hand plays (none given: the reader's own choice), or where one track splits. */
export interface HandChoice {
  right: number[];
  left: number[];
  /** The lowest right-hand key when one track holds both hands. */
  split?: number;
}

export interface StoredMidi {
  id: string;
  name: string;
  data: ArrayBuffer;
  added: number;
  hands?: HandChoice;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
      if (!req.result.objectStoreNames.contains(TAKES)) req.result.createObjectStore(TAKES, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Wait for the whole transaction. A successful request can still be followed by a failed commit. */
async function write(
  change: (store: IDBObjectStore) => IDBRequest<IDBValidKey> | IDBRequest<undefined>,
  beforeCommit?: () => void,
): Promise<void> {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      let failure: unknown;
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('MIDI write aborted'));
      const abort = (err: unknown) => {
        failure = err;
        tx.abort();
      };
      try {
        const last = change(tx.objectStore(STORE));
        if (beforeCommit) last.onsuccess = () => {
          try {
            beforeCommit();
          } catch (err) {
            abort(err);
          }
        };
      } catch (err) {
        abort(err);
      }
    });
  } finally {
    db.close();
  }
}

export function putMidi(m: StoredMidi): Promise<void> {
  return write((store) => store.put(m));
}

export function deleteMidi(id: string): Promise<void> {
  return write((store) => store.delete(id));
}

/** The synchronous callback runs after the last request, while a failure can still abort the replacement. */
export function replaceMidis(midis: StoredMidi[], beforeCommit: () => void): Promise<void> {
  return write((store) => {
    const cleared = store.clear();
    let last;
    for (const m of midis) last = store.add(m);
    return last ?? cleared;
  }, beforeCommit);
}

export async function allMidis(): Promise<StoredMidi[]> {
  const db = await open();
  try {
    const out = await new Promise<StoredMidi[]>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      tx.oncomplete = () => resolve(req.result as StoredMidi[]);
      tx.onabort = () => reject(tx.error ?? new Error('MIDI read aborted'));
    });
    return out.sort((a, b) => a.added - b.added);
  } finally {
    db.close();
  }
}

async function takesTx<T>(mode: IDBTransactionMode, ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(TAKES, mode);
      const req = ask(tx.objectStore(TAKES));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error ?? new Error('take store aborted'));
    });
  } finally {
    db.close();
  }
}

/** The raw store of takes (see takes.ts, which knows what is in it). */
export const takesDb = {
  all: <T>(): Promise<T[]> => takesTx('readonly', (s) => s.getAll() as IDBRequest<T[]>),
  put: async (take: { id: string }): Promise<void> => {
    await takesTx('readwrite', (s) => s.put(take));
  },
  remove: async (id: string): Promise<void> => {
    await takesTx('readwrite', (s) => s.delete(id) as IDBRequest<undefined>);
  },
};
