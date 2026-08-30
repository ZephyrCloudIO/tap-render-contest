type WorkletVoice = {
  active: boolean;
  note: number;
  frequency: number;
  velocity: number;
  phasesA: Float64Array;
  phasesB: Float64Array;
  phaseSub: number;
  phaseNoise: number;
  randomA: number;
  randomB: number;
  level: number;
  stage: "idle" | "attack" | "hold" | "decay" | "sustain" | "release";
  holdSamples: number;
  env2Level: number;
  env2Stage: "idle" | "attack" | "hold" | "decay" | "sustain" | "release";
  env2HoldSamples: number;
  env3Level: number;
  env3Stage: "idle" | "attack" | "hold" | "decay" | "sustain" | "release";
  env3HoldSamples: number;
  polyAftertouch: number;
  releaseVelocity: number;
  pitch: number;
  targetPitch: number;
  pitchStep: number;
  age: number;
};

interface SirenProcessorShape {
  _parameterInfo: Record<
    string,
    {
      minValue: number;
      maxValue: number;
      discreteStep: number;
      normalize: (value: number) => number;
      denormalize: (value: number) => number;
    }
  >;
  _parameterInterpolators: Record<string, { values: Float32Array; done?: boolean }>;
  _eventReader?: { read(): unknown[] };
  clearEvents(): void;
  port: MessagePort;
}

import type { SirenWamParameterDefinition } from "../parameters";

export default function getSirenProcessor(
  moduleId: string,
  parameterDefinitions: readonly SirenWamParameterDefinition[] = [],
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
        WamProcessor: new (options: AudioWorkletNodeOptions) => SirenProcessorShape;
        WamParameterInfo: new (id: string, config: Record<string, unknown>) => unknown;
      };
    };
  };
  const moduleScope = scope.webAudioModules.getModuleScope(moduleId);
  const BaseProcessor = moduleScope.WamProcessor;
  const ParameterInfo = moduleScope.WamParameterInfo;
  const MIDI_QUEUE_CAPACITY = 4096;

  class SirenProcessor extends BaseProcessor {
    private static readonly MAX_MODULATION_ROUTES = 16;
    private static readonly MAX_LFO_POINTS = 16;
    private voices: WorkletVoice[];
    private noiseTexture = new Float32Array(65536);
    private voiceAge = 0;
    private filterStages = new Float64Array(8);
    private filterWasEnabled = false;
    private unisonPhaseIncrementA = new Float64Array(16);
    private unisonPhaseIncrementB = new Float64Array(16);
    private unisonBlendA = new Float64Array(16);
    private unisonBlendB = new Float64Array(16);
    private lfoPhases = new Float64Array(4);
    private lfoModes = new Uint8Array([2, 2, 2, 2]);
    private lfoTriggered = [true, true, true, true];
    private lfoPhaseOutput: Float32Array | null = null;
    private lastReportedAudioActive = false;
    private lfoBlockStart = new Float64Array(4);
    private lfoBlockRate = new Float64Array(4);
    private lfoTriggerAge = new Float64Array(4);
    private lfoDelaySeconds = new Float64Array(4);
    private lfoRiseSeconds = new Float64Array(4);
    private lfoSmooth = new Float64Array(4);
    private lfoSmoothed = new Float64Array([0.5, 0.5, 0.5, 0.5]);
    private lfoCacheClock = new Float64Array([-1, -1, -1, -1]);
    private lfoCacheValue = new Float64Array(4);
    private lfoPointCounts = new Uint8Array(4);
    private lfoPointX = new Float32Array(4 * SirenProcessor.MAX_LFO_POINTS);
    private lfoPointY = new Float32Array(4 * SirenProcessor.MAX_LFO_POINTS);
    private lfoPointCurve = new Float32Array(4 * SirenProcessor.MAX_LFO_POINTS);
    private modulationRouteCount = 0;
    private modulationSources = new Uint8Array(SirenProcessor.MAX_MODULATION_ROUTES);
    private modulationDestinations = Array<string>(SirenProcessor.MAX_MODULATION_ROUTES).fill("");
    private modulationAmounts = new Float32Array(SirenProcessor.MAX_MODULATION_ROUTES);
    private modulationSourceCurves = new Float32Array(SirenProcessor.MAX_MODULATION_ROUTES);
    private modulationPolarities = new Uint8Array(SirenProcessor.MAX_MODULATION_ROUTES);
    private modulationAuxSources = new Uint8Array(SirenProcessor.MAX_MODULATION_ROUTES);
    private modulationAuxAmounts = new Float32Array(SirenProcessor.MAX_MODULATION_ROUTES);
    private modulationOutputCurves = new Float32Array(SirenProcessor.MAX_MODULATION_ROUTES);
    private modulationOutputs = new Float32Array(SirenProcessor.MAX_MODULATION_ROUTES);
    private modWheel = 0;
    private channelAftertouch = 0;
    private pitchBend = 0;
    private mpeTimbre = 0;
    private noteAlternate = 0;
    private sampleClock = 0;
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
      this.voices = Array.from({ length: 16 }, () => ({
        active: false,
        note: 0,
        frequency: 440,
        velocity: 0,
        phasesA: new Float64Array(16),
        phasesB: new Float64Array(16),
        phaseSub: 0,
        phaseNoise: 0,
        randomA: 0,
        randomB: 0,
        level: 0,
        stage: "idle" as const,
        holdSamples: 0,
        env2Level: 0,
        env2Stage: "idle" as const,
        env2HoldSamples: 0,
        env3Level: 0,
        env3Stage: "idle" as const,
        env3HoldSamples: 0,
        polyAftertouch: 0,
        releaseVelocity: 0,
        pitch: 0,
        targetPitch: 0,
        pitchStep: 0,
        age: 0,
      }));
      this.initialiseNoiseTexture();
      const phaseBuffer = options.processorOptions?.lfoPhaseBuffer;
      if (phaseBuffer && typeof phaseBuffer.byteLength === "number") {
        this.lfoPhaseOutput = new Float32Array(phaseBuffer as ArrayBufferLike);
      }
      this.port.addEventListener("message", (event: MessageEvent) => {
        const message = event.data as {
          type?: string;
          id?: number;
          routes?: Array<Record<string, unknown>>;
          lfoShapes?: Array<Array<Record<string, unknown>>>;
        };
        if (message?.type === "siren-clear-events") {
          this.clearEvents();
          this._eventReader?.read();
          this._clearGridlineMidi();
          this.port.postMessage({ type: "siren-events-cleared", id: message.id });
        } else if (message?.type === "siren-modulation-state") {
          this.updateModulationState(message.routes, message.lfoShapes);
        } else if (message?.type === "siren-portamento") {
          const portamento = message as unknown as { fromPitch?: number; seconds?: number };
          this.portamentoFromPitch = Number.isFinite(portamento.fromPitch)
            ? Math.max(0, Math.min(127, Number(portamento.fromPitch)))
            : null;
          this.portamentoSeconds = Math.max(0, Math.min(2, Number(portamento.seconds) || 0));
        }
      });
    }

    private modulationSourceId(sourceId: unknown): number {
      if (typeof sourceId !== "string") return 0;
      const match = /^lfo_([1-4])$/.exec(sourceId);
      if (match) return Number(match[1]);
      const extendedLfo = /^lfo_([5-8])$/.exec(sourceId);
      if (extendedLfo) return 25 + Number(extendedLfo[1]);
      const sources: Record<string, number> = {
        env_1: 5,
        env_2: 6,
        env_3: 7,
        mod_wheel: 8,
        velocity: 9,
        note: 10,
        aftertouch: 11,
        poly_aftertouch: 12,
        chaos_1: 13,
        chaos_2: 14,
        noise_osc: 15,
        note_on_random_1: 16,
        note_on_random_2: 17,
        note_on_alternate_1: 18,
        note_on_alternate_2: 19,
        macro_1: 20,
        macro_2: 21,
        macro_3: 22,
        macro_4: 23,
        pitch_bend: 24,
        mpe_x: 25,
        mpe_y: 26,
        mpe_z: 27,
        release_velocity: 28,
        fixed: 29,
      };
      return sources[sourceId] ?? 0;
    }

    private newestVoice(): WorkletVoice | null {
      let newest: WorkletVoice | null = null;
      for (const voice of this.voices) {
        if (voice.active && (!newest || voice.age > newest.age)) newest = voice;
      }
      return newest;
    }

    private modulationSourceValue(source: number, sampleOffset: number): number {
      if (source >= 1 && source <= 4) return this.sampleLfo(source - 1, sampleOffset);
      if (source >= 30 && source <= 33) {
        const rate = [0.071, 0.113, 0.173, 0.257][source - 30] ?? 0.1;
        return (
          0.5 -
          Math.cos(((this.sampleClock + sampleOffset) * rate * Math.PI * 2) / scope.sampleRate) *
            0.5
        );
      }
      const voice = this.newestVoice();
      switch (source) {
        case 5:
          return voice?.level ?? 0;
        case 6:
          return voice?.env2Level ?? 0;
        case 7:
          return voice?.env3Level ?? 0;
        case 8:
          return this.modWheel;
        case 9:
          return voice?.velocity ?? 0;
        case 10:
          return (voice?.note ?? 0) / 127;
        case 11:
          return this.channelAftertouch;
        case 12:
          return voice?.polyAftertouch ?? 0;
        case 13:
          return 0.5 + 0.5 * Math.sin((this.sampleClock + sampleOffset) * 0.000071);
        case 14:
          return (
            0.5 +
            0.5 *
              Math.sin(
                (this.sampleClock + sampleOffset) * 0.000113 +
                  Math.sin((this.sampleClock + sampleOffset) * 0.000017),
              )
          );
        case 15:
          return (
            this.sampleNoiseTexture((this.sampleClock + sampleOffset) / this.noiseTexture.length) *
              0.5 +
            0.5
          );
        case 16:
          return voice?.randomA ?? 0;
        case 17:
          return voice?.randomB ?? 0;
        case 18:
          return this.noteAlternate;
        case 19:
          return 1 - this.noteAlternate;
        case 20:
        case 21:
        case 22:
        case 23:
          return this._parameterInterpolators[`macro_${source - 19}`]?.values[0] ?? 0;
        case 24:
        case 25:
          return this.pitchBend * 0.5 + 0.5;
        case 26:
          return this.mpeTimbre;
        case 27:
          return this.channelAftertouch;
        case 28:
          return voice?.releaseVelocity ?? 0;
        case 29:
          return 1;
        default:
          return 0;
      }
    }

    private updateModulationState(
      routes: Array<Record<string, unknown>> | undefined,
      lfoShapes: Array<Array<Record<string, unknown>>> | undefined,
    ): void {
      this.modulationRouteCount = 0;
      if (Array.isArray(routes)) {
        const routeLimit = Math.min(routes.length, SirenProcessor.MAX_MODULATION_ROUTES);
        for (let routeIndex = 0; routeIndex < routeLimit; routeIndex += 1) {
          const route = routes[routeIndex];
          if (route.bypassed === true) continue;
          const source = this.modulationSourceId(route.sourceId);
          const destination = typeof route.destinationId === "string" ? route.destinationId : "";
          if (source === 0 || !this._parameterInterpolators[destination]) continue;
          const index = this.modulationRouteCount;
          this.modulationSources[index] = source;
          this.modulationDestinations[index] = destination;
          this.modulationAmounts[index] = Math.max(-1, Math.min(1, Number(route.amount) || 0));
          this.modulationSourceCurves[index] = Math.max(
            -1,
            Math.min(1, Number(route.sourceCurve) || 0),
          );
          this.modulationPolarities[index] = route.polarity === "unipolar" ? 1 : 0;
          this.modulationAuxSources[index] = this.modulationSourceId(route.auxiliarySourceId);
          this.modulationAuxAmounts[index] = Math.max(
            -1,
            Math.min(1, Number(route.auxiliaryAmount) || 0),
          );
          this.modulationOutputCurves[index] = Math.max(
            -1,
            Math.min(1, Number(route.outputCurve) || 0),
          );
          this.modulationRouteCount += 1;
        }
      }

      if (!Array.isArray(lfoShapes)) return;
      for (let lfoIndex = 0; lfoIndex < 4; lfoIndex += 1) {
        const points = lfoShapes[lfoIndex];
        if (!Array.isArray(points)) continue;
        const pointCount = Math.min(points.length, SirenProcessor.MAX_LFO_POINTS);
        this.lfoPointCounts[lfoIndex] = pointCount;
        const offset = lfoIndex * SirenProcessor.MAX_LFO_POINTS;
        for (let pointIndex = 0; pointIndex < pointCount; pointIndex += 1) {
          const point = points[pointIndex];
          this.lfoPointX[offset + pointIndex] = Math.max(0, Math.min(1, Number(point.x) || 0));
          this.lfoPointY[offset + pointIndex] = Math.max(0, Math.min(1, Number(point.y) || 0));
          this.lfoPointCurve[offset + pointIndex] = Math.max(
            -1,
            Math.min(1, Number(point.curve) || 0),
          );
        }
      }
    }

    private curvedUnitValue(value: number, curve: number): number {
      const unit = Math.max(0, Math.min(1, value));
      if (Math.abs(curve) < 0.001) return unit;
      const exponent = curve > 0 ? 1 + curve * 3 : 1 / (1 - curve * 3);
      return unit ** exponent;
    }

    private sampleLfoShape(lfoIndex: number, phase: number): number {
      const count = this.lfoPointCounts[lfoIndex];
      if (count < 2) return 0.5 - Math.cos(phase * Math.PI * 2) * 0.5;
      const offset = lfoIndex * SirenProcessor.MAX_LFO_POINTS;
      for (let pointIndex = 1; pointIndex < count; pointIndex += 1) {
        const rightX = this.lfoPointX[offset + pointIndex];
        if (phase > rightX && pointIndex < count - 1) continue;
        const leftIndex = offset + pointIndex - 1;
        const leftX = this.lfoPointX[leftIndex];
        const width = Math.max(0.000001, rightX - leftX);
        const position = this.curvedUnitValue(
          (phase - leftX) / width,
          this.lfoPointCurve[leftIndex],
        );
        const leftY = this.lfoPointY[leftIndex];
        return leftY + (this.lfoPointY[offset + pointIndex] - leftY) * position;
      }
      return this.lfoPointY[offset + count - 1];
    }

    private sampleLfo(lfoIndex: number, sampleOffset: number): number {
      const clock = this.sampleClock + sampleOffset;
      if (this.lfoCacheClock[lfoIndex] === clock) return this.lfoCacheValue[lfoIndex];
      let phase =
        this.lfoBlockStart[lfoIndex] +
        (this.lfoBlockRate[lfoIndex] * sampleOffset) / scope.sampleRate;
      if (this.lfoModes[lfoIndex] === 1) phase = Math.min(1, phase);
      else phase -= Math.floor(phase);
      const raw = this.sampleLfoShape(lfoIndex, phase);
      const ageSeconds = (this.lfoTriggerAge[lfoIndex] + sampleOffset) / scope.sampleRate;
      const delay = this.lfoDelaySeconds[lfoIndex];
      const rise = this.lfoRiseSeconds[lfoIndex];
      const depth =
        ageSeconds <= delay ? 0 : Math.min(1, (ageSeconds - delay) / Math.max(0.0001, rise));
      const delayed = 0.5 + (raw - 0.5) * depth;
      const smoothingSeconds = this.lfoSmooth[lfoIndex] * 0.25;
      const coefficient =
        smoothingSeconds <= 0
          ? 1
          : 1 - Math.exp(-1 / Math.max(1, smoothingSeconds * scope.sampleRate));
      this.lfoSmoothed[lfoIndex] += (delayed - this.lfoSmoothed[lfoIndex]) * coefficient;
      this.lfoCacheClock[lfoIndex] = clock;
      this.lfoCacheValue[lfoIndex] = this.lfoSmoothed[lfoIndex];
      return this.lfoCacheValue[lfoIndex];
    }

    private updateModulationOutputs(sampleOffset: number): void {
      for (let routeIndex = 0; routeIndex < this.modulationRouteCount; routeIndex += 1) {
        let source = this.modulationSourceValue(this.modulationSources[routeIndex], sampleOffset);
        source = this.curvedUnitValue(source, this.modulationSourceCurves[routeIndex]);
        if (this.modulationPolarities[routeIndex] === 0) source = source * 2 - 1;
        const auxSource = this.modulationAuxSources[routeIndex];
        if (auxSource > 0) {
          const aux = this.modulationSourceValue(auxSource, sampleOffset) * 2 - 1;
          source *= 1 + aux * this.modulationAuxAmounts[routeIndex];
        }
        let output = source * this.modulationAmounts[routeIndex];
        const outputCurve = this.modulationOutputCurves[routeIndex];
        if (Math.abs(outputCurve) >= 0.001) {
          const sign = output < 0 ? -1 : 1;
          output = sign * this.curvedUnitValue(Math.abs(output), outputCurve);
        }
        this.modulationOutputs[routeIndex] = output;
      }
    }

    private modulatedValue(parameterId: string, baseValue: number): number {
      if (this.modulationRouteCount === 0) return baseValue;
      let modulation = 0;
      for (let routeIndex = 0; routeIndex < this.modulationRouteCount; routeIndex += 1) {
        if (this.modulationDestinations[routeIndex] === parameterId) {
          modulation += this.modulationOutputs[routeIndex];
        }
      }
      if (modulation === 0) return baseValue;
      const info = this._parameterInfo[parameterId];
      if (!info) return baseValue;
      const normalized = Math.max(0, Math.min(1, info.normalize(baseValue) + modulation));
      let value = info.denormalize(normalized);
      if (info.discreteStep > 0) {
        value =
          info.minValue +
          Math.round((value - info.minValue) / info.discreteStep) * info.discreteStep;
      }
      return Math.max(info.minValue, Math.min(info.maxValue, value));
    }

    private parametersAreStatic(): boolean {
      if (this.modulationRouteCount > 0) return false;
      for (const { id } of parameterDefinitions) {
        if (this._parameterInterpolators[id]?.done !== true) return false;
      }
      return parameterDefinitions.length > 0;
    }

    private parameterIsStatic(parameterId: string): boolean {
      const interpolator = this._parameterInterpolators[parameterId];
      if (!interpolator || (interpolator.values.length !== 1 && interpolator.done !== true)) {
        return false;
      }
      for (let routeIndex = 0; routeIndex < this.modulationRouteCount; routeIndex += 1) {
        if (this.modulationDestinations[routeIndex] === parameterId) return false;
      }
      return true;
    }

    private updateUnisonIncrements(
      unison: number,
      semitoneRatio: number,
      detuneCents: number,
      blend: number,
      phaseIncrements: Float64Array,
      blends: Float64Array,
      inverseSampleRate: number,
    ): void {
      const baseIncrement = semitoneRatio * inverseSampleRate;
      const pairs = unison >>> 1;
      for (let index = 0; index < pairs; index += 1) {
        const opposite = unison - 1 - index;
        const spread = unison === 1 ? 0 : (index / (unison - 1)) * 2 - 1;
        const ratio = 2 ** ((-spread * detuneCents) / 1200);
        phaseIncrements[index] = baseIncrement / ratio;
        phaseIncrements[opposite] = baseIncrement * ratio;
        const lowIsCenter = unison % 2 === 0 && (index === unison / 2 - 1 || index === unison / 2);
        const highIsCenter =
          unison % 2 === 0 && (opposite === unison / 2 - 1 || opposite === unison / 2);
        blends[index] = lowIsCenter ? 1 : blend;
        blends[opposite] = highIsCenter ? 1 : blend;
      }
      if (unison % 2 === 1) {
        const center = pairs;
        phaseIncrements[center] = baseIncrement;
        blends[center] = 1;
      }
    }

    _generateWamParameterInfo(): Record<string, unknown> {
      if (parameterDefinitions.length > 0) {
        return Object.fromEntries(
          parameterDefinitions.map(({ id, ...configuration }) => [
            id,
            new ParameterInfo(id, configuration),
          ]),
        );
      }
      const parameter = (
        id: string,
        label: string,
        defaultValue: number,
        minValue: number,
        maxValue: number,
        units = "",
        discreteStep = 0,
      ) =>
        new ParameterInfo(id, {
          label,
          defaultValue,
          minValue,
          maxValue,
          units,
          discreteStep,
        });
      const parameters: Record<string, unknown> = {
        osc_a_enabled: parameter("osc_a_enabled", "Oscillator A enabled", 1, 0, 1, "", 1),
        osc_b_enabled: parameter("osc_b_enabled", "Oscillator B enabled", 0, 0, 1, "", 1),
        osc_a_wavetable: parameter("osc_a_wavetable", "Oscillator A wavetable", 2, 0, 11, "", 1),
        osc_b_wavetable: parameter("osc_b_wavetable", "Oscillator B wavetable", 2, 0, 11, "", 1),
        osc_a_position: parameter("osc_a_position", "Oscillator A position", 1, 0, 1),
        osc_b_position: parameter("osc_b_position", "Oscillator B position", 1, 0, 1),
        osc_a_level: parameter("osc_a_level", "Oscillator A level", 0.8, 0, 1),
        osc_b_level: parameter("osc_b_level", "Oscillator B level", 0.48, 0, 1),
        osc_a_octave: parameter("osc_a_octave", "Oscillator A octave", 0, -4, 4, "oct", 1),
        osc_b_octave: parameter("osc_b_octave", "Oscillator B octave", 0, -4, 4, "oct", 1),
        osc_a_semitone: parameter("osc_a_semitone", "Oscillator A semitone", 0, -12, 12, "st", 1),
        osc_b_semitone: parameter("osc_b_semitone", "Oscillator B semitone", 0, -12, 12, "st", 1),
        osc_a_unison: parameter("osc_a_unison", "Oscillator A unison", 1, 1, 16, "voices", 1),
        osc_b_unison: parameter("osc_b_unison", "Oscillator B unison", 1, 1, 16, "voices", 1),
        osc_a_detune: parameter("osc_a_detune", "Oscillator A detune", 0.18, 0, 1),
        osc_b_detune: parameter("osc_b_detune", "Oscillator B detune", 0.27, 0, 1),
        osc_a_blend: parameter("osc_a_blend", "Oscillator A unison blend", 0.74, 0, 1),
        osc_b_blend: parameter("osc_b_blend", "Oscillator B unison blend", 0.58, 0, 1),
        osc_a_phase: parameter("osc_a_phase", "Oscillator A phase", 0.5, 0, 1),
        osc_b_phase: parameter("osc_b_phase", "Oscillator B phase", 0.35, 0, 1),
        osc_a_random: parameter("osc_a_random", "Oscillator A random phase", 0.12, 0, 1),
        osc_b_random: parameter("osc_b_random", "Oscillator B random phase", 0.34, 0, 1),
        osc_a_pan: parameter("osc_a_pan", "Oscillator A pan", 0, -1, 1),
        osc_b_pan: parameter("osc_b_pan", "Oscillator B pan", 0, -1, 1),
        sub_enabled: parameter("sub_enabled", "Sub oscillator enabled", 0, 0, 1, "", 1),
        sub_waveform: parameter("sub_waveform", "Sub oscillator waveform", 0, 0, 5, "wave", 1),
        sub_octave: parameter("sub_octave", "Sub oscillator octave", -1, -4, 2, "oct", 1),
        sub_pan: parameter("sub_pan", "Sub oscillator pan", 0, -1, 1),
        sub_level: parameter("sub_level", "Sub oscillator level", 0.2, 0, 1),
        noise_enabled: parameter("noise_enabled", "Noise oscillator enabled", 0, 0, 1, "", 1),
        noise_type: parameter("noise_type", "Noise texture", 0, 0, 7, "texture", 1),
        noise_phase: parameter("noise_phase", "Noise start phase", 0.42, 0, 1),
        noise_random: parameter("noise_random", "Noise random phase", 0.56, 0, 1),
        noise_pitch: parameter("noise_pitch", "Noise pitch", 0, -24, 24, "st", 1),
        noise_pan: parameter("noise_pan", "Noise pan", 0, -1, 1),
        noise_level: parameter("noise_level", "Noise level", 0.08, 0, 1),
        filter_enabled: parameter("filter_enabled", "Filter enabled", 0, 0, 1, "", 1),
        filter_type: parameter("filter_type", "Filter type", 0, 0, 5, "shape", 1),
        filter_cutoff: parameter("filter_cutoff", "Filter cutoff", 12400, 20, 20000, "Hz"),
        filter_resonance: parameter("filter_resonance", "Filter resonance", 0.24, 0, 1),
        filter_pan: parameter("filter_pan", "Filter pan", 0, -1, 1),
        filter_drive: parameter("filter_drive", "Filter drive", 0.08, 0, 1),
        filter_fat: parameter("filter_fat", "Filter body", 0.12, 0, 1),
        filter_mix: parameter("filter_mix", "Filter mix", 1, 0, 1),
        filter_route_a: parameter("filter_route_a", "Route oscillator A", 1, 0, 1, "", 1),
        filter_route_b: parameter("filter_route_b", "Route oscillator B", 1, 0, 1, "", 1),
        filter_route_noise: parameter("filter_route_noise", "Route noise", 0, 0, 1, "", 1),
        filter_route_sub: parameter("filter_route_sub", "Route sub", 1, 0, 1, "", 1),
        amp_attack: parameter("amp_attack", "Envelope attack", 0.0005, 0.0005, 4, "s"),
        amp_decay: parameter("amp_decay", "Envelope decay", 1, 0.001, 4, "s"),
        amp_sustain: parameter("amp_sustain", "Envelope sustain", 1, 0, 1),
        amp_release: parameter("amp_release", "Envelope release", 0.015, 0.001, 6, "s"),
        output_gain: parameter("output_gain", "Master output", -6, -48, 6, "dB"),
      };
      const lfoDefaults = Array.from({ length: 4 }, () => ({
        rate: 2,
        mode: 2,
        bpm: 1,
        anchor: 1,
        rise: 0,
        delay: 0,
        smooth: 0,
      }));
      lfoDefaults.forEach((defaults, index) => {
        const lfo = index + 1;
        const prefix = `lfo_${lfo}`;
        parameters[`${prefix}_rate`] = parameter(
          `${prefix}_rate`,
          `LFO ${lfo} rate`,
          defaults.rate,
          0.01,
          20,
          "Hz",
        );
        parameters[`${prefix}_mode`] = parameter(
          `${prefix}_mode`,
          `LFO ${lfo} mode`,
          defaults.mode,
          0,
          2,
          "",
          1,
        );
        parameters[`${prefix}_bpm`] = parameter(
          `${prefix}_bpm`,
          `LFO ${lfo} tempo sync`,
          defaults.bpm,
          0,
          1,
          "",
          1,
        );
        parameters[`${prefix}_anchor`] = parameter(
          `${prefix}_anchor`,
          `LFO ${lfo} anchor`,
          defaults.anchor,
          0,
          1,
          "",
          1,
        );
        parameters[`${prefix}_triplet`] = parameter(
          `${prefix}_triplet`,
          `LFO ${lfo} triplet`,
          0,
          0,
          1,
          "",
          1,
        );
        parameters[`${prefix}_dotted`] = parameter(
          `${prefix}_dotted`,
          `LFO ${lfo} dotted`,
          0,
          0,
          1,
          "",
          1,
        );
        parameters[`${prefix}_rise`] = parameter(
          `${prefix}_rise`,
          `LFO ${lfo} rise`,
          defaults.rise,
          0,
          4,
          "s",
        );
        parameters[`${prefix}_delay`] = parameter(
          `${prefix}_delay`,
          `LFO ${lfo} delay`,
          defaults.delay,
          0,
          4,
          "s",
        );
        parameters[`${prefix}_smooth`] = parameter(
          `${prefix}_smooth`,
          `LFO ${lfo} smoothing`,
          defaults.smooth,
          0,
          1,
        );
      });
      return parameters;
    }

    private processFilter(
      input: number,
      coefficient: number,
      resonance: number,
      drive: number,
      driveScale: number,
      body: number,
      type: number,
      stageOffset: number,
    ): number {
      const driven =
        Math.tanh((input - resonance * this.filterStages[stageOffset + 3]) * drive) * driveScale;
      this.filterStages[stageOffset] += coefficient * (driven - this.filterStages[stageOffset]);
      this.filterStages[stageOffset + 1] +=
        coefficient * (this.filterStages[stageOffset] - this.filterStages[stageOffset + 1]);
      this.filterStages[stageOffset + 2] +=
        coefficient * (this.filterStages[stageOffset + 1] - this.filterStages[stageOffset + 2]);
      this.filterStages[stageOffset + 3] +=
        coefficient * (this.filterStages[stageOffset + 2] - this.filterStages[stageOffset + 3]);
      const lowPass12 = this.filterStages[stageOffset + 1];
      const lowPass24 =
        this.filterStages[stageOffset + 3] +
        body * 0.24 * (this.filterStages[stageOffset + 2] - this.filterStages[stageOffset + 3]);
      const highPass12 = driven - lowPass12;
      const highPass24 = driven - lowPass24;
      const bandPass12 =
        (this.filterStages[stageOffset + 1] - this.filterStages[stageOffset + 3]) * (1 + body);
      switch (type) {
        case 0:
          return lowPass12;
        case 2:
          return highPass12;
        case 3:
          return highPass24;
        case 4:
          return bandPass12;
        case 5:
          return driven - bandPass12;
        default:
          return lowPass24;
      }
    }

    private initialiseNoiseTexture(): void {
      let state = 0x9e3779b9;
      let slow = 0;
      let fast = 0;
      for (let index = 0; index < this.noiseTexture.length; index += 1) {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        const white = (state >>> 0) / 2147483647.5 - 1;
        slow += 0.012 * (white - slow);
        fast += 0.24 * (white - fast);
        this.noiseTexture[index] = Math.max(
          -1,
          Math.min(1, (white - slow) * 0.72 + (fast - slow) * 0.38),
        );
      }
    }

    private sampleNoiseTexture(phase: number): number {
      const wrapped = phase - Math.floor(phase);
      const position = wrapped * this.noiseTexture.length;
      const first = Math.floor(position) % this.noiseTexture.length;
      const second = (first + 1) % this.noiseTexture.length;
      const fraction = position - first;
      return (
        this.noiseTexture[first] + (this.noiseTexture[second] - this.noiseTexture[first]) * fraction
      );
    }

    private sampleNoiseType(phase: number, selection: number): number {
      const type = Math.max(0, Math.min(7, Math.round(selection)));
      const base = this.sampleNoiseTexture(phase);
      switch (type) {
        case 1:
          return (
            base * 0.62 +
            this.sampleNoiseTexture(phase + 1 / this.noiseTexture.length) * 0.25 +
            this.sampleNoiseTexture(phase + 2 / this.noiseTexture.length) * 0.13
          );
        case 2:
          return base * 0.68 + this.sampleNoiseTexture(phase * 0.083) * 0.32;
        case 3:
          return Math.tanh(base * 2.5);
        case 4:
          return (
            (base +
              this.sampleNoiseTexture(phase + 1 / this.noiseTexture.length) +
              this.sampleNoiseTexture(phase + 2 / this.noiseTexture.length) +
              this.sampleNoiseTexture(phase + 3 / this.noiseTexture.length)) *
            0.25
          );
        case 5:
          return base * (Math.sin(phase * Math.PI * 2 * 997) >= 0 ? 1 : -1);
        case 6:
          return Math.round(base * 6) / 6;
        case 7:
          return base * (0.7 + 0.3 * Math.sin(phase * Math.PI * 2 * 137));
        default:
          return base;
      }
    }

    private sampleSubWaveform(phase: number, selection: number): number {
      const wrapped = phase - Math.floor(phase);
      const sine = Math.sin(wrapped * Math.PI * 2);
      switch (Math.max(0, Math.min(5, Math.round(selection)))) {
        case 1: {
          const triangle = (2 / Math.PI) * Math.asin(sine);
          return Math.tanh(triangle * 1.8) / Math.tanh(1.8);
        }
        case 2:
          return (2 / Math.PI) * Math.asin(sine);
        case 3:
          return 1 - wrapped * 2;
        case 4:
          return wrapped < 0.5 ? 1 : -1;
        case 5:
          return wrapped < 0.28 ? 1 : -1;
        default:
          return sine;
      }
    }

    private sampleWavetable(phase: number, position: number, selection: number): number {
      const table = Math.max(0, Math.min(11, Math.round(selection)));
      const morph = Math.max(0, Math.min(1, position));
      const wrapped = phase - Math.floor(phase);
      const twoPi = Math.PI * 2;
      const sine = Math.sin(twoPi * wrapped);
      let start = sine;
      let end = sine;
      switch (table) {
        case 0: {
          end = ((wrapped + 0.5) % 1) * 2 - 1;
          break;
        }
        case 1:
          end = (sine + Math.sin(twoPi * wrapped * 2) * 0.35) / 1.35;
          break;
        case 2: {
          const saw = ((wrapped + 0.5) % 1) * 2 - 1;
          start = sine * 0.65 + saw * 0.35;
          return start + (saw - start) * morph;
        }
        case 3: {
          start = (2 / Math.PI) * Math.asin(sine);
          end = ((wrapped + 0.5) % 1) * 2 - 1;
          break;
        }
        case 4:
          start = wrapped < 0.5 ? 1 : -1;
          end = wrapped < 0.1 ? 1.8 : -0.2;
          break;
        case 5:
          start = Math.round(sine * 4) / 4;
          end = Math.round(sine * 24) / 24;
          break;
        case 6:
          start = (2 / Math.PI) * Math.asin(sine);
          end = (2 / Math.PI) * Math.asin(Math.sin(twoPi * wrapped * 4));
          break;
        case 7: {
          const third = Math.sin(twoPi * wrapped * 3);
          const square = wrapped < 0.5 ? 1 : -1;
          start = square * 0.72 + third * 0.28;
          end = square * 0.48 + third * 0.52;
          break;
        }
        case 8: {
          const third = Math.sin(twoPi * wrapped * 3);
          const fifth = Math.sin(twoPi * wrapped * 5);
          start = (sine + third * 0.2 + fifth * 0.14) / 1.34;
          end = (sine + third * 0.42 + fifth * 0.14) / 1.56;
          break;
        }
        case 9: {
          const fourth = Math.sin(twoPi * wrapped * 4);
          const seventh = Math.sin(twoPi * wrapped * 7);
          start = (sine + fourth * 0.2 + seventh * 0.18) / 1.38;
          end = (sine + fourth * 0.55 + seventh * 0.18) / 1.73;
          break;
        }
        case 10: {
          const fifth = Math.sin(twoPi * wrapped * 5);
          start = (sine + fifth * 0.18) / 1.18;
          end = (sine + fifth * 0.6 + Math.sin(twoPi * wrapped * 8) * 0.24) / 1.84;
          break;
        }
        case 11:
          end = Math.sin(twoPi * (wrapped + sine * 0.18));
          break;
      }
      start = Math.max(-1, Math.min(1, start));
      end = Math.max(-1, Math.min(1, end));
      return start + (end - start) * morph;
    }

    _onMidi(midiData: { bytes: [number, number, number] }): void {
      this.applyMidi(...midiData.bytes);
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
      this.voiceAge = 0;
      for (const voice of this.voices) {
        voice.active = false;
        voice.note = 0;
        voice.frequency = 440;
        voice.velocity = 0;
        voice.phasesA.fill(0);
        voice.phasesB.fill(0);
        voice.phaseSub = 0;
        voice.phaseNoise = 0;
        voice.randomA = 0;
        voice.randomB = 0;
        voice.level = 0;
        voice.stage = "idle";
        voice.age = 0;
      }
      this.filterStages.fill(0);
      this.filterWasEnabled = false;
    }

    _releaseGridlineMidi(frame: number): boolean {
      this.midiNextSequence = 0;
      this.midiSize = 0;
      return this._scheduleGridlineMidi(frame, 0xb0, 123, 0);
    }

    private drainGridlineMidi(frame: number): void {
      while (this.midiSize > 0 && this.midiFrames[0] <= frame) {
        this.applyMidi(this.midiStatuses[0], this.midiData1[0], this.midiData2[0]);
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

    private applyMidi(status: number, note: number, velocity: number): void {
      const command = status & 0xf0;
      if (command === 0xb0) {
        if (note >= 120) {
          for (const voice of this.voices) if (voice.active) voice.stage = "release";
        } else if (note === 1) this.modWheel = velocity / 127;
        else if (note === 74) this.mpeTimbre = velocity / 127;
        return;
      }
      if (command === 0xd0) {
        this.channelAftertouch = note / 127;
        return;
      }
      if (command === 0xe0) {
        this.pitchBend = Math.max(-1, Math.min(1, ((velocity << 7) + note - 8192) / 8192));
        return;
      }
      if (command === 0xa0) {
        for (const voice of this.voices) {
          if (voice.active && voice.note === note) voice.polyAftertouch = velocity / 127;
        }
        return;
      }
      if (command === 0x90 && velocity > 0) {
        for (let index = 0; index < this.lfoPhases.length; index += 1) {
          if (this.lfoModes[index] === 2) continue;
          this.lfoPhases[index] = 0;
          this.lfoTriggered[index] = true;
          this.lfoTriggerAge[index] = 0;
          this.lfoSmoothed[index] = 0.5;
          if (this.lfoPhaseOutput) this.lfoPhaseOutput[index] = 0;
        }
        let selected = this.voices[0];
        for (const voice of this.voices) {
          if (!voice.active) {
            selected = voice;
            break;
          }
          if (voice.age < selected.age) selected = voice;
        }
        selected.active = true;
        selected.note = note;
        selected.frequency = 440 * 2 ** ((note - 69) / 12);
        selected.velocity = velocity / 127;
        selected.phasesA.fill(0);
        selected.phasesB.fill(0);
        selected.phaseSub = 0;
        const nextAge = ++this.voiceAge;
        let phaseSeed = (Math.imul(note + 1, 0x9e3779b9) ^ Math.imul(nextAge, 0x7f4a7c15)) >>> 0;
        phaseSeed ^= phaseSeed << 13;
        phaseSeed ^= phaseSeed >>> 17;
        phaseSeed ^= phaseSeed << 5;
        selected.randomA = (phaseSeed >>> 0) / 4294967296;
        phaseSeed ^= phaseSeed << 13;
        phaseSeed ^= phaseSeed >>> 17;
        phaseSeed ^= phaseSeed << 5;
        selected.randomB = (phaseSeed >>> 0) / 4294967296;
        selected.phaseNoise = 0;
        selected.level = 0;
        selected.stage = "attack";
        selected.holdSamples = 0;
        selected.env2Level = 0;
        selected.env2Stage = "attack";
        selected.env2HoldSamples = 0;
        selected.env3Level = 0;
        selected.env3Stage = "attack";
        selected.env3HoldSamples = 0;
        selected.polyAftertouch = 0;
        selected.releaseVelocity = 0;
        selected.targetPitch = note;
        selected.pitch = this.portamentoFromPitch ?? note;
        selected.pitchStep =
          this.portamentoSeconds > 0
            ? (selected.targetPitch - selected.pitch) /
              Math.max(1, this.portamentoSeconds * scope.sampleRate)
            : 0;
        this.portamentoFromPitch = null;
        this.noteAlternate = 1 - this.noteAlternate;
        selected.age = nextAge;
        return;
      }
      if (command === 0x80 || (command === 0x90 && velocity === 0)) {
        for (const voice of this.voices) {
          if (voice.active && voice.note === note) {
            voice.stage = "release";
            voice.env2Stage = "release";
            voice.env3Stage = "release";
            voice.releaseVelocity = velocity / 127;
          }
        }
      }
    }

    _process(
      startSample: number,
      endSample: number,
      _inputs: Float32Array[][],
      outputs: Float32Array[][],
    ): void {
      const output = outputs[0];
      if (!output?.[0]) return;
      const left = output[0];
      const right = output[1] ?? left;
      const values = (id: string) => this._parameterInterpolators[id].values;
      const oscAEnabled = values("osc_a_enabled");
      const oscBEnabled = values("osc_b_enabled");
      const oscAWavetable = values("osc_a_wavetable");
      const oscBWavetable = values("osc_b_wavetable");
      const oscAPosition = values("osc_a_position");
      const oscBPosition = values("osc_b_position");
      const oscALevel = values("osc_a_level");
      const oscBLevel = values("osc_b_level");
      const oscAOctave = values("osc_a_octave");
      const oscBOctave = values("osc_b_octave");
      const oscASemitone = values("osc_a_semitone");
      const oscBSemitone = values("osc_b_semitone");
      const oscAUnison = values("osc_a_unison");
      const oscBUnison = values("osc_b_unison");
      const oscADetune = values("osc_a_detune");
      const oscBDetune = values("osc_b_detune");
      const oscABlend = values("osc_a_blend");
      const oscBBlend = values("osc_b_blend");
      const oscAPhase = values("osc_a_phase");
      const oscBPhase = values("osc_b_phase");
      const oscARandom = values("osc_a_random");
      const oscBRandom = values("osc_b_random");
      const oscAPan = values("osc_a_pan");
      const oscBPan = values("osc_b_pan");
      const subEnabled = values("sub_enabled");
      const subWaveform = values("sub_waveform");
      const subOctave = values("sub_octave");
      const subPan = values("sub_pan");
      const subLevel = values("sub_level");
      const noiseEnabled = values("noise_enabled");
      const noiseType = values("noise_type");
      const noisePitch = values("noise_pitch");
      const noisePan = values("noise_pan");
      const noiseLevel = values("noise_level");
      const noisePhase = values("noise_phase");
      const noiseRandom = values("noise_random");
      const filterEnabled = values("filter_enabled");
      const filterType = values("filter_type");
      const filterCutoff = values("filter_cutoff");
      const filterResonance = values("filter_resonance");
      const filterPan = values("filter_pan");
      const filterDrive = values("filter_drive");
      const filterBody = values("filter_fat");
      const filterMix = values("filter_mix");
      const filterRouteA = values("filter_route_a");
      const filterRouteB = values("filter_route_b");
      const filterRouteNoise = values("filter_route_noise");
      const filterRouteSub = values("filter_route_sub");
      const attack = values("amp_attack");
      const hold = values("amp_hold");
      const decay = values("amp_decay");
      const sustain = values("amp_sustain");
      const release = values("amp_release");
      const env2Attack = values("env_2_attack");
      const env2Hold = values("env_2_hold");
      const env2Decay = values("env_2_decay");
      const env2Sustain = values("env_2_sustain");
      const env2Release = values("env_2_release");
      const env3Attack = values("env_3_attack");
      const env3Hold = values("env_3_hold");
      const env3Decay = values("env_3_decay");
      const env3Sustain = values("env_3_sustain");
      const env3Release = values("env_3_release");
      const outputGain = values("output_gain");
      const lfoRate1 = values("lfo_1_rate");
      const lfoRate2 = values("lfo_2_rate");
      const lfoRate3 = values("lfo_3_rate");
      const lfoRate4 = values("lfo_4_rate");
      const lfoMode1 = values("lfo_1_mode");
      const lfoMode2 = values("lfo_2_mode");
      const lfoMode3 = values("lfo_3_mode");
      const lfoMode4 = values("lfo_4_mode");
      const lfoRise1 = values("lfo_1_rise");
      const lfoRise2 = values("lfo_2_rise");
      const lfoRise3 = values("lfo_3_rise");
      const lfoRise4 = values("lfo_4_rise");
      const lfoDelay1 = values("lfo_1_delay");
      const lfoDelay2 = values("lfo_2_delay");
      const lfoDelay3 = values("lfo_3_delay");
      const lfoDelay4 = values("lfo_4_delay");
      const lfoSmooth1 = values("lfo_1_smooth");
      const lfoSmooth2 = values("lfo_2_smooth");
      const lfoSmooth3 = values("lfo_3_smooth");
      const lfoSmooth4 = values("lfo_4_smooth");
      const blockSize = endSample - startSample;
      const inverseSampleRate = 1 / scope.sampleRate;
      let hasActiveVoice = false;
      for (const voice of this.voices) {
        if (voice.active) {
          hasActiveVoice = true;
          break;
        }
      }
      if (this.lfoPhaseOutput && this.lfoPhaseOutput.length > 4) {
        this.lfoPhaseOutput[4] = hasActiveVoice ? 1 : 0;
      }
      if (hasActiveVoice !== this.lastReportedAudioActive) {
        this.lastReportedAudioActive = hasActiveVoice;
        this.port.postMessage({ type: "siren-audio-active", active: hasActiveVoice });
      }
      this.updateModulationOutputs(0);
      for (let index = 0; index < this.lfoPhases.length; index += 1) {
        const modeValues =
          index === 0 ? lfoMode1 : index === 1 ? lfoMode2 : index === 2 ? lfoMode3 : lfoMode4;
        const rateValues =
          index === 0 ? lfoRate1 : index === 1 ? lfoRate2 : index === 2 ? lfoRate3 : lfoRate4;
        const riseValues =
          index === 0 ? lfoRise1 : index === 1 ? lfoRise2 : index === 2 ? lfoRise3 : lfoRise4;
        const delayValues =
          index === 0 ? lfoDelay1 : index === 1 ? lfoDelay2 : index === 2 ? lfoDelay3 : lfoDelay4;
        const smoothValues =
          index === 0
            ? lfoSmooth1
            : index === 1
              ? lfoSmooth2
              : index === 2
                ? lfoSmooth3
                : lfoSmooth4;
        const mode = Math.max(0, Math.min(2, Math.round(modeValues[startSample])));
        this.lfoModes[index] = mode;
        if (mode === 2) this.lfoTriggered[index] = true;
        else if (!hasActiveVoice) {
          this.lfoTriggered[index] = false;
          this.lfoTriggerAge[index] = 0;
        }
        const prefix = `lfo_${index + 1}`;
        const rate = Math.max(
          0.01,
          Math.min(20, this.modulatedValue(`${prefix}_rate`, rateValues[startSample])),
        );
        this.lfoRiseSeconds[index] = this.modulatedValue(`${prefix}_rise`, riseValues[startSample]);
        this.lfoDelaySeconds[index] = this.modulatedValue(
          `${prefix}_delay`,
          delayValues[startSample],
        );
        this.lfoSmooth[index] = this.modulatedValue(`${prefix}_smooth`, smoothValues[startSample]);
        this.lfoBlockStart[index] = this.lfoPhases[index];
        this.lfoBlockRate[index] = this.lfoTriggered[index] ? rate : 0;
        if (this.lfoTriggered[index]) {
          const nextPhase = this.lfoPhases[index] + (rate * blockSize) / scope.sampleRate;
          this.lfoPhases[index] = mode === 1 ? Math.min(1, nextPhase) : nextPhase % 1;
          this.lfoTriggerAge[index] += blockSize;
        }
        if (this.lfoPhaseOutput) this.lfoPhaseOutput[index] = this.lfoPhases[index];
      }

      const parametersStatic = this.parametersAreStatic();
      const oscAUnisonStatic = parametersStatic || this.parameterIsStatic("osc_a_unison");
      const oscBUnisonStatic = parametersStatic || this.parameterIsStatic("osc_b_unison");
      const oscADetuneStatic = parametersStatic || this.parameterIsStatic("osc_a_detune");
      const oscBDetuneStatic = parametersStatic || this.parameterIsStatic("osc_b_detune");
      const oscASemitoneStatic =
        parametersStatic ||
        (this.parameterIsStatic("osc_a_octave") && this.parameterIsStatic("osc_a_semitone"));
      const oscBSemitoneStatic =
        parametersStatic ||
        (this.parameterIsStatic("osc_b_octave") && this.parameterIsStatic("osc_b_semitone"));
      const oscAIncrementsStatic =
        parametersStatic ||
        (this.parameterIsStatic("osc_a_enabled") &&
          oscAUnisonStatic &&
          oscADetuneStatic &&
          oscASemitoneStatic &&
          this.parameterIsStatic("osc_a_blend"));
      const oscBIncrementsStatic =
        parametersStatic ||
        (this.parameterIsStatic("osc_b_enabled") &&
          oscBUnisonStatic &&
          oscBDetuneStatic &&
          oscBSemitoneStatic &&
          this.parameterIsStatic("osc_b_blend"));
      const subPitchStatic = parametersStatic || this.parameterIsStatic("sub_octave");
      const noisePitchStatic = parametersStatic || this.parameterIsStatic("noise_pitch");
      const attackStatic = parametersStatic || this.parameterIsStatic("amp_attack");
      const decayStatic =
        parametersStatic ||
        (this.parameterIsStatic("amp_decay") && this.parameterIsStatic("amp_sustain"));
      const releaseStatic = parametersStatic || this.parameterIsStatic("amp_release");
      const panAStatic = parametersStatic || this.parameterIsStatic("osc_a_pan");
      const panBStatic = parametersStatic || this.parameterIsStatic("osc_b_pan");
      const panSubStatic = parametersStatic || this.parameterIsStatic("sub_pan");
      const panNoiseStatic = parametersStatic || this.parameterIsStatic("noise_pan");
      const filterCutoffStatic = parametersStatic || this.parameterIsStatic("filter_cutoff");
      const filterResonanceStatic = parametersStatic || this.parameterIsStatic("filter_resonance");
      const filterDriveStatic = parametersStatic || this.parameterIsStatic("filter_drive");
      const filterBodyStatic = parametersStatic || this.parameterIsStatic("filter_fat");
      const filterTypeStatic = parametersStatic || this.parameterIsStatic("filter_type");
      const filterMixStatic = parametersStatic || this.parameterIsStatic("filter_mix");
      const filterPanStatic = parametersStatic || this.parameterIsStatic("filter_pan");
      const outputGainStatic = parametersStatic || this.parameterIsStatic("output_gain");
      let staticUnisonA = 1;
      let staticUnisonB = 1;
      let staticNormalizationA = 1;
      let staticNormalizationB = 1;
      let staticDetuneA = 0;
      let staticDetuneB = 0;
      let staticSemitoneRatioA = 1;
      let staticSemitoneRatioB = 1;
      let staticPhaseSubIncrement = 0;
      let staticPhaseNoiseIncrement = 0;
      let staticAttackIncrement = 0;
      let staticDecayIncrement = 0;
      let staticReleaseIncrement = 0;
      let staticPanALeft = 0;
      let staticPanARight = 0;
      let staticPanBLeft = 0;
      let staticPanBRight = 0;
      let staticPanSubLeft = 0;
      let staticPanSubRight = 0;
      let staticPanNoiseLeft = 0;
      let staticPanNoiseRight = 0;
      let staticFilterCoefficient = 0;
      let staticFilterResonance = 0;
      let staticFilterDrive = 1;
      let staticFilterDriveScale = 1;
      let staticFilterBody = 0;
      let staticFilterType = 0;
      let staticFilterMix = 0;
      let staticFilterPanLeft = 1;
      let staticFilterPanRight = 1;
      let staticGain = 1;
      if (oscAUnisonStatic) {
        staticUnisonA = Math.max(1, Math.min(16, Math.round(oscAUnison[startSample])));
        staticNormalizationA = 1 / Math.sqrt(staticUnisonA);
      }
      if (oscBUnisonStatic) {
        staticUnisonB = Math.max(1, Math.min(16, Math.round(oscBUnison[startSample])));
        staticNormalizationB = 1 / Math.sqrt(staticUnisonB);
      }
      if (oscADetuneStatic) {
        staticDetuneA = Math.max(0, Math.min(1, oscADetune[startSample])) * 100;
      }
      if (oscBDetuneStatic) {
        staticDetuneB = Math.max(0, Math.min(1, oscBDetune[startSample])) * 100;
      }
      if (oscASemitoneStatic) {
        staticSemitoneRatioA = 2 ** (oscAOctave[startSample] + oscASemitone[startSample] / 12);
      }
      if (oscBSemitoneStatic) {
        staticSemitoneRatioB = 2 ** (oscBOctave[startSample] + oscBSemitone[startSample] / 12);
      }
      if (oscAIncrementsStatic) {
        if (oscAEnabled[startSample] >= 0.5) {
          this.updateUnisonIncrements(
            staticUnisonA,
            staticSemitoneRatioA,
            staticDetuneA,
            oscABlend[startSample],
            this.unisonPhaseIncrementA,
            this.unisonBlendA,
            inverseSampleRate,
          );
        }
      }
      if (oscBIncrementsStatic) {
        if (oscBEnabled[startSample] >= 0.5) {
          this.updateUnisonIncrements(
            staticUnisonB,
            staticSemitoneRatioB,
            staticDetuneB,
            oscBBlend[startSample],
            this.unisonPhaseIncrementB,
            this.unisonBlendB,
            inverseSampleRate,
          );
        }
      }
      if (subPitchStatic) {
        staticPhaseSubIncrement = 2 ** subOctave[startSample] * inverseSampleRate;
      }
      if (noisePitchStatic) {
        staticPhaseNoiseIncrement = 2 ** (noisePitch[startSample] / 12) / this.noiseTexture.length;
      }
      if (attackStatic) {
        staticAttackIncrement = 1 / Math.max(1, attack[startSample] * scope.sampleRate);
      }
      if (decayStatic) {
        staticDecayIncrement =
          (1 - sustain[startSample]) / Math.max(1, decay[startSample] * scope.sampleRate);
      }
      if (releaseStatic) {
        staticReleaseIncrement = 1 / Math.max(1, release[startSample] * scope.sampleRate);
      }
      if (panAStatic) {
        const angleA = ((Math.max(-1, Math.min(1, oscAPan[startSample])) + 1) * Math.PI) / 4;
        staticPanALeft = Math.cos(angleA) * Math.SQRT2;
        staticPanARight = Math.sin(angleA) * Math.SQRT2;
      }
      if (panBStatic) {
        const angleB = ((Math.max(-1, Math.min(1, oscBPan[startSample])) + 1) * Math.PI) / 4;
        staticPanBLeft = Math.cos(angleB) * Math.SQRT2;
        staticPanBRight = Math.sin(angleB) * Math.SQRT2;
      }
      if (panSubStatic) {
        const angleSub = ((Math.max(-1, Math.min(1, subPan[startSample])) + 1) * Math.PI) / 4;
        staticPanSubLeft = Math.cos(angleSub) * Math.SQRT2;
        staticPanSubRight = Math.sin(angleSub) * Math.SQRT2;
      }
      if (panNoiseStatic) {
        const angleNoise = ((Math.max(-1, Math.min(1, noisePan[startSample])) + 1) * Math.PI) / 4;
        staticPanNoiseLeft = Math.cos(angleNoise) * Math.SQRT2;
        staticPanNoiseRight = Math.sin(angleNoise) * Math.SQRT2;
      }
      if (filterCutoffStatic) {
        const cutoffHz = Math.max(20, Math.min(scope.sampleRate * 0.45, filterCutoff[startSample]));
        staticFilterCoefficient = 1 - Math.exp((-Math.PI * 2 * cutoffHz) / scope.sampleRate);
      }
      if (filterResonanceStatic) {
        staticFilterResonance = Math.max(0, Math.min(1, filterResonance[startSample])) * 3.72;
      }
      if (filterDriveStatic) {
        staticFilterDrive = 1 + Math.max(0, Math.min(1, filterDrive[startSample])) * 8;
        staticFilterDriveScale = 1 / Math.tanh(staticFilterDrive);
      }
      if (filterBodyStatic) {
        staticFilterBody = Math.max(0, Math.min(1, filterBody[startSample]));
      }
      if (filterTypeStatic) {
        staticFilterType = Math.max(0, Math.min(5, Math.round(filterType[startSample])));
      }
      if (filterMixStatic) {
        staticFilterMix = Math.max(0, Math.min(1, filterMix[startSample]));
      }
      if (filterPanStatic) {
        const pan = Math.max(-1, Math.min(1, filterPan[startSample]));
        const angle = ((pan + 1) * Math.PI) / 4;
        staticFilterPanLeft = Math.cos(angle) * Math.SQRT2;
        staticFilterPanRight = Math.sin(angle) * Math.SQRT2;
      }
      if (outputGainStatic) {
        staticGain = 10 ** (outputGain[startSample] / 20);
      }

      for (let sample = startSample; sample < endSample; sample += 1) {
        if (this.midiSize > 0) this.drainGridlineMidi(scope.currentFrame + sample);
        let directLeft = 0;
        let directRight = 0;
        let filterInputLeft = 0;
        let filterInputRight = 0;
        if (this.modulationRouteCount > 0) this.updateModulationOutputs(sample - startSample);
        const oscAEnabledValue = this.modulatedValue("osc_a_enabled", oscAEnabled[sample]);
        const oscBEnabledValue = this.modulatedValue("osc_b_enabled", oscBEnabled[sample]);
        const oscAWavetableValue = this.modulatedValue("osc_a_wavetable", oscAWavetable[sample]);
        const oscBWavetableValue = this.modulatedValue("osc_b_wavetable", oscBWavetable[sample]);
        const oscAPositionValue = this.modulatedValue("osc_a_position", oscAPosition[sample]);
        const oscBPositionValue = this.modulatedValue("osc_b_position", oscBPosition[sample]);
        const oscALevelValue = this.modulatedValue("osc_a_level", oscALevel[sample]);
        const oscBLevelValue = this.modulatedValue("osc_b_level", oscBLevel[sample]);
        const oscAOctaveValue = this.modulatedValue("osc_a_octave", oscAOctave[sample]);
        const oscBOctaveValue = this.modulatedValue("osc_b_octave", oscBOctave[sample]);
        const oscASemitoneValue = this.modulatedValue("osc_a_semitone", oscASemitone[sample]);
        const oscBSemitoneValue = this.modulatedValue("osc_b_semitone", oscBSemitone[sample]);
        const oscAUnisonValue = this.modulatedValue("osc_a_unison", oscAUnison[sample]);
        const oscBUnisonValue = this.modulatedValue("osc_b_unison", oscBUnison[sample]);
        const oscADetuneValue = this.modulatedValue("osc_a_detune", oscADetune[sample]);
        const oscBDetuneValue = this.modulatedValue("osc_b_detune", oscBDetune[sample]);
        const oscABlendValue = this.modulatedValue("osc_a_blend", oscABlend[sample]);
        const oscBBlendValue = this.modulatedValue("osc_b_blend", oscBBlend[sample]);
        const oscAPhaseValue = this.modulatedValue("osc_a_phase", oscAPhase[sample]);
        const oscBPhaseValue = this.modulatedValue("osc_b_phase", oscBPhase[sample]);
        const oscARandomValue = this.modulatedValue("osc_a_random", oscARandom[sample]);
        const oscBRandomValue = this.modulatedValue("osc_b_random", oscBRandom[sample]);
        const oscAPanValue = this.modulatedValue("osc_a_pan", oscAPan[sample]);
        const oscBPanValue = this.modulatedValue("osc_b_pan", oscBPan[sample]);
        const subEnabledValue = this.modulatedValue("sub_enabled", subEnabled[sample]);
        const subWaveformValue = this.modulatedValue("sub_waveform", subWaveform[sample]);
        const subOctaveValue = this.modulatedValue("sub_octave", subOctave[sample]);
        const subPanValue = this.modulatedValue("sub_pan", subPan[sample]);
        const subLevelValue = this.modulatedValue("sub_level", subLevel[sample]);
        const noiseEnabledValue = this.modulatedValue("noise_enabled", noiseEnabled[sample]);
        const noiseTypeValue = this.modulatedValue("noise_type", noiseType[sample]);
        const noisePitchValue = this.modulatedValue("noise_pitch", noisePitch[sample]);
        const noisePanValue = this.modulatedValue("noise_pan", noisePan[sample]);
        const noiseLevelValue = this.modulatedValue("noise_level", noiseLevel[sample]);
        const noisePhaseValue = this.modulatedValue("noise_phase", noisePhase[sample]);
        const noiseRandomValue = this.modulatedValue("noise_random", noiseRandom[sample]);
        const filterEnabledValue = this.modulatedValue("filter_enabled", filterEnabled[sample]);
        const filterTypeValue = this.modulatedValue("filter_type", filterType[sample]);
        const filterCutoffValue = this.modulatedValue("filter_cutoff", filterCutoff[sample]);
        const filterResonanceValue = this.modulatedValue(
          "filter_resonance",
          filterResonance[sample],
        );
        const filterPanValue = this.modulatedValue("filter_pan", filterPan[sample]);
        const filterDriveValue = this.modulatedValue("filter_drive", filterDrive[sample]);
        const filterBodyValue = this.modulatedValue("filter_fat", filterBody[sample]);
        const filterMixValue = this.modulatedValue("filter_mix", filterMix[sample]);
        const filterRouteAValue = this.modulatedValue("filter_route_a", filterRouteA[sample]);
        const filterRouteBValue = this.modulatedValue("filter_route_b", filterRouteB[sample]);
        const filterRouteNoiseValue = this.modulatedValue(
          "filter_route_noise",
          filterRouteNoise[sample],
        );
        const filterRouteSubValue = this.modulatedValue("filter_route_sub", filterRouteSub[sample]);
        const attackValue = this.modulatedValue("amp_attack", attack[sample]);
        const holdValue = this.modulatedValue("amp_hold", hold[sample]);
        const decayValue = this.modulatedValue("amp_decay", decay[sample]);
        const sustainValue = this.modulatedValue("amp_sustain", sustain[sample]);
        const releaseValue = this.modulatedValue("amp_release", release[sample]);
        const env2AttackValue = this.modulatedValue("env_2_attack", env2Attack[sample]);
        const env2HoldValue = this.modulatedValue("env_2_hold", env2Hold[sample]);
        const env2DecayValue = this.modulatedValue("env_2_decay", env2Decay[sample]);
        const env2SustainValue = this.modulatedValue("env_2_sustain", env2Sustain[sample]);
        const env2ReleaseValue = this.modulatedValue("env_2_release", env2Release[sample]);
        const env3AttackValue = this.modulatedValue("env_3_attack", env3Attack[sample]);
        const env3HoldValue = this.modulatedValue("env_3_hold", env3Hold[sample]);
        const env3DecayValue = this.modulatedValue("env_3_decay", env3Decay[sample]);
        const env3SustainValue = this.modulatedValue("env_3_sustain", env3Sustain[sample]);
        const env3ReleaseValue = this.modulatedValue("env_3_release", env3Release[sample]);
        const outputGainValue = this.modulatedValue("output_gain", outputGain[sample]);
        const filterIsEnabled = filterEnabledValue >= 0.5;
        const unisonA = oscAUnisonStatic
          ? staticUnisonA
          : Math.max(1, Math.min(16, Math.round(oscAUnisonValue)));
        const unisonB = oscBUnisonStatic
          ? staticUnisonB
          : Math.max(1, Math.min(16, Math.round(oscBUnisonValue)));
        const normalizationA = oscAUnisonStatic ? staticNormalizationA : 1 / Math.sqrt(unisonA);
        const normalizationB = oscBUnisonStatic ? staticNormalizationB : 1 / Math.sqrt(unisonB);
        const detuneA = oscADetuneStatic
          ? staticDetuneA
          : Math.max(0, Math.min(1, oscADetuneValue)) * 100;
        const detuneB = oscBDetuneStatic
          ? staticDetuneB
          : Math.max(0, Math.min(1, oscBDetuneValue)) * 100;
        const semitoneRatioA = oscASemitoneStatic
          ? staticSemitoneRatioA
          : 2 ** (oscAOctaveValue + oscASemitoneValue / 12);
        const semitoneRatioB = oscBSemitoneStatic
          ? staticSemitoneRatioB
          : 2 ** (oscBOctaveValue + oscBSemitoneValue / 12);
        if (!oscAIncrementsStatic && oscAEnabledValue >= 0.5) {
          this.updateUnisonIncrements(
            unisonA,
            semitoneRatioA,
            detuneA,
            oscABlendValue,
            this.unisonPhaseIncrementA,
            this.unisonBlendA,
            inverseSampleRate,
          );
        }
        if (!oscBIncrementsStatic && oscBEnabledValue >= 0.5) {
          this.updateUnisonIncrements(
            unisonB,
            semitoneRatioB,
            detuneB,
            oscBBlendValue,
            this.unisonPhaseIncrementB,
            this.unisonBlendB,
            inverseSampleRate,
          );
        }
        const phaseSubIncrement = subPitchStatic
          ? staticPhaseSubIncrement
          : 2 ** subOctaveValue * inverseSampleRate;
        const phaseNoiseIncrement = noisePitchStatic
          ? staticPhaseNoiseIncrement
          : 2 ** (noisePitchValue / 12) / this.noiseTexture.length;
        const attackIncrement = attackStatic
          ? staticAttackIncrement
          : 1 / Math.max(1, attackValue * scope.sampleRate);
        const decayIncrement = decayStatic
          ? staticDecayIncrement
          : (1 - sustainValue) / Math.max(1, decayValue * scope.sampleRate);
        const releaseIncrement = releaseStatic
          ? staticReleaseIncrement
          : 1 / Math.max(1, releaseValue * scope.sampleRate);
        const angleA = panAStatic
          ? 0
          : ((Math.max(-1, Math.min(1, oscAPanValue)) + 1) * Math.PI) / 4;
        const panALeft = panAStatic ? staticPanALeft : Math.cos(angleA) * Math.SQRT2;
        const panARight = panAStatic ? staticPanARight : Math.sin(angleA) * Math.SQRT2;
        const angleB = panBStatic
          ? 0
          : ((Math.max(-1, Math.min(1, oscBPanValue)) + 1) * Math.PI) / 4;
        const panBLeft = panBStatic ? staticPanBLeft : Math.cos(angleB) * Math.SQRT2;
        const panBRight = panBStatic ? staticPanBRight : Math.sin(angleB) * Math.SQRT2;
        const angleSub = panSubStatic
          ? 0
          : ((Math.max(-1, Math.min(1, subPanValue)) + 1) * Math.PI) / 4;
        const panSubLeft = panSubStatic ? staticPanSubLeft : Math.cos(angleSub) * Math.SQRT2;
        const panSubRight = panSubStatic ? staticPanSubRight : Math.sin(angleSub) * Math.SQRT2;
        const angleNoise = panNoiseStatic
          ? 0
          : ((Math.max(-1, Math.min(1, noisePanValue)) + 1) * Math.PI) / 4;
        const panNoiseLeft = panNoiseStatic
          ? staticPanNoiseLeft
          : Math.cos(angleNoise) * Math.SQRT2;
        const panNoiseRight = panNoiseStatic
          ? staticPanNoiseRight
          : Math.sin(angleNoise) * Math.SQRT2;
        for (const voice of this.voices) {
          if (!voice.active) continue;
          if (voice.stage === "attack") {
            voice.level = Math.min(1, voice.level + attackIncrement);
            if (voice.level >= 1) {
              voice.holdSamples = Math.max(0, holdValue * scope.sampleRate);
              voice.stage = voice.holdSamples > 0 ? "hold" : "decay";
            }
          } else if (voice.stage === "hold") {
            voice.holdSamples -= 1;
            if (voice.holdSamples <= 0) voice.stage = "decay";
          } else if (voice.stage === "decay") {
            voice.level = Math.max(sustainValue, voice.level - decayIncrement);
            if (voice.level <= sustainValue) voice.stage = "sustain";
          } else if (voice.stage === "sustain") {
            voice.level = sustainValue;
          } else if (voice.stage === "release") {
            voice.level = Math.max(0, voice.level - releaseIncrement);
            if (voice.level <= 0) {
              voice.active = false;
              voice.stage = "idle";
              continue;
            }
          }

          if (voice.env2Stage === "attack") {
            voice.env2Level = Math.min(
              1,
              voice.env2Level + 1 / Math.max(1, env2AttackValue * scope.sampleRate),
            );
            if (voice.env2Level >= 1) {
              voice.env2HoldSamples = Math.max(0, env2HoldValue * scope.sampleRate);
              voice.env2Stage = voice.env2HoldSamples > 0 ? "hold" : "decay";
            }
          } else if (voice.env2Stage === "hold") {
            voice.env2HoldSamples -= 1;
            if (voice.env2HoldSamples <= 0) voice.env2Stage = "decay";
          } else if (voice.env2Stage === "decay") {
            voice.env2Level = Math.max(
              env2SustainValue,
              voice.env2Level -
                (1 - env2SustainValue) / Math.max(1, env2DecayValue * scope.sampleRate),
            );
            if (voice.env2Level <= env2SustainValue) voice.env2Stage = "sustain";
          } else if (voice.env2Stage === "sustain") {
            voice.env2Level = env2SustainValue;
          } else if (voice.env2Stage === "release") {
            voice.env2Level = Math.max(
              0,
              voice.env2Level - 1 / Math.max(1, env2ReleaseValue * scope.sampleRate),
            );
            if (voice.env2Level <= 0) voice.env2Stage = "idle";
          }

          if (voice.env3Stage === "attack") {
            voice.env3Level = Math.min(
              1,
              voice.env3Level + 1 / Math.max(1, env3AttackValue * scope.sampleRate),
            );
            if (voice.env3Level >= 1) {
              voice.env3HoldSamples = Math.max(0, env3HoldValue * scope.sampleRate);
              voice.env3Stage = voice.env3HoldSamples > 0 ? "hold" : "decay";
            }
          } else if (voice.env3Stage === "hold") {
            voice.env3HoldSamples -= 1;
            if (voice.env3HoldSamples <= 0) voice.env3Stage = "decay";
          } else if (voice.env3Stage === "decay") {
            voice.env3Level = Math.max(
              env3SustainValue,
              voice.env3Level -
                (1 - env3SustainValue) / Math.max(1, env3DecayValue * scope.sampleRate),
            );
            if (voice.env3Level <= env3SustainValue) voice.env3Stage = "sustain";
          } else if (voice.env3Stage === "sustain") {
            voice.env3Level = env3SustainValue;
          } else if (voice.env3Stage === "release") {
            voice.env3Level = Math.max(
              0,
              voice.env3Level - 1 / Math.max(1, env3ReleaseValue * scope.sampleRate),
            );
            if (voice.env3Level <= 0) voice.env3Stage = "idle";
          }

          if (voice.pitchStep !== 0) {
            const nextPitch = voice.pitch + voice.pitchStep;
            if (
              (voice.pitchStep > 0 && nextPitch >= voice.targetPitch) ||
              (voice.pitchStep < 0 && nextPitch <= voice.targetPitch)
            ) {
              voice.pitch = voice.targetPitch;
              voice.pitchStep = 0;
            } else voice.pitch = nextPitch;
          }

          voice.frequency = 440 * 2 ** ((voice.pitch + this.pitchBend * 2 - 69) / 12);
          let sampleA = 0;
          if (oscAEnabledValue >= 0.5) {
            const phaseOffset = oscAPhaseValue + voice.randomA * oscARandomValue;
            for (let index = 0; index < unisonA; index += 1) {
              const phase = voice.phasesA[index];
              sampleA +=
                this.sampleWavetable(phase + phaseOffset, oscAPositionValue, oscAWavetableValue) *
                this.unisonBlendA[index];
              voice.phasesA[index] =
                (phase + voice.frequency * this.unisonPhaseIncrementA[index]) % 1;
            }
          }
          let sampleB = 0;
          if (oscBEnabledValue >= 0.5) {
            const phaseOffset = oscBPhaseValue + voice.randomB * oscBRandomValue;
            for (let index = 0; index < unisonB; index += 1) {
              const phase = voice.phasesB[index];
              sampleB +=
                this.sampleWavetable(phase + phaseOffset, oscBPositionValue, oscBWavetableValue) *
                this.unisonBlendB[index];
              voice.phasesB[index] =
                (phase + voice.frequency * this.unisonPhaseIncrementB[index]) % 1;
            }
          }
          sampleA *= normalizationA;
          sampleB *= normalizationB;
          let sampleSub = 0;
          if (subEnabledValue >= 0.5) {
            sampleSub = this.sampleSubWaveform(voice.phaseSub, subWaveformValue);
            voice.phaseSub = (voice.phaseSub + voice.frequency * phaseSubIncrement) % 1;
          }
          let sampleNoise = 0;
          if (noiseEnabledValue >= 0.5) {
            const phaseOffset = noisePhaseValue + voice.randomA * noiseRandomValue;
            sampleNoise = this.sampleNoiseType(voice.phaseNoise + phaseOffset, noiseTypeValue);
            voice.phaseNoise = (voice.phaseNoise + phaseNoiseIncrement) % 1;
          }
          const amplitude = voice.velocity * voice.level * 0.22;
          const sourceA = sampleA * oscALevelValue * amplitude;
          const sourceB = sampleB * oscBLevelValue * amplitude;
          const sourceSub = sampleSub * subLevelValue * amplitude;
          const sourceNoise = sampleNoise * noiseLevelValue * amplitude;
          const sourceALeft = sourceA * panALeft;
          const sourceARight = sourceA * panARight;
          const sourceBLeft = sourceB * panBLeft;
          const sourceBRight = sourceB * panBRight;
          const sourceSubLeft = sourceSub * panSubLeft;
          const sourceSubRight = sourceSub * panSubRight;
          const sourceNoiseLeft = sourceNoise * panNoiseLeft;
          const sourceNoiseRight = sourceNoise * panNoiseRight;
          if (filterIsEnabled && filterRouteAValue >= 0.5) {
            filterInputLeft += sourceALeft;
            filterInputRight += sourceARight;
          } else {
            directLeft += sourceALeft;
            directRight += sourceARight;
          }
          if (filterIsEnabled && filterRouteBValue >= 0.5) {
            filterInputLeft += sourceBLeft;
            filterInputRight += sourceBRight;
          } else {
            directLeft += sourceBLeft;
            directRight += sourceBRight;
          }
          if (filterIsEnabled && filterRouteSubValue >= 0.5) {
            filterInputLeft += sourceSubLeft;
            filterInputRight += sourceSubRight;
          } else {
            directLeft += sourceSubLeft;
            directRight += sourceSubRight;
          }
          if (filterIsEnabled && filterRouteNoiseValue >= 0.5) {
            filterInputLeft += sourceNoiseLeft;
            filterInputRight += sourceNoiseRight;
          } else {
            directLeft += sourceNoiseLeft;
            directRight += sourceNoiseRight;
          }
        }
        let leftMixed = directLeft + filterInputLeft;
        let rightMixed = directRight + filterInputRight;
        if (filterIsEnabled) {
          this.filterWasEnabled = true;
          const filterCutoffHz = filterCutoffStatic
            ? 0
            : Math.max(20, Math.min(scope.sampleRate * 0.45, filterCutoffValue));
          const filterCoefficient = filterCutoffStatic
            ? staticFilterCoefficient
            : 1 - Math.exp((-Math.PI * 2 * filterCutoffHz) / scope.sampleRate);
          const filterResonanceAmount = filterResonanceStatic
            ? staticFilterResonance
            : Math.max(0, Math.min(1, filterResonanceValue)) * 3.72;
          const filterDriveAmount = filterDriveStatic
            ? staticFilterDrive
            : 1 + Math.max(0, Math.min(1, filterDriveValue)) * 8;
          const filterDriveScale = filterDriveStatic
            ? staticFilterDriveScale
            : 1 / Math.tanh(filterDriveAmount);
          const filterBodyAmount = filterBodyStatic
            ? staticFilterBody
            : Math.max(0, Math.min(1, filterBodyValue));
          const filterTypeIndex = filterTypeStatic
            ? staticFilterType
            : Math.max(0, Math.min(5, Math.round(filterTypeValue)));
          const wetLeft = this.processFilter(
            filterInputLeft,
            filterCoefficient,
            filterResonanceAmount,
            filterDriveAmount,
            filterDriveScale,
            filterBodyAmount,
            filterTypeIndex,
            0,
          );
          const wetRight = this.processFilter(
            filterInputRight,
            filterCoefficient,
            filterResonanceAmount,
            filterDriveAmount,
            filterDriveScale,
            filterBodyAmount,
            filterTypeIndex,
            4,
          );
          const mix = filterMixStatic ? staticFilterMix : Math.max(0, Math.min(1, filterMixValue));
          const dryFilterLeft = filterInputLeft * (1 - mix);
          const dryFilterRight = filterInputRight * (1 - mix);
          if (filterPanStatic) {
            leftMixed = directLeft + dryFilterLeft + wetLeft * mix * staticFilterPanLeft;
            rightMixed = directRight + dryFilterRight + wetRight * mix * staticFilterPanRight;
          } else {
            const pan = Math.max(-1, Math.min(1, filterPanValue));
            const angle = ((pan + 1) * Math.PI) / 4;
            leftMixed = directLeft + dryFilterLeft + wetLeft * mix * Math.cos(angle) * Math.SQRT2;
            rightMixed =
              directRight + dryFilterRight + wetRight * mix * Math.sin(angle) * Math.SQRT2;
          }
        } else if (this.filterWasEnabled) {
          this.filterStages.fill(0);
          this.filterWasEnabled = false;
        }
        const gain = outputGainStatic ? staticGain : 10 ** (outputGainValue / 20);
        left[sample] = leftMixed * gain;
        right[sample] = rightMixed * gain;
      }
      this.sampleClock += blockSize;
    }
  }

  scope.registerProcessor(moduleId, SirenProcessor);
}
