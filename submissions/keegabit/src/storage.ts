import { sdk } from "@theaiplatform/miniapp-sdk/sdk";
import { GRIDLINE_STORAGE } from "./assistantProtocol";
import { createLibrary, normalizeLibrary, type ProjectLibrary, prepareLibrary } from "./model";

const LIBRARY_KEY = "gridline.project-library.v1";
const LIBRARY_CAPACITY_PROBE_PREFIX = `${LIBRARY_KEY}.capacity-probe`;
const SAMPLE_DATABASE = "gridline.samples.v1";
const SAMPLE_STORE = "samples";
const protectedProjectStorages = new WeakSet<object>();
let hostProjectStorageProtected = false;

interface ProjectStorage {
  getItem(key: string): string | null;
  removeItem(key: string): void;
  setItem(key: string, value: string): void;
}

export class ProjectStorageQuotaError extends Error {
  constructor(options?: ErrorOptions) {
    super("Browser storage is full.", options);
    this.name = "ProjectStorageQuotaError";
  }
}

export class ProjectStorageRecoveryError extends Error {
  constructor(scope: "browser" | "host" = "browser", options?: ErrorOptions) {
    super(
      `Existing ${scope} project data could not be loaded. It has been left unchanged and saving is disabled to protect it.`,
      options,
    );
    this.name = "ProjectStorageRecoveryError";
  }
}

export function isStorageQuotaError(error: unknown): boolean {
  if (error instanceof ProjectStorageQuotaError) return true;
  if (!(error instanceof Error)) return false;
  const legacyCode = "code" in error ? Number(error.code) : 0;
  return (
    error.name === "QuotaExceededError" ||
    error.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    legacyCode === 22 ||
    legacyCode === 1014 ||
    /quota|storage is full|exceeded.*storage/i.test(error.message)
  );
}

function throwProjectStorageError(error: unknown): never {
  if (isStorageQuotaError(error)) {
    throw new ProjectStorageQuotaError(error instanceof Error ? { cause: error } : undefined);
  }
  throw error;
}

function assertLibraryStorageCapacity(
  storage: ProjectStorage,
  serializedLibrary: string,
): void {
  const currentSize = storage.getItem(LIBRARY_KEY)?.length ?? 0;
  const additionalCharacters = Math.max(0, serializedLibrary.length - currentSize);
  if (additionalCharacters === 0) return;

  const probeKey = `${LIBRARY_CAPACITY_PROBE_PREFIX}.${Date.now()}.${Math.random()}`;
  try {
    // localStorage exposes no remaining-quota API. Probe only the additional
    // space the replacement snapshot needs, then remove it before saving.
    storage.setItem(probeKey, "0".repeat(additionalCharacters));
  } catch (error: unknown) {
    throwProjectStorageError(error);
  } finally {
    try {
      storage.removeItem(probeKey);
    } catch {
      // The real project write below remains authoritative if cleanup fails.
    }
  }
}

export function loadLibrary(storage: ProjectStorage = localStorage): ProjectLibrary {
  try {
    const raw = storage.getItem(LIBRARY_KEY);
    if (!raw) {
      protectedProjectStorages.delete(storage);
      return createLibrary();
    }
    const parsed = JSON.parse(raw) as ProjectLibrary;
    if (!parsed.projects?.length || !parsed.activeProjectId) {
      throw new ProjectStorageRecoveryError("browser");
    }
    const prepared = prepareLibrary(parsed);
    protectedProjectStorages.delete(storage);
    return prepared;
  } catch (error) {
    protectedProjectStorages.add(storage);
    console.error("Unable to load the saved browser project; preserving its original data", error);
    return createLibrary();
  }
}

export function saveLibrary(library: ProjectLibrary, storage: ProjectStorage = localStorage): void {
  if (protectedProjectStorages.has(storage)) throw new ProjectStorageRecoveryError("browser");
  const serializedLibrary = JSON.stringify(normalizeLibrary(structuredClone(library)));
  assertLibraryStorageCapacity(storage, serializedLibrary);
  try {
    storage.setItem(LIBRARY_KEY, serializedLibrary);
  } catch (error: unknown) {
    throwProjectStorageError(error);
  }
}

export async function loadHostLibrary(): Promise<ProjectLibrary> {
  const entry = await sdk.storage.get(GRIDLINE_STORAGE);
  if (entry.value !== null && entry.value !== undefined) {
    if (typeof entry.value !== "object" || Array.isArray(entry.value)) {
      hostProjectStorageProtected = true;
      throw new ProjectStorageRecoveryError("host");
    }
    const library = entry.value as unknown as ProjectLibrary;
    if (!library.projects?.length || !library.activeProjectId) {
      hostProjectStorageProtected = true;
      throw new ProjectStorageRecoveryError("host");
    }
    try {
      const prepared = prepareLibrary(library);
      hostProjectStorageProtected = false;
      return prepared;
    } catch (error) {
      hostProjectStorageProtected = true;
      throw new ProjectStorageRecoveryError(
        "host",
        error instanceof Error ? { cause: error } : undefined,
      );
    }
  }
  const library = loadLibrary();
  await sdk.storage.set({
    ...GRIDLINE_STORAGE,
    expectedRevision: entry.revision,
    value: library as unknown as Record<string, never>,
  });
  hostProjectStorageProtected = false;
  return library;
}

export async function saveHostLibrary(library: ProjectLibrary): Promise<void> {
  if (hostProjectStorageProtected) throw new ProjectStorageRecoveryError("host");
  const snapshot = normalizeLibrary(structuredClone(library));
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const current = await sdk.storage.get(GRIDLINE_STORAGE);
    try {
      await sdk.storage.set({
        ...GRIDLINE_STORAGE,
        expectedRevision: current.revision,
        value: snapshot as unknown as Record<string, never>,
      });
      return;
    } catch (error) {
      if (attempt === 1) throw error;
    }
  }
}

function openSampleDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(SAMPLE_DATABASE, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(SAMPLE_STORE)) {
        request.result.createObjectStore(SAMPLE_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function putSample(id: string, file: File): Promise<void> {
  await putSamples([{ id, file }]);
}

export async function putSamples(samples: readonly { id: string; file: File }[]): Promise<void> {
  if (samples.length === 0) return;
  const database = await openSampleDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(SAMPLE_STORE, "readwrite");
      const store = transaction.objectStore(SAMPLE_STORE);
      for (const sample of samples) store.put(sample.file, sample.id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function getSample(id: string): Promise<Blob | null> {
  const database = await openSampleDatabase();
  const result = await new Promise<Blob | null>((resolve, reject) => {
    const transaction = database.transaction(SAMPLE_STORE, "readonly");
    const request = transaction.objectStore(SAMPLE_STORE).get(id);
    request.onsuccess = () => resolve((request.result as Blob | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
  database.close();
  return result;
}
