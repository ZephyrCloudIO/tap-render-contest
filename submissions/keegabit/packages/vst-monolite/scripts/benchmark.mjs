import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const candidates =
  process.platform === "win32"
    ? ["build/Release/MonoliteBenchmark.exe", "build/MonoliteBenchmark.exe"]
    : ["build/MonoliteBenchmark", "build/Release/MonoliteBenchmark"];
const executable = candidates.find(existsSync);

if (!executable) {
  console.error("MonoliteBenchmark is missing; run pnpm build:core first.");
  process.exit(1);
}

const result = spawnSync(executable, [], { stdio: "inherit" });
process.exit(result.status ?? 1);
