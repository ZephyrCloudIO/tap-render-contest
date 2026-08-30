import { useId } from "react";
import type { SelectorOption } from "./Selector";

export interface VerticalSelectorProps {
  label: string;
  parameterId?: string;
  value: number;
  options: readonly SelectorOption[];
  onChange: (value: number) => void;
}

export function VerticalSelector({
  label,
  parameterId,
  value,
  options,
  onChange,
}: VerticalSelectorProps): React.JSX.Element {
  const id = useId();
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const maximumIndex = Math.max(1, options.length - 1);
  const position = selectedIndex / maximumIndex;
  const updateIndex = (index: number) => {
    const option = options[Math.max(0, Math.min(options.length - 1, Math.round(index)))];
    if (option) onChange(option.value);
  };

  return (
    <label
      className="vst-vertical-selector"
      htmlFor={id}
      data-parameter-id={parameterId}
      data-parameter-label={parameterId ? label : undefined}
    >
      <span className="vst-vertical-selector__track">
        <i style={{ "--vst-selector-position": position } as React.CSSProperties} />
        <button
          id={id}
          type="button"
          role="slider"
          aria-label={label}
          aria-orientation="vertical"
          aria-valuemin={0}
          aria-valuemax={options.length - 1}
          aria-valuenow={selectedIndex}
          aria-valuetext={options[selectedIndex]?.label}
          onKeyDown={(event) => {
            let handled = true;
            if (event.key === "ArrowUp" || event.key === "ArrowRight") {
              event.preventDefault();
              updateIndex(selectedIndex - 1);
            } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
              event.preventDefault();
              updateIndex(selectedIndex + 1);
            } else if (event.key === "Home") {
              event.preventDefault();
              updateIndex(0);
            } else if (event.key === "End") {
              event.preventDefault();
              updateIndex(options.length - 1);
            } else handled = false;
            if (handled) event.currentTarget.blur();
          }}
          onPointerDown={(event) => {
            event.preventDefault();
            const startY = event.clientY;
            const startIndex = selectedIndex;
            const move = (pointerEvent: PointerEvent) => {
              const indexDelta = Math.round(((pointerEvent.clientY - startY) / 64) * maximumIndex);
              updateIndex(startIndex + indexDelta);
            };
            const stop = () => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", stop);
              window.removeEventListener("pointercancel", stop);
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", stop);
            window.addEventListener("pointercancel", stop);
          }}
        />
      </span>
      <span className="vst-vertical-selector__options" aria-hidden="true">
        {options.map((option, index) => (
          <span className={index === selectedIndex ? "is-selected" : ""} key={option.value}>
            {option.label}
          </span>
        ))}
      </span>
    </label>
  );
}
