interface FractureProcessorShape {
  _parameterInterpolators: Record<string, { values: Float32Array }>;
  port: MessagePort;
}

export default function getFractureProcessor(moduleId: string): void {
  const scope = globalThis as unknown as {
    sampleRate: number;
    registerProcessor: (
      name: string,
      processor: new (options: AudioWorkletNodeOptions) => unknown,
    ) => void;
    webAudioModules: {
      getModuleScope: (id: string) => {
        WamProcessor: new (options: AudioWorkletNodeOptions) => FractureProcessorShape;
        WamParameterInfo: new (id: string, config: Record<string, unknown>) => unknown;
      };
    };
  };
  const moduleScope = scope.webAudioModules.getModuleScope(moduleId);
  const BaseProcessor = moduleScope.WamProcessor;
  const ParameterInfo = moduleScope.WamParameterInfo;
  const bands = 8;
  const historySize = 65536;
  const tau = Math.PI * 2;

  class FractureProcessor extends BaseProcessor {
    private readonly crossoverState1 = new Float64Array(14);
    private readonly crossoverState2 = new Float64Array(14);
    private readonly bandScratch = [new Float64Array(8), new Float64Array(8)];
    private readonly lastInput = new Float64Array(2);
    private readonly phase = new Float64Array(16);
    private readonly algorithmMemory = new Float64Array(16);
    private readonly slewMemory = new Float64Array(16);
    private readonly noiseFilter = new Float64Array(16);
    private readonly holdValue = new Float64Array(16);
    private readonly holdCounter = new Int32Array(16);
    private readonly noiseSeed = new Uint32Array(16);
    private readonly history = Array.from({ length: 16 }, () => new Float32Array(historySize));
    private readonly historyWrite = new Uint32Array(16);
    private readonly historyFilled = new Uint32Array(16);
    private readonly replayPosition = new Int32Array(16);
    private readonly replayRemaining = new Int32Array(16);
    private readonly filterState = new Float64Array(16);
    private readonly compressorEnvelope = new Float64Array(2);
    private readonly compressorGain = new Float64Array(2).fill(1);
    private readonly sidechainLow = new Float64Array(2);
    private readonly feedbackEnvelope = new Float64Array(2);
    private readonly feedbackSample = new Float64Array(2);
    private readonly dcInput = new Float64Array(2);
    private readonly dcOutput = new Float64Array(2);
    private readonly agcInput = new Float64Array(2);
    private readonly agcOutput = new Float64Array(2);

    constructor(options: AudioWorkletNodeOptions) {
      super(options);
      this.resetDspState();
      this.port.addEventListener("message", (event: MessageEvent) => {
        const message = event.data as { type?: string; id?: number };
        if (message.type !== "gridline-fracture-reset") return;
        this.resetDspState();
        this.port.postMessage({ type: "gridline-fracture-reset-complete", id: message.id });
      });
    }

    private resetDspState(): void {
      this.crossoverState1.fill(0);
      this.crossoverState2.fill(0);
      this.bandScratch[0].fill(0);
      this.bandScratch[1].fill(0);
      this.lastInput.fill(0);
      this.phase.fill(0);
      this.algorithmMemory.fill(0);
      this.slewMemory.fill(0);
      this.noiseFilter.fill(0);
      this.holdValue.fill(0);
      this.holdCounter.fill(0);
      this.history.forEach((line) => line.fill(0));
      this.historyWrite.fill(0);
      this.historyFilled.fill(0);
      this.replayPosition.fill(0);
      this.replayRemaining.fill(0);
      this.filterState.fill(0);
      this.compressorEnvelope.fill(0);
      this.compressorGain.fill(1);
      this.sidechainLow.fill(0);
      this.feedbackEnvelope.fill(0);
      this.feedbackSample.fill(0);
      this.dcInput.fill(0);
      this.dcOutput.fill(0);
      this.agcInput.fill(0);
      this.agcOutput.fill(0);
      for (let index = 0; index < this.noiseSeed.length; index += 1) {
        this.noiseSeed[index] = (0x9e3779b9 ^ ((index + 1) * 0x85ebca6b)) >>> 0;
      }
    }

    _generateWamParameterInfo(): Record<string, unknown> {
      const result: Record<string, unknown> = {};
      const add = (
        id: string,
        label: string,
        defaultValue: number,
        minValue: number,
        maxValue: number,
        units = "",
        discreteStep = 0,
      ) => {
        result[id] = new ParameterInfo(id, {
          label,
          defaultValue,
          minValue,
          maxValue,
          units,
          discreteStep,
        });
      };
      add("mode", "Engine mode", 0, 0, 1, "", 1);
      add("band_count", "Band count", 4, 1, 8, "bands", 1);
      add("input_gain", "Input", 0, -40, 12, "dB");
      add("oversampling", "Oversampling", 1, 0, 2, "", 1);
      add("engine_mix", "Engine mix", 100, 0, 100, "%");
      add("filter_type", "Filter type", 0, 0, 11, "", 1);
      add("filter_cutoff", "Filter cutoff", 12000, 20, 20000, "Hz");
      add("filter_resonance", "Filter resonance", 0.71, 0.1, 12, "Q");
      add("compressor_enabled", "Compressor", 1, 0, 1, "", 1);
      add("compressor_threshold", "Compressor threshold", -18, -60, 0, "dB");
      add("compressor_ratio", "Compressor ratio", 4, 1, 20, ":1");
      add("compressor_attack", "Compressor attack", 8, 0.1, 100, "ms");
      add("compressor_release", "Compressor release", 120, 10, 1000, "ms");
      add("compressor_makeup", "Compressor makeup", 3, 0, 30, "dB");
      add("sidechain_hpf", "Sidechain high-pass", 90, 20, 1000, "Hz");
      add("feedback_amount", "Feedback amount", 0, 0, 95, "%");
      add("feedback_attack", "Feedback attack", 20, 0.1, 1000, "ms");
      add("feedback_decay", "Feedback decay", 350, 10, 2000, "ms");
      add("agc_enabled", "Auto gain", 0, 0, 1, "", 1);
      add("dc_block", "DC block", 1, 0, 1, "", 1);
      add("bypass", "Bypass", 0, 0, 1, "", 1);
      add("output_gain", "Output", -3, -60, 12, "dB");
      const crossoverDefaults = [120, 350, 900, 2200, 5200, 10000, 16000];
      for (let index = 0; index < 7; index += 1) {
        add(
          `crossover_${index + 1}`,
          `Crossover ${index + 1}`,
          crossoverDefaults[index],
          60,
          20000,
          "Hz",
        );
      }
      const algorithmDefaults = [2, 16, 25, 6, 14, 30, 37, 19];
      for (let band = 1; band <= bands; band += 1) {
        add(
          `band_${band}_algorithm`,
          `Band ${band} algorithm`,
          algorithmDefaults[band - 1],
          0,
          37,
          "",
          1,
        );
        add(`band_${band}_control_a`, `Band ${band} control A`, 42, 0, 100, "%");
        add(`band_${band}_control_b`, `Band ${band} control B`, 50, 0, 100, "%");
        add(`band_${band}_control_c`, `Band ${band} control C`, 50, 0, 100, "%");
        add(`band_${band}_gain`, `Band ${band} gain`, 0, -80, 12, "dB");
        add(`band_${band}_mute`, `Band ${band} mute`, 0, 0, 1, "", 1);
        add(`band_${band}_solo`, `Band ${band} solo`, 0, 0, 1, "", 1);
      }
      return result;
    }

    private read(id: string, sample: number): number {
      const values = this._parameterInterpolators[id]?.values;
      return values?.[sample] ?? values?.[0] ?? 0;
    }

    private random(stateIndex: number): number {
      let value = this.noiseSeed[stateIndex] || 1;
      value ^= value << 13;
      value ^= value >>> 17;
      value ^= value << 5;
      this.noiseSeed[stateIndex] = value >>> 0;
      return (this.noiseSeed[stateIndex] / 0xffffffff) * 2 - 1;
    }

    private shape(
      algorithm: number,
      input: number,
      a: number,
      b: number,
      c: number,
      band: number,
      channel: number,
      effectiveRate: number,
    ): number {
      const stateIndex = band * 2 + channel;
      const drive = 1 + a * a * 99;
      const offset = b * 2 - 1;
      const x = Math.max(-8, Math.min(8, input));
      let output = x;
      switch (algorithm) {
        case 0:
          return x;
        case 1:
          output = Math.sign(x) * (1 - Math.exp(-Math.abs(x) * (1 + a * 18)));
          break;
        case 2:
          output = Math.tanh(x * (1 + a * 12)) / Math.tanh(1 + a * 12);
          break;
        case 3: {
          const gated = Math.abs(x) < b * 0.08 ? 0 : x;
          const amount = 1 + a * 18;
          output = Math.max(-1.2, Math.min(1.2, gated * amount - (gated * amount) ** 3 * 0.18));
          break;
        }
        case 4: {
          const gain = 1 + a * 9;
          const low = 0.01 + b * 1.49;
          const high = 0.01 + c * 1.49;
          output = Math.max(-low, Math.min(high, x * gain));
          break;
        }
        case 5:
          output = Math.sin(x * (1 + a * 38));
          break;
        case 6: {
          const interval = Math.max(1, Math.round(1 + a * a * 96));
          if (this.holdCounter[stateIndex] <= 0) {
            this.holdValue[stateIndex] = x;
            this.holdCounter[stateIndex] = interval;
          }
          this.holdCounter[stateIndex] -= 1;
          const bits = Math.max(1, Math.round(16 - b * 15));
          const steps = 2 ** bits;
          output = Math.round(this.holdValue[stateIndex] * steps) / steps;
          if (this.random(stateIndex) > 1 - c * 0.2) output *= -1;
          break;
        }
        case 7: {
          this.phase[stateIndex] =
            (this.phase[stateIndex] + (tau * (40 + b * 800)) / effectiveRate) % tau;
          const sine = Math.sin(this.phase[stateIndex]);
          const modulator = sine * (1 - c) + Math.sign(sine) * c;
          output = x * (1 - a) + x * modulator * a;
          break;
        }
        case 8: {
          const frequency = 50 * 60 ** b;
          const alpha =
            1 - Math.exp((-tau * Math.min(frequency, effectiveRate * 0.4)) / effectiveRate);
          this.noiseFilter[stateIndex] +=
            alpha * (this.random(stateIndex) - this.noiseFilter[stateIndex]);
          const narrow = this.random(stateIndex) - this.noiseFilter[stateIndex] * (0.5 + c * 0.49);
          output = x * (1 - a) + x * narrow * a * 2;
          break;
        }
        case 9:
          output = x * a + Math.max(0, x) * b + Math.abs(x) * (c * 2 - 1);
          break;
        case 10:
          output = x + Math.sin(x * (1 + b * 34)) * a;
          break;
        case 11: {
          const reflected = offset < 0 ? -Math.abs(x) : Math.abs(x);
          output = x * (1 - Math.abs(offset)) + reflected * Math.abs(offset);
          output = Math.tanh(output * (1 + a * 8)) / (1 + a * 0.5);
          break;
        }
        case 12: {
          const wet = Math.tanh(x * (1 + a * 9) + b * 0.22) - Math.tanh(b * 0.22);
          output = x * (1 - c) + wet * c;
          break;
        }
        case 13: {
          const buffer = this.history[stateIndex];
          const write = this.historyWrite[stateIndex] % historySize;
          buffer[write] = x;
          this.historyWrite[stateIndex] = (write + 1) % historySize;
          this.historyFilled[stateIndex] = Math.min(
            historySize,
            this.historyFilled[stateIndex] + 1,
          );
          if (Math.abs(x) > a && this.replayRemaining[stateIndex] <= 0) {
            this.replayPosition[stateIndex] = write;
            this.replayRemaining[stateIndex] = Math.max(
              8,
              Math.round((0.015 + b * 0.18) * effectiveRate),
            );
          }
          if (Math.abs(x) <= a && this.replayRemaining[stateIndex] > 0) {
            output =
              buffer[(this.replayPosition[stateIndex] + historySize) % historySize] *
              (0.25 + c * 1.75);
            this.replayPosition[stateIndex] -= 1;
            this.replayRemaining[stateIndex] -= 1;
          }
          break;
        }
        case 14:
          output = Math.tanh(x * drive);
          break;
        case 15:
          output = Math.tanh(x * drive + offset * 0.8) - Math.tanh(offset * 0.8);
          break;
        case 16:
          output = Math.atan(x * drive) / Math.atan(drive);
          break;
        case 17: {
          const driven = x * (1 + a * 44);
          output = driven / (1 + b * driven * driven * 3);
          break;
        }
        case 18: {
          const driven = x * (1 + a * 84);
          output = driven / (Math.abs(driven) + 0.05 + b * 1.95);
          break;
        }
        case 19:
          output = Math.sin(x * drive);
          break;
        case 20: {
          const hardness = 1 + b * 19;
          const driven = x * (1 + a * 24);
          output =
            (Math.sign(driven) *
              Math.abs(Math.atan(Math.abs(driven) ** hardness)) ** (1 / hardness)) /
            (Math.PI / 2) ** (1 / hardness);
          break;
        }
        case 21: {
          const driven = x * (1 + a * 47);
          const absolute = Math.abs(driven);
          output = (driven * (absolute + 1)) / (driven * driven + 1.15 * absolute + 1);
          break;
        }
        case 22: {
          const driven = x * (1 + a * 36);
          output = Math.max(-0.82, Math.min(0.82, Math.atan(driven) * 0.86));
          break;
        }
        case 23: {
          const driven = x * (1 + a * 10);
          output = driven <= -1 ? -2 / 3 : driven >= 1 ? 2 / 3 : driven - driven ** 3 / 3;
          break;
        }
        case 24: {
          const driven = Math.max(-1.5, Math.min(1.5, x * drive + offset));
          output = driven - driven ** 3 / 3 - (offset - offset ** 3 / 3);
          break;
        }
        case 25: {
          let folded = x * (1 + a * 20) + offset;
          folded = ((((folded + 1) % 4) + 4) % 4) - 1;
          output = folded > 1 ? 2 - folded : folded;
          break;
        }
        case 26: {
          const order = 2 + Math.round(a * 5);
          let t0 = 1;
          let t1 = Math.max(-1, Math.min(1, x * (1 + b * 8)));
          for (let n = 2; n <= order; n += 1) {
            const next = 2 * t1 * Math.max(-1, Math.min(1, x * (1 + b * 8))) - t0;
            t0 = t1;
            t1 = next;
          }
          output = t1;
          break;
        }
        case 27: {
          const bits = 8 + Math.round(c * 8);
          const maximum = 2 ** (bits - 1) - 1;
          const integer = Math.max(-maximum, Math.min(maximum, Math.round(x * maximum)));
          const mask = Math.round(b * maximum);
          const operation = Math.min(2, Math.floor(a * 3));
          const result =
            operation === 0 ? integer ^ mask : operation === 1 ? integer & mask : integer | mask;
          output = result / maximum;
          break;
        }
        case 28: {
          const difference = x - this.slewMemory[stateIndex];
          const limit = difference >= 0 ? 0.000001 + a * a * 0.08 : 0.000001 + b * b * 0.08;
          this.slewMemory[stateIndex] += Math.max(-limit, Math.min(limit, difference));
          output = this.slewMemory[stateIndex];
          break;
        }
        case 29: {
          this.phase[stateIndex] =
            (this.phase[stateIndex] + (20 + a * a * 4000) / effectiveRate) % 1;
          output = this.phase[stateIndex] > b + x * 0.25 ? x : -x;
          break;
        }
        case 30: {
          const driven = x * (1 + a * 19);
          const positive = 0.25 + (1 - b) * 0.75;
          const negative = 0.25 + b * 0.75;
          output =
            driven >= 0
              ? Math.tanh(driven / positive) * positive
              : Math.tanh(driven / negative) * negative;
          break;
        }
        case 31: {
          const feedback = this.algorithmMemory[stateIndex] * b * 4;
          output = Math.sin(x * (1 + a * 30) + feedback);
          this.algorithmMemory[stateIndex] = output;
          break;
        }
        case 32: {
          let real = x * (0.2 + b * 1.8);
          let imaginary = 0;
          const iterations = 1 + Math.round(a * 9);
          for (let iteration = 0; iteration < iterations; iteration += 1) {
            const nextReal = real * real - imaginary * imaginary + x;
            imaginary = 2 * real * imaginary + x * 0.2;
            real = nextReal;
            if (real * real + imaginary * imaginary > 4 + b * 28) break;
          }
          output = Math.tanh(real);
          break;
        }
        case 33: {
          const threshold = a;
          const chance = b * b;
          output = Math.abs(x) < threshold && this.random(stateIndex) > 1 - chance ? 0 : x;
          break;
        }
        case 34: {
          const exponent = x >= 0 ? 0.2 + a * 4.8 : 0.2 + b * 4.8;
          output = Math.sign(x) * Math.abs(x) ** exponent;
          break;
        }
        case 35: {
          const phase = Math.asin(Math.max(-1, Math.min(1, x)));
          output = Math.sin(
            phase + a * 3 * Math.sin(phase * 2 + this.algorithmMemory[stateIndex] * b),
          );
          this.algorithmMemory[stateIndex] = output;
          break;
        }
        case 36: {
          const buffer = this.history[stateIndex];
          const write = this.historyWrite[stateIndex] % historySize;
          buffer[write] = x;
          this.historyWrite[stateIndex] = (write + 1) % historySize;
          this.historyFilled[stateIndex] = Math.min(
            historySize,
            this.historyFilled[stateIndex] + 1,
          );
          const requestedGrain = Math.max(
            1,
            Math.min(historySize - 1, Math.round((0.001 + a * 0.099) * effectiveRate)),
          );
          const grain = Math.max(1, Math.min(requestedGrain, this.historyFilled[stateIndex]));
          const trigger = Math.max(8, Math.round((0.005 + (1 - b) * 0.495) * effectiveRate));
          if (this.holdCounter[stateIndex] <= 0) {
            this.replayPosition[stateIndex] = (write - grain + 1 + historySize) % historySize;
            this.replayRemaining[stateIndex] = grain;
            this.holdCounter[stateIndex] = trigger;
          }
          this.holdCounter[stateIndex] -= 1;
          if (this.replayRemaining[stateIndex] > 0) {
            const progress = 1 - this.replayRemaining[stateIndex] / grain;
            output =
              buffer[this.replayPosition[stateIndex] % historySize] * Math.exp(-progress * c * 5);
            this.replayPosition[stateIndex] = (this.replayPosition[stateIndex] + 1) % historySize;
            this.replayRemaining[stateIndex] -= 1;
          }
          break;
        }
        case 37: {
          const frequency = 200 * 75 ** a;
          const alpha =
            1 - Math.exp((-tau * Math.min(frequency, effectiveRate * 0.42)) / effectiveRate);
          const noise = this.random(stateIndex);
          this.noiseFilter[stateIndex] += alpha * (noise - this.noiseFilter[stateIndex]);
          const high = noise - this.noiseFilter[stateIndex];
          output = x + high * b * Math.min(1, Math.abs(x) * 3);
          break;
        }
      }
      return Number.isFinite(output) ? Math.max(-16, Math.min(16, output)) : 0;
    }

    private splitBands(
      input: number,
      channel: number,
      bandCount: number,
      sample: number,
      effectiveRate: number,
    ): Float64Array {
      const scratch = this.bandScratch[channel];
      scratch.fill(0);
      let remainder = input;
      let previousCutoff = 40;
      for (let split = 0; split < bandCount - 1; split += 1) {
        const requested = this.read(`crossover_${split + 1}`, sample);
        const cutoff = Math.min(effectiveRate * 0.45, Math.max(previousCutoff * 1.06, requested));
        previousCutoff = cutoff;
        const alpha = 1 - Math.exp((-tau * cutoff) / effectiveRate);
        const stateIndex = split * 2 + channel;
        this.crossoverState1[stateIndex] += alpha * (remainder - this.crossoverState1[stateIndex]);
        this.crossoverState2[stateIndex] +=
          alpha * (this.crossoverState1[stateIndex] - this.crossoverState2[stateIndex]);
        const low = this.crossoverState2[stateIndex];
        scratch[split] = low;
        remainder -= low;
      }
      scratch[bandCount - 1] = remainder;
      return scratch;
    }

    private processEngines(
      input: number,
      channel: number,
      sample: number,
      effectiveRate: number,
    ): number {
      const bandCount = Math.max(1, Math.min(8, Math.round(this.read("band_count", sample))));
      const mix = Math.max(0, Math.min(1, this.read("engine_mix", sample) / 100));
      const serial = this.read("mode", sample) >= 0.5;
      let hasSolo = false;
      for (let band = 0; band < bandCount; band += 1) {
        if (this.read(`band_${band + 1}_solo`, sample) >= 0.5) hasSolo = true;
      }
      if (serial) {
        let processed = input;
        for (let band = 0; band < bandCount; band += 1) {
          const mute = this.read(`band_${band + 1}_mute`, sample) >= 0.5;
          const solo = this.read(`band_${band + 1}_solo`, sample) >= 0.5;
          if (mute || (hasSolo && !solo)) continue;
          const algorithm = Math.round(this.read(`band_${band + 1}_algorithm`, sample));
          processed = this.shape(
            algorithm,
            processed,
            this.read(`band_${band + 1}_control_a`, sample) / 100,
            this.read(`band_${band + 1}_control_b`, sample) / 100,
            this.read(`band_${band + 1}_control_c`, sample) / 100,
            band,
            channel,
            effectiveRate,
          );
          processed *= 10 ** (this.read(`band_${band + 1}_gain`, sample) / 20);
        }
        return input + (processed - input) * mix;
      }
      const split = this.splitBands(input, channel, bandCount, sample, effectiveRate);
      let sum = 0;
      for (let band = 0; band < bandCount; band += 1) {
        const clean = split[band];
        const mute = this.read(`band_${band + 1}_mute`, sample) >= 0.5;
        const solo = this.read(`band_${band + 1}_solo`, sample) >= 0.5;
        if (mute || (hasSolo && !solo)) continue;
        const algorithm = Math.round(this.read(`band_${band + 1}_algorithm`, sample));
        const shaped = this.shape(
          algorithm,
          clean,
          this.read(`band_${band + 1}_control_a`, sample) / 100,
          this.read(`band_${band + 1}_control_b`, sample) / 100,
          this.read(`band_${band + 1}_control_c`, sample) / 100,
          band,
          channel,
          effectiveRate,
        );
        const gain = 10 ** (this.read(`band_${band + 1}_gain`, sample) / 20);
        sum += (clean + (shaped - clean) * mix) * gain;
      }
      return sum;
    }

    private outputFilter(
      input: number,
      channel: number,
      sample: number,
      effectiveRate: number,
    ): number {
      const type = Math.round(this.read("filter_type", sample));
      if (type === 0) return input;
      const cutoff = Math.max(
        20,
        Math.min(effectiveRate * 0.45, this.read("filter_cutoff", sample)),
      );
      const resonance = Math.max(
        0,
        Math.min(0.94, (this.read("filter_resonance", sample) - 0.1) / 12.7),
      );
      const alpha = 1 - Math.exp((-tau * cutoff) / effectiveRate);
      const base = channel * 8;
      const driven = input - this.filterState[base + 7] * resonance;
      this.filterState[base] += alpha * (driven - this.filterState[base]);
      this.filterState[base + 1] += alpha * (this.filterState[base] - this.filterState[base + 1]);
      this.filterState[base + 2] +=
        alpha * (this.filterState[base + 1] - this.filterState[base + 2]);
      this.filterState[base + 3] +=
        alpha * (this.filterState[base + 2] - this.filterState[base + 3]);
      const low2 = this.filterState[base + 1];
      const low4 = this.filterState[base + 3];
      const high2 = input - low2;
      const high4 = input - low4;
      const band2 = this.filterState[base] - low2;
      const band4 = this.filterState[base + 1] - low4;
      let output = input;
      if (type === 1) output = low2;
      else if (type === 2) output = low4;
      else if (type === 3) output = high2;
      else if (type === 4) output = high4;
      else if (type === 5) output = band2 * 2;
      else if (type === 6) output = band4 * 2.6;
      else if (type === 7) output = input - band2 * 2;
      else if (type === 8) output = Math.tanh(low4 * (1 + resonance * 2));
      else if (type === 9) output = Math.tanh(high4 * (1 + resonance * 2));
      else if (type === 10) output = Math.tanh(band4 * 3.2) + band2 * 0.35;
      else if (type === 11) output = low4 + band2 * (1.2 + resonance * 2.4);
      this.filterState[base + 7] = output;
      return output;
    }

    private compress(
      input: number,
      channel: number,
      sample: number,
      effectiveRate: number,
    ): number {
      if (this.read("compressor_enabled", sample) < 0.5) return input;
      const hpf = Math.max(20, Math.min(1000, this.read("sidechain_hpf", sample)));
      const hpfAlpha = 1 - Math.exp((-tau * hpf) / effectiveRate);
      this.sidechainLow[channel] += hpfAlpha * (input - this.sidechainLow[channel]);
      const detector = Math.abs(input - this.sidechainLow[channel]);
      const attack = Math.max(0.0001, this.read("compressor_attack", sample) / 1000);
      const release = Math.max(0.001, this.read("compressor_release", sample) / 1000);
      const coefficient =
        detector > this.compressorEnvelope[channel]
          ? 1 - Math.exp(-1 / (attack * effectiveRate))
          : 1 - Math.exp(-1 / (release * effectiveRate));
      this.compressorEnvelope[channel] +=
        coefficient * (detector - this.compressorEnvelope[channel]);
      const levelDb = 20 * Math.log10(Math.max(1e-9, this.compressorEnvelope[channel]));
      const threshold = this.read("compressor_threshold", sample);
      const ratio = Math.max(1, this.read("compressor_ratio", sample));
      const reductionDb =
        levelDb > threshold ? threshold + (levelDb - threshold) / ratio - levelDb : 0;
      const target = 10 ** ((reductionDb + this.read("compressor_makeup", sample)) / 20);
      this.compressorGain[channel] += coefficient * (target - this.compressorGain[channel]);
      return input * this.compressorGain[channel];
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
      for (let sample = startSample; sample < endSample; sample += 1) {
        const factor =
          this.read("oversampling", sample) < 0.5
            ? 1
            : this.read("oversampling", sample) < 1.5
              ? 2
              : 4;
        const effectiveRate = scope.sampleRate * factor;
        const inputGain = 10 ** (this.read("input_gain", sample) / 20);
        const outputGain = 10 ** (this.read("output_gain", sample) / 20);
        const bypass = this.read("bypass", sample) >= 0.5;
        for (let channel = 0; channel < output.length; channel += 1) {
          const dry = input?.[channel]?.[sample] ?? input?.[0]?.[sample] ?? 0;
          if (bypass) {
            output[channel][sample] = dry;
            this.lastInput[channel] = dry;
            continue;
          }
          const attackTime = Math.max(0.0001, this.read("feedback_attack", sample) / 1000);
          const decayTime = Math.max(0.001, this.read("feedback_decay", sample) / 1000);
          const envelopeTarget = Math.min(1, Math.abs(dry) * 4);
          const envelopeCoefficient =
            envelopeTarget > this.feedbackEnvelope[channel]
              ? 1 - Math.exp(-1 / (attackTime * scope.sampleRate))
              : 1 - Math.exp(-1 / (decayTime * scope.sampleRate));
          this.feedbackEnvelope[channel] +=
            envelopeCoefficient * (envelopeTarget - this.feedbackEnvelope[channel]);
          const feedback =
            this.feedbackSample[channel] *
            (this.read("feedback_amount", sample) / 100) *
            this.feedbackEnvelope[channel];
          let accumulated = 0;
          for (let substep = 0; substep < factor; substep += 1) {
            const fraction = (substep + 1) / factor;
            const interpolated =
              this.lastInput[channel] + (dry - this.lastInput[channel]) * fraction;
            let wet = this.processEngines(
              interpolated * inputGain + feedback,
              channel,
              sample,
              effectiveRate,
            );
            wet = this.outputFilter(wet, channel, sample, effectiveRate);
            wet = this.compress(wet, channel, sample, effectiveRate);
            accumulated += wet;
          }
          this.lastInput[channel] = dry;
          let wet = accumulated / factor;
          const envCoefficient = 1 - Math.exp(-1 / (0.08 * scope.sampleRate));
          this.agcInput[channel] += envCoefficient * (Math.abs(dry) - this.agcInput[channel]);
          this.agcOutput[channel] += envCoefficient * (Math.abs(wet) - this.agcOutput[channel]);
          if (this.read("agc_enabled", sample) >= 0.5) {
            const match = Math.max(
              0.125,
              Math.min(8, this.agcInput[channel] / Math.max(1e-5, this.agcOutput[channel])),
            );
            wet *= match;
          }
          wet *= outputGain;
          if (this.read("dc_block", sample) >= 0.5) {
            const blocked = wet - this.dcInput[channel] + 0.995 * this.dcOutput[channel];
            this.dcInput[channel] = wet;
            this.dcOutput[channel] = blocked;
            wet = blocked;
          }
          if (!Number.isFinite(wet)) wet = 0;
          wet = Math.max(-32, Math.min(32, wet));
          this.feedbackSample[channel] = wet;
          output[channel][sample] = wet;
        }
      }
    }
  }

  scope.registerProcessor(moduleId, FractureProcessor);
}
