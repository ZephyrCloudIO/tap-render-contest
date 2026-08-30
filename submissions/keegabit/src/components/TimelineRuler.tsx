import { useEffect, useRef, useState } from "react";

interface TimelineRulerProps {
  barCount: number;
  stepWidth: number;
  playheadStep: number;
  stepsPerBar: number;
  loopEnabled: boolean;
  loopStartStep: number;
  loopEndStep: number;
  onSeekStep: (step: number) => void;
  onSetLoopSteps: (startStep: number, endStep: number) => void;
  onClearLoop: () => void;
  className?: string;
}

export function TimelineRuler({
  barCount,
  stepWidth,
  playheadStep,
  stepsPerBar,
  loopEnabled,
  loopStartStep,
  loopEndStep,
  onSeekStep,
  onSetLoopSteps,
  onClearLoop,
  className = "",
}: TimelineRulerProps): React.JSX.Element {
  const [loopPreview, setLoopPreview] = useState<{ start: number; end: number } | null>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const totalSteps = barCount * stepsPerBar;
  const totalWidth = totalSteps * stepWidth;
  const activeLoop =
    loopPreview ?? (loopEnabled ? { start: loopStartStep, end: loopEndStep } : null);
  const clampStep = (step: number) => Math.max(0, Math.min(totalSteps - 1, step));

  useEffect(() => {
    const ruler = rulerRef.current;
    const canvas = canvasRef.current;
    const scrollport = ruler?.parentElement;
    if (!ruler || !canvas || !scrollport) return;
    let frame = 0;
    const draw = () => {
      frame = 0;
      const width = Math.max(1, scrollport.clientWidth);
      const height = 26;
      const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
      const pixelWidth = Math.round(width * pixelRatio);
      const pixelHeight = Math.round(height * pixelRatio);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) return;
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.fillStyle = "#30383e";
      context.fillRect(0, 0, width, height);
      const barWidth = stepsPerBar * stepWidth;
      const firstBar = Math.max(0, Math.floor(scrollport.scrollLeft / barWidth));
      const lastBar = Math.min(barCount - 1, Math.ceil((scrollport.scrollLeft + width) / barWidth));
      context.font = "9px monospace";
      context.textBaseline = "middle";
      for (let bar = firstBar; bar <= lastBar; bar += 1) {
        const x = bar * barWidth - scrollport.scrollLeft;
        context.fillStyle = "#1a2024";
        context.fillRect(Math.round(x + barWidth) - 1, 0, 1, height);
        context.fillStyle = "#9da7ad";
        context.fillText(String(bar + 1), x + 4, height / 2);
      }
    };
    const requestDraw = () => {
      if (!frame) frame = window.requestAnimationFrame(draw);
    };
    draw();
    const observer = new ResizeObserver(requestDraw);
    observer.observe(scrollport);
    scrollport.addEventListener("scroll", requestDraw, { passive: true });
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer.disconnect();
      scrollport.removeEventListener("scroll", requestDraw);
    };
  }, [barCount, stepWidth, stepsPerBar]);

  const beginPointer = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const ruler = event.currentTarget.parentElement;
    if (!ruler) return;
    const stepAt = (clientX: number) =>
      clampStep(Math.floor((clientX - ruler.getBoundingClientRect().left) / stepWidth));
    const anchor = stepAt(event.clientX);
    if (event.ctrlKey || event.metaKey) {
      if (loopEnabled && anchor >= loopStartStep && anchor < loopEndStep) {
        onClearLoop();
        return;
      }
      setLoopPreview({ start: anchor, end: anchor + 1 });
      const move = (moveEvent: PointerEvent) => {
        const current = stepAt(moveEvent.clientX);
        setLoopPreview({
          start: Math.min(anchor, current),
          end: Math.max(anchor, current) + 1,
        });
      };
      const finish = (upEvent: PointerEvent) => {
        const current = stepAt(upEvent.clientX);
        onSetLoopSteps(Math.min(anchor, current), Math.max(anchor, current) + 1);
        setLoopPreview(null);
        window.removeEventListener("pointermove", move);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", finish, { once: true });
      return;
    }
    onSeekStep(anchor);
    const move = (moveEvent: PointerEvent) => onSeekStep(stepAt(moveEvent.clientX));
    const finish = () => window.removeEventListener("pointermove", move);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish, { once: true });
  };

  return (
    <div ref={rulerRef} className={`timeline-ruler ${className}`} style={{ width: totalWidth }}>
      <canvas ref={canvasRef} className="timeline-ruler-canvas" />
      <button
        type="button"
        className="timeline-ruler-hit-target"
        aria-label="Timeline ruler; drag to seek, Control-drag to set loop"
        onPointerDown={beginPointer}
      />
      {activeLoop && (
        <div
          className="timeline-ruler-loop"
          style={{
            left: activeLoop.start * stepWidth,
            width: (activeLoop.end - activeLoop.start) * stepWidth,
          }}
        />
      )}
      <div
        className="timeline-ruler-playhead"
        style={{ left: Math.max(0, Math.min(totalSteps, playheadStep)) * stepWidth }}
      />
    </div>
  );
}
