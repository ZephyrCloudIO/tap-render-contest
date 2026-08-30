import { Button, ButtonGroup } from "@blueprintjs/core";
import { useRef } from "react";

export interface SegmentedTabsProps<T extends string> {
  value: T;
  items: readonly T[];
  onChange: (value: T) => void;
  getItemAttributes?: (item: T) => Record<`data-${string}`, string | number>;
  renderItem?: (item: T) => React.ReactNode;
}

export function SegmentedTabs<T extends string>({
  value,
  items,
  onChange,
  getItemAttributes,
  renderItem,
}: SegmentedTabsProps<T>): React.JSX.Element {
  const previousFocus = useRef<HTMLElement | null>(null);
  return (
    <ButtonGroup className="ui-segmented" role="tablist" data-control-info={`Selected: ${value}`}>
      <span className="ui-control-info" aria-hidden="true">
        Selected: {value}
      </span>
      {items.map((item) => (
        <Button
          key={item}
          role="tab"
          aria-selected={value === item}
          active={value === item}
          text={renderItem?.(item) ?? item}
          variant="minimal"
          {...getItemAttributes?.(item)}
          onPointerDown={(event) => {
            previousFocus.current = document.activeElement as HTMLElement | null;
            event.preventDefault();
          }}
          onClick={() => {
            onChange(item);
            queueMicrotask(() => previousFocus.current?.focus({ preventScroll: true }));
          }}
        />
      ))}
    </ButtonGroup>
  );
}
