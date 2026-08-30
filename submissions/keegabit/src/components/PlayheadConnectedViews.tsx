import type { ComponentProps } from "react";
import { projectBpmAtStep } from "../automation";
import { formatPlayheadPosition, usePlayheadStep } from "../playheadStore";
import { ChannelRack } from "./ChannelRack";
import { PatternPlaylist } from "./PatternPlaylist";
import { TransportHeader } from "./TransportHeader";

export function PlayheadTransportHeader(
  props: Omit<ComponentProps<typeof TransportHeader>, "displayBpm" | "position">,
): React.JSX.Element {
  const playheadStep = usePlayheadStep();
  return (
    <TransportHeader
      {...props}
      displayBpm={Math.round(projectBpmAtStep(props.project, playheadStep) * 100) / 100}
      position={formatPlayheadPosition(playheadStep)}
    />
  );
}

export function PlayheadPatternPlaylist(
  props: Omit<ComponentProps<typeof PatternPlaylist>, "playheadStep">,
): React.JSX.Element {
  const playheadStep = usePlayheadStep();
  return <PatternPlaylist {...props} playheadStep={playheadStep} />;
}

export function PlayheadChannelRack(
  props: Omit<ComponentProps<typeof ChannelRack>, "playheadStep">,
): React.JSX.Element {
  const playheadStep = usePlayheadStep();
  return <ChannelRack {...props} playheadStep={playheadStep} />;
}
