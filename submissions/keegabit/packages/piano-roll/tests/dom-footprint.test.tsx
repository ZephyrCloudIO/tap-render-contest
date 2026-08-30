import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PianoRoll } from "../src/PianoRoll";
import type { PianoRollNote } from "../src/types";

function notes(count: number): PianoRollNote[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `note-${index}`,
    step: (index * 0.25) % 1024,
    pitch: index % 128,
    lengthSteps: 1,
    velocity: 0.8,
  }));
}

describe("constant DOM footprint", () => {
  it("uses the same markup for one note and 50,000 notes", () => {
    const render = (count: number) =>
      renderToStaticMarkup(<PianoRoll notes={notes(count)} totalSteps={1024} />);
    const oneNote = render(1);
    const fiftyThousandNotes = render(50_000);

    expect(oneNote.match(/<canvas/g)).toHaveLength(2);
    expect(fiftyThousandNotes.match(/<canvas/g)).toHaveLength(2);
    expect(oneNote.match(/<button/g)).toHaveLength(4);
    expect(fiftyThousandNotes.match(/<button/g)).toHaveLength(4);
    expect(fiftyThousandNotes.match(/<[a-z]+/g)?.length).toBe(oneNote.match(/<[a-z]+/g)?.length);
  });

  it("renders no grid-cell or note elements", () => {
    const markup = renderToStaticMarkup(
      <PianoRoll notes={notes(10_000)} totalSteps={1024} showToolbar={false} />,
    );
    expect(markup).not.toContain("piano-step-cell");
    expect(markup).not.toContain("note-block");
    expect(markup.match(/<button/g)).toHaveLength(1);
  });

  it("keeps visual features configurable without adding DOM instances", () => {
    const markup = renderToStaticMarkup(
      <PianoRoll
        notes={notes(50_000)}
        totalSteps={1024}
        visualOptions={{
          notePitchLabels: false,
          activeRowHighlights: false,
          activeKeyHighlights: false,
          previewPlayhead: false,
          previewNoteGlow: false,
        }}
      />,
    );
    expect(markup.match(/<canvas/g)).toHaveLength(2);
    expect(markup).not.toContain("note-block");
  });
});
