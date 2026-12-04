export type OfflineFormType =
  | "flha"
  | "install_reports"
  | "inspection_reports"
  | "markouts";

export interface OfflineDraft<T = unknown> {
  id: string;
  userId: string;
  jobId: number;
  formType: OfflineFormType | string;
  payload: T;
  updatedAt: string;
}

export type OfflineQueueStatus =
  | "pending"
  | "uploading"
  | "submitting"
  | "failed";

export interface OfflineSubmission<T = unknown> {
  id: string;
  userId: string;
  jobId: number;
  formType: OfflineFormType | string;
  payload: T;
  photoIds: string[];
  draftId?: string;
  status: OfflineQueueStatus;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  lastError?: string;
}

export interface OfflinePhoto {
  id: string;
  userId: string;
  jobId: number;
  blob: Blob;
  mimeType: string;
  fileName: string;
  category?: string;
  tag?: string;
  size: number;
  createdAt: string;
}

const DATABASE_NAME = "insite-offline";
const DATABASE_VERSION = 1;

let databasePromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(
      new Error("Offline storage is not available in this browser."),
    );
  }

  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains("drafts")) {
        const store = database.createObjectStore("drafts", { keyPath: "id" });
        store.createIndex("userId", "userId", { unique: false });
        store.createIndex("updatedAt", "updatedAt", { unique: false });
      }

      if (!database.objectStoreNames.contains("submissions")) {
        const store = database.createObjectStore("submissions", {
          keyPath: "id",
        });
        store.createIndex("userId", "userId", { unique: false });
        store.createIndex("status", "status", { unique: false });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }

      if (!database.objectStoreNames.contains("photos")) {
        const store = database.createObjectStore("photos", { keyPath: "id" });
        store.createIndex("userId", "userId", { unique: false });
        store.createIndex("jobId", "jobId", { unique: false });
      }
    };

    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        databasePromise = null;
      };
      resolve(database);
    };

    request.onerror = () => {
      databasePromise = null;
      reject(request.error ?? new Error("Unable to open offline storage."));
    };

    request.onblocked = () => {
      databasePromise = null;
      reject(
        new Error(
          "Offline storage is busy in another Insite tab. Close other tabs and try again.",
        ),
      );
    };
  });

  return databasePromise;
}

function runRequest<T>(
  storeName: "drafts" | "submissions" | "photos",
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T> | undefined,
): Promise<T | undefined> {
  return openDatabase().then(
    (database) =>
      new Promise<T | undefined>((resolve, reject) => {
        const transaction = database.transaction(storeName, mode);
        const request = action(transaction.objectStore(storeName));

        transaction.oncomplete = () => resolve(request?.result);
        transaction.onerror = () =>
          reject(transaction.error ?? new Error("Offline storage failed."));
        transaction.onabort = () =>
          reject(transaction.error ?? new Error("Offline storage was interrupted."));
      }),
  );
}

export async function getOfflineRecord<T>(
  store: "drafts" | "submissions" | "photos",
  id: string,
): Promise<T | null> {
  return (
    (await runRequest<T>(store, "readonly", (objectStore) =>
      objectStore.get(id),
    )) ?? null
  );
}

export async function putOfflineRecord<T extends { id: string }>(
  store: "drafts" | "submissions" | "photos",
  record: T,
): Promise<void> {
  await runRequest(store, "readwrite", (objectStore) =>
    objectStore.put(record),
  );
}

export async function deleteOfflineRecord(
  store: "drafts" | "submissions" | "photos",
  id: string,
): Promise<void> {
  await runRequest(store, "readwrite", (objectStore) =>
    objectStore.delete(id),
  );
}

export async function getOfflineRecordsByUser<T extends { userId: string }>(
  store: "drafts" | "submissions" | "photos",
  userId: string,
): Promise<T[]> {
  return (
    (await runRequest<T[]>(store, "readonly", (objectStore) =>
      objectStore.index("userId").getAll(userId),
    )) ?? []
  );
}

export async function clearOfflineDatabaseForUser(
  userId: string,
): Promise<void> {
  const database = await openDatabase();

  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(
      ["drafts", "submissions", "photos"],
      "readwrite",
    );

    for (const storeName of ["drafts", "submissions", "photos"] as const) {
      const store = transaction.objectStore(storeName);
      const request = store.index("userId").openCursor(IDBKeyRange.only(userId));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        cursor.delete();
        cursor.continue();
      };
    }

    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("Unable to clear offline data."));
    transaction.onabort = () =>
      reject(
        transaction.error ?? new Error("Clearing offline data was interrupted."),
      );
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) {
    return false;
  }

  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
