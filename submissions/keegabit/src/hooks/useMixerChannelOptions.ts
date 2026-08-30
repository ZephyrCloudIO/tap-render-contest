import { useRef } from "react";
import type { MixerChannel, MixerSend } from "../model";

export interface MixerChannelOption {
  id: string;
  name: string;
}

export interface MixerRoutingSource {
  id: string;
  name: string;
  color: string;
  masterSendEnabled: boolean;
  sends: readonly MixerSend[];
}

function stabilizeSends(
  previous: readonly MixerSend[],
  sends: readonly MixerSend[],
): readonly MixerSend[] {
  let changed = previous.length !== sends.length;
  const stable = sends.map((send, index) => {
    const prior = previous[index];
    if (
      prior?.destinationId === send.destinationId &&
      prior.level === send.level &&
      prior.sidechain === send.sidechain
    ) {
      return prior;
    }
    changed = true;
    return send;
  });
  return changed ? stable : previous;
}

export function selectStableMixerRoutingSource(
  previous: MixerRoutingSource | null,
  channel: MixerChannel,
): MixerRoutingSource {
  const sends = stabilizeSends(previous?.sends ?? [], channel.sends);
  if (
    previous?.id === channel.id &&
    previous.name === channel.name &&
    previous.color === channel.color &&
    previous.masterSendEnabled === channel.masterSendEnabled &&
    previous.sends === sends
  ) {
    return previous;
  }
  const { id, name, color, masterSendEnabled } = channel;
  return { id, name, color, masterSendEnabled, sends };
}

export function selectStableMixerChannelOptions(
  previous: readonly MixerChannelOption[],
  channels: readonly MixerChannel[],
): readonly MixerChannelOption[] {
  const unchanged =
    previous.length === channels.length &&
    channels.every(
      (channel, index) =>
        previous[index]?.id === channel.id && previous[index]?.name === channel.name,
    );
  if (unchanged) return previous;
  return channels.map(({ id, name }) => ({ id, name }));
}

/** Keeps routing choices stable while mixer-only controls such as gain and pan change. */
export function useMixerChannelOptions(
  channels: readonly MixerChannel[],
): readonly MixerChannelOption[] {
  const options = useRef<readonly MixerChannelOption[]>([]);
  options.current = selectStableMixerChannelOptions(options.current, channels);
  return options.current;
}

/** Hides non-routing mixer edits from destination strips that only display send state. */
export function useStableMixerRoutingSource(channel: MixerChannel): MixerRoutingSource {
  const source = useRef<MixerRoutingSource | null>(null);
  source.current = selectStableMixerRoutingSource(source.current, channel);
  return source.current;
}
