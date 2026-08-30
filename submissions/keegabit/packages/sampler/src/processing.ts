import { DEFAULT_SAMPLER_SETTINGS, type SamplerSettings } from "./types";

export interface SamplerChannelData {
  channels: readonly Float32Array[];
  sampleRate: number;
}

export interface ProcessedSamplerChannelData {
  channels: Float32Array[];
  sampleRate: number;
}

export function trimThresholdAmplitude(value: number): number {
  if (value <= 0) return 0;
  const decibels = -96 + Math.min(1, value) * 90;
  return 10 ** (decibels / 20);
}

export function samplerProcessingSignature(settings: SamplerSettings): string {
  return [
    settings.removeDcOffset,
    settings.reversePolarity,
    settings.normalize,
    settings.fadeStereo,
    settings.reverse,
    settings.swapStereo,
    settings.sampleStart,
    settings.sampleLength,
    settings.fadeIn,
    settings.fadeOut,
    settings.crossfade,
    settings.trimThreshold,
  ].join(":");
}

export function hasSamplerProcessing(settings: SamplerSettings): boolean {
  return (
    samplerProcessingSignature(settings) !== samplerProcessingSignature(DEFAULT_SAMPLER_SETTINGS)
  );
}

export function processSamplerChannels(
  source: SamplerChannelData,
  settings: SamplerSettings,
): ProcessedSamplerChannelData {
  const sourceLength = source.channels[0]?.length ?? 0;
  if (sourceLength === 0 || source.channels.length === 0) {
    return { channels: [], sampleRate: source.sampleRate };
  }

  const start = Math.min(
    sourceLength - 1,
    Math.floor(clamp01(settings.sampleStart) * sourceLength),
  );
  const availableLength = sourceLength - start;
  let end = Math.min(
    sourceLength,
    start + Math.max(1, Math.round(availableLength * clamp(settings.sampleLength, 0.01, 1))),
  );
  const dcOffsets = source.channels.map((channel) =>
    settings.removeDcOffset ? channelMean(channel, start, end) : 0,
  );

  const threshold = trimThresholdAmplitude(settings.trimThreshold);
  if (threshold > 0) {
    while (end > start + 1) {
      const frame = end - 1;
      const audible = source.channels.some(
        (channel, channelIndex) => Math.abs(channel[frame] - dcOffsets[channelIndex]) >= threshold,
      );
      if (audible) break;
      end -= 1;
    }
  }

  let normalizeGain = 1;
  if (settings.normalize) {
    let peak = 0;
    for (const [channelIndex, channel] of source.channels.entries()) {
      for (let frame = start; frame < end; frame += 1) {
        peak = Math.max(peak, Math.abs(channel[frame] - dcOffsets[channelIndex]));
      }
    }
    if (peak > 0) normalizeGain = 1 / peak;
  }
  const outputLength = Math.max(1, end - start);
  const output = source.channels.map(() => new Float32Array(outputLength));
  const polarity = settings.reversePolarity ? -1 : 1;
  const fadeInFrames = Math.round(outputLength * clamp(settings.fadeIn, 0, 0.5));
  const fadeOutFrames = Math.round(outputLength * clamp(settings.fadeOut, 0, 0.5));

  for (let outputChannel = 0; outputChannel < output.length; outputChannel += 1) {
    const sourceChannel =
      settings.swapStereo && source.channels.length >= 2 && outputChannel < 2
        ? 1 - outputChannel
        : outputChannel;
    const sourceSamples = source.channels[sourceChannel];
    const applyStereoFade = settings.fadeStereo && output.length >= 2 && outputChannel < 2;
    const fadeAngle = outputLength > 1 ? Math.PI / 2 / (outputLength - 1) : 0;
    const fadeSinDelta = Math.sin(fadeAngle);
    const fadeCosDelta = Math.cos(fadeAngle);
    let fadeSin = 0;
    let fadeCos = 1;
    for (let frame = 0; frame < outputLength; frame += 1) {
      const sourceFrame = settings.reverse ? end - 1 - frame : start + frame;
      let value =
        (sourceSamples[sourceFrame] - dcOffsets[sourceChannel]) * normalizeGain * polarity;
      if (applyStereoFade) value *= outputChannel === 0 ? fadeCos : fadeSin;
      if (fadeInFrames > 0 && frame < fadeInFrames) value *= frame / fadeInFrames;
      if (fadeOutFrames > 0 && frame >= outputLength - fadeOutFrames) {
        value *= (outputLength - 1 - frame) / fadeOutFrames;
      }
      output[outputChannel][frame] = value === 0 ? 0 : value;
      if (applyStereoFade) {
        const nextSin = fadeSin * fadeCosDelta + fadeCos * fadeSinDelta;
        fadeCos = fadeCos * fadeCosDelta - fadeSin * fadeSinDelta;
        fadeSin = nextSin;
        // Bound accumulated oscillator drift on long samples without returning to per-frame trig.
        if ((frame & 4_095) === 4_095) {
          const nextAngle = (frame + 1) * fadeAngle;
          fadeSin = Math.sin(nextAngle);
          fadeCos = Math.cos(nextAngle);
        }
      }
    }
  }

  const crossfadeFrames = Math.min(
    Math.floor(outputLength / 2),
    Math.round(outputLength * clamp(settings.crossfade, 0, 0.5)),
  );
  if (crossfadeFrames > 0) {
    for (const channel of output) {
      for (let frame = 0; frame < crossfadeFrames; frame += 1) {
        const endFrame = outputLength - crossfadeFrames + frame;
        const mix = (frame + 1) / (crossfadeFrames + 1);
        channel[endFrame] = channel[endFrame] * (1 - mix) + channel[frame] * mix;
      }
    }
  }

  return { channels: output, sampleRate: source.sampleRate };
}

function channelMean(channel: Float32Array, start: number, end: number): number {
  let total = 0;
  for (let frame = start; frame < end; frame += 1) total += channel[frame];
  return total / Math.max(1, end - start);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}
