import type { InvoiceSource } from '../types/invoice';

const DB_NAME = 'invoiceguard_receipt_vault';
const DB_VERSION = 1;
const STORE_NAME = 'receipt_files';
const MAX_STORED_BYTES = 10 * 1024 * 1024; // 10 MB

interface StoredReceiptFileRecord {
  storageKey: string;
  userId: string;
  invoiceId: string;
  kind: 'pdf' | 'image';
  filename?: string;
  mimeType: string;
  blob: Blob;
  sizeBytes: number;
  savedAt: string;
}

function buildStorageKey(userId: string, invoiceId: string): string {
  return `${userId || 'guest'}::${invoiceId}`;
}

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'storageKey' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const clean = base64.includes(',') ? base64.split(',')[1] : base64;
  const binaryStr = atob(clean);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read stored blob'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Safely persists the original uploaded PDF or image file in browser IndexedDB
 * scoped by (userId, invoiceId), keeping Firestore documents compact and within
 * the 1 MiB document limit.
 */
export async function saveReceiptFile(
  userId: string,
  invoiceId: string,
  source?: InvoiceSource | null
): Promise<boolean> {
  if (
    !source ||
    (source.kind !== 'pdf' && source.kind !== 'image') ||
    !source.base64 ||
    !source.mimeType
  ) {
    return false;
  }

  let db: IDBDatabase | null = null;
  try {
    const blob = base64ToBlob(source.base64, source.mimeType);
    if (blob.size > MAX_STORED_BYTES) {
      return false;
    }

    db = await openVaultDb();
    if (!db) return false;

    const record: StoredReceiptFileRecord = {
      storageKey: buildStorageKey(userId, invoiceId),
      userId: userId || 'guest',
      invoiceId,
      kind: source.kind,
      filename: source.filename,
      mimeType: source.mimeType,
      blob,
      sizeBytes: blob.size,
      savedAt: new Date().toISOString(),
    };

    return await new Promise<boolean>((resolve) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

/**
 * Retrieves a previously stored PDF/image receipt file from IndexedDB for previewing
 * inside the workspace without exposing or duplicating files across user accounts.
 */
export async function loadReceiptFile(
  userId: string,
  invoiceId: string
): Promise<InvoiceSource | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openVaultDb();
    if (!db) return null;

    const record = await new Promise<StoredReceiptFileRecord | undefined>((resolve) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(buildStorageKey(userId, invoiceId));
      req.onsuccess = () => resolve(req.result as StoredReceiptFileRecord | undefined);
      req.onerror = () => resolve(undefined);
    });

    if (!record || !(record.blob instanceof Blob)) {
      return null;
    }

    const base64 = await blobToBase64(record.blob);
    return {
      kind: record.kind,
      filename: record.filename,
      mimeType: record.mimeType || record.blob.type,
      base64,
    };
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

/**
 * Removes the stored binary receipt file from IndexedDB when an invoice is deleted.
 */
export async function deleteReceiptFile(userId: string, invoiceId: string): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openVaultDb();
    if (!db) return;

    await new Promise<void>((resolve) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(buildStorageKey(userId, invoiceId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore storage cleanup errors
  } finally {
    db?.close();
  }
}
