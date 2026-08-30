import { useEffect, useRef } from "react";
import { scheduleIdleWork } from "../idleWork";
import type { ProjectLibrary } from "../model";
import { recordPersistenceWrite } from "../performanceInstrumentation";
import { saveHostLibrary, saveLibrary } from "../storage";

interface LibraryPersistenceOptions {
  disabled?: boolean;
  hostReady: boolean;
  hosted: boolean;
  library: ProjectLibrary;
  onError?: (error: unknown) => void;
  onStatusChange?: (status: string) => void;
}

/** Runtime transport snapshots update during playback but are not project edits. */
export function persistableLibraryStateChanged(
  previous: ProjectLibrary,
  next: ProjectLibrary,
): boolean {
  return (
    previous.schemaVersion !== next.schemaVersion ||
    previous.activeProjectId !== next.activeProjectId ||
    previous.projects !== next.projects ||
    previous.samples !== next.samples ||
    previous.sampleFolders !== next.sampleFolders ||
    previous.userPresets !== next.userPresets ||
    previous.assistantCommandIds !== next.assistantCommandIds ||
    previous.actionLog !== next.actionLog ||
    previous.undoStack !== next.undoStack ||
    previous.redoStack !== next.redoStack
  );
}

export function useLibraryPersistence({
  disabled = false,
  hostReady,
  hosted,
  library,
  onError,
  onStatusChange,
}: LibraryPersistenceOptions): void {
  const autosaveDisabled = useRef(false);
  const cancelPendingSave = useRef<(() => void) | null>(null);
  const previousLibrary = useRef(library);
  useEffect(
    () => () => {
      cancelPendingSave.current?.();
      cancelPendingSave.current = null;
    },
    [],
  );
  useEffect(() => {
    if (disabled) autosaveDisabled.current = true;
    const previous = previousLibrary.current;
    if (previous === library) return;
    previousLibrary.current = library;
    if (!persistableLibraryStateChanged(previous, library)) return;
    if (autosaveDisabled.current) return;
    cancelPendingSave.current?.();
    onStatusChange?.("Saving…");
    cancelPendingSave.current = scheduleIdleWork(window, () => {
      cancelPendingSave.current = null;
      const startedAt = performance.now();
      try {
        saveLibrary(library);
        if (hosted && hostReady) {
          void saveHostLibrary(library).catch((error: unknown) => {
            console.error("Unable to persist the hosted project library", error);
            autosaveDisabled.current = true;
            onStatusChange?.("Autosave disabled");
            onError?.(error);
          });
        }
        onStatusChange?.("Saved");
      } catch (error: unknown) {
        console.error("Unable to persist the local project library", error);
        autosaveDisabled.current = true;
        onStatusChange?.("Autosave disabled");
        onError?.(error);
      } finally {
        recordPersistenceWrite(startedAt, performance.now() - startedAt);
      }
    });
  }, [disabled, hostReady, hosted, library, onError, onStatusChange]);
}
