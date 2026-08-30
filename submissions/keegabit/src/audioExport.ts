import { AudioEngine } from "./audioEngine";
import { projectStepRangeDurationSeconds } from "./automation";
import { type DawProject, projectEndStep, STEPS_PER_BAR } from "./model";

const WAV_HEADER_BYTES = 44;
const PCM_16_BYTES_PER_SAMPLE = 2;

export type WavBitDepth = 16 | 24 | 32;
export type AudioExportChannels = "mono" | "stereo";
export type AudioExportRange = "song" | "loop";
export type AudioExportFormat = "mp3" | "wav";
export type AudioRenderMode = "fast" | "realtime";
export type Mp3Bitrate = 128 | 192 | 256 | 320;

export interface CapturedAudio {
  audioBuffer?: AudioBuffer;
  channels: readonly Float32Array[];
  sampleRate: number;
}

export interface AudioWaveformPreview {
  maximums: number[];
  minimums: number[];
}

export interface ForwardRenderOptions {
  bitDepth: WavBitDepth;
  channels: AudioExportChannels;
  dither: boolean;
  format: AudioExportFormat;
  includeInsertEffects: boolean;
  includeMasterEffects: boolean;
  mp3Bitrate: Mp3Bitrate;
  range: AudioExportRange;
  renderMode: AudioRenderMode;
  sampleRate: number;
  tailSeconds: number;
}

export interface ForwardRenderPlan {
  durationSeconds: number;
  endStep: number;
  project: DawProject;
  startStep: number;
}

export const DEFAULT_FORWARD_RENDER_OPTIONS: ForwardRenderOptions = {
  bitDepth: 24,
  channels: "stereo",
  dither: false,
  format: "wav",
  includeInsertEffects: true,
  includeMasterEffects: true,
  mp3Bitrate: 256,
  range: "song",
  renderMode: "fast",
  sampleRate: 48_000,
  tailSeconds: 3,
};

export interface AudioExportOptions {
  sampleRate?: number;
  tailSeconds?: number;
}

export interface AudioExportMetrics {
  audioDurationSeconds: number;
  clippedSamples: number;
  encodingMs: number;
  outputBytes: number;
  peakAmplitude: number;
  programDurationSeconds: number;
  realTimeFactor: number;
  renderMs: number;
  sampleRate: number;
  scheduleMs: number;
  scheduledSteps: number;
  totalMs: number;
}

export interface WavExportResult {
  metrics: AudioExportMetrics;
  wav: ArrayBuffer;
}

export function offlineExportIssues(project: DawProject): string[] {
  const issues: string[] = [];
  if (project.playlistAudioItems.length > 0) issues.push("playlist audio clips");
  if (project.tracks.some((track) => track.sampleId || track.pads.some((pad) => pad.sampleId))) {
    issues.push("sample-backed tracks or drum pads");
  }
  const hostedInstruments = new Set(
    project.tracks
      .filter(
        (track) =>
          track.kind === "synth" &&
          track.synth.instrument !== "monolite" &&
          track.synth.instrument !== "gridline-simple-synth",
      )
      .map((track) => track.synth.instrument),
  );
  if (hostedInstruments.size > 0) {
    issues.push(`hosted instruments (${[...hostedInstruments].sort().join(", ")})`);
  }
  const hostedEffects = new Set(
    [...project.mixerChannels, project.masterChannel]
      .flatMap((channel) => channel.inserts)
      .filter(
        (insert) =>
          insert.enabled &&
          (insert.pluginType === "filter" ||
            insert.pluginType === "fracture" ||
            insert.pluginType === "delay" ||
            insert.pluginType === "reverb" ||
            insert.pluginType === "compressor" ||
            insert.pluginType === "tape-machine"),
      )
      .map((insert) => insert.pluginType),
  );
  if (hostedEffects.size > 0) {
    issues.push(`hosted effects (${[...hostedEffects].sort().join(", ")})`);
  }
  return issues;
}

export function stepRangeDurationSeconds(
  project: DawProject,
  startStep: number,
  endStep: number,
): number {
  return projectStepRangeDurationSeconds(project, startStep, endStep);
}

export function createForwardRenderPlan(
  source: DawProject,
  options: ForwardRenderOptions,
): ForwardRenderPlan {
  const project = structuredClone(source);
  project.loopEnabled = false;
  project.metronomeEnabled = false;
  if (!options.includeInsertEffects) {
    for (const channel of project.mixerChannels) {
      for (const insert of channel.inserts) insert.enabled = false;
    }
  }
  if (!options.includeMasterEffects) {
    for (const insert of project.masterChannel.inserts) insert.enabled = false;
  }
  const useLoop = options.range === "loop" && source.loopEnd > source.loopStart;
  const startStep = useLoop ? source.loopStart * STEPS_PER_BAR : 0;
  const endStep = useLoop ? source.loopEnd * STEPS_PER_BAR : projectEndStep(source);
  return {
    durationSeconds:
      stepRangeDurationSeconds(source, startStep, endStep) + Math.max(0, options.tailSeconds),
    endStep,
    project,
    startStep,
  };
}

export function estimatedWavBytes(
  durationSeconds: number,
  sampleRate: number,
  channels: AudioExportChannels,
  bitDepth: WavBitDepth,
): number {
  return (
    WAV_HEADER_BYTES +
    Math.ceil(Math.max(0, durationSeconds) * sampleRate) *
      (channels === "mono" ? 1 : 2) *
      (bitDepth / 8)
  );
}

export function estimatedAudioBytes(
  durationSeconds: number,
  options: Pick<
    ForwardRenderOptions,
    "bitDepth" | "channels" | "format" | "mp3Bitrate" | "sampleRate"
  >,
): number {
  if (options.format === "mp3") {
    return Math.ceil((Math.max(0, durationSeconds) * options.mp3Bitrate * 1_000) / 8) + 4_096;
  }
  return estimatedWavBytes(durationSeconds, options.sampleRate, options.channels, options.bitDepth);
}

export function audioExportFilename(
  projectName: string,
  format: AudioExportFormat = "wav",
): string {
  const withoutControls = [...projectName]
    .map((character) => (character.charCodeAt(0) < 32 ? "-" : character))
    .join("");
  const safeName = withoutControls
    .trim()
    .replace(/[<>:"/\\|?*]/g, "-")
    .replace(/[. ]+$/g, "")
    .slice(0, 120);
  return `${safeName || "Gridline render"}.${format}`;
}

export function analyzeCapturedAudio(
  audio: CapturedAudio,
  channelMode: AudioExportChannels,
): { clippedSamples: number; peakAmplitude: number } {
  const sourceChannels = audio.channels.length > 0 ? audio.channels : [new Float32Array(0)];
  const frameCount = sourceChannels[0]?.length ?? 0;
  const channelCount = channelMode === "mono" ? 1 : 2;
  let clippedSamples = 0;
  let peakAmplitude = 0;
  for (let frame = 0; frame < frameCount; frame += 1) {
    for (let channel = 0; channel < channelCount; channel += 1) {
      let value: number;
      if (channelCount === 1) {
        let total = 0;
        for (const source of sourceChannels) total += source[frame] ?? 0;
        value = total / sourceChannels.length;
      } else {
        value = sourceChannels[Math.min(channel, sourceChannels.length - 1)]?.[frame] ?? 0;
      }
      peakAmplitude = Math.max(peakAmplitude, Math.abs(value));
      if (Math.abs(value) > 1) clippedSamples += 1;
    }
  }
  return { clippedSamples, peakAmplitude };
}

export function createAudioWaveformPreview(
  audio: CapturedAudio,
  maximumPoints = 512,
): AudioWaveformPreview {
  const channels = audio.channels.length > 0 ? audio.channels : [new Float32Array(0)];
  const frameCount = channels[0]?.length ?? 0;
  if (frameCount === 0 || maximumPoints <= 0) return { maximums: [], minimums: [] };
  const pointCount = Math.min(frameCount, Math.max(1, Math.floor(maximumPoints)));
  const maximums = new Array<number>(pointCount);
  const minimums = new Array<number>(pointCount);
  for (let point = 0; point < pointCount; point += 1) {
    const start = Math.floor((point * frameCount) / pointCount);
    const end = Math.max(start + 1, Math.floor(((point + 1) * frameCount) / pointCount));
    let maximum = 0;
    let minimum = 0;
    for (let frame = start; frame < end; frame += 1) {
      for (const channel of channels) {
        const value = channel[frame] ?? 0;
        if (value > maximum) maximum = value;
        if (value < minimum) minimum = value;
      }
    }
    maximums[point] = maximum;
    minimums[point] = minimum;
  }
  return { maximums, minimums };
}

export async function renderProjectOffline(
  plan: ForwardRenderPlan,
  options: Pick<ForwardRenderOptions, "sampleRate"> & {
    onProgress?: (progress: number) => void;
    signal?: AbortSignal;
  },
): Promise<CapturedAudio> {
  if (options.signal?.aborted) {
    throw new DOMException("Audio render cancelled", "AbortError");
  }

  const engine = new AudioEngine();
  try {
    return await engine.renderOffline(plan.project, {
      durationSeconds: plan.durationSeconds,
      endStep: plan.endStep,
      fromStep: plan.startStep,
      onProgress: options.onProgress,
      sampleRate: options.sampleRate,
      signal: options.signal,
    });
  } finally {
    engine.destroy();
  }
}

export async function encodeMp3(
  audio: CapturedAudio,
  options: Pick<ForwardRenderOptions, "channels" | "mp3Bitrate">,
): Promise<ArrayBuffer> {
  const [{ registerMp3Encoder }, mediabunny] = await Promise.all([
    import("@mediabunny/mp3-encoder"),
    import("mediabunny"),
  ]);
  if (!(await mediabunny.canEncodeAudio("mp3"))) registerMp3Encoder();

  const channelCount = options.channels === "mono" ? 1 : 2;
  const sourceChannels = audio.channels.length > 0 ? audio.channels : [new Float32Array(0)];
  const frameCount = sourceChannels[0]?.length ?? 0;
  let buffer =
    channelCount === 2 && audio.audioBuffer?.numberOfChannels === 2 ? audio.audioBuffer : undefined;
  if (!buffer) {
    buffer = new AudioBuffer({
      length: frameCount,
      numberOfChannels: channelCount,
      sampleRate: audio.sampleRate,
    });
    for (let channel = 0; channel < channelCount; channel += 1) {
      const output = buffer.getChannelData(channel);
      for (let frame = 0; frame < frameCount; frame += 1) {
        let value: number;
        if (channelCount === 1) {
          let total = 0;
          for (const source of sourceChannels) total += source[frame] ?? 0;
          value = total / sourceChannels.length;
        } else {
          value = sourceChannels[Math.min(channel, sourceChannels.length - 1)]?.[frame] ?? 0;
        }
        output[frame] = Math.max(-1, Math.min(1, value));
      }
    }
  }

  const target = new mediabunny.BufferTarget();
  const output = new mediabunny.Output({
    format: new mediabunny.Mp3OutputFormat(),
    target,
  });
  const source = new mediabunny.AudioBufferSource({
    bitrate: options.mp3Bitrate * 1_000,
    bitrateMode: "constant",
    codec: "mp3",
  });
  output.addAudioTrack(source);
  await output.start();
  await source.add(buffer);
  source.close();
  await output.finalize();
  if (!target.buffer) throw new Error("The MP3 encoder produced no output.");
  return target.buffer;
}

export function encodeWav(
  audio: CapturedAudio,
  options: Pick<ForwardRenderOptions, "bitDepth" | "channels" | "dither">,
): { clippedSamples: number; peakAmplitude: number; wav: ArrayBuffer } {
  const sourceChannels = audio.channels.length > 0 ? audio.channels : [new Float32Array(0)];
  const frameCount = sourceChannels[0]?.length ?? 0;
  const channelCount = options.channels === "mono" ? 1 : 2;
  const bytesPerSample = options.bitDepth / 8;
  const dataBytes = frameCount * channelCount * bytesPerSample;
  const wav = new ArrayBuffer(WAV_HEADER_BYTES + dataBytes);
  const view = new DataView(wav);
  const writeAscii = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, wav.byteLength - 8, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, options.bitDepth === 32 ? 3 : 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, audio.sampleRate, true);
  view.setUint32(28, audio.sampleRate * channelCount * bytesPerSample, true);
  view.setUint16(32, channelCount * bytesPerSample, true);
  view.setUint16(34, options.bitDepth, true);
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  let clippedSamples = 0;
  let peakAmplitude = 0;
  let offset = WAV_HEADER_BYTES;
  const quantizationStep = options.bitDepth === 16 ? 1 / 32_768 : 1 / 8_388_608;
  const sampleAt = (channel: number, frame: number): number => {
    if (channelCount === 1) {
      let total = 0;
      for (const source of sourceChannels) total += source[frame] ?? 0;
      return total / sourceChannels.length;
    }
    return sourceChannels[Math.min(channel, sourceChannels.length - 1)]?.[frame] ?? 0;
  };
  for (let frame = 0; frame < frameCount; frame += 1) {
    for (let channel = 0; channel < channelCount; channel += 1) {
      const value = sampleAt(channel, frame);
      peakAmplitude = Math.max(peakAmplitude, Math.abs(value));
      if (Math.abs(value) > 1) clippedSamples += 1;
      let clamped = Math.max(-1, Math.min(1, value));
      if (options.dither && options.bitDepth !== 32) {
        clamped += (Math.random() - Math.random()) * quantizationStep;
        clamped = Math.max(-1, Math.min(1, clamped));
      }
      if (options.bitDepth === 32) {
        view.setFloat32(offset, clamped, true);
      } else if (options.bitDepth === 24) {
        const integer = Math.round(clamped < 0 ? clamped * 8_388_608 : clamped * 8_388_607);
        view.setUint8(offset, integer & 0xff);
        view.setUint8(offset + 1, (integer >> 8) & 0xff);
        view.setUint8(offset + 2, (integer >> 16) & 0xff);
      } else {
        view.setInt16(offset, Math.round(clamped < 0 ? clamped * 32_768 : clamped * 32_767), true);
      }
      offset += bytesPerSample;
    }
  }
  return { clippedSamples, peakAmplitude, wav };
}

export function encodePcm16Wav(buffer: AudioBuffer): {
  clippedSamples: number;
  peakAmplitude: number;
  wav: ArrayBuffer;
} {
  const channelCount = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const dataBytes = buffer.length * channelCount * PCM_16_BYTES_PER_SAMPLE;
  const wav = new ArrayBuffer(WAV_HEADER_BYTES + dataBytes);
  const header = new DataView(wav);
  const samples = new Int16Array(wav, WAV_HEADER_BYTES);
  const writeAscii = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      header.setUint8(offset + index, value.charCodeAt(index));
    }
  };

  writeAscii(0, "RIFF");
  header.setUint32(4, wav.byteLength - 8, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, channelCount, true);
  header.setUint32(24, buffer.sampleRate, true);
  header.setUint32(28, buffer.sampleRate * channelCount * PCM_16_BYTES_PER_SAMPLE, true);
  header.setUint16(32, channelCount * PCM_16_BYTES_PER_SAMPLE, true);
  header.setUint16(34, 16, true);
  writeAscii(36, "data");
  header.setUint32(40, dataBytes, true);

  const channels = Array.from({ length: channelCount }, (_, channel) =>
    buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1)),
  );
  let clippedSamples = 0;
  let peakAmplitude = 0;
  let outputIndex = 0;
  for (let frame = 0; frame < buffer.length; frame += 1) {
    for (const channel of channels) {
      const value = channel[frame] ?? 0;
      const absolute = Math.abs(value);
      if (absolute > peakAmplitude) peakAmplitude = absolute;
      if (absolute > 1) clippedSamples += 1;
      const clamped = Math.max(-1, Math.min(1, value));
      samples[outputIndex] =
        clamped < 0 ? Math.round(clamped * 32_768) : Math.round(clamped * 32_767);
      outputIndex += 1;
    }
  }
  return { clippedSamples, peakAmplitude, wav };
}

export async function renderProjectToWav(
  project: DawProject,
  options: AudioExportOptions = {},
): Promise<WavExportResult> {
  const issues = offlineExportIssues(project);
  if (issues.length > 0) {
    throw new Error(`Offline export is not yet available for ${issues.join("; ")}.`);
  }

  const sampleRate = options.sampleRate ?? 48_000;
  const tailSeconds = options.tailSeconds ?? 3;
  const durationSeconds =
    stepRangeDurationSeconds(project, 0, projectEndStep(project)) + tailSeconds;
  const frameCount = Math.ceil(durationSeconds * sampleRate);
  const context = new OfflineAudioContext(2, frameCount, sampleRate);
  const engine = new AudioEngine();
  const totalStartedAt = performance.now();
  const scheduleStartedAt = performance.now();
  const scheduledDuration = engine.scheduleOfflineProject(project, context);
  const scheduleMs = performance.now() - scheduleStartedAt;
  const renderStartedAt = performance.now();
  const rendered = await context.startRendering();
  const renderMs = performance.now() - renderStartedAt;
  const encodingStartedAt = performance.now();
  const encoded = encodePcm16Wav(rendered);
  const encodingMs = performance.now() - encodingStartedAt;
  const totalMs = performance.now() - totalStartedAt;

  return {
    wav: encoded.wav,
    metrics: {
      audioDurationSeconds: rendered.duration,
      clippedSamples: encoded.clippedSamples,
      encodingMs,
      outputBytes: encoded.wav.byteLength,
      peakAmplitude: encoded.peakAmplitude,
      programDurationSeconds: scheduledDuration,
      realTimeFactor: totalMs / 1_000 / rendered.duration,
      renderMs,
      sampleRate,
      scheduleMs,
      scheduledSteps: projectEndStep(project),
      totalMs,
    },
  };
}
