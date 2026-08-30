import { FloatingWindow, type WindowGeometry } from "./FloatingWindow";

interface DawWindowProps {
  geometry: WindowGeometry;
  children: React.ReactNode;
  subtitle?: string;
  onChange: (id: string, patch: Partial<WindowGeometry>) => void;
  onFocus: (id: string) => void;
}

export function ChannelRackWindow(props: DawWindowProps): React.JSX.Element {
  return (
    <FloatingWindow
      id="channel-rack"
      title="Channel Rack"
      className="channel-rack-window"
      minimumWidth={520}
      minimumHeight={230}
      {...props}
    />
  );
}

export function PianoRollWindow(props: DawWindowProps): React.JSX.Element {
  return (
    <FloatingWindow
      id="piano-roll"
      title="Piano Roll"
      className="piano-roll-window"
      minimumWidth={620}
      minimumHeight={300}
      {...props}
    />
  );
}

export function PlaylistWindow(props: DawWindowProps): React.JSX.Element {
  return (
    <FloatingWindow
      id="playlist"
      title="Playlist"
      className="playlist-window"
      minimumWidth={620}
      minimumHeight={280}
      {...props}
    />
  );
}

export function AutomationEditorWindow(props: DawWindowProps): React.JSX.Element {
  return (
    <FloatingWindow
      id="automation-editor"
      title="Automation editor"
      className="automation-editor-window"
      minimumWidth={620}
      minimumHeight={440}
      {...props}
    />
  );
}

export function MixerWindow(props: DawWindowProps): React.JSX.Element {
  return (
    <FloatingWindow
      id="mixer"
      title="Mixer"
      className="mixer-floating-window"
      minimumWidth={680}
      minimumHeight={580}
      {...props}
    />
  );
}

export function AudioGraphWindow(props: DawWindowProps): React.JSX.Element {
  return (
    <FloatingWindow
      id="audio-graph"
      title="Audio Graph"
      className="audio-graph-window"
      minimumWidth={640}
      minimumHeight={420}
      {...props}
    />
  );
}

export function PluginBrowserWindow(props: DawWindowProps): React.JSX.Element {
  return (
    <FloatingWindow
      id="browser"
      title="Browser"
      className="plugin-browser-window"
      minimumWidth={290}
      minimumHeight={360}
      {...props}
    />
  );
}
