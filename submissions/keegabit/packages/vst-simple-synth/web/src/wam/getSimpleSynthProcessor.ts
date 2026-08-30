interface Voice {
  active: boolean;
  note: number;
  pitch: number;
  targetPitch: number;
  pitchStep: number;
  velocity: number;
  phase: number;
  phaseIncrement: number;
  level: number;
  stage: 0 | 1 | 2 | 3 | 4;
  age: number;
  releaseStep: number;
  ic1: number;
  ic2: number;
}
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

export default function getSimpleSynthProcessor(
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
  class SimpleSynthProcessor extends Base {
    private readonly voices: Voice[] = Array.from({ length: 8 }, () => ({
      active: false,
      note: 0,
      pitch: 0,
      targetPitch: 0,
      pitchStep: 0,
      velocity: 0,
      phase: 0,
      phaseIncrement: 0,
      level: 0,
      stage: 0,
      age: 0,
      releaseStep: 0,
      ic1: 0,
      ic2: 0,
    }));
    private age = 0;
    private portamentoFromPitch: number | null = null;
    private portamentoSeconds = 0;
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
      this.resetVoices();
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
    private resetVoices(): void {
      this.age = 0;
      for (const voice of this.voices) {
        voice.active = false;
        voice.note = 0;
        voice.pitch = 0;
        voice.targetPitch = 0;
        voice.pitchStep = 0;
        voice.velocity = 0;
        voice.phase = 0;
        voice.phaseIncrement = 0;
        voice.level = 0;
        voice.stage = 0;
        voice.age = 0;
        voice.releaseStep = 0;
        voice.ic1 = 0;
        voice.ic2 = 0;
      }
    }
    private applyMidi(status: number, note: number, velocity: number, sample: number): void {
      const command = status & 0xf0;
      if (command === 0xb0 && note >= 120) {
        const releaseValues = this._parameterInterpolators.release.values;
        const release = releaseValues[sample] ?? releaseValues[0] ?? 0.35;
        for (const voice of this.voices) {
          if (!voice.active) continue;
          voice.stage = 4;
          voice.releaseStep = voice.level / Math.max(1, release * scope.sampleRate);
        }
        return;
      }
      if (command === 0x90 && velocity > 0) {
        let selected = this.voices[0];
        for (const voice of this.voices) {
          if (!voice.active) {
            selected = voice;
            break;
          }
          if (voice.age < selected.age) selected = voice;
        }
        const startPitch = this.portamentoFromPitch ?? note;
        Object.assign(selected, {
          active: true,
          note,
          pitch: startPitch,
          targetPitch: note,
          pitchStep:
            this.portamentoSeconds > 0
              ? (note - (this.portamentoFromPitch ?? note)) /
                (this.portamentoSeconds * scope.sampleRate)
              : 0,
          velocity: velocity / 127,
          phase: 0,
          phaseIncrement: (440 * 2 ** ((startPitch - 69) / 12)) / scope.sampleRate,
          level: 0,
          stage: 1,
          age: ++this.age,
          releaseStep: 0,
          ic1: 0,
          ic2: 0,
        });
        this.portamentoFromPitch = null;
        return;
      }
      if (command === 0x80 || (command === 0x90 && velocity === 0)) {
        const releaseValues = this._parameterInterpolators.release.values;
        const release = releaseValues[sample] ?? releaseValues[0] ?? 0.35;
        for (const voice of this.voices)
          if (voice.active && voice.note === note) {
            voice.stage = 4;
            voice.releaseStep = voice.level / Math.max(1, release * scope.sampleRate);
          }
      }
    }
    private oscillator(shape: number, phase: number): number {
      if (shape < 0.5) return Math.sin(phase * Math.PI * 2);
      if (shape < 1.5) return phase * 2 - 1;
      if (shape < 2.5) return phase < 0.5 ? 1 : -1;
      return 1 - 4 * Math.abs(phase - 0.5);
    }
    private advancePitch(voice: Voice): void {
      if (voice.pitchStep === 0) return;
      const nextPitch = voice.pitch + voice.pitchStep;
      if (
        (voice.pitchStep > 0 && nextPitch >= voice.targetPitch) ||
        (voice.pitchStep < 0 && nextPitch <= voice.targetPitch)
      ) {
        voice.pitch = voice.targetPitch;
        voice.pitchStep = 0;
      } else voice.pitch = nextPitch;
      voice.phaseIncrement = (440 * 2 ** ((voice.pitch - 69) / 12)) / scope.sampleRate;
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
      const gain = 10 ** (parameters.gain.values[0] / 20);
      const g = Math.tan((Math.PI * cutoff) / scope.sampleRate);
      const a1 = 1 / (1 + g * (g + inverseQ));
      const filterFeedback = inverseQ + g;
      for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
        this.drainGridlineMidi(scope.currentFrame + sampleIndex, sampleIndex);
        let mixed = 0;
        for (const voice of this.voices) {
          if (!voice.active) continue;
          if (voice.stage === 1) {
            voice.level = Math.min(1, voice.level + attackIncrement);
            if (voice.level >= 1) voice.stage = 2;
          } else if (voice.stage === 2) {
            voice.level = Math.max(sustain, voice.level - decayStep);
            if (voice.level <= sustain) voice.stage = 3;
          } else if (voice.stage === 3) voice.level = sustain;
          else if (voice.stage === 4) {
            if (voice.releaseStep <= 0) voice.releaseStep = voice.level / releaseSamples;
            voice.level = Math.max(0, voice.level - voice.releaseStep);
            if (voice.level <= 0) {
              voice.active = false;
              continue;
            }
          }
          this.advancePitch(voice);
          const raw = this.oscillator(waveform, voice.phase);
          voice.phase += voice.phaseIncrement;
          if (voice.phase >= 1) voice.phase -= 1;
          const high = (raw - filterFeedback * voice.ic1 - voice.ic2) * a1;
          const band = g * high + voice.ic1;
          const low = g * band + voice.ic2;
          voice.ic1 = g * high + band;
          voice.ic2 = g * band + low;
          mixed += low * voice.level * voice.velocity * 0.18;
        }
        const rendered = Math.max(-1, Math.min(1, mixed * gain));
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
        const attack = p.attack.values[i] ?? p.attack.values[0];
        const decay = p.decay.values[i] ?? p.decay.values[0];
        const sustain = p.sustain.values[i] ?? p.sustain.values[0];
        const release = p.release.values[i] ?? p.release.values[0];
        const waveform = p.waveform.values[i] ?? p.waveform.values[0];
        const cutoff = Math.min(scope.sampleRate * 0.45, p.cutoff.values[i] ?? p.cutoff.values[0]);
        const q = Math.max(0.5, p.resonance.values[i] ?? p.resonance.values[0]);
        const inverseQ = 1 / q;
        const gain = 10 ** ((p.gain.values[i] ?? p.gain.values[0]) / 20);
        const g = Math.tan((Math.PI * cutoff) / scope.sampleRate);
        const a1 = 1 / (1 + g * (g + inverseQ));
        let mixed = 0;
        for (const voice of this.voices) {
          if (!voice.active) continue;
          if (voice.stage === 1) {
            voice.level = Math.min(1, voice.level + 1 / Math.max(1, attack * scope.sampleRate));
            if (voice.level >= 1) voice.stage = 2;
          } else if (voice.stage === 2) {
            voice.level = Math.max(
              sustain,
              voice.level - (1 - sustain) / Math.max(1, decay * scope.sampleRate),
            );
            if (voice.level <= sustain) voice.stage = 3;
          } else if (voice.stage === 3) voice.level = sustain;
          else if (voice.stage === 4) {
            if (voice.releaseStep <= 0)
              voice.releaseStep = voice.level / Math.max(1, release * scope.sampleRate);
            voice.level = Math.max(0, voice.level - voice.releaseStep);
            if (voice.level <= 0) {
              voice.active = false;
              continue;
            }
          }
          this.advancePitch(voice);
          const raw = this.oscillator(waveform, voice.phase);
          voice.phase += voice.phaseIncrement;
          if (voice.phase >= 1) voice.phase -= 1;
          const high = (raw - (inverseQ + g) * voice.ic1 - voice.ic2) * a1;
          const band = g * high + voice.ic1;
          const low = g * band + voice.ic2;
          voice.ic1 = g * high + band;
          voice.ic2 = g * band + low;
          mixed += low * voice.level * voice.velocity * 0.18;
        }
        const sample = Math.max(-1, Math.min(1, mixed * gain));
        for (let channel = 0; channel < output.length; channel += 1) output[channel][i] = sample;
      }
    }
  }
  scope.registerProcessor(moduleId, SimpleSynthProcessor);
}
