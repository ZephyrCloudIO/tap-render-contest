import { copyFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
await mkdir(resolve(root, "src", "assets"), { recursive: true });
await copyFile(
  resolve(root, "wasm", "webler-core.wasm"),
  resolve(root, "src", "assets", "webler-core.wasm"),
);
