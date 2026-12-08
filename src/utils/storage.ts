import type { Album, PhotoItem } from '../types';

const DB_NAME = 'GuangYingZhiLocalDB';
const DB_VERSION = 1;
const STORE_NAME = 'workspace';
const STATE_KEY = 'library_v1';

export interface LibrarySnapshot {
  albums: Album[];
  photos: PhotoItem[];
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadLibraryState(): Promise<LibrarySnapshot | null> {
  try {
    const db = await openDB();
    return await new Promise<LibrarySnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => resolve((req.result as LibrarySnapshot) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      return raw ? (JSON.parse(raw) as LibrarySnapshot) : null;
    } catch {
      return null;
    }
  }
}

export async function saveLibraryState(snapshot: LibrarySnapshot): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(snapshot, STATE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore quota errors in fallback mode
    }
  }
}
