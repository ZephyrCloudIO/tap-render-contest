import { CommandBus } from "./commandBus";
import type { Keybinding, KeybindingContext, KeyboardIntent } from "./types";

function normalizedKey(value: string): string {
  const aliases: Record<string, string> = {
    " ": "space",
    cmd: "meta",
    command: "meta",
    control: "control",
    ctrl: "control",
    del: "delete",
    esc: "escape",
    option: "alt",
    return: "enter",
  };
  const lower = value.toLowerCase();
  return aliases[lower] ?? lower.trim();
}

function isTextInput(target: EventTarget | null): boolean {
  return (
    typeof HTMLElement !== "undefined" &&
    target instanceof HTMLElement &&
    target.matches("input, textarea, select, [contenteditable='true']")
  );
}

function chordMatches(event: KeyboardEvent, chord: string): boolean {
  const parts = chord.split("+").map(normalizedKey);
  const key = parts.at(-1);
  if (!key) return false;
  const modifierParts = new Set(parts.slice(0, -1));
  const requiresPrimary = modifierParts.has("mod");
  const eventPrimary = event.ctrlKey || event.metaKey;
  if (normalizedKey(event.key) !== key) return false;
  if (requiresPrimary !== eventPrimary) return false;
  if (!requiresPrimary && modifierParts.has("control") !== event.ctrlKey) return false;
  if (!requiresPrimary && modifierParts.has("meta") !== event.metaKey) return false;
  if (modifierParts.has("alt") !== event.altKey) return false;
  if (modifierParts.has("shift") !== event.shiftKey) return false;

  // A chord with no modifier must not accidentally match a modified key press.
  return (
    modifierParts.size > 0 || (!event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey)
  );
}

/**
 * Maps DOM keyboard events to command intents. Hosts own command execution by
 * subscribing to `bus`, which lets keyboard, GUI, MCP, and console all reach
 * the same command handler.
 */
export class KeybindingManager {
  readonly bus: CommandBus;
  private bindings: Keybinding[];

  constructor(bindings: readonly Keybinding[] = [], bus = new CommandBus()) {
    this.bindings = [...bindings];
    this.bus = bus;
  }

  list(): readonly Keybinding[] {
    return this.bindings;
  }

  replace(bindings: readonly Keybinding[]): void {
    this.bindings = [...bindings];
  }

  add(binding: Keybinding): () => void {
    this.bindings.push(binding);
    return () => {
      const index = this.bindings.indexOf(binding);
      if (index !== -1) this.bindings.splice(index, 1);
    };
  }

  handle(
    event: KeyboardEvent,
    contexts: readonly KeybindingContext[] = ["global"],
  ): KeyboardIntent | null {
    const binding = this.find(event, contexts);
    if (!binding) return null;
    if (binding.preventDefault ?? true) event.preventDefault();
    const context = binding.context ?? "global";
    const intent: KeyboardIntent = {
      command: binding.command,
      source: "keyboard",
      context,
      binding,
      event,
    };
    this.bus.dispatch(intent);
    return intent;
  }

  private find(
    event: KeyboardEvent,
    contexts: readonly KeybindingContext[],
  ): Keybinding | undefined {
    const orderedContexts = [...new Set([...contexts, "global"])];
    for (const context of orderedContexts) {
      const binding = this.bindings.find((candidate) => {
        if ((candidate.context ?? "global") !== context) return false;
        if (event.repeat && !candidate.allowRepeat) return false;
        if (isTextInput(event.target) && !candidate.allowInTextInput) return false;
        return chordMatches(event, candidate.key);
      });
      if (binding) return binding;
    }
    return undefined;
  }
}

export function matchesKeybinding(event: KeyboardEvent, chord: string): boolean {
  return chordMatches(event, chord);
}
