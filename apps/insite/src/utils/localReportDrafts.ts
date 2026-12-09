import AsyncStorage from "@react-native-async-storage/async-storage";
import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";

const STORAGE_PREFIX = "@insite_report_draft:";
const PHOTO_DB = "insite-report-drafts";
const PHOTO_STORE = "photos";
const PHOTO_PREFIX = "insite-local-photo:";
let nativePhotoDirectory: Directory | null = null;

function getNativePhotoDirectory(): Directory {
  if (Platform.OS === "web") {
    throw new Error("Native photo storage is unavailable on web.");
  }
  if (!nativePhotoDirectory) {
    nativePhotoDirectory = new Directory(Paths.document, "report-draft-photos");
  }
  return nativePhotoDirectory;
}
let photoDbPromise: Promise<IDBDatabase> | null = null;
const persistedPhotoCache = new Map<string, Record<string, unknown>>();

function getPhotoDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("Local photo storage is unavailable."));
  if (!photoDbPromise) {
    photoDbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(PHOTO_DB, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(PHOTO_STORE)) request.result.createObjectStore(PHOTO_STORE);
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); photoDbPromise = null; };
        resolve(db);
      };
      request.onerror = () => { photoDbPromise = null; reject(request.error); };
    });
  }
  return photoDbPromise;
}

async function photoDbRequest<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await getPhotoDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(PHOTO_STORE, mode);
    const request = action(transaction.objectStore(PHOTO_STORE));
    let result!: T;
    request.onsuccess = () => { result = request.result; };
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function stablePhotoId(draftId: string, uri: string) {
  let hash = 2166136261;
  const input = draftId + "|" + uri;
  for (let i = 0; i < input.length; i++) { hash ^= input.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(16);
}

function isLocalPhoto(value: Record<string, unknown>): boolean {
  const uri = value.uri;
  return typeof uri === "string" &&
    typeof value.mimeType === "string" &&
    !/^https?:\/\//i.test(uri) &&
    !uri.startsWith(PHOTO_PREFIX);
}

async function persistPhoto(value: Record<string, unknown>, draftId: string): Promise<Record<string, unknown>> {
  const uri = value.uri as string;

  // Never persist a browser blob URL. It only exists in the current page
  // session; store the stable IndexedDB key so it can be restored later.
  if (Platform.OS === "web" && typeof value.__localDraftPhotoId === "string") {
    const id = value.__localDraftPhotoId;
    return { ...value, uri: PHOTO_PREFIX + id };
  }

  if (!isLocalPhoto(value) || typeof value.__localDraftPhotoId === "string") return value;
  const cacheKey = draftId + "|" + uri;
  const cached = persistedPhotoCache.get(cacheKey);
  if (cached) return cached;
  const id = stablePhotoId(draftId, uri);

  if (Platform.OS === "web") {
    const response = await fetch(uri);
    if (!response.ok) throw new Error("A report photo could not be saved on this device.");
    const blob = await response.blob();
    await photoDbRequest("readwrite", store => store.put(blob, id));
    const saved = { ...value, uri: PHOTO_PREFIX + id, __localDraftPhotoId: id };
    persistedPhotoCache.set(cacheKey, saved);
    return saved;
  }

  const photoDirectory = getNativePhotoDirectory();
  if (!photoDirectory.exists) photoDirectory.create({ idempotent: true, intermediates: true });
  const extension = String(value.mimeType).includes("png") ? "png" : "jpg";
  const destination = new File(photoDirectory, id + "." + extension);
  if (!destination.exists) new File(uri).copy(destination);
  const saved = { ...value, uri: destination.uri, __localDraftPhotoId: id };
  persistedPhotoCache.set(cacheKey, saved);
  return saved;
}

async function restorePhoto(value: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  const uri = value.uri;
  if (Platform.OS !== "web" || typeof uri !== "string") return value;

  // Older drafts may contain an expired blob: URL alongside the stable ID.
  // Prefer the ID and recreate a fresh object URL from IndexedDB.
  const id =
    typeof value.__localDraftPhotoId === "string"
      ? value.__localDraftPhotoId
      : uri.startsWith(PHOTO_PREFIX)
        ? uri.slice(PHOTO_PREFIX.length)
        : null;
  if (!id) return value;
  try {
    const blob = await photoDbRequest<Blob | undefined>("readonly", store => store.get(id));
    if (!blob) return null;
    return { ...value, uri: URL.createObjectURL(blob), __localDraftPhotoId: id };
  } catch {
    return null;
  }
}

async function mapPhotos(value: unknown, draftId: string, restore: boolean): Promise<unknown> {
  if (Array.isArray(value)) {
    const mapped = await Promise.all(value.map(item => mapPhotos(item, draftId, restore)));
    return mapped.filter(item => item !== null);
  }
  if (!value || typeof value !== "object") return value;
  const record = value as Record<string, unknown>;
  if (typeof record.uri === "string" && typeof record.mimeType === "string") {
    return restore ? restorePhoto(record) : persistPhoto(record, draftId);
  }
  const entries = await Promise.all(Object.entries(record).map(async ([key, child]) => [key, await mapPhotos(child, draftId, restore)] as const));
  return Object.fromEntries(entries);
}

export async function saveLocalReportDraft<T>(draftId: string, payload: T): Promise<void> {
  const durablePayload = await mapPhotos(payload, draftId, false);
  await AsyncStorage.setItem(STORAGE_PREFIX + draftId, JSON.stringify({
    payload: durablePayload,
    updatedAt: new Date().toISOString(),
  }));
}

export async function loadLocalReportDraft<T>(draftId: string): Promise<{ payload: T; updatedAt: string } | null> {
  const raw = await AsyncStorage.getItem(STORAGE_PREFIX + draftId);
  if (!raw) return null;
  const parsed = JSON.parse(raw) as { payload: T; updatedAt: string };
  const payload = await mapPhotos(parsed.payload, draftId, true) as T;
  return { payload, updatedAt: parsed.updatedAt };
}

export async function clearLocalReportDraft(draftId: string): Promise<void> {
  for (const key of persistedPhotoCache.keys()) {
    if (key.startsWith(draftId + "|")) persistedPhotoCache.delete(key);
  }
  const raw = await AsyncStorage.getItem(STORAGE_PREFIX + draftId);
  await AsyncStorage.removeItem(STORAGE_PREFIX + draftId);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw) as { payload: unknown };
    const clean = async (value: unknown): Promise<void> => {
      if (Array.isArray(value)) { await Promise.all(value.map(clean)); return; }
      if (!value || typeof value !== "object") return;
      const record = value as Record<string, unknown>;
      if (typeof record.__localDraftPhotoId === "string") {
        const id = record.__localDraftPhotoId;
        if (Platform.OS === "web") await photoDbRequest("readwrite", store => store.delete(id));
        else if (typeof record.uri === "string" && record.uri.startsWith(getNativePhotoDirectory().uri)) {
          try { const file = new File(record.uri); if (file.exists) file.delete(); } catch { /* best-effort local cleanup */ }
        }
      }
      await Promise.all(Object.values(record).map(clean));
    };
    await clean(parsed.payload);
  } catch (error) {
    console.warn("Unable to clean up report draft photos:", error);
  }
}
