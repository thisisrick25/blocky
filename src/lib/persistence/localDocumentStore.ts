const DB_NAME = "blocky-local-documents";
const STORE_NAME = "documents";

export interface LocalDocumentStore {
  load(documentId: string): Promise<Uint8Array | null>;
  save(documentId: string, update: Uint8Array): Promise<void>;
  close(): void;
}

function toUint8Array(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    const view = value as ArrayBufferView;
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  }
  throw new Error("Stored document update has an unsupported format");
}

function awaitRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function awaitTransaction(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("IndexedDB transaction failed"));
  });
}

export async function openLocalDocumentStore(
  factory: IDBFactory = indexedDB,
): Promise<LocalDocumentStore> {
  const openRequest = factory.open(DB_NAME, 1);
  openRequest.onupgradeneeded = () => {
    const db = openRequest.result;
    if (!db.objectStoreNames.contains(STORE_NAME)) {
      db.createObjectStore(STORE_NAME, { keyPath: "id" });
    }
  };
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    openRequest.onsuccess = () => resolve(openRequest.result);
    openRequest.onerror = () =>
      reject(openRequest.error ?? new Error("IndexedDB open failed"));
    openRequest.onblocked = () => reject(new Error("IndexedDB open blocked"));
  });

  return {
    async load(documentId) {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).get(documentId);
      const record = (await awaitRequest(request)) as
        | { id: string; update: unknown }
        | undefined;
      await awaitTransaction(tx);
      return record ? toUint8Array(record.update) : null;
    },
    async save(documentId, update) {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({ id: documentId, update });
      await awaitTransaction(tx);
    },
    close() {
      db.close();
    },
  };
}
