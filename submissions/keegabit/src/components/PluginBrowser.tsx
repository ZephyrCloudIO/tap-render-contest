import { Button, HTMLSelect, InputGroup, Tab, Tabs, Tooltip } from "@blueprintjs/core";
import { memo, useEffect, useMemo, useState } from "react";
import type { MixerChannelOption } from "../hooks/useMixerChannelOptions";
import { INSTRUMENT_CATALOG } from "../instruments";
import type {
  AudioAsset,
  AudioPluginType,
  SampleFolder,
  SynthInstrumentType,
  Track,
} from "../model";
import { recordComponentRender } from "../performanceInstrumentation";
import { PLUGIN_CATALOG } from "../plugins";
import { type PluginPresetTarget, presetCanLoadInto, type UserPluginPreset } from "../presets";

type BrowserTab = "audio" | "instruments" | "plugins" | "presets";

export interface BrowserImportFile {
  file: File;
  relativePath: string;
}

interface FileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (callback: (file: File) => void) => void;
  createReader?: () => {
    readEntries: (callback: (entries: FileSystemEntryLike[]) => void) => void;
  };
}

interface PluginBrowserProps {
  project: { mixerChannels: readonly MixerChannelOption[] };
  samples: AudioAsset[];
  folders: SampleFolder[];
  activeTrack: Track | undefined;
  activePadIndex: number | null;
  pluginTargetId: string;
  onSelectPluginTarget: (id: string) => void;
  onAddInstrument: (instrument: SynthInstrumentType) => void;
  onAddPlugin: (channelId: string, pluginType: AudioPluginType) => void;
  onImportAudio: (folderId?: string) => void;
  onImportFolder: (folderId?: string) => void;
  onImportDropped: (files: BrowserImportFile[], folderId?: string) => void;
  onCreateFolder: (parentId?: string) => void;
  onMoveFolder: (folderId: string, parentId?: string) => void;
  onMoveSample: (sampleId: string, folderId?: string) => void;
  onAddSampler: (sample: AudioAsset) => void;
  onPreviewSample: (sample: AudioAsset) => void;
  onAssignSample: (sample: AudioAsset) => void;
  presetTargets: PluginPresetTarget[];
  preferredPresetTargetId?: string;
  userPresets: UserPluginPreset[];
  onSavePreset: (targetId: string, name: string) => void;
  onApplyPreset: (targetId: string, preset: UserPluginPreset) => void;
  onDeletePreset: (presetId: string) => void;
}

function isAudioFile(file: File): boolean {
  return file.type.startsWith("audio/") || /\.(wav|mp3|ogg|m4a|aac|flac)$/i.test(file.name);
}

async function readEntry(entry: FileSystemEntryLike, prefix = ""): Promise<BrowserImportFile[]> {
  if (entry.isFile && entry.file) {
    const file = await new Promise<File>((resolve) => entry.file?.(resolve));
    return isAudioFile(file) ? [{ file, relativePath: `${prefix}${file.name}` }] : [];
  }
  if (!entry.isDirectory || !entry.createReader) return [];
  const reader = entry.createReader();
  const children: FileSystemEntryLike[] = [];
  while (true) {
    const batch = await new Promise<FileSystemEntryLike[]>((resolve) =>
      reader.readEntries(resolve),
    );
    if (batch.length === 0) break;
    children.push(...batch);
  }
  return (
    await Promise.all(children.map((child) => readEntry(child, `${prefix}${entry.name}/`)))
  ).flat();
}

async function filesFromDrop(dataTransfer: DataTransfer): Promise<BrowserImportFile[]> {
  const entries = Array.from(dataTransfer.items)
    .map(
      (item) =>
        (item.webkitGetAsEntry?.() as unknown as FileSystemEntryLike | null | undefined) ?? null,
    )
    .filter((entry): entry is FileSystemEntryLike => entry !== null);
  if (entries.length > 0)
    return (await Promise.all(entries.map((entry) => readEntry(entry)))).flat();
  return Array.from(dataTransfer.files)
    .filter(isAudioFile)
    .map((file) => ({ file, relativePath: file.name }));
}

function PluginBrowserView({
  project,
  samples,
  folders,
  activeTrack,
  activePadIndex,
  pluginTargetId,
  onSelectPluginTarget,
  onAddInstrument,
  onAddPlugin,
  onImportAudio,
  onImportFolder,
  onImportDropped,
  onCreateFolder,
  onMoveFolder,
  onMoveSample,
  onAddSampler,
  onPreviewSample,
  onAssignSample,
  presetTargets,
  preferredPresetTargetId,
  userPresets,
  onSavePreset,
  onApplyPreset,
  onDeletePreset,
}: PluginBrowserProps): React.JSX.Element {
  recordComponentRender("PluginBrowser");
  const [tab, setTab] = useState<BrowserTab>("audio");
  const [selectedFolderId, setSelectedFolderId] = useState<string | undefined>();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [presetTargetId, setPresetTargetId] = useState(preferredPresetTargetId ?? "");
  const [presetName, setPresetName] = useState("");
  const pad =
    activeTrack?.kind === "drum" && activePadIndex !== null
      ? activeTrack.pads[activePadIndex]
      : undefined;

  useEffect(() => {
    if (
      pluginTargetId !== "master" &&
      !project.mixerChannels.some((channel) => channel.id === pluginTargetId)
    ) {
      onSelectPluginTarget("master");
    }
  }, [pluginTargetId, project.mixerChannels, onSelectPluginTarget]);

  useEffect(() => {
    if (selectedFolderId && !folders.some((folder) => folder.id === selectedFolderId)) {
      setSelectedFolderId(undefined);
    }
  }, [folders, selectedFolderId]);

  useEffect(() => {
    if (
      preferredPresetTargetId &&
      presetTargets.some((target) => target.id === preferredPresetTargetId)
    ) {
      setPresetTargetId(preferredPresetTargetId);
      return;
    }
    if (!presetTargets.some((target) => target.id === presetTargetId)) {
      setPresetTargetId(presetTargets[0]?.id ?? "");
    }
  }, [preferredPresetTargetId, presetTargetId, presetTargets]);

  const targetName =
    pluginTargetId === "master"
      ? "Master"
      : (project.mixerChannels.find((channel) => channel.id === pluginTargetId)?.name ?? "Master");
  const visibleSamples = useMemo(
    () =>
      selectedFolderId ? samples.filter((sample) => sample.folderId === selectedFolderId) : samples,
    [samples, selectedFolderId],
  );
  const presetTarget = presetTargets.find((target) => target.id === presetTargetId);
  const compatiblePresets = presetTarget
    ? userPresets.filter((preset) => presetCanLoadInto(preset, presetTarget))
    : [];

  const acceptDrop = async (event: React.DragEvent, folderId?: string): Promise<void> => {
    event.preventDefault();
    event.stopPropagation();
    const sampleId = event.dataTransfer.getData("application/x-gridline-sample");
    if (sampleId) return onMoveSample(sampleId, folderId);
    const draggedFolderId = event.dataTransfer.getData("application/x-gridline-sample-folder");
    if (draggedFolderId) return onMoveFolder(draggedFolderId, folderId);
    const files = await filesFromDrop(event.dataTransfer);
    if (files.length > 0) onImportDropped(files, folderId);
  };

  const renderFolders = (parentId: string | undefined, depth: number): React.ReactNode =>
    folders
      .filter((folder) => folder.parentId === parentId)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((folder) => {
        const children = folders.some((candidate) => candidate.parentId === folder.id);
        const open = expanded.has(folder.id);
        return (
          <div key={folder.id}>
            {/* biome-ignore lint/a11y: Folder rows are pointer-driven drag/drop targets in this desktop DAW. */}
            <div
              className={`sample-folder-row ${selectedFolderId === folder.id ? "is-selected" : ""}`}
              style={{ paddingLeft: 8 + depth * 15 }}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData("application/x-gridline-sample-folder", folder.id);
                event.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => void acceptDrop(event, folder.id)}
              onClick={() => setSelectedFolderId(folder.id)}
            >
              <button
                type="button"
                className="folder-disclosure"
                aria-label={open ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
                onClick={(event) => {
                  event.stopPropagation();
                  setExpanded((current) => {
                    const next = new Set(current);
                    if (next.has(folder.id)) next.delete(folder.id);
                    else next.add(folder.id);
                    return next;
                  });
                }}
              >
                {children ? (open ? "▾" : "▸") : ""}
              </button>
              <span className="folder-glyph">▱</span>
              <strong>{folder.name}</strong>
              <small>{samples.filter((sample) => sample.folderId === folder.id).length}</small>
            </div>
            {open && renderFolders(folder.id, depth + 1)}
          </div>
        );
      });

  return (
    <div className="plugin-browser-component">
      <Tabs id="sound-browser-tabs" selectedTabId={tab} onChange={(id) => setTab(id as BrowserTab)}>
        <Tab id="audio" title="Sounds" />
        <Tab id="instruments" title="Instruments" />
        <Tab id="plugins" title="FX" />
        <Tab id="presets" title="Presets" />
      </Tabs>

      {tab === "audio" && (
        <div className="sample-browser-layout">
          <div className="sample-browser-toolbar">
            <Tooltip content="Create a visual folder">
              <Button
                small
                minimal
                icon="folder-new"
                aria-label="New folder"
                onClick={() => onCreateFolder(selectedFolderId)}
              />
            </Tooltip>
            <Tooltip content="Add audio files">
              <Button
                small
                minimal
                icon="import"
                aria-label="Add sounds"
                onClick={() => onImportAudio(selectedFolderId)}
              />
            </Tooltip>
            <Tooltip content="Add a folder and all audio beneath it">
              <Button
                small
                minimal
                icon="folder-open"
                aria-label="Add folder of sounds"
                onClick={() => onImportFolder(selectedFolderId)}
              />
            </Tooltip>
            <div className="toolbar-spacer" />
            <span>{samples.length} sounds</span>
          </div>
          {/* biome-ignore lint/a11y: The sample tree is an intentionally pointer-driven drop surface. */}
          <div
            className="sample-tree"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => void acceptDrop(event, selectedFolderId)}
          >
            {/* biome-ignore lint/a11y: Folder rows are pointer-driven drag/drop targets in this desktop DAW. */}
            <div
              className={`sample-folder-row root ${selectedFolderId === undefined ? "is-selected" : ""}`}
              onClick={() => setSelectedFolderId(undefined)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => void acceptDrop(event)}
            >
              <span className="folder-disclosure" />
              <span className="folder-glyph">⌂</span>
              <strong>All sounds</strong>
              <small>{samples.length}</small>
            </div>
            {renderFolders(undefined, 0)}
          </div>
          <div className="sample-list-header">
            <strong>
              {selectedFolderId
                ? folders.find((folder) => folder.id === selectedFolderId)?.name
                : "Library"}
            </strong>
            <span>Drag a sound to the Channel Rack</span>
          </div>
          {/* biome-ignore lint/a11y: The sample list is an intentionally pointer-driven drop surface. */}
          <div
            className="sample-list"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => void acceptDrop(event, selectedFolderId)}
          >
            {visibleSamples.length === 0 ? (
              <div className="browser-empty">
                <strong>Drop sounds or folders here</strong>
                <span>WAV, MP3, OGG, M4A, AAC, and FLAC are stored in this browser.</span>
              </div>
            ) : (
              visibleSamples.map((sample) => (
                /* biome-ignore lint/a11y: Samples use pointer dragging and double-click in this desktop DAW. */
                <div
                  key={sample.id}
                  className="sample-browser-row"
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData("application/x-gridline-sample", sample.id);
                    event.dataTransfer.setData("text/plain", sample.name);
                    event.dataTransfer.effectAllowed = "copyMove";
                  }}
                  onDoubleClick={() => onAddSampler(sample)}
                >
                  <Button
                    small
                    minimal
                    icon="play"
                    aria-label={`Preview ${sample.name}`}
                    onClick={() => onPreviewSample(sample)}
                  />
                  <span className="mini-waveform" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  <div>
                    <strong>{sample.name}</strong>
                    <small>{sample.type || "audio"}</small>
                  </div>
                  {pad && (
                    <Button
                      small
                      minimal
                      icon="exchange"
                      aria-label={`Assign ${sample.name} to ${pad.name}`}
                      onClick={() => onAssignSample(sample)}
                    />
                  )}
                </div>
              ))
            )}
          </div>
          <div className="sample-browser-footer">
            Assets keep a permanent ID. Moving folders never breaks a sampler.
          </div>
        </div>
      )}

      {tab === "instruments" && (
        <div className="browser-catalog">
          <div className="browser-callout">
            <strong>Instruments create Channel Rack channels</strong>
            <span>New channels route directly to Master by default.</span>
          </div>
          {INSTRUMENT_CATALOG.map((instrument) => (
            <article
              key={instrument.id}
              className="browser-card"
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData("application/x-gridline-instrument", instrument.id);
                event.dataTransfer.setData("text/plain", instrument.name);
                event.dataTransfer.effectAllowed = "copy";
              }}
            >
              <img
                className="browser-card-preview"
                src={instrument.preview}
                alt={`${instrument.name} plugin preview`}
              />
              <div>
                <strong>{instrument.name}</strong>
                <small>{instrument.vendor}</small>
                <p>{instrument.description}</p>
              </div>
              <Button
                small
                icon="add"
                text="Add channel"
                onClick={() => onAddInstrument(instrument.id)}
              />
            </article>
          ))}
        </div>
      )}

      {tab === "plugins" && (
        <div className="browser-catalog">
          <div className="browser-target-row">
            <span>ADD INSERT TO</span>
            <HTMLSelect
              fill
              aria-label="Plugin target mixer channel"
              value={pluginTargetId}
              onChange={(event) => onSelectPluginTarget(event.target.value)}
            >
              <option value="master">-- Master</option>
              {project.mixerChannels.map((channel, index) => (
                <option key={channel.id} value={channel.id}>
                  {index + 1} · {channel.name}
                </option>
              ))}
            </HTMLSelect>
          </div>
          {PLUGIN_CATALOG.map((plugin) => (
            <article key={plugin.type} className="browser-card">
              <img
                className="browser-card-preview"
                src={plugin.preview}
                alt={`${plugin.name} plugin preview`}
              />
              <div>
                <strong>{plugin.name}</strong>
                <small>{plugin.vendor}</small>
                <p>{plugin.description}</p>
              </div>
              <Button
                small
                icon="add"
                text={`Add to ${targetName}`}
                onClick={() => onAddPlugin(pluginTargetId, plugin.type)}
              />
            </article>
          ))}
        </div>
      )}

      {tab === "presets" && (
        <div className="preset-browser-layout">
          <div className="preset-browser-toolbar">
            <HTMLSelect
              fill
              aria-label="Preset instrument or effect"
              value={presetTargetId}
              onChange={(event) => setPresetTargetId(event.target.value)}
            >
              {presetTargets.length === 0 && <option value="">No plugin instances</option>}
              {presetTargets.map((target) => (
                <option key={target.id} value={target.id}>
                  {target.label}
                </option>
              ))}
            </HTMLSelect>
            <InputGroup
              aria-label="New preset name"
              placeholder="Preset name"
              value={presetName}
              disabled={!presetTarget}
              onChange={(event) => setPresetName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || !presetTarget || !presetName.trim()) return;
                onSavePreset(presetTarget.id, presetName);
                setPresetName("");
              }}
            />
            <Button
              icon="floppy-disk"
              text="Save"
              disabled={!presetTarget || !presetName.trim()}
              onClick={() => {
                if (!presetTarget || !presetName.trim()) return;
                onSavePreset(presetTarget.id, presetName);
                setPresetName("");
              }}
            />
          </div>
          <div className="preset-browser-folder">
            <span className="folder-glyph" aria-hidden="true">
              &#9633;
            </span>
            <div>
              <strong>{presetTarget?.pluginName ?? "User presets"}</strong>
              <small>
                {presetTarget
                  ? `${compatiblePresets.length} local preset${compatiblePresets.length === 1 ? "" : "s"}`
                  : "Add or select a plugin instance to save a preset"}
              </small>
            </div>
          </div>
          <div className="preset-browser-list">
            {!presetTarget ? (
              <div className="browser-empty">
                <strong>No preset target</strong>
                <span>Add an instrument or effect, then save its current settings here.</span>
              </div>
            ) : compatiblePresets.length === 0 ? (
              <div className="browser-empty">
                <strong>No custom {presetTarget.pluginName} presets yet</strong>
                <span>Name the current sound above and save it to this plugin folder.</span>
              </div>
            ) : (
              compatiblePresets.map((preset) => (
                <article key={preset.id} className="preset-browser-row">
                  <div>
                    <strong>{preset.name}</strong>
                    <small>{new Date(preset.updatedAt).toLocaleString()}</small>
                  </div>
                  <Button
                    small
                    icon="download"
                    text="Load"
                    onClick={() => onApplyPreset(presetTarget.id, preset)}
                  />
                  <Button
                    small
                    minimal
                    intent="danger"
                    icon="trash"
                    aria-label={`Delete ${preset.name}`}
                    onClick={() => onDeletePreset(preset.id)}
                  />
                </article>
              ))
            )}
          </div>
          <div className="sample-browser-footer">
            Presets stay in this browser for now. Their stable IDs and revisions are ready for
            future cloud sync.
          </div>
        </div>
      )}
    </div>
  );
}

export const PluginBrowser = memo(PluginBrowserView);
