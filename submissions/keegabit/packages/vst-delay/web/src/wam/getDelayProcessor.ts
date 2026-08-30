interface DelayProcessorShape {
  _parameterInterpolators: Record<string, { values: Float32Array; done?: boolean }>;
  port: MessagePort;
}

export default function getDelayProcessor(moduleId: string): void {
  const scope = globalThis as unknown as {
    sampleRate: number;
    registerProcessor: (
      name: string,
      processor: new (options: AudioWorkletNodeOptions) => unknown,
    ) => void;
    webAudioModules: {
      getModuleScope: (id: string) => {
        WamProcessor: new (options: AudioWorkletNodeOptions) => DelayProcessorShape;
        WamParameterInfo: new (id: string, config: Record<string, unknown>) => unknown;
      };
    };
  };
  const moduleScope = scope.webAudioModules.getModuleScope(moduleId);
  const BaseProcessor = moduleScope.WamProcessor;
  const ParameterInfo = moduleScope.WamParameterInfo;
  const maximumDelaySeconds = 8.5;
  const recentFloatDelaySeconds = 4.25;
  const archiveScale = 16_384;
  const archiveInverseScale = 1 / archiveScale;
  const archiveMaximum = 32_767 / archiveScale;

  class DelayProcessor extends BaseProcessor {
    private readonly leftDelay = new Int16Array(
      Math.ceil(scope.sampleRate * maximumDelaySeconds) + 2,
    );
    private readonly rightDelay = new Int16Array(
      Math.ceil(scope.sampleRate * maximumDelaySeconds) + 2,
    );
    private readonly leftRecent = new Float32Array(
      Math.ceil(scope.sampleRate * recentFloatDelaySeconds) + 2,
    );
    private readonly rightRecent = new Float32Array(
      Math.ceil(scope.sampleRate * recentFloatDelaySeconds) + 2,
    );
    private readonly filterState = new Float64Array(2);
    private writeIndex = 0;
    private recentWriteIndex = 0;
    private tempo = 120;

    constructor(options: AudioWorkletNodeOptions) {
      super(options);
      this.port.addEventListener("message", (event: MessageEvent) => {
        const message = event.data as { type?: string; bpm?: number; id?: number };
        if (message.type === "gridline-delay-reset") {
          this.leftDelay.fill(0);
          this.rightDelay.fill(0);
          this.leftRecent.fill(0);
          this.rightRecent.fill(0);
          this.filterState.fill(0);
          this.writeIndex = 0;
          this.recentWriteIndex = 0;
          this.port.postMessage({ type: "gridline-delay-reset-complete", id: message.id });
          return;
        }
        if (message.type !== "gridline-delay-tempo" || !Number.isFinite(message.bpm)) return;
        this.tempo = Math.max(30, Math.min(300, message.bpm ?? 120));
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
        input_pan: parameter("input_pan", "Input Pan", 0, -1, 1),
        input_vol: parameter("input_vol", "Input Volume", 1, 0, 1),
        feedback_mode: parameter("feedback_mode", "Feedback Mode", 0, 0, 2, "", 1),
        feedback_vol: parameter("feedback_vol", "Feedback Volume", 0.35, 0, 1),
        feedback_cut: parameter("feedback_cut", "Feedback Cutoff", 6500, 20, 20000, "Hz", 1),
        time: parameter("time", "Time", 4, 1 / 48, 16, "steps"),
        offset: parameter("offset", "Stereo Offset", 0, -500, 500, "ms", 1),
        dry_vol: parameter("dry_vol", "Dry Volume", 1, 0, 1),
      };
    }

    private readLine(
      line: Float32Array | Int16Array,
      writeIndex: number,
      delaySamples: number,
      scale: number,
    ): number {
      let position = writeIndex - delaySamples;
      while (position < 0) position += line.length;
      if (position >= line.length) position -= line.length;
      const first = Math.floor(position);
      const second = first + 1 === line.length ? 0 : first + 1;
      const fraction = position - first;
      const firstValue = line[first] * scale;
      const secondValue = line[second] * scale;
      return firstValue + (secondValue - firstValue) * fraction;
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
      const pan = Math.max(-1, Math.min(1, parameters.input_pan.values[0]));
      const inputGain = Math.max(0, Math.min(1, parameters.input_vol.values[0]));
      const leftPan = pan > 0 ? 1 - pan : 1;
      const rightPan = pan < 0 ? 1 + pan : 1;
      const steps = Math.max(1 / 48, Math.min(16, parameters.time.values[0]));
      const offset = Math.max(-500, Math.min(500, parameters.offset.values[0])) / 1000;
      const baseSeconds = (steps * 15) / this.tempo;
      const maximumDelay = this.leftDelay.length - 2;
      const leftSamples = Math.max(
        1,
        Math.min(maximumDelay, (baseSeconds + Math.max(0, -offset)) * scope.sampleRate),
      );
      const rightSamples = Math.max(
        1,
        Math.min(maximumDelay, (baseSeconds + Math.max(0, offset)) * scope.sampleRate),
      );
      const cutoff = Math.max(
        20,
        Math.min(scope.sampleRate * 0.49, parameters.feedback_cut.values[0]),
      );
      const filterCoefficient =
        parameters.feedback_cut.values[0] >= 20000
          ? 1
          : 1 - Math.exp((-Math.PI * 2 * cutoff) / scope.sampleRate);
      const repeatGain = Math.max(0, Math.min(1, parameters.feedback_vol.values[0]));
      const regeneration = repeatGain;
      const mode = Math.max(0, Math.min(2, Math.round(parameters.feedback_mode.values[0])));
      const directGain = Math.max(0, Math.min(1, parameters.dry_vol.values[0]));
      const leftUsesRecent = leftSamples <= this.leftRecent.length - 2;
      const rightUsesRecent = rightSamples <= this.rightRecent.length - 2;
      const leftReadLine = leftUsesRecent ? this.leftRecent : this.leftDelay;
      const rightReadLine = rightUsesRecent ? this.rightRecent : this.rightDelay;
      const leftReadScale = leftUsesRecent ? 1 : archiveInverseScale;
      const rightReadScale = rightUsesRecent ? 1 : archiveInverseScale;
      let writeIndex = this.writeIndex;
      let recentWriteIndex = this.recentWriteIndex;
      let leftFilter = this.filterState[0];
      let rightFilter = this.filterState[1];

      for (let index = startSample; index < endSample; index += 1) {
        const leftInput = (inputLeft?.[index] ?? 0) * inputGain * leftPan;
        const rightInput = (inputRight?.[index] ?? 0) * inputGain * rightPan;
        const delayedLeft = this.readLine(
          leftReadLine,
          leftUsesRecent ? recentWriteIndex : writeIndex,
          leftSamples,
          leftReadScale,
        );
        const delayedRight = this.readLine(
          rightReadLine,
          rightUsesRecent ? recentWriteIndex : writeIndex,
          rightSamples,
          rightReadScale,
        );
        leftFilter += filterCoefficient * (delayedLeft - leftFilter);
        rightFilter += filterCoefficient * (delayedRight - rightFilter);
        let leftFeedback = leftFilter * regeneration;
        let rightFeedback = rightFilter * regeneration;
        if (mode === 2) {
          const swap = leftFeedback;
          leftFeedback = rightFeedback;
          rightFeedback = swap;
        }
        const invertStereo = mode !== 0;
        const leftWrite = (invertStereo ? rightInput : leftInput) + leftFeedback;
        const rightWrite = (invertStereo ? leftInput : rightInput) + rightFeedback;
        this.leftRecent[recentWriteIndex] = leftWrite;
        this.rightRecent[recentWriteIndex] = rightWrite;
        const leftScaled =
          Math.max(-archiveMaximum, Math.min(archiveMaximum, leftWrite)) * archiveScale;
        const rightScaled =
          Math.max(-archiveMaximum, Math.min(archiveMaximum, rightWrite)) * archiveScale;
        this.leftDelay[writeIndex] = leftScaled + (leftScaled >= 0 ? 0.5 : -0.5);
        this.rightDelay[writeIndex] = rightScaled + (rightScaled >= 0 ? 0.5 : -0.5);
        outputLeft[index] = leftInput * directGain + leftFilter * repeatGain;
        outputRight[index] = rightInput * directGain + rightFilter * repeatGain;
        if (++writeIndex === this.leftDelay.length) writeIndex = 0;
        if (++recentWriteIndex === this.leftRecent.length) recentWriteIndex = 0;
      }
      this.writeIndex = writeIndex;
      this.recentWriteIndex = recentWriteIndex;
      this.filterState[0] = leftFilter;
      this.filterState[1] = rightFilter;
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
      const inputPan = parameters.input_pan.values;
      const inputVolume = parameters.input_vol.values;
      const feedbackMode = parameters.feedback_mode.values;
      const feedbackVolume = parameters.feedback_vol.values;
      const feedbackCutoff = parameters.feedback_cut.values;
      const timeSteps = parameters.time.values;
      const offsetMs = parameters.offset.values;
      const dryVolume = parameters.dry_vol.values;
      const maximumDelay = this.leftDelay.length - 2;
      const inputPanIsConstant = inputPan.length === 1 || parameters.input_pan.done === true;
      const inputVolumeIsConstant = inputVolume.length === 1 || parameters.input_vol.done === true;
      const feedbackModeIsConstant =
        feedbackMode.length === 1 || parameters.feedback_mode.done === true;
      const feedbackVolumeIsConstant =
        feedbackVolume.length === 1 || parameters.feedback_vol.done === true;
      const feedbackCutoffIsConstant =
        feedbackCutoff.length === 1 || parameters.feedback_cut.done === true;
      const timeIsConstant = timeSteps.length === 1 || parameters.time.done === true;
      const offsetIsConstant = offsetMs.length === 1 || parameters.offset.done === true;
      const dryVolumeIsConstant = dryVolume.length === 1 || parameters.dry_vol.done === true;
      if (
        inputPanIsConstant &&
        inputVolumeIsConstant &&
        feedbackModeIsConstant &&
        feedbackVolumeIsConstant &&
        feedbackCutoffIsConstant &&
        timeIsConstant &&
        offsetIsConstant &&
        dryVolumeIsConstant
      ) {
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
      const constantPan = Math.max(-1, Math.min(1, inputPan[0]));
      const constantInputGain = Math.max(0, Math.min(1, inputVolume[0]));
      const constantLeftPan = constantPan > 0 ? 1 - constantPan : 1;
      const constantRightPan = constantPan < 0 ? 1 + constantPan : 1;
      const constantSteps = Math.max(1 / 48, Math.min(16, timeSteps[0]));
      const constantOffset = Math.max(-500, Math.min(500, offsetMs[0])) / 1000;
      const constantCutoff = Math.max(20, Math.min(scope.sampleRate * 0.49, feedbackCutoff[0]));
      const constantFilterCoefficient =
        feedbackCutoff[0] >= 20000
          ? 1
          : 1 - Math.exp((-Math.PI * 2 * constantCutoff) / scope.sampleRate);
      const constantRepeatGain = Math.max(0, Math.min(1, feedbackVolume[0]));
      const constantMode = Math.max(0, Math.min(2, Math.round(feedbackMode[0])));
      const constantDirectGain = Math.max(0, Math.min(1, dryVolume[0]));
      const leftDelay = this.leftDelay;
      const rightDelay = this.rightDelay;
      const leftRecent = this.leftRecent;
      const rightRecent = this.rightRecent;
      let writeIndex = this.writeIndex;
      let recentWriteIndex = this.recentWriteIndex;
      let leftFilter = this.filterState[0];
      let rightFilter = this.filterState[1];

      for (let index = startSample; index < endSample; index += 1) {
        const pan = inputPanIsConstant
          ? constantPan
          : Math.max(-1, Math.min(1, inputPan[index] ?? inputPan[inputPan.length - 1]));
        const inputGain = inputVolumeIsConstant
          ? constantInputGain
          : Math.max(0, Math.min(1, inputVolume[index] ?? inputVolume[inputVolume.length - 1]));
        const leftPan = inputPanIsConstant ? constantLeftPan : pan > 0 ? 1 - pan : 1;
        const rightPan = inputPanIsConstant ? constantRightPan : pan < 0 ? 1 + pan : 1;
        const leftInput = (inputLeft?.[index] ?? 0) * inputGain * leftPan;
        const rightInput = (inputRight?.[index] ?? 0) * inputGain * rightPan;
        const steps = timeIsConstant
          ? constantSteps
          : Math.max(1 / 48, Math.min(16, timeSteps[index] ?? timeSteps[timeSteps.length - 1]));
        const offset = offsetIsConstant
          ? constantOffset
          : Math.max(-500, Math.min(500, offsetMs[index] ?? offsetMs[offsetMs.length - 1])) / 1000;
        const baseSeconds = (steps * 15) / this.tempo;
        const leftSamples = Math.max(
          1,
          Math.min(maximumDelay, (baseSeconds + Math.max(0, -offset)) * scope.sampleRate),
        );
        const rightSamples = Math.max(
          1,
          Math.min(maximumDelay, (baseSeconds + Math.max(0, offset)) * scope.sampleRate),
        );
        const leftUsesRecent = leftSamples <= leftRecent.length - 2;
        const rightUsesRecent = rightSamples <= rightRecent.length - 2;
        const delayedLeft = this.readLine(
          leftUsesRecent ? leftRecent : leftDelay,
          leftUsesRecent ? recentWriteIndex : writeIndex,
          leftSamples,
          leftUsesRecent ? 1 : archiveInverseScale,
        );
        const delayedRight = this.readLine(
          rightUsesRecent ? rightRecent : rightDelay,
          rightUsesRecent ? recentWriteIndex : writeIndex,
          rightSamples,
          rightUsesRecent ? 1 : archiveInverseScale,
        );
        const cutoff = feedbackCutoffIsConstant
          ? constantCutoff
          : Math.max(
              20,
              Math.min(
                scope.sampleRate * 0.49,
                feedbackCutoff[index] ?? feedbackCutoff[feedbackCutoff.length - 1],
              ),
            );
        const filterCoefficient = feedbackCutoffIsConstant
          ? constantFilterCoefficient
          : (feedbackCutoff[index] ?? feedbackCutoff[feedbackCutoff.length - 1]) >= 20000
            ? 1
            : 1 - Math.exp((-Math.PI * 2 * cutoff) / scope.sampleRate);
        leftFilter += filterCoefficient * (delayedLeft - leftFilter);
        rightFilter += filterCoefficient * (delayedRight - rightFilter);
        const repeatGain = feedbackVolumeIsConstant
          ? constantRepeatGain
          : Math.max(
              0,
              Math.min(1, feedbackVolume[index] ?? feedbackVolume[feedbackVolume.length - 1]),
            );
        const regeneration = repeatGain;
        const mode = feedbackModeIsConstant
          ? constantMode
          : Math.max(
              0,
              Math.min(2, Math.round(feedbackMode[index] ?? feedbackMode[feedbackMode.length - 1])),
            );
        let leftFeedback = leftFilter * regeneration;
        let rightFeedback = rightFilter * regeneration;
        if (mode === 2) {
          const swap = leftFeedback;
          leftFeedback = rightFeedback;
          rightFeedback = swap;
        }
        const invertStereo = mode !== 0;
        const leftWrite = (invertStereo ? rightInput : leftInput) + leftFeedback;
        const rightWrite = (invertStereo ? leftInput : rightInput) + rightFeedback;
        leftRecent[recentWriteIndex] = leftWrite;
        rightRecent[recentWriteIndex] = rightWrite;
        const leftScaled =
          Math.max(-archiveMaximum, Math.min(archiveMaximum, leftWrite)) * archiveScale;
        const rightScaled =
          Math.max(-archiveMaximum, Math.min(archiveMaximum, rightWrite)) * archiveScale;
        leftDelay[writeIndex] = leftScaled + (leftScaled >= 0 ? 0.5 : -0.5);
        rightDelay[writeIndex] = rightScaled + (rightScaled >= 0 ? 0.5 : -0.5);
        const directGain = dryVolumeIsConstant
          ? constantDirectGain
          : Math.max(0, Math.min(1, dryVolume[index] ?? dryVolume[dryVolume.length - 1]));
        outputLeft[index] = leftInput * directGain + leftFilter * repeatGain;
        outputRight[index] = rightInput * directGain + rightFilter * repeatGain;
        if (++writeIndex === leftDelay.length) writeIndex = 0;
        if (++recentWriteIndex === leftRecent.length) recentWriteIndex = 0;
      }
      this.writeIndex = writeIndex;
      this.recentWriteIndex = recentWriteIndex;
      this.filterState[0] = leftFilter;
      this.filterState[1] = rightFilter;
    }
  }

  scope.registerProcessor(moduleId, DelayProcessor);
}
