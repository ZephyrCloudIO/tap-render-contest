import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { chromium } from "playwright";
import { build } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const worklet = await readFile(resolve(root, "src/assets/gridline-wam-runtime.js"));
const sdkFixture = await build({
  bundle: true,
  format: "esm",
  platform: "browser",
  write: false,
  stdin: {
    contents:
      'export { addFunctionModule, initializeWamHost } from "@webaudiomodules/sdk";',
    resolveDir: root,
  },
});
const csp = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
].join("; ");

const server = createServer((request, response) => {
  response.setHeader("Content-Security-Policy", csp);
  if (request.url === "/gridline-wam-runtime.js") {
    response.setHeader("Content-Type", "text/javascript");
    response.end(worklet);
    return;
  }
  if (request.url === "/wam-sdk.js") {
    response.setHeader("Content-Type", "text/javascript");
    response.end(sdkFixture.outputFiles[0].contents);
    return;
  }
  response.setHeader("Content-Type", "text/html");
  response.end("<!doctype html><meta charset=utf-8><title>Gridline worklet verification</title>");
});

await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
const address = server.address();
if (!address || typeof address === "string") throw new Error("Verification server did not bind.");

const browser = await chromium.launch({
  headless: true,
  args: ["--autoplay-policy=no-user-gesture-required"],
});

try {
  const page = await browser.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${address.port}/`);

  const processors = await page.evaluate(async () => {
    const context = new AudioContext();
    globalThis.__gridlineWamRuntime = {
      groupId: "gridline-static-wam-host",
      groupKey: "gridline-static-wam-host-key",
      moduleLoads: new WeakMap(),
      moduleUrl: "/gridline-wam-runtime.js",
    };
    const { addFunctionModule, initializeWamHost } = await import("/wam-sdk.js");
    const [groupId, groupKey] = await initializeWamHost(context);
    await addFunctionModule(context.audioWorklet, () => {
      throw new Error("The blob fallback must not execute.");
    });
    const wamProcessors = [
      ["audio.gridline.bus-compressor", 1],
      ["audio.gridline.delay", 1],
      ["audio.gridline.fracture", 1],
      ["audio.gridline.lp", 1],
      ["audio.gridline.monolite", 0],
      ["audio.gridline.reverb", 1],
      ["audio.gridline.simple-synth", 0],
      ["audio.gridline.siren", 0],
      ["audio.gridline.tape-machine", 1],
    ];
    const loaded = [];

    for (const [moduleId, numberOfInputs] of wamProcessors) {
      const node = new AudioWorkletNode(context, moduleId, {
        numberOfInputs,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: { groupId, instanceId: `verify-${moduleId}`, moduleId },
      });
      node.disconnect();
      loaded.push(moduleId);
    }

    for (const processorName of [
      "gridline-render-midi-sequencer",
      "gridline-render-sample-player",
      "gridline-render-playlist-player",
    ]) {
      const node = new AudioWorkletNode(context, processorName, {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: {
          groupId,
          groupKey,
          instanceId: `verify-${processorName}`,
        },
      });
      node.disconnect();
      loaded.push(processorName);
    }

    await context.close();
    return loaded;
  });

  if (errors.length > 0) throw new Error(`Chromium reported errors:\n${errors.join("\n")}`);
  if (processors.length !== 12) throw new Error(`Expected 12 processors, loaded ${processors.length}.`);
  console.log(`Verified ${processors.length} processors under TAP's script-src policy.`);
} finally {
  await browser.close();
  await new Promise((resolveClose, rejectClose) =>
    server.close((error) => (error ? rejectClose(error) : resolveClose())),
  );
}
