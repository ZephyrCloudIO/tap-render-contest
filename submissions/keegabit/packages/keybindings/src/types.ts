/** The interface that initiated a DAW command. */
export type CommandSource = "keyboard" | "gui" | "mcp" | "console" | "accessibility";

/**
 * A context is supplied by the host so one key can mean different things in
 * different editors (for example, `S` in the mixer versus the piano roll).
 */
export type KeybindingContext =
  | "global"
  | "transport"
  | "playlist"
  | "channel-rack"
  | "piano-roll"
  | "mixer"
  | "browser"
  | "track"
  | "note";

/** A command name is deliberately an opaque, stable domain identifier. */
export type DawCommand = string;

export interface Keybinding {
  /** Stable domain command, e.g. `transport.toggle-playback`. */
  command: DawCommand;
  /** A portable chord such as `Mod+S`, `Shift+ArrowUp`, or `Space`. */
  key: string;
  /** Defaults to global. More-specific matching contexts take precedence. */
  context?: KeybindingContext;
  /** Whether the browser's normal behavior should be prevented after a match. */
  preventDefault?: boolean;
  /** Allows this shortcut while focus is inside a text-entry control. */
  allowInTextInput?: boolean;
  /** Allows a held key to repeatedly dispatch this command. */
  allowRepeat?: boolean;
  /** Human-readable help text; this is presentation data, not command logic. */
  label?: string;
}

export interface KeyboardIntent {
  command: DawCommand;
  source: "keyboard";
  context: KeybindingContext;
  binding: Keybinding;
  event: KeyboardEvent;
}

/** The source-neutral shape used by GUI, MCP, console, and keyboard adapters. */
export interface CommandIntent<TPayload = unknown> {
  command: DawCommand;
  source: CommandSource;
  payload?: TPayload;
}

export type IntentListener = (intent: CommandIntent) => void;
