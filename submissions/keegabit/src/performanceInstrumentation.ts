interface PerformanceMetrics {
  componentRenders?: Record<string, number>;
  persistenceWrites?: Array<{ durationMs: number; startedAt: number }>;
}

export function installAudioExportBenchmark(): void {
  if (typeof window === "undefined" || !("__gridlinePerformanceMetrics" in window)) return;
  void import("./audioExport").then(
    ({
      createForwardRenderPlan,
      DEFAULT_FORWARD_RENDER_OPTIONS,
      encodeWav,
      renderProjectOffline,
    }) => {
      Object.assign(window, {
        __gridlineBenchmarkWavExport: async (
          project: Parameters<typeof createForwardRenderPlan>[0],
          options: { sampleRate: number; tailSeconds: number },
        ) => {
          const plan = createForwardRenderPlan(project, {
            ...DEFAULT_FORWARD_RENDER_OPTIONS,
            bitDepth: 16,
            sampleRate: options.sampleRate,
            tailSeconds: options.tailSeconds,
          });
          const totalStartedAt = performance.now();
          const renderStartedAt = performance.now();
          const renderProgressPercentages: number[] = [];
          const audio = await renderProjectOffline(plan, {
            onProgress: (progress) => {
              const percentage = Math.round(progress * 100);
              if (renderProgressPercentages.at(-1) !== percentage) {
                renderProgressPercentages.push(percentage);
              }
            },
            sampleRate: options.sampleRate,
          });
          const renderMs = performance.now() - renderStartedAt;
          const encodingStartedAt = performance.now();
          const encoded = encodeWav(audio, {
            bitDepth: 16,
            channels: "stereo",
            dither: false,
          });
          const encodingMs = performance.now() - encodingStartedAt;
          const totalMs = performance.now() - totalStartedAt;
          const audioDurationSeconds =
            (audio.channels[0]?.length ?? 0) / Math.max(1, audio.sampleRate);
          return {
            audioDurationSeconds,
            clippedSamples: encoded.clippedSamples,
            encodingMs,
            outputBytes: encoded.wav.byteLength,
            peakAmplitude: encoded.peakAmplitude,
            programDurationSeconds: plan.durationSeconds - options.tailSeconds,
            realTimeFactor: totalMs / 1_000 / Math.max(0.001, audioDurationSeconds),
            renderProgressPercentages,
            renderMs,
            sampleRate: audio.sampleRate,
            scheduleMs: 0,
            scheduledSteps: plan.endStep - plan.startStep,
            totalMs,
          };
        },
        __gridlineBenchmarkCancelledExport: async (
          project: Parameters<typeof createForwardRenderPlan>[0],
          options: { sampleRate: number; tailSeconds: number },
        ) => {
          const plan = createForwardRenderPlan(project, {
            ...DEFAULT_FORWARD_RENDER_OPTIONS,
            sampleRate: options.sampleRate,
            tailSeconds: options.tailSeconds,
          });
          const controller = new AbortController();
          const startedAt = performance.now();
          let abortScheduled = false;
          try {
            await renderProjectOffline(plan, {
              onProgress: (progress) => {
                if (progress <= 0 || abortScheduled) return;
                abortScheduled = true;
                window.setTimeout(() => controller.abort(), 0);
              },
              sampleRate: options.sampleRate,
              signal: controller.signal,
            });
            return { cancelled: false, elapsedMs: performance.now() - startedAt };
          } catch (error) {
            return {
              cancelled: (error as DOMException)?.name === "AbortError",
              elapsedMs: performance.now() - startedAt,
            };
          }
        },
      });
    },
  );
}

export function recordPersistenceWrite(startedAt: number, durationMs: number): void {
  if (typeof window === "undefined") return;
  const metrics = (window as typeof window & { __gridlinePerformanceMetrics?: PerformanceMetrics })
    .__gridlinePerformanceMetrics;
  metrics?.persistenceWrites?.push({ durationMs, startedAt });
}

export function recordComponentRender(componentName: string): void {
  if (typeof window === "undefined") return;
  const metrics = (window as typeof window & { __gridlinePerformanceMetrics?: PerformanceMetrics })
    .__gridlinePerformanceMetrics;
  if (!metrics) return;
  metrics.componentRenders ??= {};
  metrics.componentRenders[componentName] = (metrics.componentRenders[componentName] ?? 0) + 1;
}
