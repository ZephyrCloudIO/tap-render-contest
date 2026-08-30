import { describe, expect, it } from "vitest";
import { type PluginTopology, validatePluginTopology } from "../src";

const validTopology: PluginTopology = {
  version: 1,
  processor: "WAM2 AudioWorklet",
  nodes: [
    { id: "input", label: "Input", kind: "input", column: 0, row: 0 },
    { id: "processor", label: "Processor", kind: "processor", column: 1, row: 0 },
    { id: "output", label: "Output", kind: "output", column: 2, row: 0 },
  ],
  edges: [
    { from: "input", to: "processor", kind: "audio" },
    { from: "processor", to: "output", kind: "audio" },
  ],
};

describe("validatePluginTopology", () => {
  it("accepts a deterministic, connected DSP contract", () => {
    expect(validatePluginTopology(validTopology)).toEqual([]);
  });

  it("reports duplicate, dangling, and unreachable graph data", () => {
    const invalid: PluginTopology = {
      ...validTopology,
      nodes: [validTopology.nodes[0], validTopology.nodes[0], validTopology.nodes[2]],
      edges: [{ from: "missing", to: "output", kind: "audio" }],
    };

    expect(validatePluginTopology(invalid)).toEqual(
      expect.arrayContaining([
        "Duplicate topology node: input",
        "Topology must have exactly one input node",
        "Unknown edge source: missing",
        "Topology output is not reachable from its input",
      ]),
    );
  });
});
