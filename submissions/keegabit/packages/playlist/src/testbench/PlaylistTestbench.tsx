import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Playlist } from "../Playlist";
import type {
  PlaylistChange,
  PlaylistClip,
  PlaylistLoop,
  PlaylistRenderStats,
  PlaylistTrack,
} from "../types";

const BAR_COUNT = 512;
const TRACKS: readonly PlaylistTrack[] = Array.from({ length: 24 }, (_, lane) => ({
  id: `track-${lane}`,
  name:
    ["Drums", "Bass", "Chords", "Lead", "Vocal", "FX"][lane % 6] + (lane > 5 ? ` ${lane - 5}` : ""),
  color: ["#d77b43", "#58c7bd", "#828dd0", "#e1b75e", "#ba6dd6", "#6ec5ec"][lane % 6],
}));
const LEVELS = [120, 1_000, 10_000, 50_000] as const;

function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function makeClips(count: number): PlaylistClip[] {
  const random = mulberry32(count * 173);
  return Array.from({ length: count }, (_, index) => {
    const lane = index % TRACKS.length;
    const startBar = index < 48 ? Math.floor(index / 2) * 0.5 : random() * (BAR_COUNT - 4);
    const lengthBars =
      index % 11 === 0 ? 8 : index % 7 === 0 ? 2 : 0.25 + Math.floor(random() * 8) / 4;
    const kind = index % 13 === 0 ? "audio" : index % 17 === 0 ? "automation" : "pattern";
    const preview = Array.from({ length: kind === "pattern" ? 12 : 32 }, () => random() * 2 - 1);
    return {
      id: `fixture-${count}-${index}`,
      kind,
      name: `${kind === "audio" ? "Vocal" : kind === "automation" ? "Filter" : "Pattern"} ${(index % 8) + 1}`,
      startBar,
      lengthBars,
      lane,
      color: TRACKS[lane].color,
      preview,
    };
  });
}

export function PlaylistTestbench(): React.JSX.Element {
  const [level, setLevel] = useState<(typeof LEVELS)[number]>(1_000);
  const [clips, setClips] = useState(() => makeClips(1_000));
  const [tracks, setTracks] = useState<readonly PlaylistTrack[]>(TRACKS);
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState<PlaylistLoop>({ enabled: true, startBar: 0, endBar: 16 });
  const [lastChange, setLastChange] = useState("Ready");
  const [stats, setStats] = useState<PlaylistRenderStats>({
    frameMs: 0,
    visibleClips: 0,
    totalClips: clips.length,
    drawCalls: 0,
  });
  const samples = useRef<number[]>([]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      const delta = ((now - previous) / 1000) * 2;
      previous = now;
      setPlayhead((current) => {
        const next = current + delta;
        return loop.enabled && next >= loop.endBar ? loop.startBar : next >= BAR_COUNT ? 0 : next;
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [loop, playing]);

  const onRenderStats = useCallback((next: PlaylistRenderStats) => {
    samples.current.push(next.frameMs);
    if (samples.current.length > 120) samples.current.shift();
    const ordered = [...samples.current].sort((a, b) => a - b);
    setStats({
      ...next,
      frameMs: ordered[Math.floor((ordered.length - 1) * 0.95)] ?? next.frameMs,
    });
  }, []);
  const onClipsChange = useCallback((next: readonly PlaylistClip[], change: PlaylistChange) => {
    setClips([...next]);
    setLastChange(
      `${change.reason}: ${change.affectedClipIds.length.toLocaleString()} clip${change.affectedClipIds.length === 1 ? "" : "s"}`,
    );
  }, []);
  const onTracksChange = useCallback((next: readonly PlaylistTrack[]) => {
    setTracks([...next]);
    setLastChange(`track layout: ${next.length.toLocaleString()} tracks`);
  }, []);
  const load = (next: (typeof LEVELS)[number]) => {
    setLevel(next);
    setClips(makeClips(next));
    setSelected([]);
    setLastChange(`Loaded deterministic ${next.toLocaleString()}-clip arrangement`);
  };
  const selectedClips = useMemo(
    () => clips.filter((clip) => selected.includes(clip.id)),
    [clips, selected],
  );

  return (
    <main className="playlist-testbench">
      <header className="playlist-testbench__header">
        <div>
          <span className="playlist-testbench__eyebrow">GRIDLINE LABS / ISOLATED PACKAGE</span>
          <h1>High-performance Playlist</h1>
          <p>
            Viewport canvas rendering, clip indexing, precision editing, and arrangement stress
            fixtures.
          </p>
        </div>
        <button
          type="button"
          className={playing ? "is-active" : ""}
          onClick={() => setPlaying((value) => !value)}
        >
          {playing ? "Pause" : "Play"}
        </button>
      </header>
      <section className="playlist-testbench__controls">
        <div>
          <strong>Arrangement density</strong>
          <div className="playlist-testbench__scenario-buttons">
            {LEVELS.map((count) => (
              <button
                type="button"
                key={count}
                className={level === count ? "is-active" : ""}
                onClick={() => load(count)}
              >
                {count.toLocaleString()}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setLoop((current) => ({ ...current, enabled: !current.enabled }))}
        >
          Loop {loop.enabled ? "on" : "off"}
        </button>
        <div className="playlist-testbench__stats">
          <span>
            <b>{stats.frameMs.toFixed(2)} ms</b> render p95
          </span>
          <span>
            <b>{stats.visibleClips.toLocaleString()}</b> visible
          </span>
          <span>
            <b>{stats.drawCalls.toLocaleString()}</b> draw calls
          </span>
        </div>
      </section>
      <section className="playlist-testbench__workspace">
        <div className="playlist-testbench__editor">
          <Playlist
            clips={clips}
            tracks={tracks}
            barCount={BAR_COUNT}
            activeClipSource={{
              kind: "pattern",
              name: "Pattern 1",
              color: "#d77b43",
              lengthBars: 1,
            }}
            selectedClipIds={selected}
            onSelectedClipIdsChange={setSelected}
            onClipsChange={onClipsChange}
            onTracksChange={onTracksChange}
            playheadBar={playhead}
            loop={loop}
            onLoopChange={setLoop}
            onSeekBar={setPlayhead}
            onRenderStats={onRenderStats}
          />
        </div>
        <aside className="playlist-testbench__inspector">
          <section>
            <span>LAST TRANSACTION</span>
            <strong>{lastChange}</strong>
          </section>
          <section>
            <span>SELECTION</span>
            <strong>{selectedClips.length.toLocaleString()} clips</strong>
            {selectedClips.slice(0, 5).map((clip) => (
              <code key={clip.id}>
                {clip.name} · bar {clip.startBar.toFixed(2)} · track {clip.lane + 1}
              </code>
            ))}
          </section>
          <section className="playlist-testbench__instructions">
            <span>GESTURES</span>
            <p>
              Draw creates the selected source. Paint repeats clips while dragging. Select or
              Shift-drag makes a group selection.
            </p>
            <p>
              Drag clips to move, drag an edge to resize or stretch, Shift-drag a selected clip to
              duplicate, and use Mute, Slice, or Slip tools for focused edits.
            </p>
            <p>
              Alt+right-click previews the bar with clip highlighting. Ctrl-drag the ruler creates a
              loop. Ctrl/Shift-wheel zooms time around the cursor; Alt-wheel resizes the hovered
              track row. Right-click a track header for track actions.
            </p>
            <p>
              The canvas contains no clip, lane, grid, or ruler DOM nodes. Scene queries are
              lane-indexed and viewport-only.
            </p>
          </section>
        </aside>
      </section>
    </main>
  );
}
