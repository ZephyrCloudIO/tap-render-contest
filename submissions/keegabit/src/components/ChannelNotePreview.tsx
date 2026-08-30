import {
  type MidiLayoutRenderMode,
  renderMidiLayoutImage,
  renderMidiLayoutVector,
} from "@tap-daw/midi-layout-preview";
import { useEffect, useMemo, useRef } from "react";
import { samplePreviewItems } from "../midiPreview";
import type { MidiNote } from "../model";

const CHANNEL_NOTE_PREVIEW_BUDGET = 2_048;

interface ChannelNotePreviewProps {
  notes: MidiNote[];
  totalSteps: number;
  playheadStep: number;
  trackColor: string;
  label: string;
  onOpen: () => void;
  renderMode?: MidiLayoutRenderMode;
}

export function ChannelNotePreview({
  notes,
  totalSteps,
  playheadStep,
  trackColor,
  label,
  onOpen,
  renderMode = "image",
}: ChannelNotePreviewProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const options = useMemo(
    () => ({
      width: 560,
      height: 48,
      totalSteps,
      noteColor: trackColor,
    }),
    [totalSteps, trackColor],
  );
  const previewNotes = useMemo(
    () => samplePreviewItems(notes, CHANNEL_NOTE_PREVIEW_BUDGET),
    [notes],
  );
  const image = useMemo(
    () => (renderMode === "image" ? renderMidiLayoutImage(previewNotes, options) : null),
    [options, previewNotes, renderMode],
  );
  const vector = useMemo(
    () => (renderMode === "vector" ? renderMidiLayoutVector(previewNotes, options) : null),
    [options, previewNotes, renderMode],
  );

  useEffect(() => {
    if (!image) return;
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    const frame = context.createImageData(image.width, image.height);
    frame.data.set(image.data);
    context.putImageData(frame, 0, 0);
  }, [image]);

  return (
    <button
      type="button"
      className="channel-note-preview"
      aria-label={`${label} piano roll preview`}
      title="Double-click to open Piano Roll"
      onDoubleClick={onOpen}
    >
      {renderMode === "vector" ? (
        <img className="channel-preview-render" src={vector?.dataUri} alt="" />
      ) : (
        <canvas
          ref={canvasRef}
          className="channel-preview-render"
          width={image?.width ?? options.width}
          height={image?.height ?? options.height}
        />
      )}
      <span
        className="channel-preview-playhead"
        style={{
          left: `${((((playheadStep % totalSteps) + totalSteps) % totalSteps) / totalSteps) * 100}%`,
        }}
      />
    </button>
  );
}
