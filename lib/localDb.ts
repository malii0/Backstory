import { LogMetadata } from "./types";

const DB_NAME = "backstory_local_db";
const DB_VERSION = 1;
const STORE_NAME = "media_logs";

interface StoredMediaLogRecord {
  key: string;
  log: LogMetadata;
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function isIndexedDbAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openLocalDb(): Promise<IDBDatabase> {
  if (!isIndexedDbAvailable()) {
    return Promise.reject(new Error("IndexedDB is not available"));
  }

  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        db.onclose = () => {
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        dbPromise = null;
        reject(request.error ?? new Error("Failed to open IndexedDB"));
      };

      request.onblocked = () => {
        dbPromise = null;
        reject(new Error("IndexedDB open was blocked"));
      };
    } catch (err) {
      dbPromise = null;
      reject(err);
    }
  });

  return dbPromise;
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore, tx: IDBTransaction) => void,
  getResult?: () => T,
): Promise<T> {
  return openLocalDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        try {
          const tx = db.transaction(STORE_NAME, mode);
          const store = tx.objectStore(STORE_NAME);

          tx.oncomplete = () => {
            resolve(getResult ? getResult() : (undefined as T));
          };
          tx.onerror = () => {
            reject(tx.error ?? new Error("IndexedDB transaction failed"));
          };
          tx.onabort = () => {
            reject(tx.error ?? new Error("IndexedDB transaction aborted"));
          };

          executor(store, tx);
        } catch (err) {
          reject(err);
        }
      }),
  );
}

export async function fetchLogsFromLocalDb(): Promise<{
  data: Record<string, LogMetadata>;
  error: "idb_unsupported" | "idb_read_failed" | null;
}> {
  if (!isIndexedDbAvailable()) {
    return {
      data: {},
      error: "idb_unsupported",
    };
  }

  try {
    let records: StoredMediaLogRecord[] = [];

    await runTransaction<void>("readonly", (store) => {
      const req = store.getAll();
      req.onsuccess = () => {
        records = Array.isArray(req.result)
          ? (req.result as StoredMediaLogRecord[])
          : [];
      };
    });

    const logsRecord: Record<string, LogMetadata> = {};
    for (const rec of records) {
      if (rec && typeof rec.key === "string" && rec.log && typeof rec.log === "object") {
        logsRecord[rec.key] = rec.log;
      }
    }

    return { data: logsRecord, error: null };
  } catch {
    return {
      data: {},
      error: "idb_read_failed",
    };
  }
}

export async function saveLogToLocalDb(
  key: string,
  log: LogMetadata,
): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  try {
    await runTransaction<void>("readwrite", (store) => {
      const record: StoredMediaLogRecord = { key, log };
      store.put(record);
    });
    return true;
  } catch {
    return false;
  }
}

export async function saveBulkLogsToLocalDb(
  updates: { key: string; log: LogMetadata }[],
): Promise<boolean> {
  if (updates.length === 0) return true;
  if (!isIndexedDbAvailable()) return false;

  try {
    await runTransaction<void>("readwrite", (store) => {
      for (const { key, log } of updates) {
        const record: StoredMediaLogRecord = { key, log };
        store.put(record);
      }
    });
    return true;
  } catch {
    return false;
  }
}

export async function deleteLogFromLocalDb(key: string): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  try {
    await runTransaction<void>("readwrite", (store) => {
      store.delete(key);
    });
    return true;
  } catch {
    return false;
  }
}

export async function deleteBulkLogsFromLocalDb(
  keys: string[],
): Promise<boolean> {
  if (keys.length === 0) return true;
  if (!isIndexedDbAvailable()) return false;

  try {
    await runTransaction<void>("readwrite", (store) => {
      for (const key of keys) {
        store.delete(key);
      }
    });
    return true;
  } catch {
    return false;
  }
}

export async function replaceAllLogsInLocalDb(
  logs: Record<string, LogMetadata>,
): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;

  try {
    const entries = Object.entries(logs);
    await runTransaction<void>("readwrite", (store) => {
      store.clear();
      for (const [key, log] of entries) {
        const record: StoredMediaLogRecord = { key, log };
        store.put(record);
      }
    });
    return true;
  } catch {
    return false;
  }
}
