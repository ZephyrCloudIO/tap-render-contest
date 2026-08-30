import { Button, Menu, MenuItem, PopoverNext } from "@tap-daw/ui";
import { useRef, useState } from "react";
import type { ModulationDestinationGroup, ModulationOption } from "../modulation/modulationCatalog";

interface MatrixMenuSelectProps {
  label: string;
  value: string;
  options?: readonly ModulationOption[];
  groups?: readonly ModulationDestinationGroup[];
  allowNone?: boolean;
  onChange: (value: string) => void;
}

export function MatrixMenuSelect({
  label,
  value,
  options = [],
  groups = [],
  allowNone = false,
  onChange,
}: MatrixMenuSelectProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const previousFocus = useRef<HTMLElement | null>(null);
  const allOptions = groups.length > 0 ? groups.flatMap((group) => group.items) : options;
  const selected = allOptions.find((option) => option.id === value);
  const choose = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
    queueMicrotask(() => previousFocus.current?.focus({ preventScroll: true }));
  };
  const optionItems = (items: readonly ModulationOption[]) =>
    items.map((option) => (
      <MenuItem
        key={option.id}
        text={option.label}
        roleStructure="listoption"
        selected={option.id === value}
        onClick={() => choose(option.id)}
      />
    ));
  const content = (
    <Menu className="siren-matrix-select__menu" aria-label={label}>
      {allowNone ? (
        <MenuItem
          text="---"
          roleStructure="listoption"
          selected={value === "none"}
          onClick={() => choose("none")}
        />
      ) : null}
      {groups.length > 0
        ? groups.map((group) => (
            <MenuItem
              key={group.id}
              text={group.label}
              roleStructure="listoption"
              selected={group.items.some((option) => option.id === value)}
              popoverProps={{ autoFocus: false, enforceFocus: false, placement: "right-start" }}
            >
              {optionItems(group.items)}
            </MenuItem>
          ))
        : optionItems(options)}
    </Menu>
  );

  return (
    <PopoverNext
      isOpen={open}
      onInteraction={setOpen}
      onClose={() => setOpen(false)}
      content={content}
      placement="bottom-start"
      autoFocus={false}
      enforceFocus={false}
      inheritDarkTheme
      popoverClassName="siren-matrix-select__popover"
    >
      <Button
        className="siren-matrix-select__trigger"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        text={selected?.label ?? "---"}
        endIcon="caret-down"
        alignText="start"
        fill
        variant="minimal"
        onPointerDown={(event) => {
          previousFocus.current = document.activeElement as HTMLElement | null;
          event.preventDefault();
        }}
      />
    </PopoverNext>
  );
}
