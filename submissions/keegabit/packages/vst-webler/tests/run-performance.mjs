import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const candidates = [
  join(import.meta.dirname, "..", "build", "Release", "WeblerPerformance.exe"),
  join(import.meta.dirname, "..", "build", "WeblerPerformance"),
];
const executable = candidates.find(existsSync);
if (!executable) throw new Error("WeblerPerformance was not produced by the core build");
const result = spawnSync(executable, { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
