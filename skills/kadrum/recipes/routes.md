# Routes and contact sheets

```sh
kadrum shots examples/3d-game --perf --route examples/3d-route.json --output review --json
```

Keep the script and evidence outside the export. The example banks the chase camera, releases steering, banks back and returns to the original steering line. Flight continues throughout. Labels describe the intended route, not a position read from the game.

```json
{
  "devices": [
    { "name": "desktop", "viewport": "1280x800" },
    { "name": "phone", "viewport": "390x844", "touch": true }
  ],
  "limits": { "drawCalls": 90, "triangles": 170000 },
  "segments": [
    {
      "name": "Turn", "region": "Bay", "durationMs": 800,
      "input": { "desktop": "0:keydown:ArrowRight", "phone": "0:touchstart:1:80:600,0.1:touchmove:1:165:600" },
      "phases": [{ "name": "Lean", "atMs": 500 }]
    },
    {
      "name": "Stop", "region": "Landing", "durationMs": 600,
      "input": { "desktop": "0:keyup:ArrowRight", "phone": "0:touchend:1" },
      "limits": { "frameP95Ms": 20 },
      "phases": [{ "name": "Rest", "atMs": 550 }]
    }
  ]
}
```

- Segments run consecutively from gameplay-start. `durationMs` and phase `atMs` are integer milliseconds. Use unique segment and phase names. Repeat a region to record `revisitOf` without resetting play.
- `input` uses the `shots --input` syntax (publish.md), in **seconds from this segment's start**. Give a shared string or one per device (`""` for idle). Holds persist across boundaries. Release before a stop; a game reporting gameplay-stop ends the run. Input precedes a capture at the same time.
- Full PNGs and five-wide contact strips use a stepped clock. For side-by-side boards add `"comparisons": [{"reference":"painting.png","phase":"Lean","images":["handset.webp"]}]`. Supply a phase, local device images, or both. Paths are relative to the script. PNG, JPEG and WebP panels fit without cropping, in script order. Images never go to the game. Compare identical inputs on the same browser; random worlds and external clocks can differ between plays.
- A fresh page per device replays inputs in real time, without captures. `report.json` lists launch-to-ready (`readyMs`), first trusted key/pointer event to dispatch (`firstInputMs`, not display latency), and per-segment limits. Top-level limits apply to all segments; local limits override individual maxima. Equality passes. Exceeded or unavailable requested metrics give `ok:false`, a nonzero exit and named failures. Missing samples are null with `support` flags, not zero.
- `frameP50Ms`, `frameP95Ms`, `frameMaxMs` and `over33ms` use complete browser animation intervals ending in the segment, including boundary hitches over 33 ms. `drawCalls` and `triangles` limit peak submissions and submitted triangles per frame, including instances. `liveTextures` counts created minus explicitly deleted textures. `jsHeapBytes` is the browser's sampled JS heap if available; it can be coarse or shared.
- `estimatedGpuBytes` is a peak logical estimate for main-thread WebGL buffers, renderbuffers and texture levels, **not** device memory. It excludes the default framebuffer, driver overhead, workers and implicit garbage collection. Unrecognised allocations can disable the estimate. Only the game frame is probed. Software WebGL and no-WebGL runs are labelled separately. Phone-sized Chrome isn't a handset or a hardware performance claim. For captures only, set `"mode":"simulated"` and omit performance limits; stepped time never counts as real timing.
