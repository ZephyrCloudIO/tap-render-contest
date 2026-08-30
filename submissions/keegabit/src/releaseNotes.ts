import busCompressorPreview from "@tap-daw/vst-bus-compressor/preview";
import delayPreview from "@tap-daw/vst-delay/preview";
import lpPreview from "@tap-daw/vst-lp/preview";
import monolitePreview from "@tap-daw/vst-monolite/preview";
import reverbPreview from "@tap-daw/vst-reverb/preview";
import simpleSynthPreview from "@tap-daw/vst-simple-synth/preview";
import sirenPreview from "@tap-daw/vst-siren/preview";
import tapeMachinePreview from "@tap-daw/vst-tape-machine/preview";
import weblerPreview from "@tap-daw/vst-webler/preview";
import performance0131ReleaseImage from "./assets/release-notes/gridline-performance-0.13.1.png";
import pianoRollReleaseImage from "./assets/release-notes/gridline-piano-roll.png";
import pianoRoll0111ReleaseImage from "./assets/release-notes/gridline-piano-roll-0.11.1.png";
import playlistReleaseImage from "./assets/release-notes/gridline-playlist.png";

export interface ReleaseNote {
  version: string;
  highlights: string[];
  images?: Array<{
    src: string;
    alt: string;
    width: number;
    height: number;
  }>;
}

interface ReleaseVisit {
  firstJoinedAt: string;
  lastSeenVersion: string;
  lastVisitedAt: string;
}

interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const RELEASE_VISIT_KEY = "gridline.release-visit.v1";

/**
 * Customer-facing changes, listed once for each released studio version.
 *
 * Keep this list in sync when the release version is bumped so returning
 * users can see exactly what changed while they were away.
 */
export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: "0.15.8",
    highlights: [
      "Replaced blocked blob-backed audio modules with a packaged worklet runtime so Play, instruments, effects, drums, samplers, and playlist audio can start inside TAP.",
    ],
  },
  {
    version: "0.15.7",
    highlights: [
      "Restored TAP AudioWorklet startup for Siren, MonoLite, Simple Synth, and the complete WAM effect suite so transport playback produces audio again.",
    ],
  },
  {
    version: "0.15.6",
    highlights: [
      "Fixed TAP package loading so the studio UI, styles, and bundled assets resolve from the installed release directory.",
    ],
  },
  {
    version: "0.15.5",
    highlights: [
      "Export complete songs to WAV or MP3 with fast offline rendering, progress and cancellation controls, a download fallback, and a finished waveform preview.",
      "BPM automation now drives live playback and rendered timing, while transport updates no longer cause repeated autosaves or toolbar layout shifts.",
    ],
  },
  {
    version: "0.15.4",
    highlights: [
      "Repeated playlist patterns now play reliably, and playlist edit-mode shortcuts only respond while the Playlist is focused.",
    ],
  },
  {
    version: "0.15.3",
    highlights: [
      "Fixed startup for returning users by migrating projects saved before automation support.",
    ],
  },
  {
    version: "0.15.2",
    highlights: [
      "Added editable automation clips and MCP automation controls, plus storage-full warnings that disable repeated autosave attempts.",
    ],
  },
  {
    version: "0.15.1",
    highlights: [
      "Added a movable Audio Graph with live project routing, inspectable plugin internals, a fixed minimap, middle-drag panning, and Shift-wheel fit zoom.",
    ],
  },
  {
    version: "0.15.0",
    highlights: [
      "MIDI controller support, reliable Pause and Stop cleanup, mid-note resume, and precise live Piano Roll loops make performance and transport behavior deterministic.",
      "Render-thread scheduling, worker compilation, bounded editors, mixer virtualization, and optimized DSP hot paths keep large projects responsive.",
      "Gridline Fracture, user presets, compressor sidechains, and corrected musical delay timing expand the plugin suite.",
      "New songwriting and production actions generate song structures, chords, melodies, arpeggios, and mixer chains.",
    ],
  },
  {
    version: "0.14.0",
    highlights: [
      "Save, load, and export portable Gridline projects with complete plugin state and embedded audio.",
      "Project-file failures now appear as clear error notifications.",
    ],
  },
  {
    version: "0.13.2",
    highlights: [
      "Thumbnail images now download much faster while staying crisp at their displayed size.",
    ],
  },
  {
    version: "0.13.1",
    images: [
      {
        src: performance0131ReleaseImage,
        alt: "Gridline performance benchmark improvements from worst to best recorded results",
        width: 480,
        height: 302,
      },
    ],
    highlights: [
      "Large projects now start, scroll, and edit much faster through canvas rendering, virtualization, structural sharing, and tighter render isolation.",
      "Playback, stopping, seeking, and fractional loops are now deterministic and resilient during rapid transport interactions.",
    ],
  },
  {
    version: "0.13.0",
    images: [
      {
        src: playlistReleaseImage,
        alt: "Gridline's canvas playlist showing patterns, audio clips, track controls, and the timeline grid",
        width: 480,
        height: 241,
      },
    ],
    highlights: [
      "The Playlist now uses a high-performance canvas with responsive clip previews, precise grid alignment, smooth navigation, and edge autoscroll while dragging.",
      "Patterns and audio clips can be trimmed from either edge without shrinking their source content, and audio clips have an instance-only stretch mode.",
      "Playlist editing now includes slicing, clip selection, duplication, mute controls, track management, and source-aware clip context menus.",
    ],
  },
  {
    version: "0.12.0",
    images: [
      {
        src: sirenPreview,
        alt: "Siren plugin preview",
        width: 480,
        height: 188,
      },
      {
        src: simpleSynthPreview,
        alt: "Gridline Simple Synth plugin preview",
        width: 640,
        height: 360,
      },
      {
        src: weblerPreview,
        alt: "Webler plugin preview",
        width: 480,
        height: 95,
      },
      {
        src: monolitePreview,
        alt: "MonoLite plugin preview",
        width: 640,
        height: 360,
      },
      {
        src: reverbPreview,
        alt: "Gridline Reverb plugin preview",
        width: 480,
        height: 146,
      },
      {
        src: tapeMachinePreview,
        alt: "Tape Machine plugin preview",
        width: 720,
        height: 360,
      },
      {
        src: lpPreview,
        alt: "Gridline LP plugin preview",
        width: 480,
        height: 237,
      },
      {
        src: busCompressorPreview,
        alt: "Bus Compressor plugin preview",
        width: 640,
        height: 300,
      },
      {
        src: delayPreview,
        alt: "Gridline Delay plugin preview",
        width: 480,
        height: 126,
      },
    ],
    highlights: [
      "Standardized all nine plugins with manifests, exposed parameters, saved state and presets, keyboard-safe controls, previews, and performance benchmarks.",
      "Plugin windows now fit edge-to-edge and resize at their native aspect ratio.",
      "Added Simple Synth, MonoLite, Bus Compressor, and Tape Machine with dedicated WAM2 audio processing and improved interfaces.",
    ],
  },
  {
    version: "0.11.2",
    highlights: ["Fixed preview audio when duplicating Piano Roll notes."],
  },
  {
    version: "0.11.1",
    images: [
      {
        src: pianoRoll0111ReleaseImage,
        alt: "Gridline Piano Roll with duplicated notes selected",
        width: 480,
        height: 316,
      },
    ],
    highlights: ["Duplicate selected Piano Roll notes with Shift-drag or Mod+D."],
  },
  {
    version: "0.11.0",
    images: [
      {
        src: pianoRollReleaseImage,
        alt: "Gridline Piano Roll showing a dense arrangement with the compact overview minimap",
        width: 480,
        height: 347,
      },
    ],
    highlights: [
      "Piano Roll notes now remember their values, the minimap scales and zooms under the cursor, grids stay readable when zoomed out, and note colors use matching borders.",
    ],
  },
  {
    version: "0.10.0",
    images: [
      {
        src: pianoRollReleaseImage,
        alt: "Gridline's high-performance piano roll showing MIDI notes, pitch labels, and the overview minimap",
        width: 480,
        height: 227,
      },
    ],
    highlights: [
      "The Piano Roll has been rebuilt around a single high-performance canvas, replacing the old button-per-cell grid while preserving exact fractional MIDI timing and existing projects.",
      "Draw, place-and-drag, erase, marquee-select, move, transpose, mass-resize, and batch-edit notes with a nearby properties popup, held-note audition, playback glow, row highlights, and subtle pitch labels.",
      "Navigate dense arrangements with Shift-wheel time zoom, Alt-wheel pitch zoom, edge-drag autoscroll, the Elastic Horizon workspace, and a timeline that automatically keeps two empty bars ready without forcing every clip to show 64 bars.",
      "A transparent minimap now previews the full MIDI arrangement with draggable viewport navigation, bounded note-aware pitch framing, resize handles, and double-click fit/restore behavior.",
      "The standalone piano-roll package includes a dedicated testbench, backwards-compatible Gridline integration, configurable visual features, and extensive interaction, geometry, rendering, and performance coverage.",
    ],
  },
  {
    version: "0.9.4",
    images: [
      {
        src: delayPreview,
        alt: "Gridline Delay interface with input, feedback, time, offset, and dry controls",
        width: 480,
        height: 126,
      },
      {
        src: lpPreview,
        alt: "Gridline LP interface with cutoff and resonance controls",
        width: 480,
        height: 237,
      },
    ],
    highlights: [
      "Gridline LP and Gridline Delay are now complete WAM2 mixer effects with real AudioWorklet processing and optional native VST3 builds.",
      "Gridline Delay adds input pan and level, normal, inverted, and ping-pong feedback, filtered repeats, tempo-relative timing, stereo offset, and a separate dry level.",
      "Plugin-owned effect windows now open automatically when inserted, show only the effect interface beneath the titlebar, and resize at the plugin's native aspect ratio.",
    ],
  },
  {
    version: "0.9.3",
    images: [
      {
        src: reverbPreview,
        alt: "Gridline Reverb interface with Mid/Side, room, decay, and mix controls",
        width: 480,
        height: 146,
      },
    ],
    highlights: [
      "Gridline Reverb is now available as a WAM2 mixer effect with Mid/Side processing, tempo-aware predelay, room shaping, modulation, damping, early reflections, and stereo separation.",
      "Plugin-owned effect interfaces now open without redundant host identity or footer panels and resize while preserving their native aspect ratio.",
      "Reverb controls now use the same responsive knob interaction and visual language as Gridline's other VST instruments.",
    ],
  },
  {
    version: "0.9.2",
    highlights: [
      "We added Webler, a new polyphonic VST instrument with native and browser audio engines and a compact hardware-style interface.",
      "Webler includes an arpeggiator, LFO, pulse/saw/sub oscillators, noise, filters, envelope shaping, chorus, presets, and resizable fixed-ratio controls.",
      "Shared VST controls now keep Webler and Siren visually consistent, and Webler performance notes remain held correctly for arpeggiator playback.",
    ],
  },
  {
    version: "0.9.1",
    highlights: [
      "Play synths from the typing keyboard with FL Studio-style white-key rows (Z–. and Q–P) and their matching black-key positions.",
      "Piano Roll keys now light up live while you hold the corresponding computer-keyboard notes.",
      "You can now also sign in! (Though it doesnt really do anything useful yet).",
    ],
  },
  {
    version: "0.9.0",
    highlights: [
      "Siren is now available as a WAM2 wavetable instrument in the Browser and Channel Rack, with a compact, resizable editor and an Init preset.",
      "Shape sounds with dual wavetable oscillators, sub and noise sources, filters, envelopes, editable LFOs, presets, and a unified modulation matrix.",
      "Live Siren notes now sustain for as long as their keyboard key is held, while quick taps and lost-focus releases stop cleanly.",
    ],
  },
  {
    version: "0.8.25",
    highlights: [
      "Channel Rack piano previews now render as compact images, staying responsive even for dense MIDI clips and wide pitch ranges.",
      "Missing PostHog configuration now disables analytics with a console error instead of preventing the studio from opening.",
    ],
  },
  {
    version: "0.8.24",
    highlights: [
      "The piano roll now virtualizes columns as well as note lanes, keeping large projects responsive while you scroll.",
      "Drag a sample onto a sampler waveform to load or replace it, and arrange clips across the full project length.",
    ],
  },
  {
    version: "0.8.23",
    highlights: [
      "The Channel Rack now has a categorized Add menu, drag-in instruments, automatic sizing, and faster step painting with left/right drag gestures.",
      "Right-click any channel to assign it to the next available mixer insert.",
    ],
  },
  {
    version: "0.8.22",
    highlights: [
      "The mixer window now opens taller and higher on screen so full channel strips are visible immediately.",
    ],
  },
  {
    version: "0.8.21",
    highlights: [
      "Right-click an effect insert to move it in the chain, insert an effect above it, or replace it from the plugin catalog.",
    ],
  },
  {
    version: "0.8.20",
    highlights: [
      "Mixer strips are slimmer, with a neutral selected state that no longer uses an orange edge.",
    ],
  },
  {
    version: "0.8.19",
    highlights: [
      "Mixer insert identities now use compact horizontal headers above their controls.",
    ],
  },
  {
    version: "0.8.18",
    highlights: [
      "A dedicated left/right master output meter now sits at the far left of the mixer board.",
    ],
  },
  {
    version: "0.8.17",
    highlights: ["Mixer knobs now use a minimal circular dial with a single value pointer."],
  },
  {
    version: "0.8.16",
    highlights: [
      "The mixer board now uses the full available panel height without a separate header.",
    ],
  },
  {
    version: "0.8.15",
    highlights: [
      "The mixer now ends with a full-height add-channel strip for creating a new insert directly from the board.",
    ],
  },
  {
    version: "0.8.14",
    highlights: [
      "Mixer knob markers now rotate around the dial center and follow the correct full control sweep.",
    ],
  },
  {
    version: "0.8.13",
    highlights: [
      "Mixer inserts now use the square channel-rack visual system, with stable position arcs on the pan, stereo, and send knobs.",
    ],
  },
  {
    version: "0.8.12",
    highlights: [
      "Mixer knobs now respond to vertical drags: pull up to increase and down to decrease values.",
    ],
  },
  {
    version: "0.8.11",
    highlights: [
      "Mixer pan, stereo, and send dials now share a refined hardware-style knob with a narrow color position arc.",
    ],
  },
  {
    version: "0.8.10",
    highlights: [
      "Mixer send amount controls now range from 0% to 125%, with 100% as the default send level.",
    ],
  },
  {
    version: "0.8.9",
    highlights: [
      "Mixer level meters now use bright segmented LED rails with a yellow near-peak zone.",
    ],
  },
  {
    version: "0.8.8",
    highlights: [
      "Active mixer sends now expose a dedicated knob for setting their amount from 0% to 100%.",
    ],
  },
  {
    version: "0.8.7",
    highlights: [
      "Mixer send arrows now toggle the selected send off again when clicked a second time.",
    ],
  },
  {
    version: "0.8.6",
    highlights: [
      "Mixer inserts have a refreshed strip layout with pan, stereo separation, effect slots, metering, and routing sends.",
    ],
  },
  {
    version: "0.8.5",
    highlights: [
      "Open the new header notification button to browse a scrollable history of every Gridline release.",
    ],
  },
  {
    version: "0.8.4",
    highlights: [
      "See a compact What's New summary whenever Gridline adds features since your last visit.",
    ],
  },
  {
    version: "0.8.3",
    highlights: [
      "The piano roll now stays responsive in larger projects by rendering only the note lanes in view.",
      "Song loops and the app version are now easier to find while you work.",
    ],
  },
];

function compareVersions(left: string, right: string): number {
  const leftParts = left.split(".").map(Number);
  const rightParts = right.split(".").map(Number);

  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    const difference = (leftParts[index] ?? 0) - (rightParts[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

export function releaseNotesSince(lastSeenVersion: string, currentVersion: string): ReleaseNote[] {
  if (compareVersions(currentVersion, lastSeenVersion) <= 0) return [];

  return RELEASE_NOTES.filter(
    (note) =>
      compareVersions(note.version, lastSeenVersion) > 0 &&
      compareVersions(note.version, currentVersion) <= 0,
  ).sort((left, right) => compareVersions(right.version, left.version));
}

function parseVisit(raw: string | null): ReleaseVisit | null {
  if (!raw) return null;
  try {
    const visit = JSON.parse(raw) as Partial<ReleaseVisit>;
    if (
      typeof visit.firstJoinedAt !== "string" ||
      typeof visit.lastSeenVersion !== "string" ||
      typeof visit.lastVisitedAt !== "string"
    ) {
      return null;
    }
    return visit as ReleaseVisit;
  } catch {
    return null;
  }
}

/**
 * Records the visit and returns changes since the previous app version.
 * A brand-new visitor is marked at the current version without a popup.
 */
export function recordReleaseVisit(
  currentVersion: string,
  storage: KeyValueStorage,
  now = new Date(),
): ReleaseNote[] {
  const previousVisit = parseVisit(storage.getItem(RELEASE_VISIT_KEY));
  const timestamp = now.toISOString();
  const notes = previousVisit
    ? releaseNotesSince(previousVisit.lastSeenVersion, currentVersion)
    : [];

  storage.setItem(
    RELEASE_VISIT_KEY,
    JSON.stringify({
      firstJoinedAt: previousVisit?.firstJoinedAt ?? timestamp,
      lastSeenVersion:
        previousVisit && compareVersions(previousVisit.lastSeenVersion, currentVersion) > 0
          ? previousVisit.lastSeenVersion
          : currentVersion,
      lastVisitedAt: timestamp,
    } satisfies ReleaseVisit),
  );

  return notes;
}
