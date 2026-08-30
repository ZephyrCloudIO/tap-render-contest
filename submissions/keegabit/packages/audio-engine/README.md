# Gridline audio engine

This package owns reusable real-time transport and scheduling primitives. Studio remains the host
for project models, persistence, Web Audio graph construction, and plugin UI while those concerns
are migrated behind explicit engine adapters.

The transport timeline is deliberately independent from React and Web Audio. It records exact
audio-clock segments, preserves fractional loop bounds, and exposes the same position calculation
to playback controls and visual playheads. It performs no asynchronous work and does not own a
timer; the host chooses whether it is driven by the main thread, an `AudioWorklet`, or an offline
renderer.

## Real-time contract

- Loop and seek positions are floating-point steps and are never quantized implicitly.
- Scheduling ownership is monotonic so stale asynchronous starts cannot become current again.
- Each scheduled segment has an explicit audio-clock start and end.
- Cycle starts are explicit, allowing active clips and notes to resume at fractional loop bounds.
- Sorted event ranges are queried with allocation-free binary search.
- Position reads use the audio clock, not delayed UI callbacks.
- The scheduler rejects invalid timing inputs and bounds work per fill.

Studio currently compiles immutable arrangement buffers and uses the package's typed-array range
query. The next package boundary will move the live scheduling queue here before it is hosted in
an `AudioWorklet`.
