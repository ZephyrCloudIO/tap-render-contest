interface TapeProcessorShape {
  _parameterInterpolators: Record<string, { values: Float32Array; done?: boolean }>;
  port: MessagePort;
}

type TapeParameterInterpolators = Record<string, { values: Float32Array; done?: boolean }>;
export default function getTapeMachineProcessor(moduleId: string): void {
  const scope = globalThis as unknown as {
    sampleRate: number;
    registerProcessor: (
      name: string,
      processor: new (options: AudioWorkletNodeOptions) => unknown,
    ) => void;
    webAudioModules: {
      getModuleScope: (id: string) => {
        WamProcessor: new (options: AudioWorkletNodeOptions) => TapeProcessorShape;
        WamParameterInfo: new (id: string, config: Record<string, unknown>) => unknown;
      };
    };
  };
  const moduleScope = scope.webAudioModules.getModuleScope(moduleId);
  const BaseProcessor = moduleScope.WamProcessor;
  const ParameterInfo = moduleScope.WamParameterInfo;
  class TapeMachineProcessor extends BaseProcessor {
    private readonly buffers = [new Float32Array(4096), new Float32Array(4096)];
    private readonly toneState = new Float64Array(2);
    private readonly postState = new Float64Array(2);
    private writeIndex = 0;
    private wowPhase = 0;
    private flutterPhase = 0;
    private noiseSeed = 0x12345678;

    constructor(options: AudioWorkletNodeOptions) {
      super(options);
      this.port.addEventListener("message", (event: MessageEvent) => {
        const message = event.data as { type?: string; id?: number };
        if (message.type !== "gridline-tape-machine-reset") return;
        for (const buffer of this.buffers) buffer.fill(0);
        this.toneState.fill(0);
        this.postState.fill(0);
        this.writeIndex = 0;
        this.wowPhase = 0;
        this.flutterPhase = 0;
        this.noiseSeed = 0x12345678;
        this.port.postMessage({ type: "gridline-tape-machine-reset-complete", id: message.id });
      });
    }

    _generateWamParameterInfo(): Record<string, unknown> {
      const info = (
        id: string,
        label: string,
        defaultValue: number,
        minValue: number,
        maxValue: number,
        units: string,
      ) =>
        new ParameterInfo(id, { label, defaultValue, minValue, maxValue, units, discreteStep: 0 });
      return {
        drive: info("drive", "Drive", 6, -12, 24, "dB"),
        saturation: info("saturation", "Saturation", 45, 0, 100, "%"),
        bias: info("bias", "Bias", 8, -100, 100, "%"),
        tone: info("tone", "Tone", 68, 0, 100, "%"),
        wow: info("wow", "Wow", 14, 0, 100, "%"),
        flutter: info("flutter", "Flutter", 11, 0, 100, "%"),
        noise: info("noise", "Hiss", -62, -80, -32, "dB"),
        mix: info("mix", "Mix", 100, 0, 100, "%"),
        output: info("output", "Output", -2, -18, 12, "dB"),
        degradeBits: info("degradeBits", "Degrade", 24, 4, 24, "bit"),
        degradePostFilter: info("degradePostFilter", "Post filter", 12600, 1000, 20000, "Hz"),
      };
    }
    private processConstant(
      startSample: number,
      endSample: number,
      input: Float32Array[] | undefined,
      output: Float32Array[],
      parameters: TapeParameterInterpolators,
    ): void {
      const drive = 10 ** (parameters.drive.values[0] / 20);
      const saturation = parameters.saturation.values[0] / 100;
      const bias = (parameters.bias.values[0] / 100) * 0.08;
      const toneFrequency = 1800 + (parameters.tone.values[0] / 100) ** 1.5 * 18200;
      const toneAlpha = 1 - Math.exp((-2 * Math.PI * toneFrequency) / scope.sampleRate);
      const wowDepth = (parameters.wow.values[0] / 100) * 0.0018 * scope.sampleRate;
      const flutterDepth = (parameters.flutter.values[0] / 100) * 0.00022 * scope.sampleRate;
      const mix = parameters.mix.values[0] / 100;
      const dryMix = 1 - mix;
      const bits = Math.max(4, Math.min(24, Math.round(parameters.degradeBits.values[0])));
      const steps = 2 ** Math.min(20, bits);
      const postFrequency = Math.max(1000, Math.min(20000, parameters.degradePostFilter.values[0]));
      const postAlpha = 1 - Math.exp((-2 * Math.PI * postFrequency) / scope.sampleRate);
      const hissGain = 10 ** (parameters.noise.values[0] / 20);
      const outputGain = 10 ** (parameters.output.values[0] / 20);
      const shapeDrive = 1 + saturation * 5;
      const centeredBias = Math.tanh(shapeDrive * bias);
      const wowIncrement = (2 * Math.PI * 0.38) / scope.sampleRate;
      const flutterIncrement = (2 * Math.PI * 6.15) / scope.sampleRate;
      const baseDelay = 0.004 * scope.sampleRate;
      const bufferLength = this.buffers[0].length;
      let writeIndex = this.writeIndex;
      let wowPhase = this.wowPhase;
      let flutterPhase = this.flutterPhase;
      let noiseSeed = this.noiseSeed;
      for (let index = startSample; index < endSample; index += 1) {
        const delaySamples =
          baseDelay + Math.sin(wowPhase) * wowDepth + Math.sin(flutterPhase) * flutterDepth;
        wowPhase += wowIncrement;
        flutterPhase += flutterIncrement;
        noiseSeed = (1664525 * noiseSeed + 1013904223) >>> 0;
        const hiss = (noiseSeed / 0xffffffff) * 2 - 1;
        for (let channel = 0; channel < output.length; channel += 1) {
          const dry = input?.[channel]?.[index] ?? input?.[0]?.[index] ?? 0;
          this.toneState[channel] += toneAlpha * (dry * drive - this.toneState[channel]);
          const shapedCore = Math.tanh(shapeDrive * (this.toneState[channel] + bias));
          const centered = shapedCore - centeredBias;
          const shaped = dry + saturation * (centered - dry);
          const buffer = this.buffers[channel];
          buffer[writeIndex] = shaped;
          let read = writeIndex - delaySamples;
          if (read < 0) read += bufferLength;
          const read0 = Math.floor(read);
          const read1 = read0 + 1 === bufferLength ? 0 : read0 + 1;
          const transported = buffer[read0] + (buffer[read1] - buffer[read0]) * (read - read0);
          const blended = dry * dryMix + transported * mix + hiss * hissGain;
          const degraded = Math.round(blended * steps) / steps;
          this.postState[channel] += postAlpha * (degraded - this.postState[channel]);
          output[channel][index] = this.postState[channel] * outputGain;
        }
        writeIndex += 1;
        if (writeIndex === bufferLength) writeIndex = 0;
      }
      this.writeIndex = writeIndex;
      this.wowPhase = wowPhase;
      this.flutterPhase = flutterPhase;
      this.noiseSeed = noiseSeed;
    }

    private processFullyAutomated(
      startSample: number,
      endSample: number,
      input: Float32Array[] | undefined,
      output: Float32Array[],
      parameters: TapeParameterInterpolators,
    ): void {
      const driveValues = parameters.drive.values;
      const saturationValues = parameters.saturation.values;
      const biasValues = parameters.bias.values;
      const toneValues = parameters.tone.values;
      const wowValues = parameters.wow.values;
      const flutterValues = parameters.flutter.values;
      const noiseValues = parameters.noise.values;
      const mixValues = parameters.mix.values;
      const outputValues = parameters.output.values;
      const bitsValues = parameters.degradeBits.values;
      const postFilterValues = parameters.degradePostFilter.values;
      const wowIncrement = (2 * Math.PI * 0.38) / scope.sampleRate;
      const flutterIncrement = (2 * Math.PI * 6.15) / scope.sampleRate;
      const baseDelay = 0.004 * scope.sampleRate;
      const bufferLength = this.buffers[0].length;
      let writeIndex = this.writeIndex;
      let wowPhase = this.wowPhase;
      let flutterPhase = this.flutterPhase;
      let noiseSeed = this.noiseSeed;
      for (let index = startSample; index < endSample; index += 1) {
        const drive = 10 ** ((driveValues[index] ?? driveValues[0]) / 20);
        const saturation = (saturationValues[index] ?? saturationValues[0]) / 100;
        const bias = ((biasValues[index] ?? biasValues[0]) / 100) * 0.08;
        const toneFrequency = 1800 + ((toneValues[index] ?? toneValues[0]) / 100) ** 1.5 * 18200;
        const toneAlpha = 1 - Math.exp((-2 * Math.PI * toneFrequency) / scope.sampleRate);
        const wowDepth = ((wowValues[index] ?? wowValues[0]) / 100) * 0.0018 * scope.sampleRate;
        const flutterDepth =
          ((flutterValues[index] ?? flutterValues[0]) / 100) * 0.00022 * scope.sampleRate;
        const delaySamples =
          baseDelay + Math.sin(wowPhase) * wowDepth + Math.sin(flutterPhase) * flutterDepth;
        wowPhase += wowIncrement;
        flutterPhase += flutterIncrement;
        const mix = (mixValues[index] ?? mixValues[0]) / 100;
        const bits = Math.max(4, Math.min(24, Math.round(bitsValues[index] ?? bitsValues[0])));
        const steps = 2 ** Math.min(20, bits);
        const postFrequency = Math.max(
          1000,
          Math.min(20000, postFilterValues[index] ?? postFilterValues[0]),
        );
        const postAlpha = 1 - Math.exp((-2 * Math.PI * postFrequency) / scope.sampleRate);
        const hissGain = 10 ** ((noiseValues[index] ?? noiseValues[0]) / 20);
        const outputGain = 10 ** ((outputValues[index] ?? outputValues[0]) / 20);
        const shapeDrive = 1 + saturation * 5;
        const centeredBias = Math.tanh(shapeDrive * bias);
        noiseSeed = (1664525 * noiseSeed + 1013904223) >>> 0;
        const hiss = (noiseSeed / 0xffffffff) * 2 - 1;
        for (let channel = 0; channel < output.length; channel += 1) {
          const dry = input?.[channel]?.[index] ?? input?.[0]?.[index] ?? 0;
          this.toneState[channel] += toneAlpha * (dry * drive - this.toneState[channel]);
          const shapedCore = Math.tanh(shapeDrive * (this.toneState[channel] + bias));
          const centered = shapedCore - centeredBias;
          const shaped = dry + saturation * (centered - dry);
          const buffer = this.buffers[channel];
          buffer[writeIndex] = shaped;
          let read = writeIndex - delaySamples;
          if (read < 0) read += bufferLength;
          const read0 = Math.floor(read);
          const read1 = read0 + 1 === bufferLength ? 0 : read0 + 1;
          const transported = buffer[read0] + (buffer[read1] - buffer[read0]) * (read - read0);
          const blended = dry * (1 - mix) + transported * mix + hiss * hissGain;
          const degraded = Math.round(blended * steps) / steps;
          this.postState[channel] += postAlpha * (degraded - this.postState[channel]);
          output[channel][index] = this.postState[channel] * outputGain;
        }
        writeIndex += 1;
        if (writeIndex === bufferLength) writeIndex = 0;
      }
      this.writeIndex = writeIndex;
      this.wowPhase = wowPhase;
      this.flutterPhase = flutterPhase;
      this.noiseSeed = noiseSeed;
    }

    private processPartiallyAutomated(
      startSample: number,
      endSample: number,
      input: Float32Array[] | undefined,
      output: Float32Array[],
      parameters: TapeParameterInterpolators,
    ): void {
      const driveValues = parameters.drive.values;
      const saturationValues = parameters.saturation.values;
      const biasValues = parameters.bias.values;
      const toneValues = parameters.tone.values;
      const wowValues = parameters.wow.values;
      const flutterValues = parameters.flutter.values;
      const noiseValues = parameters.noise.values;
      const mixValues = parameters.mix.values;
      const outputValues = parameters.output.values;
      const bitsValues = parameters.degradeBits.values;
      const postFilterValues = parameters.degradePostFilter.values;
      const driveIsConstant = driveValues.length === 1 || parameters.drive.done === true;
      const saturationIsConstant =
        saturationValues.length === 1 || parameters.saturation.done === true;
      const biasIsConstant = biasValues.length === 1 || parameters.bias.done === true;
      const toneIsConstant = toneValues.length === 1 || parameters.tone.done === true;
      const wowIsConstant = wowValues.length === 1 || parameters.wow.done === true;
      const flutterIsConstant = flutterValues.length === 1 || parameters.flutter.done === true;
      const noiseIsConstant = noiseValues.length === 1 || parameters.noise.done === true;
      const mixIsConstant = mixValues.length === 1 || parameters.mix.done === true;
      const outputIsConstant = outputValues.length === 1 || parameters.output.done === true;
      const bitsAreConstant = bitsValues.length === 1 || parameters.degradeBits.done === true;
      const postFilterIsConstant =
        postFilterValues.length === 1 || parameters.degradePostFilter.done === true;
      const constantDrive = 10 ** (driveValues[0] / 20);
      const constantSaturation = saturationValues[0] / 100;
      const constantBias = (biasValues[0] / 100) * 0.08;
      const constantToneFrequency = 1800 + (toneValues[0] / 100) ** 1.5 * 18200;
      const constantToneAlpha =
        1 - Math.exp((-2 * Math.PI * constantToneFrequency) / scope.sampleRate);
      const constantWowDepth = (wowValues[0] / 100) * 0.0018 * scope.sampleRate;
      const constantFlutterDepth = (flutterValues[0] / 100) * 0.00022 * scope.sampleRate;
      const constantHissGain = 10 ** (noiseValues[0] / 20);
      const constantMix = mixValues[0] / 100;
      const constantOutputGain = 10 ** (outputValues[0] / 20);
      const constantBits = Math.max(4, Math.min(24, Math.round(bitsValues[0])));
      const constantSteps = 2 ** Math.min(20, constantBits);
      const constantPostFrequency = Math.max(1000, Math.min(20000, postFilterValues[0]));
      const constantPostAlpha =
        1 - Math.exp((-2 * Math.PI * constantPostFrequency) / scope.sampleRate);
      const constantShapeDrive = 1 + constantSaturation * 5;
      const shapeBiasIsConstant = saturationIsConstant && biasIsConstant;
      const constantCenteredBias = Math.tanh(constantShapeDrive * constantBias);
      const wowIncrement = (2 * Math.PI * 0.38) / scope.sampleRate;
      const flutterIncrement = (2 * Math.PI * 6.15) / scope.sampleRate;
      const baseDelay = 0.004 * scope.sampleRate;
      const bufferLength = this.buffers[0].length;
      let writeIndex = this.writeIndex;
      let wowPhase = this.wowPhase;
      let flutterPhase = this.flutterPhase;
      let noiseSeed = this.noiseSeed;
      for (let index = startSample; index < endSample; index += 1) {
        const drive = driveIsConstant
          ? constantDrive
          : 10 ** ((driveValues[index] ?? driveValues[0]) / 20);
        const saturation = saturationIsConstant
          ? constantSaturation
          : (saturationValues[index] ?? saturationValues[0]) / 100;
        const bias = biasIsConstant
          ? constantBias
          : ((biasValues[index] ?? biasValues[0]) / 100) * 0.08;
        const toneAlpha = toneIsConstant
          ? constantToneAlpha
          : 1 -
            Math.exp(
              (-2 *
                Math.PI *
                (1800 + ((toneValues[index] ?? toneValues[0]) / 100) ** 1.5 * 18200)) /
                scope.sampleRate,
            );
        const wowDepth = wowIsConstant
          ? constantWowDepth
          : ((wowValues[index] ?? wowValues[0]) / 100) * 0.0018 * scope.sampleRate;
        const flutterDepth = flutterIsConstant
          ? constantFlutterDepth
          : ((flutterValues[index] ?? flutterValues[0]) / 100) * 0.00022 * scope.sampleRate;
        const delaySamples =
          baseDelay + Math.sin(wowPhase) * wowDepth + Math.sin(flutterPhase) * flutterDepth;
        wowPhase += wowIncrement;
        flutterPhase += flutterIncrement;
        const mix = mixIsConstant ? constantMix : (mixValues[index] ?? mixValues[0]) / 100;
        const steps = bitsAreConstant
          ? constantSteps
          : 2 **
            Math.min(20, Math.max(4, Math.min(24, Math.round(bitsValues[index] ?? bitsValues[0]))));
        const postAlpha = postFilterIsConstant
          ? constantPostAlpha
          : 1 -
            Math.exp(
              (-2 *
                Math.PI *
                Math.max(1000, Math.min(20000, postFilterValues[index] ?? postFilterValues[0]))) /
                scope.sampleRate,
            );
        const hissGain = noiseIsConstant
          ? constantHissGain
          : 10 ** ((noiseValues[index] ?? noiseValues[0]) / 20);
        const outputGain = outputIsConstant
          ? constantOutputGain
          : 10 ** ((outputValues[index] ?? outputValues[0]) / 20);
        const shapeDrive = saturationIsConstant ? constantShapeDrive : 1 + saturation * 5;
        const centeredBias = shapeBiasIsConstant
          ? constantCenteredBias
          : Math.tanh(shapeDrive * bias);
        noiseSeed = (1664525 * noiseSeed + 1013904223) >>> 0;
        const hiss = (noiseSeed / 0xffffffff) * 2 - 1;
        for (let channel = 0; channel < output.length; channel += 1) {
          const dry = input?.[channel]?.[index] ?? input?.[0]?.[index] ?? 0;
          this.toneState[channel] += toneAlpha * (dry * drive - this.toneState[channel]);
          const shapedCore = Math.tanh(shapeDrive * (this.toneState[channel] + bias));
          const centered = shapedCore - centeredBias;
          const shaped = dry + saturation * (centered - dry);
          const buffer = this.buffers[channel];
          buffer[writeIndex] = shaped;
          let read = writeIndex - delaySamples;
          if (read < 0) read += bufferLength;
          const read0 = Math.floor(read);
          const read1 = read0 + 1 === bufferLength ? 0 : read0 + 1;
          const transported = buffer[read0] + (buffer[read1] - buffer[read0]) * (read - read0);
          const blended = dry * (1 - mix) + transported * mix + hiss * hissGain;
          const degraded = Math.round(blended * steps) / steps;
          this.postState[channel] += postAlpha * (degraded - this.postState[channel]);
          output[channel][index] = this.postState[channel] * outputGain;
        }
        writeIndex += 1;
        if (writeIndex === bufferLength) writeIndex = 0;
      }
      this.writeIndex = writeIndex;
      this.wowPhase = wowPhase;
      this.flutterPhase = flutterPhase;
      this.noiseSeed = noiseSeed;
    }

    _process(
      startSample: number,
      endSample: number,
      inputs: Float32Array[][],
      outputs: Float32Array[][],
    ): void {
      const output = outputs[0];
      if (!output?.[0]) return;
      const input = inputs[0];
      const parameters = this._parameterInterpolators;
      const constant =
        (parameters.drive.values.length === 1 || parameters.drive.done === true) &&
        (parameters.saturation.values.length === 1 || parameters.saturation.done === true) &&
        (parameters.bias.values.length === 1 || parameters.bias.done === true) &&
        (parameters.tone.values.length === 1 || parameters.tone.done === true) &&
        (parameters.wow.values.length === 1 || parameters.wow.done === true) &&
        (parameters.flutter.values.length === 1 || parameters.flutter.done === true) &&
        (parameters.noise.values.length === 1 || parameters.noise.done === true) &&
        (parameters.mix.values.length === 1 || parameters.mix.done === true) &&
        (parameters.output.values.length === 1 || parameters.output.done === true) &&
        (parameters.degradeBits.values.length === 1 || parameters.degradeBits.done === true) &&
        (parameters.degradePostFilter.values.length === 1 ||
          parameters.degradePostFilter.done === true);
      if (constant) {
        this.processConstant(startSample, endSample, input, output, parameters);
        return;
      }
      const fullyAutomated =
        parameters.drive.values.length > 1 &&
        parameters.drive.done !== true &&
        parameters.saturation.values.length > 1 &&
        parameters.saturation.done !== true &&
        parameters.bias.values.length > 1 &&
        parameters.bias.done !== true &&
        parameters.tone.values.length > 1 &&
        parameters.tone.done !== true &&
        parameters.wow.values.length > 1 &&
        parameters.wow.done !== true &&
        parameters.flutter.values.length > 1 &&
        parameters.flutter.done !== true &&
        parameters.noise.values.length > 1 &&
        parameters.noise.done !== true &&
        parameters.mix.values.length > 1 &&
        parameters.mix.done !== true &&
        parameters.output.values.length > 1 &&
        parameters.output.done !== true &&
        parameters.degradeBits.values.length > 1 &&
        parameters.degradeBits.done !== true &&
        parameters.degradePostFilter.values.length > 1 &&
        parameters.degradePostFilter.done !== true;
      if (fullyAutomated) {
        this.processFullyAutomated(startSample, endSample, input, output, parameters);
        return;
      }
      this.processPartiallyAutomated(startSample, endSample, input, output, parameters);
    }
  }
  scope.registerProcessor(moduleId, TapeMachineProcessor);
}
