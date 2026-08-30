export const GRIDLINE_PROJECT_FORMAT = "gridline-project" as const;
export const GRIDLINE_PROJECT_FILE_VERSION = 1 as const;
export const GRIDLINE_PROJECT_EXTENSION = ".gridline" as const;
export const GRIDLINE_PROJECT_MIME_TYPE = "application/vnd.gridline.project+json" as const;

export type ProjectFileErrorCode =
  | "invalid-json"
  | "invalid-format"
  | "unsupported-version"
  | "invalid-project"
  | "invalid-asset"
  | "missing-asset"
  | "asset-integrity";

export class ProjectFileError extends Error {
  readonly code: ProjectFileErrorCode;

  constructor(code: ProjectFileErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ProjectFileError";
    this.code = code;
  }
}

export interface ProjectAssetSource {
  id: string;
  name: string;
  mimeType: string;
  blob: Blob;
}

export interface ProjectFileAsset {
  id: string;
  name: string;
  mimeType: string;
  byteLength: number;
  checksum: {
    algorithm: "SHA-256";
    value: string;
  };
  /** Base64-encoded bytes. The MIME type is stored separately and is never trusted from a data URL. */
  data: string;
}

export interface GridlineProjectFile<TProject = unknown> {
  format: typeof GRIDLINE_PROJECT_FORMAT;
  fileVersion: typeof GRIDLINE_PROJECT_FILE_VERSION;
  projectSchemaVersion: number;
  appVersion: string;
  savedAt: string;
  project: TProject;
  assets: ProjectFileAsset[];
}

export interface CreateProjectFileOptions<TProject> {
  project: TProject;
  projectSchemaVersion: number;
  appVersion: string;
  assets?: readonly ProjectAssetSource[];
  savedAt?: Date;
}

export interface DecodedProjectAsset {
  id: string;
  name: string;
  mimeType: string;
  blob: Blob;
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function omitUndefinedProperties(value: unknown, seen = new Map<object, unknown>()): unknown {
  if (value === null || typeof value !== "object") return value;
  const existing = seen.get(value);
  if (existing !== undefined) return existing;
  if (Array.isArray(value)) {
    const result: unknown[] = [];
    seen.set(value, result);
    for (const item of value) result.push(omitUndefinedProperties(item, seen));
    return result;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return value;
  const result: UnknownRecord = {};
  seen.set(value, result);
  for (const [key, item] of Object.entries(value)) {
    if (item !== undefined) result[key] = omitUndefinedProperties(item, seen);
  }
  return result;
}

function assertJsonValue(value: unknown, path = "project", seen = new Set<object>()): void {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (Number.isFinite(value)) return;
    throw new ProjectFileError("invalid-project", `${path} contains a non-finite number.`);
  }
  if (typeof value !== "object") {
    throw new ProjectFileError("invalid-project", `${path} contains a non-JSON value.`);
  }
  if (!Array.isArray(value)) {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new ProjectFileError("invalid-project", `${path} contains a non-JSON object.`);
    }
  }
  if (seen.has(value)) {
    throw new ProjectFileError("invalid-project", `${path} contains a circular reference.`);
  }
  seen.add(value);
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      assertJsonValue(item, `${path}[${index}]`, seen);
    }
  } else {
    for (const [key, item] of Object.entries(value)) {
      assertJsonValue(item, `${path}.${key}`, seen);
    }
  }
  seen.delete(value);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new ProjectFileError("invalid-asset", "A project asset contains invalid base64 data.");
  }
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch (error) {
    throw new ProjectFileError("invalid-asset", "A project asset could not be decoded.", {
      cause: error,
    });
  }
}

async function sha256(bytes: BufferSource): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new ProjectFileError("asset-integrity", "SHA-256 is unavailable in this environment.");
  }
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function assertNonEmptyString(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ProjectFileError("invalid-format", `${label} must be a non-empty string.`);
  }
}

function parseAsset(value: unknown, index: number): ProjectFileAsset {
  if (!isRecord(value)) {
    throw new ProjectFileError("invalid-asset", `Asset ${index + 1} is not an object.`);
  }
  assertNonEmptyString(value.id, `Asset ${index + 1} id`);
  assertNonEmptyString(value.name, `Asset ${index + 1} name`);
  assertNonEmptyString(value.mimeType, `Asset ${index + 1} MIME type`);
  if (!Number.isSafeInteger(value.byteLength) || (value.byteLength as number) < 0) {
    throw new ProjectFileError("invalid-asset", `Asset ${value.id} has an invalid byte length.`);
  }
  if (!isRecord(value.checksum) || value.checksum.algorithm !== "SHA-256") {
    throw new ProjectFileError("invalid-asset", `Asset ${value.id} has an unsupported checksum.`);
  }
  if (typeof value.checksum.value !== "string" || !/^[a-f0-9]{64}$/.test(value.checksum.value)) {
    throw new ProjectFileError("invalid-asset", `Asset ${value.id} has an invalid checksum.`);
  }
  if (typeof value.data !== "string") {
    throw new ProjectFileError("invalid-asset", `Asset ${value.id} has no embedded data.`);
  }
  return value as unknown as ProjectFileAsset;
}

export async function createProjectFile<TProject>(
  options: CreateProjectFileOptions<TProject>,
): Promise<GridlineProjectFile<TProject>> {
  const project = omitUndefinedProperties(options.project) as TProject;
  assertJsonValue(project);
  if (!Number.isSafeInteger(options.projectSchemaVersion) || options.projectSchemaVersion < 1) {
    throw new ProjectFileError("invalid-project", "The project schema version must be positive.");
  }
  assertNonEmptyString(options.appVersion, "App version");
  const savedAt = options.savedAt ?? new Date();
  if (Number.isNaN(savedAt.getTime())) {
    throw new ProjectFileError("invalid-format", "The project save timestamp is invalid.");
  }
  const ids = new Set<string>();
  const assets = await Promise.all(
    (options.assets ?? []).map(async (asset) => {
      assertNonEmptyString(asset.id, "Asset id");
      assertNonEmptyString(asset.name, `Asset ${asset.id} name`);
      assertNonEmptyString(asset.mimeType, `Asset ${asset.id} MIME type`);
      if (ids.has(asset.id)) {
        throw new ProjectFileError("invalid-asset", `Duplicate project asset id: ${asset.id}`);
      }
      ids.add(asset.id);
      const bytes = new Uint8Array(await asset.blob.arrayBuffer());
      return {
        id: asset.id,
        name: asset.name,
        mimeType: asset.mimeType,
        byteLength: bytes.byteLength,
        checksum: { algorithm: "SHA-256" as const, value: await sha256(bytes) },
        data: bytesToBase64(bytes),
      };
    }),
  );
  return {
    format: GRIDLINE_PROJECT_FORMAT,
    fileVersion: GRIDLINE_PROJECT_FILE_VERSION,
    projectSchemaVersion: options.projectSchemaVersion,
    appVersion: options.appVersion,
    savedAt: savedAt.toISOString(),
    project: structuredClone(project),
    assets,
  };
}

export function parseProjectFile<TProject = unknown>(
  source: string | unknown,
  validateProject?: (value: unknown, schemaVersion: number) => value is TProject,
): GridlineProjectFile<TProject> {
  let value: unknown = source;
  if (typeof source === "string") {
    try {
      value = JSON.parse(source) as unknown;
    } catch (error) {
      throw new ProjectFileError("invalid-json", "This is not a valid Gridline project file.", {
        cause: error,
      });
    }
  }
  if (!isRecord(value) || value.format !== GRIDLINE_PROJECT_FORMAT) {
    throw new ProjectFileError("invalid-format", "This file is not a Gridline project.");
  }
  if (value.fileVersion !== GRIDLINE_PROJECT_FILE_VERSION) {
    throw new ProjectFileError(
      "unsupported-version",
      `Project file version ${String(value.fileVersion)} is not supported.`,
    );
  }
  if (
    !Number.isSafeInteger(value.projectSchemaVersion) ||
    (value.projectSchemaVersion as number) < 1
  ) {
    throw new ProjectFileError("invalid-format", "The project schema version is invalid.");
  }
  assertNonEmptyString(value.appVersion, "App version");
  if (typeof value.savedAt !== "string" || Number.isNaN(Date.parse(value.savedAt))) {
    throw new ProjectFileError("invalid-format", "The project save timestamp is invalid.");
  }
  if (!Array.isArray(value.assets)) {
    throw new ProjectFileError("invalid-format", "The project asset list is invalid.");
  }
  assertJsonValue(value.project);
  if (validateProject && !validateProject(value.project, value.projectSchemaVersion as number)) {
    throw new ProjectFileError(
      "invalid-project",
      "The saved project state is invalid or unsupported.",
    );
  }
  const assets = value.assets.map(parseAsset);
  if (new Set(assets.map((asset) => asset.id)).size !== assets.length) {
    throw new ProjectFileError("invalid-asset", "The project contains duplicate asset ids.");
  }
  return { ...(value as unknown as GridlineProjectFile<TProject>), assets };
}

export function serializeProjectFile(projectFile: GridlineProjectFile): string {
  return JSON.stringify(projectFile, null, 2);
}

export function projectFileBlob(projectFile: GridlineProjectFile): Blob {
  return new Blob([serializeProjectFile(projectFile)], { type: GRIDLINE_PROJECT_MIME_TYPE });
}

export async function decodeProjectAssets(
  assets: readonly ProjectFileAsset[],
): Promise<DecodedProjectAsset[]> {
  return Promise.all(
    assets.map(async (asset) => {
      const bytes = base64ToBytes(asset.data);
      if (bytes.byteLength !== asset.byteLength) {
        throw new ProjectFileError(
          "asset-integrity",
          `Audio asset ${asset.name} is truncated or corrupt.`,
        );
      }
      if ((await sha256(bytes)) !== asset.checksum.value) {
        throw new ProjectFileError(
          "asset-integrity",
          `Audio asset ${asset.name} failed its integrity check.`,
        );
      }
      return {
        id: asset.id,
        name: asset.name,
        mimeType: asset.mimeType,
        blob: new Blob([bytes], { type: asset.mimeType }),
      };
    }),
  );
}

export async function readProjectFile<TProject = unknown>(
  file: Blob,
  validateProject?: (value: unknown, schemaVersion: number) => value is TProject,
): Promise<{ projectFile: GridlineProjectFile<TProject>; assets: DecodedProjectAsset[] }> {
  const projectFile = parseProjectFile(await file.text(), validateProject);
  return { projectFile, assets: await decodeProjectAssets(projectFile.assets) };
}
