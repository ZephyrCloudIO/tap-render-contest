interface LpProcessorShape {
  _parameterInterpolators: Record<string, { values: Float32Array; done?: boolean }>;
  port: MessagePort;
}

export default function getLpProcessor(moduleId: string): void {
  const scope = globalThis as unknown as {
    sampleRate: number;
    registerProcessor: (
      name: string,
      processor: new (options: AudioWorkletNodeOptions) => unknown,
    ) => void;
    webAudioModules: {
      getModuleScope: (id: string) => {
        WamProcessor: new (options: AudioWorkletNodeOptions) => LpProcessorShape;
        WamParameterInfo: new (id: string, config: Record<string, unknown>) => unknown;
      };
    };
  };
  const moduleScope = scope.webAudioModules.getModuleScope(moduleId);
  const BaseProcessor = moduleScope.WamProcessor;
  const ParameterInfo = moduleScope.WamParameterInfo;

  class LpProcessor extends BaseProcessor {
    private readonly integrator1 = new Float64Array(2);
    private readonly integrator2 = new Float64Array(2);

    constructor(options: AudioWorkletNodeOptions) {
      super(options);
      this.port.addEventListener("message", (event: MessageEvent) => {
        const message = event.data as { type?: string; id?: number };
        if (message.type !== "gridline-lp-reset") return;
        this.integrator1.fill(0);
        this.integrator2.fill(0);
        this.port.postMessage({ type: "gridline-lp-reset-complete", id: message.id });
      });
    }

    _generateWamParameterInfo(): Record<string, unknown> {
      return {
        cutoff: new ParameterInfo("cutoff", {
          label: "Cutoff",
          defaultValue: 8000,
          minValue: 20,
          maxValue: 20000,
          units: "Hz",
          discreteStep: 1,
        }),
        resonance: new ParameterInfo("resonance", {
          label: "Resonance",
          defaultValue: Math.SQRT1_2,
          minValue: 0.1,
          maxValue: 20,
          units: "Q",
          discreteStep: 0,
        }),
      };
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
      const cutoffInterpolator = this._parameterInterpolators.cutoff;
      const resonanceInterpolator = this._parameterInterpolators.resonance;
      const cutoffValues = cutoffInterpolator.values;
      const resonanceValues = resonanceInterpolator.values;
      const parametersAreConstant =
        (cutoffValues.length === 1 || cutoffInterpolator.done === true) &&
        (resonanceValues.length === 1 || resonanceInterpolator.done === true);
      if (parametersAreConstant) {
        const constantCutoff = Math.max(20, Math.min(scope.sampleRate * 0.49, cutoffValues[0]));
        const constantResonance = Math.max(0.1, Math.min(20, resonanceValues[0]));
        const constantG = Math.tan((Math.PI * constantCutoff) / scope.sampleRate);
        const constantK = 1 / constantResonance;
        const constantA1 = 1 / (1 + constantG * (constantG + constantK));
        for (let channel = 0; channel < output.length; channel += 1) {
          const source = input?.[channel] ?? input?.[0];
          const destination = output[channel];
          let integrator1 = this.integrator1[channel] ?? 0;
          let integrator2 = this.integrator2[channel] ?? 0;
          for (let index = startSample; index < endSample; index += 1) {
            const sample = source?.[index] ?? 0;
            const high =
              (sample - (constantK + constantG) * integrator1 - integrator2) * constantA1;
            const band = constantG * high + integrator1;
            const low = constantG * band + integrator2;
            integrator1 = constantG * high + band;
            integrator2 = constantG * band + low;
            destination[index] = low;
          }
          this.integrator1[channel] = integrator1;
          this.integrator2[channel] = integrator2;
        }
        return;
      }

      if (output.length === 2) {
        const sourceLeft = input?.[0];
        const sourceRight = input?.[1] ?? sourceLeft;
        const destinationLeft = output[0];
        const destinationRight = output[1];
        let integrator1Left = this.integrator1[0];
        let integrator2Left = this.integrator2[0];
        let integrator1Right = this.integrator1[1];
        let integrator2Right = this.integrator2[1];
        for (let index = startSample; index < endSample; index += 1) {
          const cutoff = Math.max(
            20,
            Math.min(scope.sampleRate * 0.49, cutoffValues[index] ?? cutoffValues[0]),
          );
          const resonance = Math.max(
            0.1,
            Math.min(20, resonanceValues[index] ?? resonanceValues[0]),
          );
          const g = Math.tan((Math.PI * cutoff) / scope.sampleRate);
          const k = 1 / resonance;
          const a1 = 1 / (1 + g * (g + k));

          const left = sourceLeft?.[index] ?? 0;
          const highLeft = (left - (k + g) * integrator1Left - integrator2Left) * a1;
          const bandLeft = g * highLeft + integrator1Left;
          const lowLeft = g * bandLeft + integrator2Left;
          integrator1Left = g * highLeft + bandLeft;
          integrator2Left = g * bandLeft + lowLeft;
          destinationLeft[index] = lowLeft;

          const right = sourceRight?.[index] ?? 0;
          const highRight = (right - (k + g) * integrator1Right - integrator2Right) * a1;
          const bandRight = g * highRight + integrator1Right;
          const lowRight = g * bandRight + integrator2Right;
          integrator1Right = g * highRight + bandRight;
          integrator2Right = g * bandRight + lowRight;
          destinationRight[index] = lowRight;
        }
        this.integrator1[0] = integrator1Left;
        this.integrator2[0] = integrator2Left;
        this.integrator1[1] = integrator1Right;
        this.integrator2[1] = integrator2Right;
        return;
      }

      for (let channel = 0; channel < output.length; channel += 1) {
        const source = input?.[channel] ?? input?.[0];
        const destination = output[channel];
        let integrator1 = this.integrator1[channel] ?? 0;
        let integrator2 = this.integrator2[channel] ?? 0;
        for (let index = startSample; index < endSample; index += 1) {
          const cutoff = Math.max(
            20,
            Math.min(scope.sampleRate * 0.49, cutoffValues[index] ?? cutoffValues[0]),
          );
          const resonance = Math.max(
            0.1,
            Math.min(20, resonanceValues[index] ?? resonanceValues[0]),
          );
          const g = Math.tan((Math.PI * cutoff) / scope.sampleRate);
          const k = 1 / resonance;
          const a1 = 1 / (1 + g * (g + k));
          const sample = source?.[index] ?? 0;
          const high = (sample - (k + g) * integrator1 - integrator2) * a1;
          const band = g * high + integrator1;
          const low = g * band + integrator2;
          integrator1 = g * high + band;
          integrator2 = g * band + low;
          destination[index] = low;
        }
        this.integrator1[channel] = integrator1;
        this.integrator2[channel] = integrator2;
      }
    }
  }

  scope.registerProcessor(moduleId, LpProcessor);
}
