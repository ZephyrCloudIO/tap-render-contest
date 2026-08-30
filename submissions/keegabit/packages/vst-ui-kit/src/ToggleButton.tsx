export interface ToggleButtonProps {
  label: string;
  ariaLabel?: string;
  parameterId?: string;
  checked: boolean;
  momentary?: boolean;
  onChange: (checked: boolean) => void;
}

export function ToggleButton({
  label,
  ariaLabel = label,
  parameterId,
  checked,
  momentary = false,
  onChange,
}: ToggleButtonProps): React.JSX.Element {
  const release = () => {
    if (momentary) onChange(false);
  };
  return (
    <button
      className={`vst-toggle${checked ? " is-on" : ""}`}
      type="button"
      aria-label={ariaLabel}
      aria-pressed={checked}
      data-parameter-id={parameterId}
      data-parameter-label={parameterId ? label : undefined}
      title={`${ariaLabel}: ${checked ? "On" : "Off"}`}
      onClick={(event) => {
        if (!momentary) onChange(!checked);
        event.currentTarget.blur();
      }}
      onPointerDown={() => {
        if (momentary) onChange(true);
      }}
      onPointerUp={(event) => {
        release();
        event.currentTarget.blur();
      }}
      onPointerCancel={(event) => {
        release();
        event.currentTarget.blur();
      }}
      onPointerLeave={(event) => {
        release();
        event.currentTarget.blur();
      }}
    >
      <i aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
