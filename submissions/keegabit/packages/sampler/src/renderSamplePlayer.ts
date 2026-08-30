export const RENDER_SAMPLE_PROCESSOR_NAME = "gridline-render-sample-player";

export const RENDER_SAMPLE_KIND = {
  drum: 2,
  sampler: 1,
} as const;

type RenderSampleKind = (typeof RENDER_SAMPLE_KIND)[keyof typeof RENDER_SAMPLE_KIND];

export interface SampleResourceMessage {
  channels: Float32Array<ArrayBuffer>[];
  sampleRate: number;
}

export interface DrumResourceMessage extends SampleResourceMessage {
  volume: number;
}

export interface ConfigureSamplerMessage {
  configId: number;
  mode: number;
  multiplier: number;
  pitch: number;
  resource: SampleResourceMessage;
  time: number;
  type: "configure-sampler";
}

export interface ConfigureDrumsMessage {
  configId: number;
  resources: Array<DrumResourceMessage | null>;
  volumes: Float32Array<ArrayBuffer>;
  type: "configure-drums";
}

export interface RenderSampleControlMessage {
  requestId?: number;
  type: "clear" | "destroy";
}

export interface RenderSampleTarget {
  _clearGridlineSample(): void;
  _scheduleGridlineSample(
    frame: number,
    endFrame: number,
    kind: number,
    data1: number,
    data2: number,
    noteId: number,
  ): boolean;
}

/** AudioWorklet module body. It intentionally owns fixed event and voice storage. */
export function getRenderSamplePlayerProcessor(processorName: string): void {
  const scope = globalThis as unknown as {
    AudioWorkletProcessor: new () => { port: MessagePort };
    currentFrame: number;
    registerProcessor: (
      name: string,
      processor: new (options: AudioWorkletNodeOptions) => unknown,
    ) => void;
    sampleRate: number;
    __gridlineRenderSampleTargets?: Map<string, RenderSampleTarget>;
  };
  const MAX_EVENTS = 4_096;
  const MAX_VOICES = 128;
  const KIND_SAMPLER = 1;
  const KIND_DRUM = 2;
  const MODE_RESAMPLE = 0;
  const SINE_TABLE_SIZE = 2_048;
  const SINE_TABLE_MASK = SINE_TABLE_SIZE - 1;
  const sineTable = new Float32Array(SINE_TABLE_SIZE);
  for (let index = 0; index < SINE_TABLE_SIZE; index += 1) {
    sineTable[index] = Math.sin((index / SINE_TABLE_SIZE) * Math.PI * 2);
  }

  interface Resource {
    channels: Float32Array[];
    sampleRate: number;
    volume: number;
  }

  class GridlineRenderSamplePlayer
    extends scope.AudioWorkletProcessor
    implements RenderSampleTarget
  {
    private readonly instanceId: string;
    private readonly playerKind: RenderSampleKind;
    private destroyed = false;
    private readonly eventFrames = new Float64Array(MAX_EVENTS);
    private readonly eventEndFrames = new Float64Array(MAX_EVENTS);
    private readonly eventKinds = new Uint8Array(MAX_EVENTS);
    private readonly eventData1 = new Uint8Array(MAX_EVENTS);
    private readonly eventData2 = new Uint8Array(MAX_EVENTS);
    private readonly eventNoteIds = new Uint32Array(MAX_EVENTS);
    private eventHead = 0;
    private eventCount = 0;
    private scheduledClearFrame = Number.POSITIVE_INFINITY;
    private samplerResource: Resource | null = null;
    private drumResources: Array<Resource | null> = [];
    private drumVolumes = new Float32Array(8);
    private samplerMode = MODE_RESAMPLE;
    private samplerMultiplier = 1;
    private samplerPitch = 0;
    private samplerTime = 1;
    private readonly voiceActive = new Uint8Array(MAX_VOICES);
    private readonly voiceKinds = new Uint8Array(MAX_VOICES);
    private readonly voiceData1 = new Uint8Array(MAX_VOICES);
    private readonly voiceData2 = new Uint8Array(MAX_VOICES);
    private readonly voiceStartFrames = new Float64Array(MAX_VOICES);
    private readonly voiceEndFrames = new Float64Array(MAX_VOICES);
    private readonly voiceNoteIds = new Uint32Array(MAX_VOICES);
    private readonly voiceDrumInitialized = new Uint8Array(MAX_VOICES);
    private readonly voiceDrumElapsed = new Float64Array(MAX_VOICES);
    private readonly voiceDrumEnvelope = new Float64Array(MAX_VOICES);
    private readonly voiceDrumFrequency = new Float64Array(MAX_VOICES);
    private readonly voiceDrumPhase = new Float64Array(MAX_VOICES);

    constructor(options: AudioWorkletNodeOptions) {
      super();
      const processorOptions = options.processorOptions as {
        instanceId?: string;
        kind?: RenderSampleKind;
      };
      this.instanceId = processorOptions.instanceId ?? "";
      this.playerKind = processorOptions.kind === KIND_DRUM ? KIND_DRUM : KIND_SAMPLER;
      const targets = scope.__gridlineRenderSampleTargets ?? new Map<string, RenderSampleTarget>();
      scope.__gridlineRenderSampleTargets = targets;
      targets.set(this.instanceId, this);
      this.port.onmessage = (event: MessageEvent) => {
        const message = event.data as
          | ConfigureSamplerMessage
          | ConfigureDrumsMessage
          | RenderSampleControlMessage;
        if (message.type === "configure-sampler") {
          this.samplerResource = {
            channels: message.resource.channels,
            sampleRate: message.resource.sampleRate,
            volume: 1,
          };
          this.samplerMode = message.mode;
          this.samplerMultiplier = message.multiplier;
          this.samplerPitch = message.pitch;
          this.samplerTime = message.time;
          this._clearGridlineSample();
          this.port.postMessage({ configId: message.configId, type: "configured" });
        } else if (message.type === "configure-drums") {
          this.drumResources = message.resources.map((resource, lane) =>
            resource
              ? {
                  channels: resource.channels,
                  sampleRate: resource.sampleRate,
                  volume: message.volumes[lane] ?? resource.volume,
                }
              : null,
          );
          this.drumVolumes = message.volumes;
          this._clearGridlineSample();
          this.port.postMessage({ configId: message.configId, type: "configured" });
        } else if (message.type === "clear") {
          this._clearGridlineSample();
          this.port.postMessage({ requestId: message.requestId, type: "cleared" });
        } else if (message.type === "destroy") {
          this._clearGridlineSample();
          this.destroyed = true;
          scope.__gridlineRenderSampleTargets?.delete(this.instanceId);
        }
      };
    }

    _scheduleGridlineSample(
      frame: number,
      endFrame: number,
      kind: number,
      data1: number,
      data2: number,
      noteId: number,
    ): boolean {
      if (
        this.destroyed ||
        (kind !== 0 && kind !== this.playerKind) ||
        this.eventCount >= MAX_EVENTS
      ) {
        return false;
      }
      const tail = (this.eventHead + this.eventCount) % MAX_EVENTS;
      this.eventFrames[tail] = frame;
      this.eventEndFrames[tail] = endFrame;
      this.eventKinds[tail] = kind;
      this.eventData1[tail] = data1;
      this.eventData2[tail] = data2;
      this.eventNoteIds[tail] = noteId;
      this.eventCount += 1;
      return true;
    }

    _clearGridlineSample(): void {
      this.eventHead = 0;
      this.eventCount = 0;
      this.scheduledClearFrame = Number.POSITIVE_INFINITY;
      this.voiceActive.fill(0);
    }

    private activateEvents(blockEndFrame: number): void {
      while (this.eventCount > 0 && this.eventFrames[this.eventHead] < blockEndFrame) {
        if (this.eventKinds[this.eventHead] === 0) {
          this.scheduledClearFrame = Math.min(
            this.scheduledClearFrame,
            this.eventFrames[this.eventHead],
          );
          this.eventHead = (this.eventHead + 1) % MAX_EVENTS;
          this.eventCount -= 1;
          continue;
        }
        let voice = -1;
        let oldestFrame = Number.POSITIVE_INFINITY;
        let oldestVoice = 0;
        for (let index = 0; index < MAX_VOICES; index += 1) {
          if (this.voiceActive[index] === 0) {
            voice = index;
            break;
          }
          if (this.voiceStartFrames[index] < oldestFrame) {
            oldestFrame = this.voiceStartFrames[index];
            oldestVoice = index;
          }
        }
        if (voice < 0) voice = oldestVoice;
        this.voiceActive[voice] = 1;
        this.voiceKinds[voice] = this.eventKinds[this.eventHead];
        this.voiceData1[voice] = this.eventData1[this.eventHead];
        this.voiceData2[voice] = this.eventData2[this.eventHead];
        this.voiceStartFrames[voice] = this.eventFrames[this.eventHead];
        this.voiceEndFrames[voice] = this.eventEndFrames[this.eventHead];
        this.voiceNoteIds[voice] = this.eventNoteIds[this.eventHead];
        this.voiceDrumInitialized[voice] = 0;
        this.eventHead = (this.eventHead + 1) % MAX_EVENTS;
        this.eventCount -= 1;
      }
    }

    private renderSamplerVoice(
      voice: number,
      left: Float32Array,
      right: Float32Array,
      blockStartFrame: number,
    ): void {
      const resource = this.samplerResource;
      if (!resource || resource.channels.length === 0) {
        this.voiceActive[voice] = 0;
        return;
      }
      const startFrame = this.voiceStartFrames[voice];
      const requestedEndFrame = this.voiceEndFrames[voice];
      const pitchRate =
        2 ** ((this.voiceData1[voice] - 60 + this.samplerPitch) / 12) * this.samplerMultiplier;
      const sourceRateRatio = resource.sampleRate / scope.sampleRate;
      const velocity = Math.max(0.001, this.voiceData2[voice] / 127);
      const sourceLength = resource.channels[0]?.length ?? 0;
      let naturalFrames: number;
      if (this.samplerMode === MODE_RESAMPLE) {
        const rate = pitchRate / Math.max(0.001, this.samplerTime);
        naturalFrames = sourceLength / Math.max(0.000001, rate * sourceRateRatio);
      } else {
        naturalFrames =
          (sourceLength / Math.max(1, resource.sampleRate)) *
          scope.sampleRate *
          (this.samplerTime / Math.max(0.000001, pitchRate));
      }
      let endFrame = Math.min(requestedEndFrame, startFrame + naturalFrames);
      if (startFrame < this.scheduledClearFrame) {
        endFrame = Math.min(endFrame, this.scheduledClearFrame);
      }
      const first = Math.max(0, Math.ceil(startFrame - blockStartFrame));
      const last = Math.min(left.length, Math.ceil(endFrame - blockStartFrame));
      const sourceLeft = resource.channels[0];
      const sourceRight = resource.channels[1] ?? sourceLeft;
      if (this.samplerMode === MODE_RESAMPLE) {
        const sourceStep = (pitchRate / Math.max(0.001, this.samplerTime)) * sourceRateRatio;
        let sourcePosition = (blockStartFrame + first - startFrame) * sourceStep;
        const monoSource = sourceRight === sourceLeft;
        for (let index = first; index < last; index += 1) {
          const sourceIndex = Math.floor(sourcePosition);
          const nextIndex = sourceIndex + 1 < sourceLength ? sourceIndex + 1 : sourceIndex;
          const fraction = sourcePosition - sourceIndex;
          const leftSource = sourceLeft[sourceIndex];
          const leftSample =
            (leftSource + (sourceLeft[nextIndex] - leftSource) * fraction) * velocity;
          left[index] += leftSample;
          if (right !== left) {
            if (monoSource) {
              right[index] += leftSample;
            } else {
              const rightSource = sourceRight[sourceIndex];
              right[index] +=
                (rightSource + (sourceRight[nextIndex] - rightSource) * fraction) * velocity;
            }
          }
          sourcePosition += sourceStep;
        }
      } else {
        const grainHopSeconds =
          this.samplerMode === 2
            ? 0.07
            : this.samplerMode === 3 || this.samplerMode === 4
              ? 0.022
              : 0.04;
        const outputHopSeconds =
          (grainHopSeconds * this.samplerTime) / Math.max(0.000001, pitchRate);
        const grainDurationSeconds =
          (grainHopSeconds * this.samplerTime * 2) / Math.max(0.000001, pitchRate);
        const peak = Math.max(0.0001, velocity * 0.52);
        const inverseSampleRate = 1 / scope.sampleRate;
        const inverseOutputHop = 1 / outputHopSeconds;
        const sourceGrainHop = grainHopSeconds * resource.sampleRate;
        const sourceFramesPerSecond = pitchRate * resource.sampleRate;
        const attackSeconds = Math.min(0.008, grainDurationSeconds / 2);
        const attackSlope = (peak - 0.0001) / Math.max(0.000001, attackSeconds);
        const releaseSlope =
          (0.0001 - peak) / Math.max(0.000001, grainDurationSeconds - attackSeconds);
        const renderRight = right !== left;
        const monoSource = sourceRight === sourceLeft;
        for (let index = first; index < last; index += 1) {
          const elapsedSeconds = (blockStartFrame + index - startFrame) * inverseSampleRate;
          const newestGrain = Math.floor(elapsedSeconds * inverseOutputHop);
          let sampleLeft = 0;
          let sampleRight = 0;
          for (let offset = 0; offset < 2; offset += 1) {
            const grain = newestGrain - offset;
            if (grain < 0) continue;
            const localSeconds = elapsedSeconds - grain * outputHopSeconds;
            if (localSeconds < 0 || localSeconds >= grainDurationSeconds) continue;
            const sourcePosition = grain * sourceGrainHop + localSeconds * sourceFramesPerSecond;
            if (sourcePosition >= sourceLength) continue;
            const envelope =
              localSeconds < attackSeconds
                ? 0.0001 + attackSlope * localSeconds
                : peak + releaseSlope * (localSeconds - attackSeconds);
            const sourceIndex = Math.floor(sourcePosition);
            const nextIndex = sourceIndex + 1 < sourceLength ? sourceIndex + 1 : sourceIndex;
            const fraction = sourcePosition - sourceIndex;
            const leftSource = sourceLeft[sourceIndex];
            const leftInterpolated = leftSource + (sourceLeft[nextIndex] - leftSource) * fraction;
            sampleLeft += leftInterpolated * envelope;
            if (renderRight) {
              if (monoSource) {
                sampleRight += leftInterpolated * envelope;
              } else {
                const rightSource = sourceRight[sourceIndex];
                sampleRight +=
                  (rightSource + (sourceRight[nextIndex] - rightSource) * fraction) * envelope;
              }
            }
          }
          left[index] += sampleLeft;
          if (renderRight) right[index] += sampleRight;
        }
      }
      if (blockStartFrame + left.length >= endFrame) this.voiceActive[voice] = 0;
    }

    private renderDrumVoice(
      voice: number,
      left: Float32Array,
      right: Float32Array,
      blockStartFrame: number,
    ): void {
      const lane = this.voiceData1[voice];
      const resource = this.drumResources[lane] ?? null;
      const startFrame = this.voiceStartFrames[voice];
      const first = Math.max(0, Math.ceil(startFrame - blockStartFrame));
      if (resource?.channels[0]) {
        const sourceLeft = resource.channels[0];
        const sourceRight = resource.channels[1] ?? sourceLeft;
        const sourceStep = resource.sampleRate / scope.sampleRate;
        let endFrame = startFrame + sourceLeft.length / sourceStep;
        if (startFrame < this.scheduledClearFrame) {
          endFrame = Math.min(endFrame, this.scheduledClearFrame);
        }
        const last = Math.min(left.length, Math.ceil(endFrame - blockStartFrame));
        const gain = resource.volume;
        let sourcePosition = (blockStartFrame + first - startFrame) * sourceStep;
        const sourceLength = sourceLeft.length;
        const monoSource = sourceRight === sourceLeft;
        for (let index = first; index < last; index += 1) {
          const sourceIndex = Math.floor(sourcePosition);
          const nextIndex = sourceIndex + 1 < sourceLength ? sourceIndex + 1 : sourceIndex;
          const fraction = sourcePosition - sourceIndex;
          const leftSource = sourceLeft[sourceIndex];
          const leftSample = (leftSource + (sourceLeft[nextIndex] - leftSource) * fraction) * gain;
          left[index] += leftSample;
          if (right !== left) {
            if (monoSource) {
              right[index] += leftSample;
            } else {
              const rightSource = sourceRight[sourceIndex];
              right[index] +=
                (rightSource + (sourceRight[nextIndex] - rightSource) * fraction) * gain;
            }
          }
          sourcePosition += sourceStep;
        }
        if (blockStartFrame + left.length >= endFrame) this.voiceActive[voice] = 0;
        return;
      }
      const isKick = lane === 0;
      const isHat = lane === 3 || lane === 4 || lane === 7;
      const duration = isKick ? 0.18 : isHat ? 0.035 : 0.1;
      let endFrame = startFrame + (duration + 0.02) * scope.sampleRate;
      if (startFrame < this.scheduledClearFrame) {
        endFrame = Math.min(endFrame, this.scheduledClearFrame);
      }
      const last = Math.min(left.length, Math.ceil(endFrame - blockStartFrame));
      const volume = this.drumVolumes[lane] ?? 1;
      const initialGain = Math.max(0.001, volume * (isHat ? 0.08 : 0.32));
      const inverseSampleRate = 1 / scope.sampleRate;
      const envelopeExponent = Math.log(0.0001 / initialGain) / duration;
      const envelopeMultiplier = Math.exp(envelopeExponent * inverseSampleRate);
      const kickExponent = Math.log(48 / 140) / 0.11;
      const kickFrequencyMultiplier = Math.exp(kickExponent * inverseSampleRate);
      let elapsed: number;
      let envelope: number;
      let frequency: number;
      let phase: number;
      if (this.voiceDrumInitialized[voice] === 1) {
        elapsed = this.voiceDrumElapsed[voice];
        envelope = this.voiceDrumEnvelope[voice];
        frequency = this.voiceDrumFrequency[voice];
        phase = this.voiceDrumPhase[voice];
      } else {
        elapsed = (blockStartFrame + first - startFrame) * inverseSampleRate;
        envelope = elapsed < duration ? initialGain * Math.exp(envelopeExponent * elapsed) : 0.0001;
        frequency = isKick
          ? elapsed < 0.11
            ? 140 * Math.exp(kickExponent * elapsed)
            : 48
          : isHat
            ? 5_200
            : 220 + lane * 55;
        if (isKick && elapsed < 0.11) {
          phase = (140 * (Math.exp(kickExponent * elapsed) - 1)) / kickExponent;
        } else if (isKick) {
          phase =
            (140 * (Math.exp(kickExponent * 0.11) - 1)) / kickExponent + 48 * (elapsed - 0.11);
        } else {
          phase = frequency * elapsed;
        }
        phase -= Math.floor(phase);
        this.voiceDrumInitialized[voice] = 1;
      }
      for (let index = first; index < last; index += 1) {
        const waveform = isHat
          ? phase < 0.5
            ? 1
            : -1
          : lane === 1 || lane === 2
            ? phase < 0.25
              ? phase * 4
              : phase < 0.75
                ? 2 - phase * 4
                : phase * 4 - 4
            : sineTable[(phase * SINE_TABLE_SIZE) & SINE_TABLE_MASK];
        const sample = waveform * envelope;
        left[index] += sample;
        if (right !== left) right[index] += sample;
        phase += frequency * inverseSampleRate;
        phase -= Math.floor(phase);
        elapsed += inverseSampleRate;
        if (isKick && elapsed < 0.11) frequency *= kickFrequencyMultiplier;
        else if (isKick) frequency = 48;
        if (elapsed < duration) envelope *= envelopeMultiplier;
        else envelope = 0.0001;
      }
      this.voiceDrumElapsed[voice] = elapsed;
      this.voiceDrumEnvelope[voice] = envelope;
      this.voiceDrumFrequency[voice] = frequency;
      this.voiceDrumPhase[voice] = phase;
      if (blockStartFrame + left.length >= endFrame) this.voiceActive[voice] = 0;
    }

    process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
      const output = outputs[0];
      const left = output?.[0];
      const right = output?.[1] ?? left;
      if (!left || !right) return !this.destroyed;
      left.fill(0);
      if (right !== left) right.fill(0);
      if (this.destroyed) return false;
      const blockStartFrame = scope.currentFrame;
      this.activateEvents(blockStartFrame + left.length);
      for (let voice = 0; voice < MAX_VOICES; voice += 1) {
        if (this.voiceActive[voice] === 0) continue;
        if (this.voiceKinds[voice] === KIND_SAMPLER) {
          this.renderSamplerVoice(voice, left, right, blockStartFrame);
        } else if (this.voiceKinds[voice] === KIND_DRUM) {
          this.renderDrumVoice(voice, left, right, blockStartFrame);
        }
      }
      if (this.scheduledClearFrame < blockStartFrame + left.length) {
        for (let voice = 0; voice < MAX_VOICES; voice += 1) {
          if (
            this.voiceActive[voice] === 1 &&
            this.voiceStartFrames[voice] < this.scheduledClearFrame
          ) {
            this.voiceActive[voice] = 0;
          }
        }
        this.scheduledClearFrame = Number.POSITIVE_INFINITY;
      }
      return true;
    }
  }

  scope.registerProcessor(processorName, GridlineRenderSamplePlayer);
}
