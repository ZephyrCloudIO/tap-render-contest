interface CompressorProcessorShape {
  _parameterInterpolators: Record<string, { values: Float32Array; done?: boolean }>;
  port: MessagePort;
}

type CompressorInterpolators = CompressorProcessorShape["_parameterInterpolators"];

export default function getBusCompressorProcessor(moduleId: string): void {
  const scope = globalThis as unknown as {
    sampleRate: number;
    registerProcessor: (
      name: string,
      processor: new (options: AudioWorkletNodeOptions) => unknown,
    ) => void;
    webAudioModules: {
      getModuleScope: (id: string) => {
        WamProcessor: new (options: AudioWorkletNodeOptions) => CompressorProcessorShape;
        WamParameterInfo: new (id: string, config: Record<string, unknown>) => unknown;
      };
    };
  };
  const moduleScope = scope.webAudioModules.getModuleScope(moduleId);
  const BaseProcessor = moduleScope.WamProcessor;
  const ParameterInfo = moduleScope.WamParameterInfo;

  class BusCompressorProcessor extends BaseProcessor {
    private gainDb = 0;

    constructor(options: AudioWorkletNodeOptions) {
      super(options);
      this.port.addEventListener("message", (event: MessageEvent) => {
        const message = event.data as { type?: string; id?: number };
        if (message.type !== "gridline-bus-compressor-reset") return;
        this.gainDb = 0;
        this.port.postMessage({ type: "gridline-bus-compressor-reset-complete", id: message.id });
      });
    }

    _generateWamParameterInfo(): Record<string, unknown> {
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
      return {
        threshold: parameter("threshold", "Threshold", -18, -60, 0, "dB"),
        ratio: parameter("ratio", "Ratio", 4, 0.4, 30, ":1"),
        makeup: parameter("makeup", "Gain", 0, -30, 30, "dB"),
        sidechain: parameter("sidechain", "Sidechain Input", 0, 0, 1, "", 1),
        attack: parameter("attack", "Attack", 10, 0, 400, "ms"),
        release: parameter("release", "Release", 250, 1, 4000, "ms", 1),
        type: parameter("type", "Knee Type", 1, 0, 7, "", 1),
        report_latency: parameter("report_latency", "Report Latency", 1, 0, 1, "", 1),
      };
    }

    private parameterIsConstant(parameters: CompressorInterpolators, id: string): boolean {
      const parameter = parameters[id];
      return parameter.values.length === 1 || parameter.done === true;
    }

    private staticGainDb(inputDb: number, threshold: number, ratio: number, type: number): number {
      const kneeKind = type % 4;
      const kneeWidth = kneeKind === 0 ? 0 : kneeKind === 1 ? 6 : kneeKind === 2 ? 7 : 15;
      const slope = 1 / ratio - 1;
      const excess = inputDb - threshold;
      if (kneeWidth === 0) return excess > 0 ? slope * excess : 0;
      const boundary = kneeWidth / 2;
      if (excess <= -boundary) return 0;
      if (excess < boundary) return (slope * (excess + boundary) ** 2) / (2 * kneeWidth);
      if (kneeKind !== 2) return slope * excess;
      const boundaryGain = slope * boundary;
      return boundaryGain + slope * 24 * (1 - Math.exp(-(excess - boundary) / 24));
    }

    private processConstant(
      startSample: number,
      endSample: number,
      input: Float32Array[] | undefined,
      sidechain: Float32Array[] | undefined,
      output: Float32Array[],
      parameters: CompressorInterpolators,
    ): void {
      const threshold = Math.max(-60, Math.min(0, parameters.threshold.values[0]));
      const ratio = Math.max(0.4, Math.min(30, parameters.ratio.values[0]));
      const type = Math.max(0, Math.min(7, Math.round(parameters.type.values[0])));
      const useExternal = parameters.sidechain.values[0] >= 0.5;
      const attackMs = Math.max(0, Math.min(400, parameters.attack.values[0]));
      const releaseMs = Math.max(1, Math.min(4000, parameters.release.values[0]));
      const attackCoefficient =
        attackMs <= 0 ? 0 : Math.exp(-1 / (scope.sampleRate * attackMs * 0.001));
      const releaseCoefficient = Math.exp(-1 / (scope.sampleRate * releaseMs * 0.001));
      const makeupGain = 10 ** (Math.max(-30, Math.min(30, parameters.makeup.values[0])) / 20);
      const inputLeft = input?.[0];
      const inputRight = input?.[1] ?? inputLeft;
      const detectorInput = useExternal ? sidechain : input;
      const detectorLeft = detectorInput?.[0];
      const detectorRight = detectorInput?.[1] ?? detectorLeft;
      const outputLeft = output[0];
      const outputRight = output[1];
      let gainDb = this.gainDb;

      for (let index = startSample; index < endSample; index += 1) {
        const left = inputLeft?.[index] ?? 0;
        const right = inputRight?.[index] ?? left;
        const detector = Math.max(
          Math.abs(detectorLeft?.[index] ?? 0),
          Math.abs(detectorRight?.[index] ?? detectorLeft?.[index] ?? 0),
        );
        const inputDb = 20 * Math.log10(Math.max(1e-12, detector));
        const targetGainDb = this.staticGainDb(inputDb, threshold, ratio, type);
        const engaging = Math.abs(targetGainDb) > Math.abs(gainDb);
        let coefficient = engaging ? attackCoefficient : releaseCoefficient;
        if (!engaging && type >= 4) {
          let adaptiveReleaseMs = releaseMs * (1 + Math.min(36, Math.abs(gainDb)) / 12);
          if (type % 4 === 2) adaptiveReleaseMs *= 1.35;
          coefficient = Math.exp(-1 / (scope.sampleRate * adaptiveReleaseMs * 0.001));
        }
        gainDb = targetGainDb + coefficient * (gainDb - targetGainDb);
        if (!Number.isFinite(gainDb)) gainDb = 0;
        const totalGain = 10 ** (gainDb / 20) * makeupGain;
        let leftOutput = left * totalGain;
        let rightOutput = right * totalGain;
        if (!Number.isFinite(leftOutput)) leftOutput = 0;
        if (!Number.isFinite(rightOutput)) rightOutput = 0;
        const peak = outputRight
          ? Math.max(Math.abs(leftOutput), Math.abs(rightOutput))
          : Math.abs(leftOutput);
        if (peak > 1) {
          const limiterGain = 1 / peak;
          leftOutput *= limiterGain;
          rightOutput *= limiterGain;
        }
        outputLeft[index] = leftOutput;
        if (outputRight) outputRight[index] = rightOutput;
      }
      this.gainDb = gainDb;
    }

    private processAutomated(
      startSample: number,
      endSample: number,
      input: Float32Array[] | undefined,
      sidechain: Float32Array[] | undefined,
      output: Float32Array[],
      parameters: CompressorInterpolators,
    ): void {
      const thresholdValues = parameters.threshold.values;
      const ratioValues = parameters.ratio.values;
      const typeValues = parameters.type.values;
      const sidechainValues = parameters.sidechain.values;
      const attackValues = parameters.attack.values;
      const releaseValues = parameters.release.values;
      const makeupValues = parameters.makeup.values;
      const thresholdConstant = this.parameterIsConstant(parameters, "threshold");
      const ratioConstant = this.parameterIsConstant(parameters, "ratio");
      const typeConstant = this.parameterIsConstant(parameters, "type");
      const sidechainConstant = this.parameterIsConstant(parameters, "sidechain");
      const attackConstant = this.parameterIsConstant(parameters, "attack");
      const releaseConstant = this.parameterIsConstant(parameters, "release");
      const makeupConstant = this.parameterIsConstant(parameters, "makeup");
      const threshold0 = Math.max(-60, Math.min(0, thresholdValues[0]));
      const ratio0 = Math.max(0.4, Math.min(30, ratioValues[0]));
      const type0 = Math.max(0, Math.min(7, Math.round(typeValues[0])));
      const attackMs0 = Math.max(0, Math.min(400, attackValues[0]));
      const releaseMs0 = Math.max(1, Math.min(4000, releaseValues[0]));
      const makeupGain0 = 10 ** (Math.max(-30, Math.min(30, makeupValues[0])) / 20);
      const attackCoefficient0 =
        attackMs0 <= 0 ? 0 : Math.exp(-1 / (scope.sampleRate * attackMs0 * 0.001));
      const releaseCoefficient0 = Math.exp(-1 / (scope.sampleRate * releaseMs0 * 0.001));
      const inputLeft = input?.[0];
      const inputRight = input?.[1] ?? inputLeft;
      const sidechainLeft = sidechain?.[0];
      const sidechainRight = sidechain?.[1] ?? sidechainLeft;
      const outputLeft = output[0];
      const outputRight = output[1];
      let gainDb = this.gainDb;

      for (let index = startSample; index < endSample; index += 1) {
        const left = inputLeft?.[index] ?? 0;
        const right = inputRight?.[index] ?? left;
        const useExternal = sidechainConstant
          ? sidechainValues[0] >= 0.5
          : (sidechainValues[index] ?? sidechainValues[0]) >= 0.5;
        const detector = useExternal
          ? Math.max(
              Math.abs(sidechainLeft?.[index] ?? 0),
              Math.abs(sidechainRight?.[index] ?? sidechainLeft?.[index] ?? 0),
            )
          : Math.max(Math.abs(left), Math.abs(right));
        const threshold = thresholdConstant
          ? threshold0
          : Math.max(-60, Math.min(0, thresholdValues[index] ?? thresholdValues[0]));
        const ratio = ratioConstant
          ? ratio0
          : Math.max(0.4, Math.min(30, ratioValues[index] ?? ratioValues[0]));
        const type = typeConstant
          ? type0
          : Math.max(0, Math.min(7, Math.round(typeValues[index] ?? typeValues[0])));
        const targetGainDb = this.staticGainDb(
          20 * Math.log10(Math.max(1e-12, detector)),
          threshold,
          ratio,
          type,
        );
        const engaging = Math.abs(targetGainDb) > Math.abs(gainDb);
        let attackMs = attackMs0;
        let releaseMs = releaseMs0;
        let coefficient: number;
        if (engaging) {
          if (!attackConstant)
            attackMs = Math.max(0, Math.min(400, attackValues[index] ?? attackValues[0]));
          coefficient = attackConstant
            ? attackCoefficient0
            : attackMs <= 0
              ? 0
              : Math.exp(-1 / (scope.sampleRate * attackMs * 0.001));
        } else {
          if (!releaseConstant)
            releaseMs = Math.max(1, Math.min(4000, releaseValues[index] ?? releaseValues[0]));
          if (type >= 4) {
            releaseMs *= 1 + Math.min(36, Math.abs(gainDb)) / 12;
            if (type % 4 === 2) releaseMs *= 1.35;
            coefficient = Math.exp(-1 / (scope.sampleRate * releaseMs * 0.001));
          } else {
            coefficient = releaseConstant
              ? releaseCoefficient0
              : Math.exp(-1 / (scope.sampleRate * releaseMs * 0.001));
          }
        }
        gainDb = targetGainDb + coefficient * (gainDb - targetGainDb);
        if (!Number.isFinite(gainDb)) gainDb = 0;
        const makeupGain = makeupConstant
          ? makeupGain0
          : 10 ** (Math.max(-30, Math.min(30, makeupValues[index] ?? makeupValues[0])) / 20);
        const totalGain = 10 ** (gainDb / 20) * makeupGain;
        let leftOutput = left * totalGain;
        let rightOutput = right * totalGain;
        if (!Number.isFinite(leftOutput)) leftOutput = 0;
        if (!Number.isFinite(rightOutput)) rightOutput = 0;
        const peak = outputRight
          ? Math.max(Math.abs(leftOutput), Math.abs(rightOutput))
          : Math.abs(leftOutput);
        if (peak > 1) {
          const limiterGain = 1 / peak;
          leftOutput *= limiterGain;
          rightOutput *= limiterGain;
        }
        outputLeft[index] = leftOutput;
        if (outputRight) outputRight[index] = rightOutput;
      }
      this.gainDb = gainDb;
    }

    _process(
      startSample: number,
      endSample: number,
      inputs: Float32Array[][],
      outputs: Float32Array[][],
    ): void {
      const input = inputs[0];
      const sidechain = inputs[1];
      const output = outputs[0];
      if (!output?.[0]) return;
      const parameters = this._parameterInterpolators;
      const constant =
        this.parameterIsConstant(parameters, "threshold") &&
        this.parameterIsConstant(parameters, "ratio") &&
        this.parameterIsConstant(parameters, "makeup") &&
        this.parameterIsConstant(parameters, "sidechain") &&
        this.parameterIsConstant(parameters, "attack") &&
        this.parameterIsConstant(parameters, "release") &&
        this.parameterIsConstant(parameters, "type");
      if (constant)
        this.processConstant(startSample, endSample, input, sidechain, output, parameters);
      else this.processAutomated(startSample, endSample, input, sidechain, output, parameters);
    }
  }
  scope.registerProcessor(moduleId, BusCompressorProcessor);
}
