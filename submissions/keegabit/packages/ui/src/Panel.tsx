import { Card } from "@blueprintjs/core";
import type { PropsWithChildren, ReactNode } from "react";

export interface PanelProps extends PropsWithChildren {
  title: string;
  eyebrow?: string;
  enabled?: boolean;
  accent?: string;
  actions?: ReactNode;
  className?: string;
  showHeader?: boolean;
}

export function Panel({
  title,
  eyebrow,
  enabled = true,
  accent = "var(--ui-accent)",
  actions,
  className = "",
  showHeader = true,
  children,
}: PanelProps): React.JSX.Element {
  return (
    <Card
      className={`ui-panel ${enabled ? "" : "ui-panel--disabled"} ${className}`}
      style={{ "--panel-accent": accent } as React.CSSProperties}
      compact
    >
      {showHeader && (
        <header className="ui-panel__header">
          <span className="ui-panel__signal" />
          <div>
            {eyebrow && <small>{eyebrow}</small>}
            <h2>{title}</h2>
          </div>
          {actions && <div className="ui-panel__actions">{actions}</div>}
        </header>
      )}
      <div className="ui-panel__body">{children}</div>
    </Card>
  );
}
