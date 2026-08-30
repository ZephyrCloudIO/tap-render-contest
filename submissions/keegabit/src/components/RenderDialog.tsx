import { Button, HTMLSelect, ProgressBar, Switch } from "@blueprintjs/core";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  type AudioWaveformPreview,
  audioExportFilename,
  createForwardRenderPlan,
  DEFAULT_FORWARD_RENDER_OPTIONS,
  estimatedAudioBytes,
  type ForwardRenderOptions,
} from "../audioExport";
import { type DawProject, STEPS_PER_BAR } from "../model";

export interface RenderDialogResult {
  audioBlob: Blob;
  clippedSamples: number;
  filename: string;
  outputBytes: number;
  peakAmplitude: number;
  renderMode: ForwardRenderOptions["renderMode"];
  waveform: AudioWaveformPreview;
}

interface RenderDialogProps {
  open: boolean;
  project: DawProject;
  onClose: () => void;
  onRender: (
    options: ForwardRenderOptions,
    signal: AbortSignal,
    onProgress: (progress: number, stage?: "encoding" | "preparing" | "rendering") => void,
  ) => Promise<RenderDialogResult>;
}

function formatDuration(seconds: number): string {
  const rounded = Math.ceil(seconds);
  const minutes = Math.floor(rounded / 60);
  const remainder = rounded % 60;
  return `${minutes}:${remainder.toString().padStart(2, "0")}`;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
  return `${(bytes / 1_000_000).toFixed(2)} MB`;
}

function formatPeak(amplitude: number): string {
  if (amplitude <= 0) return "silent";
  return `${(20 * Math.log10(amplitude)).toFixed(1)} dBFS peak`;
}

export function formatRenderElapsed(milliseconds: number): string {
  const totalTenths = Math.max(0, Math.floor(milliseconds / 100));
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  if (minutes === 0) return `${seconds}.${tenths}s`;
  return `${minutes}:${seconds.toString().padStart(2, "0")}.${tenths}`;
}

export function RenderDialog({
  open,
  project,
  onClose,
  onRender,
}: RenderDialogProps): React.JSX.Element | null {
  const [options, setOptions] = useState(DEFAULT_FORWARD_RENDER_OPTIONS);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<RenderDialogResult | null>(null);
  const [error, setError] = useState("");
  const [cancelled, setCancelled] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [stage, setStage] = useState<"encoding" | "preparing" | "rendering">("preparing");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [renderedAudioUrl, setRenderedAudioUrl] = useState("");
  const abortController = useRef<AbortController | null>(null);
  const renderStartedAt = useRef<number | null>(null);
  const plan = useMemo(() => createForwardRenderPlan(project, options), [options, project]);
  const estimatedBytes = estimatedAudioBytes(plan.durationSeconds, options);
  const loopAvailable = project.loopEnd > project.loopStart;

  useEffect(() => {
    if (!rendering) return;
    const updateElapsed = () => {
      if (renderStartedAt.current !== null) {
        setElapsedMs(performance.now() - renderStartedAt.current);
      }
    };
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 100);
    return () => window.clearInterval(timer);
  }, [rendering]);

  useEffect(() => {
    if (!result) {
      setRenderedAudioUrl("");
      return;
    }
    const url = URL.createObjectURL(result.audioBlob);
    setRenderedAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  if (!open) return null;

  const patchOptions = (patch: Partial<ForwardRenderOptions>) => {
    setResult(null);
    setError("");
    setCancelled(false);
    setOptions((current) => ({ ...current, ...patch }));
  };
  const setFormat = (format: ForwardRenderOptions["format"]) => {
    patchOptions({
      format,
      sampleRate: format === "mp3" && options.sampleRate > 48_000 ? 48_000 : options.sampleRate,
    });
  };
  const close = () => {
    if (rendering) return;
    setResult(null);
    setCancelled(false);
    onClose();
  };
  const downloadCompletedRender = () => {
    if (!result || !renderedAudioUrl) return;
    const download = document.createElement("a");
    download.href = renderedAudioUrl;
    download.download = result.filename;
    download.click();
  };
  const start = async () => {
    const controller = new AbortController();
    const startedAt = performance.now();
    abortController.current = controller;
    renderStartedAt.current = startedAt;
    setRendering(true);
    setResult(null);
    setError("");
    setCancelled(false);
    setProgress(0);
    setStage("preparing");
    setElapsedMs(0);
    try {
      const completed = await onRender(options, controller.signal, (nextProgress, nextStage) => {
        setProgress(nextProgress);
        if (nextStage) setStage(nextStage);
      });
      setResult(completed);
      setProgress(1);
    } catch (renderError) {
      if ((renderError as DOMException)?.name === "AbortError") {
        setCancelled(true);
      } else {
        setError(renderError instanceof Error ? renderError.message : "The render failed.");
      }
    } finally {
      setElapsedMs(performance.now() - startedAt);
      renderStartedAt.current = null;
      abortController.current = null;
      setRendering(false);
    }
  };

  return (
    <div className="render-dialog-backdrop">
      <section
        className="render-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="render-dialog-title"
      >
        <header className="render-dialog-header">
          <div>
            <span>FORWARD RENDERER</span>
            <h2 id="render-dialog-title">
              Render to {audioExportFilename(project.name, options.format)}
            </h2>
          </div>
          <Button
            minimal
            icon="cross"
            aria-label="Close renderer"
            disabled={rendering}
            onClick={close}
          />
        </header>

        <div className="render-dialog-body">
          <fieldset disabled={rendering}>
            <legend>Project</legend>
            <div className="render-setting-grid">
              <label htmlFor="render-range">
                <span>Range</span>
                <HTMLSelect
                  id="render-range"
                  fill
                  value={options.range}
                  onChange={(event) =>
                    patchOptions({ range: event.target.value as ForwardRenderOptions["range"] })
                  }
                >
                  <option value="song">Full song</option>
                  <option value="loop" disabled={!loopAvailable}>
                    Loop region
                  </option>
                </HTMLSelect>
              </label>
              <label htmlFor="render-tail">
                <span>Tail</span>
                <HTMLSelect
                  id="render-tail"
                  fill
                  value={options.tailSeconds}
                  onChange={(event) => patchOptions({ tailSeconds: Number(event.target.value) })}
                >
                  <option value={0}>Cut remainder</option>
                  <option value={2}>Leave 2 seconds</option>
                  <option value={3}>Leave 3 seconds</option>
                  <option value={5}>Leave 5 seconds</option>
                  <option value={10}>Leave 10 seconds</option>
                </HTMLSelect>
              </label>
            </div>
            <div className="render-summary">
              <span>Length: {(plan.endStep - plan.startStep) / STEPS_PER_BAR} bars</span>
              <span>Total time: {formatDuration(plan.durationSeconds)}</span>
              <span>Estimated size: {formatBytes(estimatedBytes)}</span>
            </div>
          </fieldset>

          <fieldset disabled={rendering}>
            <legend>Output format</legend>
            <div className="render-format-row">
              <button
                type="button"
                className={options.format === "wav" ? "render-format-active" : ""}
                aria-pressed={options.format === "wav"}
                onClick={() => setFormat("wav")}
              >
                {options.format === "wav" ? "●" : "○"} WAV
              </button>
              <button
                type="button"
                className={options.format === "mp3" ? "render-format-active" : ""}
                aria-pressed={options.format === "mp3"}
                onClick={() => setFormat("mp3")}
              >
                {options.format === "mp3" ? "●" : "○"} MP3
              </button>
              <button type="button" disabled>
                ○ OGG
              </button>
              <button type="button" disabled>
                ○ FLAC
              </button>
            </div>
            <div className="render-setting-grid">
              {options.format === "wav" ? (
                <label htmlFor="render-bit-depth">
                  <span>WAV bit depth</span>
                  <HTMLSelect
                    id="render-bit-depth"
                    fill
                    value={options.bitDepth}
                    onChange={(event) =>
                      patchOptions({ bitDepth: Number(event.target.value) as 16 | 24 | 32 })
                    }
                  >
                    <option value={16}>16-bit integer</option>
                    <option value={24}>24-bit integer</option>
                    <option value={32}>32-bit float</option>
                  </HTMLSelect>
                </label>
              ) : (
                <label htmlFor="render-mp3-bitrate">
                  <span>MP3 bitrate</span>
                  <HTMLSelect
                    id="render-mp3-bitrate"
                    fill
                    value={options.mp3Bitrate}
                    onChange={(event) =>
                      patchOptions({
                        mp3Bitrate: Number(
                          event.target.value,
                        ) as ForwardRenderOptions["mp3Bitrate"],
                      })
                    }
                  >
                    <option value={128}>128 kbps</option>
                    <option value={192}>192 kbps</option>
                    <option value={256}>256 kbps</option>
                    <option value={320}>320 kbps</option>
                  </HTMLSelect>
                </label>
              )}
              <label htmlFor="render-channels">
                <span>Channels</span>
                <HTMLSelect
                  id="render-channels"
                  fill
                  value={options.channels}
                  onChange={(event) =>
                    patchOptions({
                      channels: event.target.value as ForwardRenderOptions["channels"],
                    })
                  }
                >
                  <option value="stereo">Stereo</option>
                  <option value="mono">Mono</option>
                </HTMLSelect>
              </label>
            </div>
          </fieldset>

          <fieldset disabled={rendering}>
            <legend>Quality</legend>
            <div className="render-setting-grid">
              <label htmlFor="render-mode">
                <span>Render speed</span>
                <HTMLSelect
                  id="render-mode"
                  fill
                  value={options.renderMode}
                  onChange={(event) =>
                    patchOptions({
                      renderMode: event.target.value as ForwardRenderOptions["renderMode"],
                    })
                  }
                >
                  <option value="realtime">Real-time · maximum compatibility</option>
                  <option value="fast">Fast · complete offline render</option>
                </HTMLSelect>
              </label>
              <label htmlFor="render-sample-rate">
                <span>Sample rate</span>
                <HTMLSelect
                  id="render-sample-rate"
                  fill
                  value={options.sampleRate}
                  onChange={(event) => patchOptions({ sampleRate: Number(event.target.value) })}
                >
                  <option value={44_100}>44.1 kHz</option>
                  <option value={48_000}>48 kHz</option>
                  <option value={96_000} disabled={options.format === "mp3"}>
                    96 kHz
                  </option>
                </HTMLSelect>
              </label>
              <div className="render-switches">
                <Switch
                  checked={options.dither}
                  disabled={options.format === "mp3" || options.bitDepth === 32}
                  label="Dithering"
                  onChange={(event) => patchOptions({ dither: event.currentTarget.checked })}
                />
              </div>
            </div>
            {options.renderMode === "fast" && (
              <div className="render-compatibility is-compatible">
                Fast rendering includes the complete project signal path: instruments, samples,
                inserts, sends, and master effects.
              </div>
            )}
          </fieldset>

          <fieldset disabled={rendering}>
            <legend>Signal path</legend>
            <div className="render-switches is-horizontal">
              <Switch
                checked={options.includeInsertEffects}
                label="Enable insert effects"
                onChange={(event) =>
                  patchOptions({ includeInsertEffects: event.currentTarget.checked })
                }
              />
              <Switch
                checked={options.includeMasterEffects}
                label="Enable master effects"
                onChange={(event) =>
                  patchOptions({ includeMasterEffects: event.currentTarget.checked })
                }
              />
            </div>
          </fieldset>

          {(rendering || result) && (
            <div className="render-progress">
              <ProgressBar
                value={progress}
                intent={result ? "success" : "primary"}
                animate={rendering}
              />
              <div className="render-progress-details">
                <span role="status" aria-live="polite">
                  {result
                    ? `Complete · ${result.renderMode === "fast" ? "Fast" : "Real-time"} · ${formatBytes(result.outputBytes)}${
                        result.clippedSamples ? ` · ${result.clippedSamples} clipped samples` : ""
                      } · ${formatPeak(result.peakAmplitude)}`
                    : stage === "preparing"
                      ? "Preparing instruments, samples, and effects…"
                      : stage === "encoding"
                        ? `Song rendered 100% · Encoding ${options.format.toUpperCase()}…`
                        : `${options.renderMode === "fast" ? "Rendering offline" : "Rendering in real time"} · ${Math.round(progress * 100)}%`}
                </span>
                <span className="render-elapsed" aria-live="off">
                  {result ? (
                    <>Completed in {formatRenderElapsed(elapsedMs)}</>
                  ) : stage === "rendering" && progress >= 0.01 && progress < 1 ? (
                    <>
                      Elapsed {formatRenderElapsed(elapsedMs)} · about{" "}
                      {formatRenderElapsed((elapsedMs / progress) * (1 - progress))} remaining
                    </>
                  ) : (
                    <>Elapsed {formatRenderElapsed(elapsedMs)}</>
                  )}
                </span>
              </div>
            </div>
          )}
          {cancelled && (
            <div className="render-cancelled" role="status">
              Render cancelled after {formatRenderElapsed(elapsedMs)}.
            </div>
          )}
          {result && renderedAudioUrl && (
            <RenderedAudioPreview
              audioUrl={renderedAudioUrl}
              filename={result.filename}
              waveform={result.waveform}
            />
          )}
          {error && <div className="render-error">{error}</div>}
        </div>

        <footer className="render-dialog-footer">
          <span>Forward rendering captures the same master bus used for playback.</span>
          {rendering ? (
            <Button
              intent="danger"
              icon="stop"
              text="Cancel"
              onClick={() => abortController.current?.abort()}
            />
          ) : (
            <div className="render-dialog-actions">
              {result && (
                <Button icon="download" text="Download" onClick={downloadCompletedRender} />
              )}
              <Button
                intent="success"
                icon={result ? "refresh" : "play"}
                text={result ? "Render again" : "Start render"}
                onClick={() => void start()}
              />
            </div>
          )}
        </footer>
      </section>
    </div>
  );
}

interface RenderedAudioPreviewProps {
  audioUrl: string;
  filename: string;
  waveform: AudioWaveformPreview;
}

function RenderedAudioPreview({
  audioUrl,
  filename,
  waveform,
}: RenderedAudioPreviewProps): React.JSX.Element {
  const width = 1_000;
  const height = 112;
  const middle = height / 2;
  const pointCount = waveform.maximums.length;
  const peak = Math.max(
    0.000_001,
    ...waveform.maximums.map(Math.abs),
    ...waveform.minimums.map(Math.abs),
  );
  const pointAt = (index: number, value: number) => {
    const x = pointCount <= 1 ? 0 : (index / (pointCount - 1)) * width;
    const y = middle - (value / peak) * (middle - 5);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  };
  const upper = waveform.maximums.map((value, index) => pointAt(index, value));
  const lower = waveform.minimums.map((value, index) => pointAt(index, value)).reverse();

  return (
    <section className="render-audio-preview" aria-labelledby="render-audio-preview-title">
      <div className="render-audio-preview-header">
        <strong id="render-audio-preview-title">Rendered audio</strong>
        <span>{filename}</span>
      </div>
      <svg
        className="render-waveform"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Waveform preview of the completed render"
      >
        <line x1="0" y1={middle} x2={width} y2={middle} />
        {pointCount > 0 && <polygon points={[...upper, ...lower].join(" ")} />}
      </svg>
      {/* biome-ignore lint/a11y/useMediaCaption: Project renders are music without a dialogue transcript. */}
      <audio controls preload="metadata" src={audioUrl} aria-label={`Preview ${filename}`} />
    </section>
  );
}
