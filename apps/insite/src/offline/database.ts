import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

export type OfflineFormType = "flha" | "install_reports" | "inspection_reports" | "markouts";
export interface OfflineDraft<T = unknown> { id: string; userId: string; jobId: number; formType: OfflineFormType | string; payload: T; updatedAt: string; }
export type OfflineQueueStatus = "pending" | "uploading" | "submitting" | "failed";
export interface OfflineSubmission<T = unknown> { id: string; userId: string; jobId: number; formType: OfflineFormType | string; payload: T; photoIds: string[]; draftId?: string; status: OfflineQueueStatus; attempts: number; createdAt: string; updatedAt: string; lastError?: string; }
export interface OfflinePhoto { id: string; userId: string; jobId: number; blob?: Blob; fileUri?: string; mimeType: string; fileName: string; category?: string; tag?: string; size: number; createdAt: string; }

type StoreName = "drafts" | "submissions" | "photos";
const DATABASE_NAME = "insite-offline";
const DATABASE_VERSION = 1;
let databasePromise: Promise<IDBDatabase> | null = null;
const nativeKey = (store: StoreName) => DATABASE_NAME + ":" + store;

async function readNativeStore<T extends { id: string }>(store: StoreName): Promise<T[]> {
  const raw = await AsyncStorage.getItem(nativeKey(store));
  if (!raw) return [];
  try { const parsed: unknown = JSON.parse(raw); return Array.isArray(parsed) ? parsed as T[] : []; }
  catch { throw new Error("Saved Insite offline data could not be read. Your local data has been left untouched."); }
}
async function writeNativeStore<T extends { id: string }>(store: StoreName, records: T[]): Promise<void> {
  await AsyncStorage.setItem(nativeKey(store), JSON.stringify(records));
}
function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("Offline storage is not available in this browser."));
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("drafts")) { const s = db.createObjectStore("drafts", { keyPath: "id" }); s.createIndex("userId", "userId", { unique: false }); s.createIndex("updatedAt", "updatedAt", { unique: false }); }
      if (!db.objectStoreNames.contains("submissions")) { const s = db.createObjectStore("submissions", { keyPath: "id" }); s.createIndex("userId", "userId", { unique: false }); s.createIndex("status", "status", { unique: false }); s.createIndex("createdAt", "createdAt", { unique: false }); }
      if (!db.objectStoreNames.contains("photos")) { const s = db.createObjectStore("photos", { keyPath: "id" }); s.createIndex("userId", "userId", { unique: false }); s.createIndex("jobId", "jobId", { unique: false }); }
    };
    request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); databasePromise = null; }; resolve(db); };
    request.onerror = () => { databasePromise = null; reject(request.error ?? new Error("Unable to open offline storage.")); };
    request.onblocked = () => { databasePromise = null; reject(new Error("Offline storage is busy in another Insite tab. Close other tabs and try again.")); };
  });
  return databasePromise;
}
function runRequest<T>(store: StoreName, mode: IDBTransactionMode, action: (s: IDBObjectStore) => IDBRequest<T> | undefined): Promise<T | undefined> {
  return openDatabase().then(db => new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(store, mode); const request = action(tx.objectStore(store));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error ?? new Error("Offline storage failed."));
    tx.onabort = () => reject(tx.error ?? new Error("Offline storage was interrupted."));
  }));
}
export async function getOfflineRecord<T>(store: StoreName, id: string): Promise<T | null> {
  if (Platform.OS !== "web") return (await readNativeStore<{ id: string } & T>(store)).find(x => x.id === id) ?? null;
  return (await runRequest<T>(store, "readonly", s => s.get(id))) ?? null;
}
export async function putOfflineRecord<T extends { id: string }>(store: StoreName, record: T): Promise<void> {
  if (Platform.OS !== "web") { const rows = await readNativeStore<T>(store); const i = rows.findIndex(x => x.id === record.id); if (i < 0) rows.push(record); else rows[i] = record; await writeNativeStore(store, rows); return; }
  await runRequest(store, "readwrite", s => s.put(record));
}
export async function deleteOfflineRecord(store: StoreName, id: string): Promise<void> {
  if (Platform.OS !== "web") { await writeNativeStore(store, (await readNativeStore<{ id: string }>(store)).filter(x => x.id !== id)); return; }
  await runRequest(store, "readwrite", s => s.delete(id));
}
export async function getOfflineRecordsByUser<T extends { userId: string }>(store: StoreName, userId: string): Promise<T[]> {
  if (Platform.OS !== "web") return (await readNativeStore<T & { id: string }>(store)).filter(x => x.userId === userId);
  return (await runRequest<T[]>(store, "readonly", s => s.index("userId").getAll(userId))) ?? [];
}
export async function clearOfflineDatabaseForUser(userId: string): Promise<void> {
  if (Platform.OS !== "web") { for (const store of ["drafts", "submissions", "photos"] as const) await writeNativeStore(store, (await readNativeStore<{ id: string; userId: string }>(store)).filter(x => x.userId !== userId)); return; }
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["drafts", "submissions", "photos"], "readwrite");
    for (const name of ["drafts", "submissions", "photos"] as const) { const req = tx.objectStore(name).index("userId").openCursor(IDBKeyRange.only(userId)); req.onsuccess = () => { const cursor = req.result; if (cursor) { cursor.delete(); cursor.continue(); } }; }
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error ?? new Error("Unable to clear offline data.")); tx.onabort = () => reject(tx.error ?? new Error("Clearing offline data was interrupted."));
  });
}
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
  try { return await navigator.storage.persist(); } catch { return false; }
}
