import { describe, expect, it } from "vitest";
import { verticalGridLines } from "../src/grid";

const baseOptions = {
  startStep: 0,
  endStep: 200 * 16,
  minimumStepInterval: 1,
  stepsPerBar: 16,
  beatsPerBar: 4,
  maxLines: 16,
  emphasizedBarInterval: 4,
} as const;

describe("vertical piano-roll grid", () => {
  it("caps the limited mode at the configured number of visible lines", () => {
    expect(verticalGridLines({ ...baseOptions, mode: "limited" })).toHaveLength(13);
    expect(
      verticalGridLines({ ...baseOptions, mode: "limited", maxLines: 8 }).length,
    ).toBeLessThanOrEqual(8);
  });

  it("can retain every bar while emphasizing a configurable interval", () => {
    const lines = verticalGridLines({ ...baseOptions, mode: "all-bars" });
    expect(lines).toHaveLength(201);
    expect(lines.find((line) => line.step === 16)).toMatchObject({
      emphasized: false,
      width: 0.5,
    });
    expect(lines.find((line) => line.step === 64)).toMatchObject({ emphasized: true, width: 2 });
  });
});
