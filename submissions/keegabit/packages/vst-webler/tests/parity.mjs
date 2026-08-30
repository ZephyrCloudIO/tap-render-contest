import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const testDirectory = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(testDirectory, "..");
const nativeFixture = resolve(packageRoot, "build", "Release", "WeblerRender.exe");
const wasmModulePath = resolve(packageRoot, "web", "wasm", "webler-core.mjs");
const wasmBinaryPath = resolve(packageRoot, "web", "wasm", "webler-core.wasm");
const contractPath = resolve(packageRoot, "contract", "parameters.json");
const sampleRates = [44_100, 48_000, 96_000];
const blockSizes = [64, 128, 512];

for (const file of [nativeFixture, wasmModulePath, wasmBinaryPath]) {
  if (!existsSync(file)) throw new Error(`Parity prerequisite is missing: ${file}`);
}

const definitions = JSON.parse(readFileSync(contractPath, "utf8")).parameters;
const parameterIndex = new Map(definitions.map((definition, index) => [definition.id, index]));
const createWeblerModule = (await import(pathToFileURL(wasmModulePath))).default;
const module = await createWeblerModule({
  locateFile: () => "webler-core.wasm",
  wasmBinary: readFileSync(wasmBinaryPath),
});

function readFloatFile(path) {
  const bytes = readFileSync(path);
  const samples = new Float32Array(bytes.length / 4);
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = bytes.readFloatLE(index * 4);
  }
  return samples;
}

function renderNative(sampleRate, blockSize) {
  const output = resolve(packageRoot, "build", `parity-native-${sampleRate}-${blockSize}.f32`);
  execFileSync(nativeFixture, [output, String(sampleRate), String(blockSize)], { stdio: "ignore" });
  return readFloatFile(output);
}

function renderWasm(sampleRate, blockSize) {
  const totalSamples = sampleRate * 4;
  const handle = module._webler_create();
  if (!handle || !module._webler_prepare(handle, sampleRate, blockSize, 2)) {
    throw new Error(`The WASM renderer could not prepare ${sampleRate} Hz / ${blockSize} frames.`);
  }
  module._webler_set_parameter(handle, parameterIndex.get("chorus.mode"), 3);
  module._webler_set_parameter(handle, parameterIndex.get("dco.noiseLevel"), 0.05);
  module._webler_set_parameter(handle, parameterIndex.get("vcf.cutoff"), 5400);

  const events = [
    { frame: 0, type: 0, noteId: 1, midiNote: 48, velocity: 0.8 },
    { frame: sampleRate, type: 0, noteId: 2, midiNote: 55, velocity: 0.72 },
    { frame: sampleRate * 2, type: 1, noteId: 1, midiNote: 48, velocity: 0 },
    { frame: sampleRate * 3, type: 1, noteId: 2, midiNote: 55, velocity: 0 },
  ];
  const output = new Float32Array(totalSamples * 2);
  for (let frame = 0; frame < totalSamples; frame += blockSize) {
    const samples = Math.min(blockSize, totalSamples - frame);
    module._webler_clear_events(handle);
    for (const event of events) {
      if (event.frame < frame || event.frame >= frame + samples) continue;
      module._webler_add_note_event(
        handle,
        event.type,
        event.noteId,
        event.midiNote,
        event.velocity,
        event.frame - frame,
      );
    }
    if (!module._webler_process(handle, samples, 120, (frame / sampleRate) * 2, 1)) {
      throw new Error(`WASM rendering failed at ${sampleRate} Hz / ${blockSize} frames / ${frame}.`);
    }
    const left = module._webler_output(handle, 0) >> 2;
    const right = module._webler_output(handle, 1) >> 2;
    for (let sample = 0; sample < samples; sample += 1) {
      const destination = (frame + sample) * 2;
      output[destination] = module.HEAPF32[left + sample];
      output[destination + 1] = module.HEAPF32[right + sample];
    }
  }
  module._webler_destroy(handle);
  return output;
}

function spectrum(source, sampleRate) {
  const size = 65_536;
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  const startFrame = Math.floor(sampleRate * 0.5);
  for (let index = 0; index < size; index += 1) {
    const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / (size - 1));
    real[index] = source[(startFrame + index) * 2] * window;
  }
  for (let index = 1, reversed = 0; index < size; index += 1) {
    let bit = size >> 1;
    for (; reversed & bit; bit >>= 1) reversed ^= bit;
    reversed ^= bit;
    if (index < reversed) {
      [real[index], real[reversed]] = [real[reversed], real[index]];
      [imaginary[index], imaginary[reversed]] = [imaginary[reversed], imaginary[index]];
    }
  }
  for (let length = 2; length <= size; length <<= 1) {
    const angle = (-2 * Math.PI) / length;
    for (let offset = 0; offset < size; offset += length) {
      for (let index = 0; index < length / 2; index += 1) {
        const cosine = Math.cos(angle * index);
        const sine = Math.sin(angle * index);
        const upper = offset + index;
        const lower = upper + length / 2;
        const lowerReal = real[lower] * cosine - imaginary[lower] * sine;
        const lowerImaginary = real[lower] * sine + imaginary[lower] * cosine;
        real[lower] = real[upper] - lowerReal;
        imaginary[lower] = imaginary[upper] - lowerImaginary;
        real[upper] += lowerReal;
        imaginary[upper] += lowerImaginary;
      }
    }
  }
  return { imaginary, real, size };
}

function compare(native, wasm, sampleRate, blockSize) {
  if (native.length !== wasm.length) {
    throw new Error(`Render length mismatch at ${sampleRate}/${blockSize}: ${native.length} != ${wasm.length}`);
  }
  let maximumSampleError = 0;
  let squaredError = 0;
  let nativeSquared = 0;
  let wasmSquared = 0;
  let nativePeak = 0;
  let wasmPeak = 0;
  for (let index = 0; index < native.length; index += 1) {
    const difference = native[index] - wasm[index];
    maximumSampleError = Math.max(maximumSampleError, Math.abs(difference));
    squaredError += difference * difference;
    nativeSquared += native[index] * native[index];
    wasmSquared += wasm[index] * wasm[index];
    nativePeak = Math.max(nativePeak, Math.abs(native[index]));
    wasmPeak = Math.max(wasmPeak, Math.abs(wasm[index]));
  }
  const rmsError = Math.sqrt(squaredError / native.length);
  const nativeRms = Math.sqrt(nativeSquared / native.length);
  const wasmRms = Math.sqrt(wasmSquared / wasm.length);
  const peakDifferencePercent = (Math.abs(nativePeak - wasmPeak) / Math.max(nativePeak, 1e-12)) * 100;
  const rmsDifferencePercent = (Math.abs(nativeRms - wasmRms) / Math.max(nativeRms, 1e-12)) * 100;

  const bands = [20, 200, 500, 1000, 3000, 8000, 20_000];
  const nativeSpectrum = spectrum(native, sampleRate);
  const wasmSpectrum = spectrum(wasm, sampleRate);
  let maximumBandDifferenceDb = 0;
  for (let band = 0; band < bands.length - 1; band += 1) {
    const firstBin = Math.ceil((bands[band] * nativeSpectrum.size) / sampleRate);
    const lastBin = Math.floor((bands[band + 1] * nativeSpectrum.size) / sampleRate);
    let nativePower = 0;
    let wasmPower = 0;
    for (let bin = firstBin; bin <= lastBin; bin += 1) {
      nativePower += nativeSpectrum.real[bin] ** 2 + nativeSpectrum.imaginary[bin] ** 2;
      wasmPower += wasmSpectrum.real[bin] ** 2 + wasmSpectrum.imaginary[bin] ** 2;
    }
    maximumBandDifferenceDb = Math.max(
      maximumBandDifferenceDb,
      Math.abs(10 * Math.log10(Math.max(wasmPower, 1e-30) / Math.max(nativePower, 1e-30))),
    );
  }
  const result = {
    blockSize,
    maximumBandDifferenceDb,
    maximumSampleError,
    peakDifferencePercent,
    rmsDifferencePercent,
    rmsError,
    sampleRate,
  };
  const failures = [
    [maximumSampleError <= 2e-4, "maximum sample error exceeds 2e-4"],
    [rmsError <= 1e-5, "RMS error exceeds 1e-5"],
    [peakDifferencePercent <= 0.1, "peak difference exceeds 0.1%"],
    [rmsDifferencePercent <= 0.1, "RMS difference exceeds 0.1%"],
    [maximumBandDifferenceDb <= 0.25, "spectral-band difference exceeds 0.25 dB"],
  ].filter(([passed]) => !passed);
  if (failures.length > 0) {
    throw new Error(
      `${sampleRate} Hz / ${blockSize} frames: ${failures.map(([, message]) => message).join("; ")}`,
    );
  }
  return result;
}

const configurations = [];
for (const sampleRate of sampleRates) {
  for (const blockSize of blockSizes) {
    configurations.push(compare(renderNative(sampleRate, blockSize), renderWasm(sampleRate, blockSize), sampleRate, blockSize));
  }
}
console.log(JSON.stringify({ configurations }, null, 2));
