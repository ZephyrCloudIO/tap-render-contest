import type { ReverbParameterSpec } from "../parameters";

interface ReverbProcessorShape {
  _parameterInterpolators: Record<string, { values: Float32Array; done?: boolean }>;
  port: MessagePort;
}

export default function getReverbProcessor(
  moduleId: string,
  parameterSpecs: readonly ReverbParameterSpec[],
): void {
  const scope = globalThis as unknown as {
    sampleRate: number;
    registerProcessor: (
      name: string,
      processor: new (options: AudioWorkletNodeOptions) => unknown,
    ) => void;
    webAudioModules: {
      getModuleScope: (id: string) => {
        WamProcessor: new (options: AudioWorkletNodeOptions) => ReverbProcessorShape;
        WamParameterInfo: new (id: string, config: Record<string, unknown>) => unknown;
      };
    };
  };
  const moduleScope = scope.webAudioModules.getModuleScope(moduleId);
  const BaseProcessor = moduleScope.WamProcessor;
  const ParameterInfo = moduleScope.WamParameterInfo;
  const tempoDivisions = [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 4] as const;
  const baseDelays = [29.7, 37.1, 41.1, 43.7, 31.3, 38.9, 42.7, 45.1] as const;
  const earlyTaps = [7.1, 11.3, 17.9, 26.7, 35.9, 47.3] as const;
  const earlyTapGains = earlyTaps.map((_, index) => 0.72 ** index);
  const modulationOffsetSines = baseDelays.map((_, index) => Math.sin(index * 0.83));
  const modulationOffsetCosines = baseDelays.map((_, index) => Math.cos(index * 0.83));
  const inversePowersOfTwo = Array.from({ length: 32 }, (_, index) => 2 ** -index);
  const negativeThreeDbLog = -3 * Math.LN10 * 0.001;

  function feedbackGain(delayMs: number, decaySeconds: number): number {
    const exponentInput = (negativeThreeDbLog * delayMs) / decaySeconds;
    const power = Math.floor(exponentInput * Math.LOG2E);
    if (power <= -inversePowersOfTwo.length) return 0;
    const remainder = exponentInput - power * Math.LN2;
    const polynomial =
      1 +
      remainder *
        (1 +
          remainder * (0.5 + remainder * (1 / 6 + remainder * (1 / 24 + remainder * (1 / 120)))));
    return inversePowersOfTwo[-power] * polynomial;
  }

  class GridlineReverbProcessor extends BaseProcessor {
    private readonly predelay = new Float32Array(Math.ceil(scope.sampleRate * 2.25));
    private predelayWrite = 0;
    private readonly combs: Float32Array[];
    private readonly combWrites = new Uint32Array(8);
    private readonly dampingStates = new Float64Array(8);
    private readonly bassStates = new Float64Array(8);
    private readonly constantCombDelayMs = new Float64Array(8);
    private readonly constantFeedbackHigh = new Float64Array(8);
    private readonly constantFeedbackLow = new Float64Array(8);
    private readonly constantDensity = new Float64Array(8);
    private readonly constantEarlyTapSamples = new Float64Array(6);
    private readonly allpassA = new Float32Array(Math.ceil(scope.sampleRate * 0.021));
    private readonly allpassB = new Float32Array(Math.ceil(scope.sampleRate * 0.013));
    private allpassAWrite = 0;
    private allpassBWrite = 0;
    private preLowpass = 0;
    private preHighpassLow = 0;
    private modulationPhase = 0;

    constructor(options: AudioWorkletNodeOptions) {
      super(options);
      this.combs = Array.from(
        { length: 8 },
        () => new Float32Array(Math.ceil(scope.sampleRate * 0.13)),
      );
      this.port.addEventListener("message", (event: MessageEvent) => {
        const message = event.data as { type?: string; id?: number };
        if (message.type !== "gridline-reverb-reset") return;
        this.predelay.fill(0);
        for (const comb of this.combs) comb.fill(0);
        this.combWrites.fill(0);
        this.dampingStates.fill(0);
        this.bassStates.fill(0);
        this.allpassA.fill(0);
        this.allpassB.fill(0);
        this.predelayWrite = 0;
        this.allpassAWrite = 0;
        this.allpassBWrite = 0;
        this.preLowpass = 0;
        this.preHighpassLow = 0;
        this.modulationPhase = 0;
        this.port.postMessage({ type: "gridline-reverb-reset-complete", id: message.id });
      });
    }

    _generateWamParameterInfo(): Record<string, unknown> {
      return Object.fromEntries(
        parameterSpecs.map((spec) => [
          spec.id,
          new ParameterInfo(spec.id, {
            label: spec.label,
            defaultValue: spec.defaultValue,
            minValue: spec.minimum,
            maxValue: spec.maximum,
            units: spec.units,
            discreteStep: spec.step >= 1 ? spec.step : 0,
          }),
        ]),
      );
    }

    private interpolated(values: Float32Array, sample: number): number {
      return values.length === 1 ? values[0] : (values[sample] ?? values[values.length - 1]);
    }

    private readDelay(buffer: Float32Array, write: number, delaySamples: number): number {
      let position = write - Math.max(1, Math.min(buffer.length - 2, delaySamples));
      while (position < 0) position += buffer.length;
      if (position >= buffer.length) position -= buffer.length;
      const first = Math.floor(position);
      const second = first + 1 === buffer.length ? 0 : first + 1;
      const fraction = position - first;
      return buffer[first] + (buffer[second] - buffer[first]) * fraction;
    }

    private allpass(
      input: number,
      buffer: Float32Array,
      write: number,
      delaySamples: number,
      coefficient: number,
    ): number {
      const delayed = this.readDelay(buffer, write, delaySamples);
      buffer[write] = input + delayed * coefficient;
      return delayed - input * coefficient;
    }

    private processConstant(
      startSample: number,
      endSample: number,
      inputLeft: Float32Array | undefined,
      inputRight: Float32Array | undefined,
      outputLeft: Float32Array,
      outputRight: Float32Array,
    ): void {
      const parameters = this._parameterInterpolators;
      const sideMode = parameters.mode.values[0] >= 0.5;
      const lowCut = Math.max(
        20,
        Math.min(scope.sampleRate * 0.42, parameters.low_cut.values[0]),
      );
      const highCut = Math.max(
        lowCut + 20,
        Math.min(scope.sampleRate * 0.46, parameters.high_cut.values[0]),
      );
      const lowCutCoefficient = 1 - Math.exp((-Math.PI * 2 * lowCut) / scope.sampleRate);
      const highCutCoefficient = 1 - Math.exp((-Math.PI * 2 * highCut) / scope.sampleRate);
      const predelayMs =
        parameters.tempo_sync.values[0] >= 0.5
          ? this.tempoPredelay(
              parameters.predelay_ms.values[0],
              parameters.tempo_bpm.values[0],
            )
          : parameters.predelay_ms.values[0];
      const predelaySamples = Math.min(
        this.predelay.length - 2,
        (predelayMs * scope.sampleRate) / 1000,
      );
      const roomSize = Math.max(0, Math.min(1, parameters.room_size.values[0]));
      const diffusion = Math.max(0, Math.min(1, parameters.diffusion.values[0]));
      const sizeScale = 0.48 + roomSize * 1.52;
      const diffusionCoefficient = 0.12 + diffusion * 0.7;
      const allpassADelaySamples = ((3.1 + roomSize * 8.7) * scope.sampleRate) / 1000;
      const allpassBDelaySamples = ((1.7 + roomSize * 5.1) * scope.sampleRate) / 1000;
      const decay = Math.max(0.2, parameters.decay_s.values[0]);
      const damping = Math.max(0, Math.min(1, parameters.high_damping.values[0]));
      const dampingCutoff =
        damping >= 0.995 ? scope.sampleRate * 0.46 : 900 * 22 ** damping;
      const dampingCoefficient =
        1 - Math.exp((-Math.PI * 2 * dampingCutoff) / scope.sampleRate);
      const crossover = Math.max(80, parameters.bass_crossover.values[0]);
      const crossoverCoefficient =
        1 - Math.exp((-Math.PI * 2 * crossover) / scope.sampleRate);
      const bassMultiplier = Math.max(
        0.25,
        Math.min(2, parameters.bass_multiplier.values[0]),
      );
      const modulationDepth = Math.max(0, Math.min(1, parameters.mod_depth.values[0]));
      const modulationRate = Math.max(0.05, parameters.mod_rate.values[0]);
      const modulationIncrement = (Math.PI * 2 * modulationRate) / scope.sampleRate;
      const combInputScale = 0.22 + diffusion * 0.12;
      const earlyLevel = Math.max(0, Math.min(1, parameters.early_level.values[0]));
      const wetLevel = Math.max(0, Math.min(1, parameters.wet_level.values[0]));
      const width = 2 ** Math.max(-1, Math.min(1, parameters.stereo_separation.values[0]));
      const dryLevel = Math.max(0, Math.min(1, parameters.dry_level.values[0]));

      for (let index = 0; index < this.combs.length; index += 1) {
        const delayMs = baseDelays[index] * sizeScale;
        this.constantCombDelayMs[index] = delayMs;
        this.constantFeedbackHigh[index] = feedbackGain(delayMs, decay);
        this.constantFeedbackLow[index] = feedbackGain(delayMs, decay * bassMultiplier);
        this.constantDensity[index] = index < 2 ? 1 : 0.2 + diffusion * 0.8;
      }
      for (let index = 0; index < earlyTaps.length; index += 1) {
        this.constantEarlyTapSamples[index] =
          predelaySamples + (earlyTaps[index] * sizeScale * scope.sampleRate) / 1000;
      }

      for (let sample = startSample; sample < endSample; sample += 1) {
        const left = inputLeft?.[sample] ?? 0;
        const right = inputRight?.[sample] ?? left;
        const selected = sideMode ? (left - right) * 0.5 : (left + right) * 0.5;
        this.preHighpassLow += lowCutCoefficient * (selected - this.preHighpassLow);
        const highPassed = selected - this.preHighpassLow;
        this.preLowpass += highCutCoefficient * (highPassed - this.preLowpass);

        this.predelay[this.predelayWrite] = this.preLowpass;
        const lateInput = this.readDelay(this.predelay, this.predelayWrite, predelaySamples);
        const diffuseA = this.allpass(
          lateInput,
          this.allpassA,
          this.allpassAWrite,
          allpassADelaySamples,
          diffusionCoefficient,
        );
        const diffuseB = this.allpass(
          diffuseA,
          this.allpassB,
          this.allpassBWrite,
          allpassBDelaySamples,
          diffusionCoefficient * 0.86,
        );
        this.allpassAWrite =
          this.allpassAWrite + 1 === this.allpassA.length ? 0 : this.allpassAWrite + 1;
        this.allpassBWrite =
          this.allpassBWrite + 1 === this.allpassB.length ? 0 : this.allpassBWrite + 1;

        this.modulationPhase += modulationIncrement;
        if (this.modulationPhase >= Math.PI * 2) this.modulationPhase -= Math.PI * 2;
        const modulationSine = Math.sin(this.modulationPhase);
        const modulationCosine = Math.cos(this.modulationPhase);
        let lateLeft = 0;
        let lateRight = 0;
        for (let index = 0; index < this.combs.length; index += 1) {
          const buffer = this.combs[index];
          const write = this.combWrites[index];
          const delayMs = this.constantCombDelayMs[index];
          const modulation =
            (modulationSine * modulationOffsetCosines[index] +
              modulationCosine * modulationOffsetSines[index]) *
            modulationDepth *
            1.8;
          const delayed = this.readDelay(
            buffer,
            write,
            ((delayMs + modulation) * scope.sampleRate) / 1000,
          );
          this.dampingStates[index] +=
            dampingCoefficient * (delayed - this.dampingStates[index]);
          const damped = this.dampingStates[index];
          this.bassStates[index] += crossoverCoefficient * (damped - this.bassStates[index]);
          const low = this.bassStates[index];
          const high = damped - low;
          const feedback = Math.max(
            -0.995,
            Math.min(
              0.995,
              high * this.constantFeedbackHigh[index] +
                low * this.constantFeedbackLow[index],
            ),
          );
          buffer[write] = diffuseB * combInputScale + feedback;
          this.combWrites[index] = write + 1 === buffer.length ? 0 : write + 1;
          const polarity = index % 4 < 2 ? 1 : -1;
          if (index % 2 === 0) lateLeft += delayed * this.constantDensity[index] * polarity;
          else lateRight += delayed * this.constantDensity[index] * polarity;
        }
        lateLeft *= 0.28;
        lateRight *= 0.28;

        let earlyLeft = 0;
        let earlyRight = 0;
        for (let index = 0; index < earlyTaps.length; index += 1) {
          const reflection =
            this.readDelay(
              this.predelay,
              this.predelayWrite,
              this.constantEarlyTapSamples[index],
            ) * earlyTapGains[index];
          if (index % 2 === 0) earlyLeft += reflection;
          else earlyRight += reflection;
        }
        this.predelayWrite =
          this.predelayWrite + 1 === this.predelay.length ? 0 : this.predelayWrite + 1;

        let wetLeft = earlyLeft * earlyLevel * 0.42 + lateLeft * wetLevel;
        let wetRight = earlyRight * earlyLevel * 0.42 + lateRight * wetLevel;
        if (sideMode) {
          const side = (wetLeft - wetRight) * 0.5;
          wetLeft = side;
          wetRight = -side;
        }
        const wetMid = (wetLeft + wetRight) * 0.5;
        const wetSide = (wetLeft - wetRight) * 0.5;
        const resultLeft = left * dryLevel + wetMid + wetSide * width;
        const resultRight = right * dryLevel + wetMid - wetSide * width;
        outputLeft[sample] = Number.isFinite(resultLeft) ? resultLeft : 0;
        outputRight[sample] = Number.isFinite(resultRight) ? resultRight : 0;
      }
    }

    private processStableTopology(
      startSample: number,
      endSample: number,
      inputLeft: Float32Array | undefined,
      inputRight: Float32Array | undefined,
      outputLeft: Float32Array,
      outputRight: Float32Array,
    ): void {
      const parameters = this._parameterInterpolators;
      const sideMode = parameters.mode.values[0] >= 0.5;
      const lowCut = Math.max(
        20,
        Math.min(scope.sampleRate * 0.42, parameters.low_cut.values[0]),
      );
      const highCut = Math.max(
        lowCut + 20,
        Math.min(scope.sampleRate * 0.46, parameters.high_cut.values[0]),
      );
      const lowCutCoefficient = 1 - Math.exp((-Math.PI * 2 * lowCut) / scope.sampleRate);
      const highCutCoefficient = 1 - Math.exp((-Math.PI * 2 * highCut) / scope.sampleRate);
      const predelayMs =
        parameters.tempo_sync.values[0] >= 0.5
          ? this.tempoPredelay(
              parameters.predelay_ms.values[0],
              parameters.tempo_bpm.values[0],
            )
          : parameters.predelay_ms.values[0];
      const predelaySamples = Math.min(
        this.predelay.length - 2,
        (predelayMs * scope.sampleRate) / 1000,
      );
      const roomSize = Math.max(0, Math.min(1, parameters.room_size.values[0]));
      const diffusion = Math.max(0, Math.min(1, parameters.diffusion.values[0]));
      const sizeScale = 0.48 + roomSize * 1.52;
      const diffusionCoefficient = 0.12 + diffusion * 0.7;
      const allpassADelaySamples = ((3.1 + roomSize * 8.7) * scope.sampleRate) / 1000;
      const allpassBDelaySamples = ((1.7 + roomSize * 5.1) * scope.sampleRate) / 1000;
      const decay = Math.max(0.2, parameters.decay_s.values[0]);
      const damping = Math.max(0, Math.min(1, parameters.high_damping.values[0]));
      const dampingCutoff =
        damping >= 0.995 ? scope.sampleRate * 0.46 : 900 * 22 ** damping;
      const dampingCoefficient =
        1 - Math.exp((-Math.PI * 2 * dampingCutoff) / scope.sampleRate);
      const crossover = Math.max(80, parameters.bass_crossover.values[0]);
      const crossoverCoefficient =
        1 - Math.exp((-Math.PI * 2 * crossover) / scope.sampleRate);
      const bassMultiplier = Math.max(
        0.25,
        Math.min(2, parameters.bass_multiplier.values[0]),
      );
      const modulationDepthValues = parameters.mod_depth.values;
      const modulationRateValues = parameters.mod_rate.values;
      const earlyLevelValues = parameters.early_level.values;
      const wetLevelValues = parameters.wet_level.values;
      const separationValues = parameters.stereo_separation.values;
      const dryLevelValues = parameters.dry_level.values;
      const modulationDepthIsConstant =
        modulationDepthValues.length === 1 || parameters.mod_depth.done === true;
      const modulationRateIsConstant =
        modulationRateValues.length === 1 || parameters.mod_rate.done === true;
      const earlyLevelIsConstant =
        earlyLevelValues.length === 1 || parameters.early_level.done === true;
      const wetLevelIsConstant =
        wetLevelValues.length === 1 || parameters.wet_level.done === true;
      const separationIsConstant =
        separationValues.length === 1 || parameters.stereo_separation.done === true;
      const dryLevelIsConstant =
        dryLevelValues.length === 1 || parameters.dry_level.done === true;
      const constantModulationDepth = Math.max(0, Math.min(1, modulationDepthValues[0]));
      const constantModulationIncrement =
        (Math.PI * 2 * Math.max(0.05, modulationRateValues[0])) / scope.sampleRate;
      const combInputScale = 0.22 + diffusion * 0.12;
      const constantEarlyLevel = Math.max(0, Math.min(1, earlyLevelValues[0]));
      const constantWetLevel = Math.max(0, Math.min(1, wetLevelValues[0]));
      const constantWidth = 2 ** Math.max(-1, Math.min(1, separationValues[0]));
      const constantDryLevel = Math.max(0, Math.min(1, dryLevelValues[0]));

      for (let index = 0; index < this.combs.length; index += 1) {
        const delayMs = baseDelays[index] * sizeScale;
        this.constantCombDelayMs[index] = delayMs;
        this.constantFeedbackHigh[index] = feedbackGain(delayMs, decay);
        this.constantFeedbackLow[index] = feedbackGain(delayMs, decay * bassMultiplier);
        this.constantDensity[index] = index < 2 ? 1 : 0.2 + diffusion * 0.8;
      }
      for (let index = 0; index < earlyTaps.length; index += 1) {
        this.constantEarlyTapSamples[index] =
          predelaySamples + (earlyTaps[index] * sizeScale * scope.sampleRate) / 1000;
      }

      for (let sample = startSample; sample < endSample; sample += 1) {
        const left = inputLeft?.[sample] ?? 0;
        const right = inputRight?.[sample] ?? left;
        const selected = sideMode ? (left - right) * 0.5 : (left + right) * 0.5;
        this.preHighpassLow += lowCutCoefficient * (selected - this.preHighpassLow);
        const highPassed = selected - this.preHighpassLow;
        this.preLowpass += highCutCoefficient * (highPassed - this.preLowpass);

        this.predelay[this.predelayWrite] = this.preLowpass;
        const lateInput = this.readDelay(this.predelay, this.predelayWrite, predelaySamples);
        const diffuseA = this.allpass(
          lateInput,
          this.allpassA,
          this.allpassAWrite,
          allpassADelaySamples,
          diffusionCoefficient,
        );
        const diffuseB = this.allpass(
          diffuseA,
          this.allpassB,
          this.allpassBWrite,
          allpassBDelaySamples,
          diffusionCoefficient * 0.86,
        );
        this.allpassAWrite =
          this.allpassAWrite + 1 === this.allpassA.length ? 0 : this.allpassAWrite + 1;
        this.allpassBWrite =
          this.allpassBWrite + 1 === this.allpassB.length ? 0 : this.allpassBWrite + 1;

        const modulationDepth = modulationDepthIsConstant
          ? constantModulationDepth
          : Math.max(
              0,
              Math.min(
                1,
                modulationDepthValues[sample] ??
                  modulationDepthValues[modulationDepthValues.length - 1],
              ),
            );
        const modulationIncrement = modulationRateIsConstant
          ? constantModulationIncrement
          : (Math.PI *
              2 *
              Math.max(
                0.05,
                modulationRateValues[sample] ?? modulationRateValues[modulationRateValues.length - 1],
              )) /
            scope.sampleRate;
        this.modulationPhase += modulationIncrement;
        if (this.modulationPhase >= Math.PI * 2) this.modulationPhase -= Math.PI * 2;
        const modulationSine = Math.sin(this.modulationPhase);
        const modulationCosine = Math.cos(this.modulationPhase);
        let lateLeft = 0;
        let lateRight = 0;
        for (let index = 0; index < this.combs.length; index += 1) {
          const buffer = this.combs[index];
          const write = this.combWrites[index];
          const delayMs = this.constantCombDelayMs[index];
          const modulation =
            (modulationSine * modulationOffsetCosines[index] +
              modulationCosine * modulationOffsetSines[index]) *
            modulationDepth *
            1.8;
          const delayed = this.readDelay(
            buffer,
            write,
            ((delayMs + modulation) * scope.sampleRate) / 1000,
          );
          this.dampingStates[index] +=
            dampingCoefficient * (delayed - this.dampingStates[index]);
          const damped = this.dampingStates[index];
          this.bassStates[index] += crossoverCoefficient * (damped - this.bassStates[index]);
          const low = this.bassStates[index];
          const high = damped - low;
          const feedback = Math.max(
            -0.995,
            Math.min(
              0.995,
              high * this.constantFeedbackHigh[index] +
                low * this.constantFeedbackLow[index],
            ),
          );
          buffer[write] = diffuseB * combInputScale + feedback;
          this.combWrites[index] = write + 1 === buffer.length ? 0 : write + 1;
          const polarity = index % 4 < 2 ? 1 : -1;
          if (index % 2 === 0) lateLeft += delayed * this.constantDensity[index] * polarity;
          else lateRight += delayed * this.constantDensity[index] * polarity;
        }
        lateLeft *= 0.28;
        lateRight *= 0.28;

        let earlyLeft = 0;
        let earlyRight = 0;
        for (let index = 0; index < earlyTaps.length; index += 1) {
          const reflection =
            this.readDelay(
              this.predelay,
              this.predelayWrite,
              this.constantEarlyTapSamples[index],
            ) * earlyTapGains[index];
          if (index % 2 === 0) earlyLeft += reflection;
          else earlyRight += reflection;
        }
        this.predelayWrite =
          this.predelayWrite + 1 === this.predelay.length ? 0 : this.predelayWrite + 1;

        const earlyLevel = earlyLevelIsConstant
          ? constantEarlyLevel
          : Math.max(
              0,
              Math.min(1, earlyLevelValues[sample] ?? earlyLevelValues[earlyLevelValues.length - 1]),
            );
        const wetLevel = wetLevelIsConstant
          ? constantWetLevel
          : Math.max(
              0,
              Math.min(1, wetLevelValues[sample] ?? wetLevelValues[wetLevelValues.length - 1]),
            );
        let wetLeft = earlyLeft * earlyLevel * 0.42 + lateLeft * wetLevel;
        let wetRight = earlyRight * earlyLevel * 0.42 + lateRight * wetLevel;
        if (sideMode) {
          const side = (wetLeft - wetRight) * 0.5;
          wetLeft = side;
          wetRight = -side;
        }
        const wetMid = (wetLeft + wetRight) * 0.5;
        const wetSide = (wetLeft - wetRight) * 0.5;
        const width = separationIsConstant
          ? constantWidth
          : 2 **
            Math.max(
              -1,
              Math.min(1, separationValues[sample] ?? separationValues[separationValues.length - 1]),
            );
        const dryLevel = dryLevelIsConstant
          ? constantDryLevel
          : Math.max(
              0,
              Math.min(1, dryLevelValues[sample] ?? dryLevelValues[dryLevelValues.length - 1]),
            );
        const resultLeft = left * dryLevel + wetMid + wetSide * width;
        const resultRight = right * dryLevel + wetMid - wetSide * width;
        outputLeft[sample] = Number.isFinite(resultLeft) ? resultLeft : 0;
        outputRight[sample] = Number.isFinite(resultRight) ? resultRight : 0;
      }
    }

    private tempoPredelay(milliseconds: number, bpm: number): number {
      const index = Math.max(
        0,
        Math.min(tempoDivisions.length - 1, Math.round((milliseconds / 500) * 7)),
      );
      return (tempoDivisions[index] * 60 * 1000) / Math.max(30, bpm);
    }

    _process(
      startSample: number,
      endSample: number,
      inputs: Float32Array[][],
      outputs: Float32Array[][],
    ): void {
      const input = inputs[0];
      const output = outputs[0];
      if (!output?.[0]) return;
      const inputLeft = input?.[0];
      const inputRight = input?.[1] ?? inputLeft;
      const outputLeft = output[0];
      const outputRight = output[1] ?? outputLeft;
      const parameters = this._parameterInterpolators;
      const modeValues = parameters.mode.values;
      const lowCutValues = parameters.low_cut.values;
      const highCutValues = parameters.high_cut.values;
      const tempoSyncValues = parameters.tempo_sync.values;
      const predelayValues = parameters.predelay_ms.values;
      const tempoValues = parameters.tempo_bpm.values;
      const roomSizeValues = parameters.room_size.values;
      const diffusionValues = parameters.diffusion.values;
      const decayValues = parameters.decay_s.values;
      const dampingValues = parameters.high_damping.values;
      const crossoverValues = parameters.bass_crossover.values;
      const bassMultiplierValues = parameters.bass_multiplier.values;
      const modulationDepthValues = parameters.mod_depth.values;
      const modulationRateValues = parameters.mod_rate.values;
      const earlyLevelValues = parameters.early_level.values;
      const wetLevelValues = parameters.wet_level.values;
      const separationValues = parameters.stereo_separation.values;
      const dryLevelValues = parameters.dry_level.values;
      const topologyIsConstant =
        (modeValues.length === 1 || parameters.mode.done === true) &&
        (lowCutValues.length === 1 || parameters.low_cut.done === true) &&
        (highCutValues.length === 1 || parameters.high_cut.done === true) &&
        (tempoSyncValues.length === 1 || parameters.tempo_sync.done === true) &&
        (predelayValues.length === 1 || parameters.predelay_ms.done === true) &&
        (tempoValues.length === 1 || parameters.tempo_bpm.done === true) &&
        (roomSizeValues.length === 1 || parameters.room_size.done === true) &&
        (diffusionValues.length === 1 || parameters.diffusion.done === true) &&
        (decayValues.length === 1 || parameters.decay_s.done === true) &&
        (dampingValues.length === 1 || parameters.high_damping.done === true) &&
        (crossoverValues.length === 1 || parameters.bass_crossover.done === true) &&
        (bassMultiplierValues.length === 1 || parameters.bass_multiplier.done === true);
      const performanceParametersAreConstant =
        (modulationDepthValues.length === 1 || parameters.mod_depth.done === true) &&
        (modulationRateValues.length === 1 || parameters.mod_rate.done === true) &&
        (earlyLevelValues.length === 1 || parameters.early_level.done === true) &&
        (wetLevelValues.length === 1 || parameters.wet_level.done === true) &&
        (separationValues.length === 1 || parameters.stereo_separation.done === true) &&
        (dryLevelValues.length === 1 || parameters.dry_level.done === true);
      if (topologyIsConstant && performanceParametersAreConstant) {
        this.processConstant(
          startSample,
          endSample,
          inputLeft,
          inputRight,
          outputLeft,
          outputRight,
        );
        return;
      }
      if (topologyIsConstant) {
        this.processStableTopology(
          startSample,
          endSample,
          inputLeft,
          inputRight,
          outputLeft,
          outputRight,
        );
        return;
      }
      for (let sample = startSample; sample < endSample; sample += 1) {
        const left = inputLeft?.[sample] ?? 0;
        const right = inputRight?.[sample] ?? left;
        const sideMode = this.interpolated(modeValues, sample) >= 0.5;
        const selected = sideMode ? (left - right) * 0.5 : (left + right) * 0.5;
        const lowCut = Math.max(
          20,
          Math.min(scope.sampleRate * 0.42, this.interpolated(lowCutValues, sample)),
        );
        const highCut = Math.max(
          lowCut + 20,
          Math.min(scope.sampleRate * 0.46, this.interpolated(highCutValues, sample)),
        );
        const lowCutCoefficient = 1 - Math.exp((-Math.PI * 2 * lowCut) / scope.sampleRate);
        const highCutCoefficient = 1 - Math.exp((-Math.PI * 2 * highCut) / scope.sampleRate);
        this.preHighpassLow += lowCutCoefficient * (selected - this.preHighpassLow);
        const highPassed = selected - this.preHighpassLow;
        this.preLowpass += highCutCoefficient * (highPassed - this.preLowpass);

        const tempoSync = this.interpolated(tempoSyncValues, sample) >= 0.5;
        const rawPredelay = this.interpolated(predelayValues, sample);
        const predelayMs = tempoSync
          ? this.tempoPredelay(rawPredelay, this.interpolated(tempoValues, sample))
          : rawPredelay;
        const predelaySamples = Math.min(
          this.predelay.length - 2,
          (predelayMs * scope.sampleRate) / 1000,
        );
        this.predelay[this.predelayWrite] = this.preLowpass;
        const lateInput = this.readDelay(this.predelay, this.predelayWrite, predelaySamples);

        const roomSize = Math.max(0, Math.min(1, this.interpolated(roomSizeValues, sample)));
        const diffusion = Math.max(0, Math.min(1, this.interpolated(diffusionValues, sample)));
        const sizeScale = 0.48 + roomSize * 1.52;
        const diffusionCoefficient = 0.12 + diffusion * 0.7;
        const diffuseA = this.allpass(
          lateInput,
          this.allpassA,
          this.allpassAWrite,
          ((3.1 + roomSize * 8.7) * scope.sampleRate) / 1000,
          diffusionCoefficient,
        );
        const diffuseB = this.allpass(
          diffuseA,
          this.allpassB,
          this.allpassBWrite,
          ((1.7 + roomSize * 5.1) * scope.sampleRate) / 1000,
          diffusionCoefficient * 0.86,
        );
        this.allpassAWrite =
          this.allpassAWrite + 1 === this.allpassA.length ? 0 : this.allpassAWrite + 1;
        this.allpassBWrite =
          this.allpassBWrite + 1 === this.allpassB.length ? 0 : this.allpassBWrite + 1;

        const decay = Math.max(0.2, this.interpolated(decayValues, sample));
        const damping = Math.max(0, Math.min(1, this.interpolated(dampingValues, sample)));
        const dampingCutoff =
          damping >= 0.995 ? scope.sampleRate * 0.46 : 900 * 22 ** damping;
        const dampingCoefficient =
          1 - Math.exp((-Math.PI * 2 * dampingCutoff) / scope.sampleRate);
        const crossover = Math.max(80, this.interpolated(crossoverValues, sample));
        const crossoverCoefficient =
          1 - Math.exp((-Math.PI * 2 * crossover) / scope.sampleRate);
        const bassMultiplier = Math.max(
          0.25,
          Math.min(2, this.interpolated(bassMultiplierValues, sample)),
        );
        const modDepth = Math.max(
          0,
          Math.min(1, this.interpolated(modulationDepthValues, sample)),
        );
        const modRate = Math.max(0.05, this.interpolated(modulationRateValues, sample));
        this.modulationPhase += (Math.PI * 2 * modRate) / scope.sampleRate;
        if (this.modulationPhase >= Math.PI * 2) this.modulationPhase -= Math.PI * 2;
        const modulationSine = Math.sin(this.modulationPhase);
        const modulationCosine = Math.cos(this.modulationPhase);

        let lateLeft = 0;
        let lateRight = 0;
        for (let index = 0; index < this.combs.length; index += 1) {
          const buffer = this.combs[index];
          const write = this.combWrites[index];
          const delayMs = baseDelays[index] * sizeScale;
          const modulation =
            (modulationSine * modulationOffsetCosines[index] +
              modulationCosine * modulationOffsetSines[index]) *
            modDepth *
            1.8;
          const delaySamples = ((delayMs + modulation) * scope.sampleRate) / 1000;
          const delayed = this.readDelay(buffer, write, delaySamples);
          this.dampingStates[index] += dampingCoefficient * (delayed - this.dampingStates[index]);
          const damped = this.dampingStates[index];
          this.bassStates[index] += crossoverCoefficient * (damped - this.bassStates[index]);
          const low = this.bassStates[index];
          const high = damped - low;
          const feedbackHigh = feedbackGain(delayMs, decay);
          const feedbackLow = feedbackGain(delayMs, decay * bassMultiplier);
          const feedback = Math.max(
            -0.995,
            Math.min(0.995, high * feedbackHigh + low * feedbackLow),
          );
          const density = index < 2 ? 1 : 0.2 + diffusion * 0.8;
          buffer[write] = diffuseB * (0.22 + diffusion * 0.12) + feedback;
          this.combWrites[index] = write + 1 === buffer.length ? 0 : write + 1;
          const polarity = index % 4 < 2 ? 1 : -1;
          if (index % 2 === 0) lateLeft += delayed * density * polarity;
          else lateRight += delayed * density * polarity;
        }
        lateLeft *= 0.28;
        lateRight *= 0.28;

        let earlyLeft = 0;
        let earlyRight = 0;
        for (let index = 0; index < earlyTaps.length; index += 1) {
          const tap = predelaySamples + (earlyTaps[index] * sizeScale * scope.sampleRate) / 1000;
          const reflection =
            this.readDelay(this.predelay, this.predelayWrite, tap) * earlyTapGains[index];
          if (index % 2 === 0) earlyLeft += reflection;
          else earlyRight += reflection;
        }
        this.predelayWrite =
          this.predelayWrite + 1 === this.predelay.length ? 0 : this.predelayWrite + 1;

        const earlyLevel = Math.max(0, Math.min(1, this.interpolated(earlyLevelValues, sample)));
        const wetLevel = Math.max(0, Math.min(1, this.interpolated(wetLevelValues, sample)));
        let wetLeft = earlyLeft * earlyLevel * 0.42 + lateLeft * wetLevel;
        let wetRight = earlyRight * earlyLevel * 0.42 + lateRight * wetLevel;
        if (sideMode) {
          const side = (wetLeft - wetRight) * 0.5;
          wetLeft = side;
          wetRight = -side;
        }
        const wetMid = (wetLeft + wetRight) * 0.5;
        const wetSide = (wetLeft - wetRight) * 0.5;
        const width = 2 ** Math.max(-1, Math.min(1, this.interpolated(separationValues, sample)));
        const dry = Math.max(0, Math.min(1, this.interpolated(dryLevelValues, sample)));
        const resultLeft = left * dry + wetMid + wetSide * width;
        const resultRight = right * dry + wetMid - wetSide * width;
        outputLeft[sample] = Number.isFinite(resultLeft) ? resultLeft : 0;
        outputRight[sample] = Number.isFinite(resultRight) ? resultRight : 0;
      }
    }
  }

  scope.registerProcessor(moduleId, GridlineReverbProcessor);
}
