import { describe, expect, it } from "vitest";
import {
  createProjectFile,
  decodeProjectAssets,
  ProjectFileError,
  parseProjectFile,
  serializeProjectFile,
} from "../src";

describe("Gridline project files", () => {
  it("round-trips versioned project state and verifies embedded assets", async () => {
    const source = await createProjectFile({
      appVersion: "1.2.3",
      projectSchemaVersion: 1,
      project: { id: "project-1", plugins: [{ parameters: { mix: 0.42 } }] },
      assets: [
        {
          id: "sample-1",
          name: "kick.wav",
          mimeType: "audio/wav",
          blob: new Blob([new Uint8Array([1, 2, 3, 4])], { type: "audio/wav" }),
        },
      ],
      savedAt: new Date("2026-08-11T12:00:00.000Z"),
    });

    const restored = parseProjectFile<{ id: string; plugins: unknown[] }>(
      serializeProjectFile(source),
      (value): value is { id: string; plugins: unknown[] } =>
        typeof value === "object" && value !== null && "id" in value && "plugins" in value,
    );
    const [asset] = await decodeProjectAssets(restored.assets);

    expect(restored.project).toEqual(source.project);
    expect(restored.savedAt).toBe("2026-08-11T12:00:00.000Z");
    expect([...new Uint8Array(await asset.blob.arrayBuffer())]).toEqual([1, 2, 3, 4]);
  });

  it("rejects unsupported versions and malformed project data", () => {
    expect(() =>
      parseProjectFile({
        format: "gridline-project",
        fileVersion: 99,
        projectSchemaVersion: 1,
        appVersion: "1.0.0",
        savedAt: new Date().toISOString(),
        project: {},
        assets: [],
      }),
    ).toThrowError(ProjectFileError);

    expect(() =>
      parseProjectFile(
        JSON.stringify({
          format: "gridline-project",
          fileVersion: 1,
          projectSchemaVersion: 1,
          appVersion: "1.0.0",
          savedAt: new Date().toISOString(),
          project: {},
          assets: [],
        }),
        (_value): _value is never => false,
      ),
    ).toThrow("saved project state is invalid");
  });

  it("detects corrupted embedded audio", async () => {
    const source = await createProjectFile({
      appVersion: "1.0.0",
      projectSchemaVersion: 1,
      project: { id: "project-1" },
      assets: [
        {
          id: "sample-1",
          name: "kick.wav",
          mimeType: "audio/wav",
          blob: new Blob([new Uint8Array([1, 2, 3])]),
        },
      ],
    });
    source.assets[0].data = "BAUG";

    await expect(decodeProjectAssets(source.assets)).rejects.toMatchObject({
      code: "asset-integrity",
    });
  });

  it("omits undefined optional object properties before validation", async () => {
    const source = await createProjectFile({
      appVersion: "1.0.0",
      projectSchemaVersion: 1,
      project: {
        id: "project-1",
        playlistItems: [{ id: "clip-1", muted: undefined, offsetBars: undefined }],
      },
    });

    expect(source.project.playlistItems[0]).toEqual({ id: "clip-1" });
    expect(serializeProjectFile(source)).not.toContain("muted");
  });
});
