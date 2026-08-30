import { HTMLSelect } from "@blueprintjs/core";
import { type MouseEvent, memo } from "react";
import type { AudioPluginType, MixerChannel, MixerSend, PluginInstance, Track } from "../model";
import { recordComponentRender } from "../performanceInstrumentation";
import { PLUGIN_CATALOG } from "../plugins";
import { MixerKnob } from "./MixerKnob";
import { MixerLevelMeter } from "./MixerMeters";

export type MixerRouteAction =
  | "route"
  | "route-only"
  | "sidechain"
  | "sidechain-only"
  | "toggle-route";

export interface MixerStripContextAction {
  label: string;
  action?: () => void;
  disabled?: boolean;
  danger?: boolean;
  children?: MixerStripContextAction[];
}

const EFFECT_SLOT_IDS = ["one", "two", "three", "four", "five", "six", "seven", "eight"];

interface MixerInsertStripProps {
  channel: MixerChannel;
  insertNumber: number;
  sources: readonly Track[];
  isMaster: boolean;
  selected: boolean;
  selectedPluginId: string | null;
  selectedChannelId: string;
  routingSourceName: string;
  routingSourceColor: string;
  routeToMasterEnabled: boolean;
  sourceRoute: MixerSend | undefined;
  isPluginWindowOpen: (channelId: string, pluginId: string) => boolean;
  onSelectChannel: (id: string) => void;
  onSelectPlugin: (id: string | null) => void;
  onTogglePluginWindow: (channelId: string, pluginId: string) => void;
  onUpdateChannel: (id: string, recipe: (draft: MixerChannel) => void) => void;
  onAddPlugin: (id: string, type: AudioPluginType, index?: number) => void;
  onReplacePlugin: (channelId: string, pluginId: string, type: AudioPluginType) => void;
  onUpdatePlugin: (
    channelId: string,
    pluginId: string,
    recipe: (draft: PluginInstance) => void,
  ) => void;
  onRemovePlugin: (channelId: string, pluginId: string) => void;
  onRoute: (sourceId: string, destinationId: string, action: MixerRouteAction) => void;
  onUpdateSend: (sourceId: string, destinationId: string, level: number) => void;
  onOpenContextMenu: (event: MouseEvent, actions: MixerStripContextAction[]) => void;
  onOpenChannelMenu: (event: MouseEvent, channel: MixerChannel, isMaster: boolean) => void;
}

function mixerLevelLabel(level: number): string {
  if (level <= 0) return "0% · −∞ dB";
  const decibels = level <= 1 ? 20 * Math.log10(level) : ((level - 1) / 0.25) * 5.6;
  return `${Math.round(level * 100)}% · ${decibels >= 0 ? "+" : ""}${decibels.toFixed(1)} dB`;
}

function MixerInsertStripView({
  channel,
  insertNumber,
  sources,
  isMaster,
  selected,
  selectedPluginId,
  selectedChannelId,
  routingSourceName,
  routingSourceColor,
  routeToMasterEnabled,
  sourceRoute,
  isPluginWindowOpen,
  onSelectChannel,
  onSelectPlugin,
  onTogglePluginWindow,
  onUpdateChannel,
  onAddPlugin,
  onReplacePlugin,
  onUpdatePlugin,
  onRemovePlugin,
  onRoute,
  onUpdateSend,
  onOpenContextMenu,
  onOpenChannelMenu,
}: MixerInsertStripProps): React.JSX.Element {
  recordComponentRender("MixerInsertStrip");
  const isSelectedSource = selectedChannelId === channel.id;
  const selectedSourceIsMaster = selectedChannelId === "master";
  const canRoute = !isSelectedSource && !selectedSourceIsMaster;
  const isRouteActive =
    channel.id === "master"
      ? selectedChannelId !== "master" && selectedChannelId !== "" && routeToMasterEnabled
      : Boolean(sourceRoute && (sourceRoute.level > 0 || sourceRoute.sidechain));
  const slots = Math.max(6, channel.inserts.length);

  const openRouteMenu = (event: MouseEvent<HTMLButtonElement>) => {
    if (!canRoute) return;
    onOpenContextMenu(event, [
      {
        label: "Route to this track",
        action: () => onRoute(selectedChannelId, channel.id, "route"),
      },
      {
        label: "Route to this track only",
        action: () => onRoute(selectedChannelId, channel.id, "route-only"),
      },
      {
        label: "Sidechain to this track",
        action: () => onRoute(selectedChannelId, channel.id, "sidechain"),
      },
      {
        label: "Sidechain to this track only",
        action: () => onRoute(selectedChannelId, channel.id, "sidechain-only"),
      },
    ]);
  };

  return (
    <article
      className={`mixer-insert-strip ${isMaster ? "is-master" : ""} ${selected ? "is-selected" : ""}`}
      onContextMenu={(event) => onOpenChannelMenu(event, channel, isMaster)}
    >
      <button
        type="button"
        className="mixer-strip-identity"
        onClick={() => onSelectChannel(channel.id)}
        title={
          isMaster
            ? "Master output"
            : sources.map((source) => source.name).join(", ") || "No tracks assigned"
        }
      >
        <span className="mixer-insert-number">{isMaster ? "M" : insertNumber}</span>
        <span className="mixer-strip-name">{channel.name}</span>
        <span className="mixer-strip-source-count">{isMaster ? "OUT" : sources.length || "—"}</span>
      </button>

      <div className="mixer-strip-body">
        <label className="mixer-knob-control" title={`Pan ${Math.round(channel.pan * 100)}`}>
          <span className="mixer-knob-label">PAN</span>
          <MixerKnob
            value={channel.pan}
            min={-1}
            max={1}
            color={channel.color}
            ariaLabel={`${channel.name} pan`}
            onChange={(value) =>
              onUpdateChannel(channel.id, (draft) => {
                draft.pan = value;
              })
            }
          />
          <output>
            {channel.pan === 0
              ? "C"
              : `${Math.round(channel.pan * 100)}${channel.pan < 0 ? "L" : "R"}`}
          </output>
        </label>

        <fieldset className="mixer-effect-slots" aria-label={`${channel.name} effects slots`}>
          {Array.from({ length: slots }, (_, index) => {
            const plugin = channel.inserts[index];
            if (!plugin) {
              return (
                <div
                  className="mixer-effect-slot is-empty"
                  key={`empty-${EFFECT_SLOT_IDS[index] ?? "extra"}`}
                >
                  <span>{index + 1}</span>
                  <em>Empty</em>
                </div>
              );
            }
            const deviceOpen = isPluginWindowOpen(channel.id, plugin.id);
            return (
              // biome-ignore lint/a11y/noStaticElementInteractions: The slot owns a pointer context menu while its child buttons retain keyboard actions.
              <div
                className={`mixer-effect-slot ${selectedPluginId === plugin.id ? "is-selected" : ""} ${deviceOpen ? "is-device-open" : ""} ${plugin.enabled ? "" : "is-bypassed"}`}
                key={plugin.id}
                onContextMenu={(event) =>
                  onOpenContextMenu(event, [
                    {
                      label: plugin.enabled ? "Bypass insert" : "Enable insert",
                      action: () =>
                        onUpdatePlugin(channel.id, plugin.id, (draft) => {
                          draft.enabled = !draft.enabled;
                        }),
                    },
                    {
                      label: "Move up",
                      disabled: index === 0,
                      action: () =>
                        onUpdateChannel(channel.id, (draft) => {
                          if (index === 0) return;
                          [draft.inserts[index - 1], draft.inserts[index]] = [
                            draft.inserts[index],
                            draft.inserts[index - 1],
                          ];
                        }),
                    },
                    {
                      label: "Move down",
                      disabled: index === channel.inserts.length - 1,
                      action: () =>
                        onUpdateChannel(channel.id, (draft) => {
                          if (index >= draft.inserts.length - 1) return;
                          [draft.inserts[index], draft.inserts[index + 1]] = [
                            draft.inserts[index + 1],
                            draft.inserts[index],
                          ];
                        }),
                    },
                    {
                      label: "Insert effect above",
                      children: PLUGIN_CATALOG.map((definition) => ({
                        label: definition.name,
                        action: () => onAddPlugin(channel.id, definition.type, index),
                      })),
                    },
                    {
                      label: "Replace with",
                      children: PLUGIN_CATALOG.map((definition) => ({
                        label: definition.name,
                        action: () => onReplacePlugin(channel.id, plugin.id, definition.type),
                      })),
                    },
                    {
                      label: "Remove insert",
                      danger: true,
                      action: () => onRemovePlugin(channel.id, plugin.id),
                    },
                  ])
                }
              >
                <button
                  type="button"
                  className="mixer-effect-enable"
                  aria-label={`${plugin.enabled ? "Disable" : "Enable"} ${plugin.name}`}
                  aria-pressed={plugin.enabled}
                  onClick={() =>
                    onUpdatePlugin(channel.id, plugin.id, (draft) => {
                      draft.enabled = !draft.enabled;
                    })
                  }
                />
                <button
                  type="button"
                  className="mixer-effect-name"
                  onClick={() => {
                    onSelectChannel(channel.id);
                    onSelectPlugin(plugin.id);
                    onTogglePluginWindow(channel.id, plugin.id);
                  }}
                >
                  <span>{index + 1}</span>
                  <strong>{plugin.name}</strong>
                </button>
              </div>
            );
          })}
          <HTMLSelect
            fill
            minimal
            className="mixer-add-effect"
            value=""
            aria-label={`Add effect to ${channel.name}`}
            onChange={(event) => {
              const type = event.target.value as AudioPluginType;
              if (type) onAddPlugin(channel.id, type);
            }}
          >
            <option value="">+ Add effect</option>
            {PLUGIN_CATALOG.map((plugin) => (
              <option key={plugin.type} value={plugin.type}>
                {plugin.name}
              </option>
            ))}
          </HTMLSelect>
        </fieldset>

        <div className="mixer-fader-section">
          <output className="mixer-volume-readout">{mixerLevelLabel(channel.volume)}</output>
          <div className="mixer-fader-and-meter">
            <input
              className="mixer-volume-fader"
              type="range"
              min={0}
              max={1.25}
              step={0.01}
              value={Math.min(channel.volume, 1.25)}
              aria-label={`${channel.name} volume`}
              onChange={(event) =>
                onUpdateChannel(channel.id, (draft) => {
                  draft.volume = Number(event.target.value);
                })
              }
            />
            <MixerLevelMeter channelId={channel.id} channelName={channel.name} />
          </div>
        </div>

        <label className="mixer-knob-control mixer-separation-control" title="Stereo separation">
          <span className="mixer-knob-label">STEREO</span>
          <MixerKnob
            value={channel.stereoSeparation ?? 0}
            min={-1}
            max={1}
            color="#9b7cff"
            ariaLabel={`${channel.name} stereo separation`}
            onChange={(value) =>
              onUpdateChannel(channel.id, (draft) => {
                draft.stereoSeparation = value;
              })
            }
          />
          <output>{Math.round((channel.stereoSeparation ?? 0) * 100)}</output>
        </label>

        {sourceRoute && channel.id !== "master" && (
          <label className="mixer-knob-control mixer-send-control" title="Send amount">
            <span className="mixer-knob-label">SEND</span>
            <MixerKnob
              compact
              value={sourceRoute.level}
              min={0}
              max={1.25}
              color={routingSourceColor}
              ariaLabel={`Send amount from ${routingSourceName} to ${channel.name}`}
              onChange={(value) => onUpdateSend(selectedChannelId, channel.id, value)}
            />
            <output>{Math.round(sourceRoute.level * 100)}%</output>
          </label>
        )}

        <div className="mixer-strip-actions">
          <button
            type="button"
            className={`mixer-mute-button ${channel.muted ? "is-active" : ""}`}
            onClick={() =>
              onUpdateChannel(channel.id, (draft) => {
                draft.muted = !draft.muted;
              })
            }
          >
            M
          </button>
          <button
            type="button"
            className={`mixer-solo-button ${channel.solo ? "is-active" : ""}`}
            disabled={isMaster}
            onClick={() =>
              onUpdateChannel(channel.id, (draft) => {
                draft.solo = !draft.solo;
              })
            }
          >
            S
          </button>
          <button
            type="button"
            className={`mixer-route-arrow ${isRouteActive ? "is-active" : ""}`}
            disabled={!canRoute}
            aria-label={
              isSelectedSource
                ? `${channel.name} is selected`
                : `${isRouteActive ? "Disable" : "Enable"} send from selected insert to ${channel.name}`
            }
            title={
              isSelectedSource
                ? "The selected insert cannot send to itself"
                : `Click to ${isRouteActive ? "disable" : "enable"} a send; right-click for routing options`
            }
            onClick={() => {
              if (canRoute) onRoute(selectedChannelId, channel.id, "toggle-route");
            }}
            onContextMenu={openRouteMenu}
          >
            ▲
          </button>
        </div>
      </div>
    </article>
  );
}

function mixerChannelViewEqual(left: MixerChannel, right: MixerChannel): boolean {
  return (
    left.id === right.id &&
    left.name === right.name &&
    left.color === right.color &&
    left.volume === right.volume &&
    left.pan === right.pan &&
    left.stereoSeparation === right.stereoSeparation &&
    left.muted === right.muted &&
    left.solo === right.solo &&
    left.inserts === right.inserts
  );
}

function mixerInsertStripPropsEqual(
  previous: MixerInsertStripProps,
  next: MixerInsertStripProps,
): boolean {
  if (!mixerChannelViewEqual(previous.channel, next.channel)) return false;
  for (const key of Object.keys(previous) as Array<keyof MixerInsertStripProps>) {
    if (key !== "channel" && !Object.is(previous[key], next[key])) return false;
  }
  return true;
}

export const MixerInsertStrip = memo(MixerInsertStripView, mixerInsertStripPropsEqual);
