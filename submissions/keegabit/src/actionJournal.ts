import type { GridlineActionName } from "./actionCatalog";
import type {
  GridlineActionActor,
  GridlineActionEvent,
  GridlinePatchOperation,
  GridlinePatchValue,
  ProjectLibrary,
} from "./model";

export interface ActionIntent {
  actor?: GridlineActionActor;
  origin?: GridlineActionEvent["origin"];
  intent?: GridlineActionName | string;
  summary?: string;
}

type LibraryContent = Omit<
  ProjectLibrary,
  "assistantCommandIds" | "actionLog" | "undoStack" | "redoStack" | "runtime"
>;

function jsonClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function contentOf(library: ProjectLibrary): LibraryContent {
  const {
    assistantCommandIds: _assistantCommandIds,
    actionLog: _actionLog,
    undoStack: _undoStack,
    redoStack: _redoStack,
    runtime: _runtime,
    ...content
  } = library;
  return jsonClone(content);
}

function escapePointer(value: string): string {
  return value.replace(/~/gu, "~0").replace(/\//gu, "~1");
}

function unescapePointer(value: string): string {
  return value.replace(/~1/gu, "/").replace(/~0/gu, "~");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function equal(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function diffPair(
  before: unknown,
  after: unknown,
  path: string,
  forward: GridlinePatchOperation[],
  inverse: GridlinePatchOperation[],
): void {
  if (equal(before, after)) return;

  if (Array.isArray(before) && Array.isArray(after) && before.length === after.length) {
    for (let index = 0; index < before.length; index += 1) {
      diffPair(before[index], after[index], `${path}/${index}`, forward, inverse);
    }
    return;
  }

  if (isObject(before) && isObject(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of [...keys].sort()) {
      const childPath = `${path}/${escapePointer(key)}`;
      if (!(key in after)) {
        forward.push({ op: "remove", path: childPath });
        inverse.unshift({
          op: "add",
          path: childPath,
          value: jsonClone(before[key]) as GridlinePatchValue,
        });
      } else if (!(key in before)) {
        forward.push({
          op: "add",
          path: childPath,
          value: jsonClone(after[key]) as GridlinePatchValue,
        });
        inverse.unshift({ op: "remove", path: childPath });
      } else {
        diffPair(before[key], after[key], childPath, forward, inverse);
      }
    }
    return;
  }

  forward.push({ op: "replace", path, value: jsonClone(after) as GridlinePatchValue });
  inverse.unshift({ op: "replace", path, value: jsonClone(before) as GridlinePatchValue });
}

export function createLibraryPatches(
  before: ProjectLibrary,
  after: ProjectLibrary,
): { forward: GridlinePatchOperation[]; inverse: GridlinePatchOperation[] } {
  const forward: GridlinePatchOperation[] = [];
  const inverse: GridlinePatchOperation[] = [];
  diffPair(contentOf(before), contentOf(after), "", forward, inverse);
  return { forward, inverse };
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (isObject(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

/** A deterministic chain checksum. Existing entries are never mutated after append. */
function chainHash(value: unknown): string {
  const input = stableStringify(value);
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export function verifyActionChain(events: readonly GridlineActionEvent[]): boolean {
  let previousHash: string | null = null;
  for (const event of events) {
    const { hash, ...unsigned } = event;
    if (event.previousHash !== previousHash || chainHash(unsigned) !== hash) return false;
    previousHash = hash;
  }
  return true;
}

function inferIntent(patches: GridlinePatchOperation[]): { intent: string; summary: string } {
  const paths = patches.map((patch) => patch.path).join(" ");
  if (/\/notes(?:\/|\s|$)/u.test(paths)) return { intent: "note.edit", summary: "Edited notes" };
  if (/\/drumSteps(?:\/|\s|$)/u.test(paths))
    return { intent: "drum.edit", summary: "Edited drum steps" };
  if (/\/inserts(?:\/|\s|$)/u.test(paths))
    return { intent: "plugin.edit", summary: "Changed a plugin" };
  if (/\/userPresets(?:\/|\s|$)/u.test(paths))
    return { intent: "plugin.preset.save", summary: "Changed user presets" };
  if (/\/(mixerChannels|masterChannel)(?:\/|\s|$)/u.test(paths))
    return { intent: "mixer.edit", summary: "Changed the mixer" };
  if (/\/playlist(Audio)?Items(?:\/|\s|$)/u.test(paths))
    return { intent: "playlist.edit", summary: "Changed the playlist" };
  if (/\/patterns(?:\/|\s|$)/u.test(paths))
    return { intent: "pattern.edit", summary: "Changed a pattern" };
  if (/\/(bpm|swing|loopEnabled|loopStart|loopEnd)(?:\/|\s|$)/u.test(paths))
    return { intent: "transport.settings.edit", summary: "Changed transport settings" };
  if (/\/tracks(?:\/|\s|$)/u.test(paths))
    return { intent: "track.edit", summary: "Changed a channel" };
  if (/\/(samples|sampleFolders)(?:\/|\s|$)/u.test(paths))
    return { intent: "library.edit", summary: "Changed the audio library" };
  if (/\/activeProjectId(?:\/|\s|$)/u.test(paths))
    return { intent: "project.select", summary: "Selected a project" };
  return { intent: "project.edit", summary: "Changed the project" };
}

function appendEvent(
  library: ProjectLibrary,
  details: Omit<GridlineActionEvent, "id" | "sequence" | "timestamp" | "previousHash" | "hash">,
): { library: ProjectLibrary; event: GridlineActionEvent } {
  const actionLog = library.actionLog ?? [];
  const previousHash = actionLog.at(-1)?.hash ?? null;
  const unsigned = {
    id: `action-${crypto.randomUUID()}`,
    sequence: (actionLog.at(-1)?.sequence ?? 0) + 1,
    timestamp: Date.now(),
    ...details,
    previousHash,
  };
  const event: GridlineActionEvent = { ...unsigned, hash: chainHash(unsigned) };
  return { library: { ...library, actionLog: [...actionLog, event] }, event };
}

export function commitLibraryAction(
  current: ProjectLibrary,
  update: ProjectLibrary | ((library: ProjectLibrary) => ProjectLibrary),
  options: ActionIntent = {},
): ProjectLibrary {
  const next = typeof update === "function" ? update(current) : update;
  const { forward, inverse } = createLibraryPatches(current, next);
  if (forward.length === 0) return current;
  const inferred = inferIntent(forward);
  const appended = appendEvent(next, {
    actor: options.actor ?? "human",
    origin: options.origin ?? "gui",
    intent: options.intent ?? inferred.intent,
    summary: options.summary ?? inferred.summary,
    projectId: next.activeProjectId ?? null,
    reversible: true,
    forward,
    inverse,
  });
  return {
    ...appended.library,
    undoStack: [...(current.undoStack ?? []), appended.event.id],
    redoStack: [],
  };
}

export function recordLibraryIntent(
  current: ProjectLibrary,
  intent: string,
  summary: string,
  options: Pick<ActionIntent, "actor" | "origin"> = {},
): ProjectLibrary {
  return appendEvent(current, {
    actor: options.actor ?? "human",
    origin: options.origin ?? "gui",
    intent,
    summary,
    projectId: current.activeProjectId ?? null,
    reversible: false,
    forward: [],
    inverse: [],
  }).library;
}

function applyPatches(library: ProjectLibrary, patches: GridlinePatchOperation[]): ProjectLibrary {
  const content = contentOf(library) as unknown as Record<string, unknown>;
  for (const patch of patches) {
    const parts = patch.path.split("/").slice(1).map(unescapePointer);
    let parent: Record<string, unknown> | unknown[] = content;
    for (const part of parts.slice(0, -1)) {
      parent = (parent as Record<string, unknown>)[part] as Record<string, unknown> | unknown[];
    }
    const key = parts.at(-1);
    if (key === undefined) continue;
    if (Array.isArray(parent)) {
      const index = Number(key);
      if (patch.op === "remove") parent.splice(index, 1);
      else if (patch.op === "add") parent.splice(index, 0, jsonClone(patch.value));
      else parent[index] = jsonClone(patch.value);
    } else if (patch.op === "remove") {
      delete parent[key];
    } else {
      parent[key] = jsonClone(patch.value);
    }
  }
  return {
    ...(content as unknown as ProjectLibrary),
    assistantCommandIds: library.assistantCommandIds,
    runtime: library.runtime,
  };
}

export function canUndoLibrary(library: ProjectLibrary): boolean {
  return (library.undoStack?.length ?? 0) > 0;
}

export function canRedoLibrary(library: ProjectLibrary): boolean {
  return (library.redoStack?.length ?? 0) > 0;
}

export function undoLibraryAction(current: ProjectLibrary): ProjectLibrary {
  const undoStack = current.undoStack ?? [];
  const targetId = undoStack.at(-1);
  const target = current.actionLog?.find((event) => event.id === targetId);
  if (!target || target.inverse.length === 0) return current;
  const restored = applyPatches(current, target.inverse);
  const appended = appendEvent(
    {
      ...restored,
      actionLog: current.actionLog,
      undoStack: undoStack.slice(0, -1),
      redoStack: [...(current.redoStack ?? []), target.id],
    },
    {
      actor: "human",
      origin: "history",
      intent: "history.undo",
      summary: `Undid: ${target.summary}`,
      projectId: restored.activeProjectId ?? null,
      reversible: false,
      forward: target.inverse,
      inverse: target.forward,
      undoOf: target.id,
    },
  );
  return appended.library;
}

export function redoLibraryAction(current: ProjectLibrary): ProjectLibrary {
  const redoStack = current.redoStack ?? [];
  const targetId = redoStack.at(-1);
  const target = current.actionLog?.find((event) => event.id === targetId);
  if (!target || target.forward.length === 0) return current;
  const restored = applyPatches(current, target.forward);
  const appended = appendEvent(
    {
      ...restored,
      actionLog: current.actionLog,
      undoStack: [...(current.undoStack ?? []), target.id],
      redoStack: redoStack.slice(0, -1),
    },
    {
      actor: "human",
      origin: "history",
      intent: "history.redo",
      summary: `Redid: ${target.summary}`,
      projectId: restored.activeProjectId ?? null,
      reversible: false,
      forward: target.forward,
      inverse: target.inverse,
      redoOf: target.id,
    },
  );
  return appended.library;
}
