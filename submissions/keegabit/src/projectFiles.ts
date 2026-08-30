import {
  createProjectFile,
  type DecodedProjectAsset,
  GRIDLINE_PROJECT_EXTENSION,
  type GridlineProjectFile,
  ProjectFileError,
  projectFileBlob,
  readProjectFile,
} from "@tap-daw/project-file";
import { SIREN_STATE_SCHEMA_VERSION } from "@tap-daw/vst-siren/parameters";
import {
  type AudioAsset,
  DAW_PROJECT_SCHEMA_VERSION,
  type DawProject,
  normalizeProjectMixer,
} from "./model";

type UnknownRecord = Record<string, unknown>;

export interface ImportedGridlineProject {
  project: DawProject;
  assets: DecodedProjectAsset[];
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNumberMap(value: unknown): value is Record<string, number> {
  return isRecord(value) && Object.values(value).every(isFiniteNumber);
}

function isPlugin(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.id) &&
    ["tape-machine", "filter", "compressor", "delay", "reverb"].includes(
      String(value.pluginType),
    ) &&
    isString(value.name) &&
    typeof value.enabled === "boolean" &&
    isNumberMap(value.parameters)
  );
}

function isMixerChannel(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.name) &&
    isString(value.color) &&
    isFiniteNumber(value.volume) &&
    isFiniteNumber(value.pan) &&
    isFiniteNumber(value.stereoSeparation) &&
    typeof value.masterSendEnabled === "boolean" &&
    Array.isArray(value.sends) &&
    value.sends.every(
      (send) =>
        isRecord(send) &&
        isString(send.destinationId) &&
        isFiniteNumber(send.level) &&
        typeof send.sidechain === "boolean",
    ) &&
    typeof value.muted === "boolean" &&
    typeof value.solo === "boolean" &&
    Array.isArray(value.inserts) &&
    value.inserts.every(isPlugin)
  );
}

function isMidiNote(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isFiniteNumber(value.step) &&
    isFiniteNumber(value.pitch) &&
    isFiniteNumber(value.lengthSteps) &&
    isFiniteNumber(value.velocity)
  );
}

function isClip(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.name) &&
    isFiniteNumber(value.startBar) &&
    isFiniteNumber(value.lengthBars) &&
    Array.isArray(value.drumSteps) &&
    value.drumSteps.every(
      (lane) => Array.isArray(lane) && lane.every((step) => typeof step === "boolean"),
    ) &&
    Array.isArray(value.notes) &&
    value.notes.every(isMidiNote)
  );
}

function isAutomationItem(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.target) || !isRecord(value.parameter)) return false;
  const target = value.target;
  const validTarget =
    target.kind === "transport"
      ? target.parameterId === "bpm"
      : target.kind === "instrument"
      ? isString(target.trackId) && isString(target.pluginId) && isString(target.parameterId)
      : target.kind === "insert" &&
        isString(target.channelId) &&
        isString(target.instanceId) &&
        isString(target.pluginId) &&
        isString(target.parameterId);
  return (
    validTarget &&
    isString(value.id) &&
    isString(value.name) &&
    isFiniteNumber(value.startBar) &&
    isFiniteNumber(value.lengthBars) &&
    isFiniteNumber(value.lane) &&
    (value.muted === undefined || typeof value.muted === "boolean") &&
    isString(value.parameter.label) &&
    isFiniteNumber(value.parameter.minValue) &&
    isFiniteNumber(value.parameter.maxValue) &&
    isFiniteNumber(value.parameter.defaultValue) &&
    Array.isArray(value.points) &&
    value.points.every(
      (point) =>
        isRecord(point) &&
        isFiniteNumber(point.offsetBars) &&
        isFiniteNumber(point.value) &&
        (point.curve === undefined || isFiniteNumber(point.curve)),
    )
  );
}

function isSynth(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const instruments = ["monolite", "gridline-simple-synth", "webler", "siren", "sampler"];
  if (!instruments.includes(String(value.instrument))) return false;
  for (const id of ["attack", "decay", "sustain", "release", "cutoff", "resonance", "gain"]) {
    if (!isFiniteNumber(value[id])) return false;
  }
  if (!isString(value.waveform)) return false;
  if (value.webler !== undefined) {
    if (!isRecord(value.webler) || !isNumberMap(value.webler.parameters)) return false;
    if (value.webler.presetId !== undefined && !isString(value.webler.presetId)) return false;
  }
  if (value.sampler !== undefined && !isRecord(value.sampler)) return false;
  if (value.siren !== undefined) {
    if (
      !isRecord(value.siren) ||
      value.siren.format !== "gridline-plugin-state" ||
      value.siren.pluginId !== "audio.gridline.siren" ||
      value.siren.schemaVersion !== SIREN_STATE_SCHEMA_VERSION ||
      !isNumberMap(value.siren.parameters) ||
      !Array.isArray(value.siren.routes) ||
      !Array.isArray(value.siren.lfoShapes)
    )
      return false;
  }
  return true;
}

function isTrack(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.mixerChannelId) &&
    isString(value.name) &&
    (value.kind === "drum" || value.kind === "synth") &&
    isString(value.color) &&
    isFiniteNumber(value.volume) &&
    isFiniteNumber(value.pan) &&
    typeof value.muted === "boolean" &&
    typeof value.solo === "boolean" &&
    Array.isArray(value.clips) &&
    value.clips.every(isClip) &&
    Array.isArray(value.pads) &&
    value.pads.every(
      (pad) =>
        isRecord(pad) &&
        isString(pad.id) &&
        isString(pad.name) &&
        isFiniteNumber(pad.volume) &&
        (pad.sampleId === undefined || isString(pad.sampleId)),
    ) &&
    isSynth(value.synth) &&
    (value.sampleId === undefined || isString(value.sampleId))
  );
}

export function isDawProjectFileState(value: unknown, schemaVersion: number): value is DawProject {
  return (
    schemaVersion === DAW_PROJECT_SCHEMA_VERSION &&
    isRecord(value) &&
    isString(value.id) &&
    isString(value.name) &&
    isFiniteNumber(value.bpm) &&
    isFiniteNumber(value.swing) &&
    typeof value.loopEnabled === "boolean" &&
    isFiniteNumber(value.loopStart) &&
    isFiniteNumber(value.loopEnd) &&
    Array.isArray(value.tracks) &&
    value.tracks.length > 0 &&
    value.tracks.every(isTrack) &&
    Array.isArray(value.patterns) &&
    value.patterns.length > 0 &&
    value.patterns.every(
      (pattern) =>
        isRecord(pattern) &&
        isString(pattern.id) &&
        isString(pattern.name) &&
        isString(pattern.color) &&
        isFiniteNumber(pattern.lengthBars) &&
        isRecord(pattern.clipIds) &&
        Object.values(pattern.clipIds).every(isString),
    ) &&
    Array.isArray(value.playlistItems) &&
    Array.isArray(value.playlistAudioItems) &&
    (value.playlistAutomationItems === undefined ||
      (Array.isArray(value.playlistAutomationItems) &&
        value.playlistAutomationItems.every(isAutomationItem))) &&
    Array.isArray(value.mixerChannels) &&
    value.mixerChannels.every(isMixerChannel) &&
    isMixerChannel(value.masterChannel) &&
    isFiniteNumber(value.createdAt) &&
    isFiniteNumber(value.updatedAt)
  );
}

export function referencedProjectSampleIds(project: DawProject): string[] {
  const ids = new Set<string>();
  for (const track of project.tracks) {
    if (track.sampleId) ids.add(track.sampleId);
    for (const pad of track.pads) if (pad.sampleId) ids.add(pad.sampleId);
  }
  for (const item of project.playlistAudioItems ?? []) ids.add(item.sampleId);
  return [...ids].sort();
}

export async function makeGridlineProjectFile(
  project: DawProject,
  libraryAssets: readonly AudioAsset[],
  loadAsset: (id: string) => Promise<Blob | null>,
  appVersion: string,
): Promise<GridlineProjectFile<DawProject>> {
  const projectSnapshot = normalizeProjectMixer(structuredClone(project));
  const assetsById = new Map(libraryAssets.map((asset) => [asset.id, asset]));
  const sources = await Promise.all(
    referencedProjectSampleIds(projectSnapshot).map(async (id) => {
      const metadata = assetsById.get(id);
      const blob = await loadAsset(id);
      if (!metadata || !blob) {
        throw new ProjectFileError(
          "missing-asset",
          `The project references audio ${metadata?.name ?? id}, but its file is missing.`,
        );
      }
      return {
        id,
        name: metadata.name,
        mimeType: blob.type || metadata.type || "application/octet-stream",
        blob,
      };
    }),
  );
  return createProjectFile({
    project: projectSnapshot,
    projectSchemaVersion: DAW_PROJECT_SCHEMA_VERSION,
    appVersion,
    assets: sources,
  });
}

export async function importGridlineProject(file: File): Promise<ImportedGridlineProject> {
  const { projectFile, assets } = await readProjectFile(file, isDawProjectFileState);
  const project = normalizeProjectMixer(structuredClone(projectFile.project));
  const requiredAssets = new Set(referencedProjectSampleIds(project));
  const includedAssets = new Set(assets.map((asset) => asset.id));
  const missing = [...requiredAssets].filter((id) => !includedAssets.has(id));
  if (missing.length > 0) {
    throw new ProjectFileError(
      "missing-asset",
      `The project file is missing ${missing.length} referenced audio asset${missing.length === 1 ? "" : "s"}.`,
    );
  }
  return { project, assets };
}

export function remapProjectSampleIds(project: DawProject, ids: ReadonlyMap<string, string>): void {
  for (const track of project.tracks) {
    if (track.sampleId) {
      const nextId = ids.get(track.sampleId);
      if (nextId) track.sampleId = nextId;
    }
    for (const pad of track.pads) {
      if (!pad.sampleId) continue;
      const nextId = ids.get(pad.sampleId);
      if (nextId) pad.sampleId = nextId;
    }
  }
  for (const item of project.playlistAudioItems ?? []) {
    const nextId = ids.get(item.sampleId);
    if (nextId) item.sampleId = nextId;
  }
}

export function gridlineProjectFilename(name: string): string {
  const safeName =
    name
      .trim()
      .replace(/[^a-z0-9-_ ]+/gi, "")
      .replace(/\s+/g, "-")
      .replace(/(^-|-$)/g, "") || "untitled";
  return `${safeName}${GRIDLINE_PROJECT_EXTENSION}`;
}

export function downloadGridlineProject(projectFile: GridlineProjectFile, filename: string): void {
  const url = URL.createObjectURL(projectFileBlob(projectFile));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
