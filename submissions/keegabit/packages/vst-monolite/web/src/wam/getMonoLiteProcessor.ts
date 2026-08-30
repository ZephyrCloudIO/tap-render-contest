interface ProcessorShape {
  _parameterInterpolators: Record<string, { values: Float32Array; done?: boolean }>;
  port: MessagePort;
}
interface ParameterDefinition {
  id: string;
  label: string;
  defaultValue: number;
  minValue: number;
  maxValue: number;
  discreteStep: number;
  units: string;
}
export default function getMonoLiteProcessor(
  moduleId: string,
  definitions: readonly ParameterDefinition[],
): void {
  const scope = globalThis as unknown as {
    currentFrame: number;
    sampleRate: number;
    registerProcessor: (
      name: string,
      processor: new (options: AudioWorkletNodeOptions) => unknown,
    ) => void;
    webAudioModules: {
      getModuleScope: (id: string) => {
        WamProcessor: new (options: AudioWorkletNodeOptions) => ProcessorShape;
        WamParameterInfo: new (id: string, config: Record<string, unknown>) => unknown;
      };
    };
  };
  const moduleScope = scope.webAudioModules.getModuleScope(moduleId);
  const Base = moduleScope.WamProcessor;
  const Info = moduleScope.WamParameterInfo;
  const MIDI_QUEUE_CAPACITY = 4096;
  class MonoLiteProcessor extends Base {
    private active = false;
    private note = 0;
    private pitch = 0;
    private targetPitch = 0;
    private pitchStep = 0;
    private portamentoFromPitch: number | null = null;
    private portamentoSeconds = 0;
    private velocity = 0;
    private phase = 0;
    private phaseIncrement = 0;
    private subPhase = 0;
    private level = 0;
    private stage: 0 | 1 | 2 | 3 | 4 = 0;
    private releaseStep = 0;
    private ic1 = 0;
    private ic2 = 0;
    private readonly midiFrames = new Float64Array(MIDI_QUEUE_CAPACITY);
    private readonly midiSequences = new Float64Array(MIDI_QUEUE_CAPACITY);
    private readonly midiStatuses = new Uint8Array(MIDI_QUEUE_CAPACITY);
    private readonly midiData1 = new Uint8Array(MIDI_QUEUE_CAPACITY);
    private readonly midiData2 = new Uint8Array(MIDI_QUEUE_CAPACITY);
    private midiNextSequence = 0;
    private midiSize = 0;
    constructor(options: AudioWorkletNodeOptions) {
      super(options);
      this.port?.addEventListener("message", (event: MessageEvent) => {
        const message = event.data as { type?: string; fromPitch?: number; seconds?: number };
        if (message.type !== "generator-portamento") return;
        this.portamentoFromPitch = Number.isFinite(message.fromPitch)
          ? Math.max(0, Math.min(127, Number(message.fromPitch)))
          : null;
        this.portamentoSeconds = Math.max(0, Math.min(2, Number(message.seconds) || 0));
      });
    }
    _generateWamParameterInfo(): Record<string, unknown> {
      return Object.fromEntries(definitions.map(({ id, ...config }) => [id, new Info(id, config)]));
    }
    _onMidi(data: { bytes: [number, number, number] }): void {
      const [status, note, velocity] = data.bytes;
      this.applyMidi(status, note, velocity, 0);
    }
    _scheduleGridlineMidi(frame: number, status: number, data1: number, data2: number): boolean {
      if (this.midiSize >= MIDI_QUEUE_CAPACITY) return false;
      const sequence = this.midiNextSequence;
      this.midiNextSequence += 1;
      let index = this.midiSize;
      this.midiSize += 1;
      while (index > 0) {
        const parent = (index - 1) >>> 1;
        if (!this.midiPrecedes(frame, sequence, parent)) break;
        this.copyMidi(parent, index);
        index = parent;
      }
      this.midiFrames[index] = frame;
      this.midiSequences[index] = sequence;
      this.midiStatuses[index] = status;
      this.midiData1[index] = data1;
      this.midiData2[index] = data2;
      return true;
    }
    _clearGridlineMidi(): void {
      this.midiNextSequence = 0;
      this.midiSize = 0;
      this.active = false;
      this.note = 0;
      this.velocity = 0;
      this.phase = 0;
      this.phaseIncrement = 0;
      this.subPhase = 0;
      this.level = 0;
      this.stage = 0;
      this.releaseStep = 0;
      this.ic1 = 0;
      this.ic2 = 0;
    }
    _releaseGridlineMidi(frame: number): boolean {
      this.midiNextSequence = 0;
      this.midiSize = 0;
      return this._scheduleGridlineMidi(frame, 0xb0, 123, 0);
    }
    private drainGridlineMidi(frame: number, sample: number): void {
      while (this.midiSize > 0 && this.midiFrames[0] <= frame) {
        this.applyMidi(this.midiStatuses[0], this.midiData1[0], this.midiData2[0], sample);
        this.removeFirstMidi();
      }
    }
    private copyMidi(from: number, to: number): void {
      this.midiFrames[to] = this.midiFrames[from];
      this.midiSequences[to] = this.midiSequences[from];
      this.midiStatuses[to] = this.midiStatuses[from];
      this.midiData1[to] = this.midiData1[from];
      this.midiData2[to] = this.midiData2[from];
    }
    private midiPrecedes(frame: number, sequence: number, index: number): boolean {
      return (
        frame < this.midiFrames[index] ||
        (frame === this.midiFrames[index] && sequence < this.midiSequences[index])
      );
    }
    private removeFirstMidi(): void {
      const last = this.midiSize - 1;
      const frame = this.midiFrames[last];
      const sequence = this.midiSequences[last];
      const status = this.midiStatuses[last];
      const data1 = this.midiData1[last];
      const data2 = this.midiData2[last];
      this.midiSize = last;
      if (last === 0) {
        this.midiNextSequence = 0;
        return;
      }
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        if (left >= this.midiSize) break;
        const right = left + 1;
        let child = left;
        if (
          right < this.midiSize &&
          this.midiPrecedes(this.midiFrames[right], this.midiSequences[right], left)
        ) {
          child = right;
        }
        if (!this.midiPrecedes(this.midiFrames[child], this.midiSequences[child], last)) break;
        this.copyMidi(child, index);
        index = child;
      }
      this.midiFrames[index] = frame;
      this.midiSequences[index] = sequence;
      this.midiStatuses[index] = status;
      this.midiData1[index] = data1;
      this.midiData2[index] = data2;
    }
    private applyMidi(status: number, note: number, velocity: number, sample: number): void {
      const command = status & 0xf0;
      if (command === 0xb0 && note >= 120) {
        const releaseValues = this._parameterInterpolators.release.values;
        const release = releaseValues[sample] ?? releaseValues[0] ?? 0.22;
        this.stage = 4;
        this.releaseStep = this.level / Math.max(1, release * scope.sampleRate);
        return;
      }
      if (command === 0x90 && velocity > 0) {
        this.active = true;
        this.note = note;
        this.targetPitch = note;
        this.pitch = this.portamentoFromPitch ?? note;
        this.pitchStep =
          this.portamentoSeconds > 0
            ? (this.targetPitch - this.pitch) / (this.portamentoSeconds * scope.sampleRate)
            : 0;
        this.portamentoFromPitch = null;
        this.velocity = velocity / 127;
        this.phase = 0;
        this.phaseIncrement = (440 * 2 ** ((note - 69) / 12)) / scope.sampleRate;
        this.subPhase = 0;
        this.level = 0;
        this.stage = 1;
        this.releaseStep = 0;
        this.ic1 = 0;
        this.ic2 = 0;
        return;
      }
      if ((command === 0x80 || (command === 0x90 && velocity === 0)) && note === this.note) {
        const releaseValues = this._parameterInterpolators.release.values;
        const release = releaseValues[sample] ?? releaseValues[0] ?? 0.22;
        this.stage = 4;
        this.releaseStep = this.level / Math.max(1, release * scope.sampleRate);
      }
    }
    private oscillator(shape: number, phase: number): number {
      if (shape < 0.5) return Math.sin(phase * Math.PI * 2);
      if (shape < 1.5) return phase * 2 - 1;
      if (shape < 2.5) return phase < 0.5 ? 1 : -1;
      return 1 - 4 * Math.abs(phase - 0.5);
    }
    private advancePitch(): void {
      if (this.pitchStep !== 0) {
        const nextPitch = this.pitch + this.pitchStep;
        if (
          (this.pitchStep > 0 && nextPitch >= this.targetPitch) ||
          (this.pitchStep < 0 && nextPitch <= this.targetPitch)
        ) {
          this.pitch = this.targetPitch;
          this.pitchStep = 0;
        } else this.pitch = nextPitch;
        this.phaseIncrement = (440 * 2 ** ((this.pitch - 69) / 12)) / scope.sampleRate;
      }
    }
    private processConstant(start: number, end: number, output: Float32Array[]): void {
      const parameters = this._parameterInterpolators;
      const attackIncrement = 1 / Math.max(1, parameters.attack.values[0] * scope.sampleRate);
      const sustain = parameters.sustain.values[0];
      const decayStep = (1 - sustain) / Math.max(1, parameters.decay.values[0] * scope.sampleRate);
      const releaseSamples = Math.max(1, parameters.release.values[0] * scope.sampleRate);
      const waveform = parameters.waveform.values[0];
      const cutoff = Math.min(scope.sampleRate * 0.45, parameters.cutoff.values[0]);
      const q = Math.max(0.5, parameters.resonance.values[0]);
      const inverseQ = 1 / q;
      const g = Math.tan((Math.PI * cutoff) / scope.sampleRate);
      const a1 = 1 / (1 + g * (g + inverseQ));
      const filterFeedback = inverseQ + g;
      const gain = 0.3 * 10 ** (parameters.gain.values[0] / 20);
      for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
        this.drainGridlineMidi(scope.currentFrame + sampleIndex, sampleIndex);
        let rendered = 0;
        if (this.active) {
          if (this.stage === 1) {
            this.level = Math.min(1, this.level + attackIncrement);
            if (this.level >= 1) this.stage = 2;
          } else if (this.stage === 2) {
            this.level = Math.max(sustain, this.level - decayStep);
            if (this.level <= sustain) this.stage = 3;
          } else if (this.stage === 3) this.level = sustain;
          else if (this.stage === 4) {
            if (this.releaseStep <= 0) this.releaseStep = this.level / releaseSamples;
            this.level = Math.max(0, this.level - this.releaseStep);
            if (this.level <= 0) {
              this.active = false;
              this.stage = 0;
            }
          }
          if (this.active) {
            this.advancePitch();
            const raw =
              this.oscillator(waveform, this.phase) * 0.82 +
              this.oscillator(2, this.subPhase) * 0.18;
            this.phase += this.phaseIncrement;
            if (this.phase >= 1) this.phase -= 1;
            this.subPhase += this.phaseIncrement * 0.5;
            if (this.subPhase >= 1) this.subPhase -= 1;
            const high = (raw - filterFeedback * this.ic1 - this.ic2) * a1;
            const band = g * high + this.ic1;
            const low = g * band + this.ic2;
            this.ic1 = g * high + band;
            this.ic2 = g * band + low;
            rendered = low * this.level * this.velocity * gain;
          }
        }
        rendered = Math.max(-1, Math.min(1, rendered));
        for (let channel = 0; channel < output.length; channel += 1) {
          output[channel][sampleIndex] = rendered;
        }
      }
    }
    _process(
      start: number,
      end: number,
      _inputs: Float32Array[][],
      outputs: Float32Array[][],
    ): void {
      const output = outputs[0];
      if (!output?.[0]) return;
      const p = this._parameterInterpolators;
      if (
        (p.attack.values.length === 1 || p.attack.done === true) &&
        (p.decay.values.length === 1 || p.decay.done === true) &&
        (p.sustain.values.length === 1 || p.sustain.done === true) &&
        (p.release.values.length === 1 || p.release.done === true) &&
        (p.waveform.values.length === 1 || p.waveform.done === true) &&
        (p.cutoff.values.length === 1 || p.cutoff.done === true) &&
        (p.resonance.values.length === 1 || p.resonance.done === true) &&
        (p.gain.values.length === 1 || p.gain.done === true)
      ) {
        this.processConstant(start, end, output);
        return;
      }
      for (let i = start; i < end; i++) {
        this.drainGridlineMidi(scope.currentFrame + i, i);
        let sample = 0;
        if (this.active) {
          const attack = p.attack.values[i] ?? p.attack.values[0];
          const decay = p.decay.values[i] ?? p.decay.values[0];
          const sustain = p.sustain.values[i] ?? p.sustain.values[0];
          const release = p.release.values[i] ?? p.release.values[0];
          if (this.stage === 1) {
            this.level = Math.min(1, this.level + 1 / Math.max(1, attack * scope.sampleRate));
            if (this.level >= 1) this.stage = 2;
          } else if (this.stage === 2) {
            this.level = Math.max(
              sustain,
              this.level - (1 - sustain) / Math.max(1, decay * scope.sampleRate),
            );
            if (this.level <= sustain) this.stage = 3;
          } else if (this.stage === 3) this.level = sustain;
          else if (this.stage === 4) {
            if (this.releaseStep <= 0)
              this.releaseStep = this.level / Math.max(1, release * scope.sampleRate);
            this.level = Math.max(0, this.level - this.releaseStep);
            if (this.level <= 0) {
              this.active = false;
              this.stage = 0;
            }
          }
          if (this.active) {
            this.advancePitch();
            const waveform = p.waveform.values[i] ?? p.waveform.values[0];
            const raw =
              this.oscillator(waveform, this.phase) * 0.82 +
              this.oscillator(2, this.subPhase) * 0.18;
            this.phase += this.phaseIncrement;
            if (this.phase >= 1) this.phase -= 1;
            this.subPhase += this.phaseIncrement * 0.5;
            if (this.subPhase >= 1) this.subPhase -= 1;
            const cutoff = Math.min(
              scope.sampleRate * 0.45,
              p.cutoff.values[i] ?? p.cutoff.values[0],
            );
            const q = Math.max(0.5, p.resonance.values[i] ?? p.resonance.values[0]);
            const inverseQ = 1 / q;
            const g = Math.tan((Math.PI * cutoff) / scope.sampleRate);
            const a1 = 1 / (1 + g * (g + inverseQ));
            const high = (raw - (inverseQ + g) * this.ic1 - this.ic2) * a1;
            const band = g * high + this.ic1;
            const low = g * band + this.ic2;
            this.ic1 = g * high + band;
            this.ic2 = g * band + low;
            sample =
              low *
              this.level *
              this.velocity *
              0.3 *
              10 ** ((p.gain.values[i] ?? p.gain.values[0]) / 20);
          }
        }
        sample = Math.max(-1, Math.min(1, sample));
        for (let channel = 0; channel < output.length; channel += 1) output[channel][i] = sample;
      }
    }
  }
  scope.registerProcessor(moduleId, MonoLiteProcessor);
}
