import type { Keybinding } from "./types";

const binding = (
  command: string,
  key: string,
  context: Keybinding["context"] = "global",
  label = key,
): Keybinding => ({ command, key, context, label });

/**
 * FL Studio-compatible defaults from Image-Line's shortcut reference. Commands
 * are only intents: a host can support a subset now and grow without changing
 * a user's saved keymap. `Mod` means Ctrl on Windows/Linux and Cmd on macOS.
 */
export const FL_STUDIO_DEFAULT_KEYBINDINGS: readonly Keybinding[] = [
  binding("transport.toggle-playback", "Space", "transport"),
  binding("transport.stop", "Mod+H", "transport"),
  binding("transport.toggle-recording", "R", "transport"),
  binding("transport.toggle-playback-mode", "L", "transport"),
  binding("transport.toggle-metronome", "Mod+M", "transport"),
  binding("file.save", "Mod+S", "global"),
  binding("file.save-as", "Mod+Shift+S", "global"),
  binding("file.open", "Mod+O", "global"),
  binding("edit.undo", "Mod+Z", "global"),
  binding("window.toggle-playlist", "F5", "global"),
  binding("window.toggle-channel-rack", "F6", "global"),
  binding("window.toggle-piano-roll", "F7", "global"),
  binding("window.open-plugin-picker", "F8", "global"),
  binding("window.toggle-mixer", "F9", "global"),
  binding("window.toggle-browser", "Alt+F8", "global"),
  binding("window.close-active", "Escape", "global"),
  binding("window.close-all", "F12", "global"),
  binding("edit.select-all", "Mod+A", "piano-roll"),
  binding("edit.delete-selection", "Delete", "global"),
  binding("edit.delete-selection", "Backspace", "global"),
  binding("edit.duplicate-selection", "Mod+B", "piano-roll"),
  binding("note.transpose-semitone-up", "Shift+ArrowUp", "note", "Shift+Up"),
  binding("note.transpose-semitone-down", "Shift+ArrowDown", "note", "Shift+Down"),
  binding("note.transpose-octave-up", "Mod+ArrowUp", "note", "Mod+Up"),
  binding("note.transpose-octave-down", "Mod+ArrowDown", "note", "Mod+Down"),
  binding("track.move-up", "Alt+ArrowUp", "track", "Alt+Up"),
  binding("track.move-down", "Alt+ArrowDown", "track", "Alt+Down"),
  binding("track.toggle-mute", "M", "track"),
  binding("track.toggle-solo", "S", "track"),
  binding("playlist.tool.paint", "B", "playlist"),
  binding("playlist.tool.slice", "C", "playlist"),
  binding("playlist.tool.delete", "D", "playlist"),
  binding("playlist.tool.select", "E", "playlist"),
  binding("playlist.tool.draw", "P", "playlist"),
  binding("playlist.tool.mute", "T", "playlist"),
];
