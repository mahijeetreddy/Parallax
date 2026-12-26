# Rendering and tracking performance

## Findings and changes

The code review identified avoidable work; it did not measure the user's browser frame rate.

- **Idle rendering:** `requestRenderMode` was enabled, but Cesium's default simulation-time threshold remained zero. Set `maximumRenderTimeChange: Infinity` so time alone cannot trigger redraws. Camera changes and arriving tiles still request frames. This follows [Cesium's explicit-rendering guidance](https://cesium.com/blog/2018/01/24/cesium-scene-rendering-performance/). The render loop is capped at 60 Hz rather than following higher-refresh displays without a limit.
- **Large drawing buffers:** Balanced display mode limits the WebGL buffer toward a 1920×1080 pixel budget, with a minimum scale of 0.65. On a 3840×2160 CSS viewport that uses about 42% of the previous pixels. This is a pixel-count reduction, not a measured FPS improvement. HTML controls remain sharp. Controls → Display settings → Full restores full drawing-buffer resolution; the preference persists.
- **Idle terrain work:** The walker previously queried loaded terrain, converted coordinates and allocated objects every animation frame even with no movement. Its stationary path now skips those operations and publishes status only when it changes. Movement still checks terrain and refines detailed height as before.
- **Tracking CPU pressure:** A worker keeps inference off the UI thread but still consumes CPU. Capture cadence now responds to recent inference duration, targeting about 65% duty at ordinary inference times, bounded to 50–1000 ms between capture starts. Only one frame is in flight. The worker skips hand detection if no usable face pose exists because gestures are disabled in that state anyway.
- **Stale input:** Results older than 600 ms cannot update the camera or issue movement commands. Existing face-loss, focus-loss, Stop and stale-gesture safeguards remain.
- **DOM and camera churn:** Identical tracking status is suppressed before reaching the UI; unchanged hand text and coordinates are not rewritten. Head angles below a 0.0003-radian change do not trigger another camera update. Gesture freshness continues updating independently of display text.
- **Startup waterfall:** Terrain and building-provider initialization now start concurrently. A building tileset that resolves after terrain initialization fails is destroyed.

## Validation and limits

Regression tests cover 600 idle frames with zero terrain reads, immediate terrain checks when movement starts, unchanged-status suppression, stale tracking responses, tracking pacing and recovery, and render-scale bounds/full-detail override. Existing movement, gesture-stop, camera-release, accessibility and session tests remain enabled.

47 frontend tests, the production build, and both production/live asset checks pass. The build still reports the existing large Cesium bundle. Network-dependent tile loading, initial model compilation, actual GPU frame times, and visual/device acceptance need browser measurements. Balanced mode can soften the 3D image on larger displays; full detail remains available. Tracking can update less frequently on an overloaded CPU to preserve responsiveness.

The 140 ms tracking-smoothing preference is unchanged: lowering it blindly would trade steadiness for jitter without establishing the user's preferred feel. The backend and database were not changed.

After native browser access became available, a Chrome smoke test confirmed the globe loads, Controls and Display settings open with Balanced selected, a featured San Francisco landing reaches ground mode, mouse dragging changes the view, and Back to globe restores globe mode. No rendering error appeared in this flow. Scenery continued streaming after landing. This verifies interaction, not a before/after FPS improvement; webcam performance and mobile layouts still require testing.
