import { useEffect, useRef, useState } from "react";

export interface DragValueProps {
  label: string;
  parameterId?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  formatValue?: (value: number) => string;
  onChange: (value: number) => void;
}

export function DragValue({
  label,
  parameterId,
  value,
  min,
  max,
  step,
  formatValue = String,
  onChange,
}: DragValueProps): React.JSX.Element {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelCommitRef = useRef(false);
  const suppressClickRef = useRef(false);
  const updateValue = (nextValue: number) => {
    const stepped = min + Math.round((nextValue - min) / step) * step;
    onChange(Number(Math.max(min, Math.min(max, stepped)).toFixed(6)));
  };
  const commit = (raw = draft) => {
    const next = Number(raw);
    if (Number.isFinite(next)) updateValue(next);
    setEditing(false);
  };

  useEffect(() => {
    if (!editing) setDraft(String(value));
  }, [editing, value]);

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  return (
    <div className="vst-drag-value" data-parameter-id={parameterId} data-parameter-label={label}>
      <span>{label}</span>
      <span className="vst-drag-value__plate">
        {editing ? (
          <input
            ref={inputRef}
            className="vst-drag-value__input"
            type="text"
            inputMode="decimal"
            aria-label={label}
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commit();
                event.currentTarget.blur();
              } else if (event.key === "Escape") {
                event.preventDefault();
                cancelCommitRef.current = true;
                setEditing(false);
                event.currentTarget.blur();
              }
            }}
            onBlur={() => {
              if (cancelCommitRef.current) {
                cancelCommitRef.current = false;
                setDraft(String(value));
                return;
              }
              commit();
            }}
          />
        ) : (
          <button
            type="button"
            role="slider"
            aria-label={label}
            aria-orientation="vertical"
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={value}
            aria-valuetext={formatValue(value)}
            onClick={() => {
              if (suppressClickRef.current) {
                suppressClickRef.current = false;
                return;
              }
              setEditing(true);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === "F2") {
                event.preventDefault();
                setEditing(true);
              } else if (event.key === "ArrowUp" || event.key === "ArrowRight") {
                event.preventDefault();
                updateValue(value + step);
                event.currentTarget.blur();
              } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
                event.preventDefault();
                updateValue(value - step);
                event.currentTarget.blur();
              } else if (event.key === "Home") {
                event.preventDefault();
                updateValue(min);
                event.currentTarget.blur();
              } else if (event.key === "End") {
                event.preventDefault();
                updateValue(max);
                event.currentTarget.blur();
              }
            }}
            onPointerDown={(event) => {
              event.preventDefault();
              const startY = event.clientY;
              const startValue = value;
              let didDrag = false;
              const move = (pointerEvent: PointerEvent) => {
                if (Math.abs(startY - pointerEvent.clientY) >= 3) didDrag = true;
                const steps = Math.round((startY - pointerEvent.clientY) / 18);
                updateValue(startValue + steps * step);
              };
              const stop = () => {
                suppressClickRef.current = didDrag;
                window.removeEventListener("pointermove", move);
                window.removeEventListener("pointerup", stop);
                window.removeEventListener("pointercancel", stop);
              };
              window.addEventListener("pointermove", move);
              window.addEventListener("pointerup", stop);
              window.addEventListener("pointercancel", stop);
            }}
          >
            <strong>{formatValue(value)}</strong>
            <i aria-hidden="true">↕</i>
          </button>
        )}
      </span>
    </div>
  );
}
