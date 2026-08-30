import type { PluginTopology } from "./types";

/** Returns deterministic contract errors instead of throwing, so callers can report all defects. */
export function validatePluginTopology(topology: PluginTopology): string[] {
  const nodeIds = new Set<string>();
  const errors: string[] = [];

  for (const node of topology.nodes) {
    if (nodeIds.has(node.id)) errors.push(`Duplicate topology node: ${node.id}`);
    nodeIds.add(node.id);
  }

  if (topology.nodes.filter((node) => node.kind === "input").length !== 1)
    errors.push("Topology must have exactly one input node");
  if (topology.nodes.filter((node) => node.kind === "output").length !== 1)
    errors.push("Topology must have exactly one output node");

  for (const edge of topology.edges) {
    if (!nodeIds.has(edge.from)) errors.push(`Unknown edge source: ${edge.from}`);
    if (!nodeIds.has(edge.to)) errors.push(`Unknown edge destination: ${edge.to}`);
  }

  const input = topology.nodes.find((node) => node.kind === "input");
  const output = topology.nodes.find((node) => node.kind === "output");
  if (input && output) {
    const reachable = new Set([input.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const edge of topology.edges) {
        if (!reachable.has(edge.from) || reachable.has(edge.to)) continue;
        reachable.add(edge.to);
        changed = true;
      }
    }
    if (!reachable.has(output.id)) errors.push("Topology output is not reachable from its input");
  }

  return errors;
}
