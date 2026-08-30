import { Button, Menu, MenuItem, PopoverNext } from "@blueprintjs/core";
import { useRef, useState } from "react";

export interface HierarchicalMenuItem {
  id: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface HierarchicalMenuCollection {
  id: string;
  label: string;
  items: readonly HierarchicalMenuItem[];
}

export interface HierarchicalMenuGroup {
  id: string;
  label: string;
  items?: readonly HierarchicalMenuItem[];
  collections?: readonly HierarchicalMenuCollection[];
}

export interface HierarchicalMenuProps {
  label: string;
  parameterId?: string;
  groups: readonly HierarchicalMenuGroup[];
  value: string;
  onChange: (value: string) => void;
  detail?: string;
  className?: string;
  icon?: React.ComponentProps<typeof Button>["icon"];
  iconOnly?: boolean;
  title?: string;
}

function itemsInGroup(group: HierarchicalMenuGroup): readonly HierarchicalMenuItem[] {
  return group.collections?.flatMap((collection) => collection.items) ?? group.items ?? [];
}

export function HierarchicalMenu({
  label,
  parameterId,
  groups,
  value,
  onChange,
  detail,
  className = "",
  icon,
  iconOnly = false,
  title,
}: HierarchicalMenuProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const previousFocus = useRef<HTMLElement | null>(null);
  const selectedItem = groups.flatMap(itemsInGroup).find((item) => item.id === value);
  const choose = (id: string) => {
    onChange(id);
    setOpen(false);
    queueMicrotask(() => previousFocus.current?.focus({ preventScroll: true }));
  };
  const rememberFocus = (event: React.PointerEvent<HTMLElement>) => {
    previousFocus.current = document.activeElement as HTMLElement | null;
    event.preventDefault();
  };
  const renderItems = (items: readonly HierarchicalMenuItem[]) =>
    items.map((item) => (
      <MenuItem
        key={item.id}
        text={item.label}
        label={item.description}
        disabled={item.disabled}
        roleStructure="listoption"
        selected={item.id === value}
        onClick={() => choose(item.id)}
      />
    ));

  const menu = (
    <Menu className="ui-hierarchical-menu__popover" aria-label={label} role="menu">
      {groups.map((group) => (
        <MenuItem
          key={group.id}
          text={group.label}
          selected={itemsInGroup(group).some((item) => item.id === value)}
          roleStructure="listoption"
          popoverProps={{ autoFocus: false, enforceFocus: false, placement: "right-start" }}
        >
          {group.collections
            ? group.collections.map((collection) => (
                <MenuItem
                  key={collection.id}
                  text={collection.label}
                  selected={collection.items.some((item) => item.id === value)}
                  roleStructure="listoption"
                  popoverProps={{ autoFocus: false, enforceFocus: false, placement: "right-start" }}
                >
                  {renderItems(collection.items)}
                </MenuItem>
              ))
            : renderItems(group.items ?? [])}
        </MenuItem>
      ))}
    </Menu>
  );

  return (
    <PopoverNext
      isOpen={open}
      onInteraction={setOpen}
      onClose={() => setOpen(false)}
      content={menu}
      placement="bottom-start"
      autoFocus={false}
      enforceFocus={false}
      inheritDarkTheme
      popoverClassName="ui-blueprint-popover"
    >
      {iconOnly ? (
        <Button
          data-parameter-id={parameterId}
          className={`ui-hierarchical-menu__trigger ${className}`.trim()}
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={open}
          fill
          icon={icon}
          title={title}
          variant="minimal"
          onPointerDown={rememberFocus}
        />
      ) : (
        <Button
          data-parameter-id={parameterId}
          className={`ui-hierarchical-menu__trigger ${className}`.trim()}
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={open}
          alignText="start"
          fill
          icon={icon}
          endIcon="caret-down"
          title={title}
          variant="minimal"
          onPointerDown={rememberFocus}
        >
          <span>
            <strong>{selectedItem?.label ?? "Choose"}</strong>
            {detail && <small>{detail}</small>}
          </span>
        </Button>
      )}
    </PopoverNext>
  );
}
