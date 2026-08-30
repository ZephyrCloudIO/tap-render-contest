# @tap-daw/audio-graph

Movable-window content for visualizing a DAW's live routing graph and versioned plugin DSP
topologies. Cytoscape.js renders both graph surfaces with its Canvas renderer, while the shared
Gridline minimap package draws the overview into a second canvas. The package is independent of
Studio's project model: consumers supply a normalized project plus their plugin topology catalog.

```tsx
import { AudioGraph } from "@tap-daw/audio-graph";
import "@tap-daw/audio-graph/styles.css";

<AudioGraph
  project={projectGraph}
  plugins={pluginCatalog}
  getActivityLevels={() => audioEngine.getMixerLevels()}
/>;
```

Plugin topologies are data-only contracts and can be checked with `validatePluginTopology`.
The optional activity callback drives analyser-gated moving signal traces without coupling the
package to a specific audio engine.
