# Parallax

### Explore the world from a new point of view.

Parallax is a browser-based 3D world explorer that turns your webcam into an optional head-and-hand controller. Choose a destination, land at eye level, and look around by moving your head. Walk with gestures or use familiar mouse and keyboard controls.

![Parallax globe explorer with featured destinations](docs/images/globe-explorer.png)

## From a globe to the ground

Start with San Francisco, Paris, Grand Canyon, London or Sydney, or choose a point on the globe. Parallax checks the ground height, flies you down to two metres above the surface, and lets you explore at your own pace.

![Exploring San Francisco at eye level in Parallax](docs/images/ground-explorer.png)

## Look, move, discover

- **Look with your head.** Two-second calibration sets your centre; sensitivity, smoothing and dead zone are adjustable.
- **Walk with your hands.** Hold an open palm to move, make a fist to stop, or point sideways to turn.
- **Keep it familiar.** Drag to look, use WASD to walk, and press Space to stop. A webcam is optional.
- **Keep a travel journal.** Revisit saved places and track walking distance and time.
- **Test your geography.** Explore a mystery location, guess on the globe, and compare scores.

![Parallax camera controls and keyboard guidance](docs/images/explorer-controls.png)

## Camera processing stays on your device

Face and hand tracking run in a browser worker. Parallax does not record webcam footage, request microphone access, or upload frames. The Go backend receives selected locations, visit statistics and game guesses. Camera controls stop when you leave the ground view or hide the tab.

## Built for exploration

CesiumJS renders the world; MediaPipe interprets face and hand landmarks; TypeScript connects movement and UI; Go and SQLite power visits and challenges. Rendering happens on demand, inference adapts to device load, and Balanced/Full display settings offer a sharpness tradeoff.

**Current scenery:** real terrain and aerial imagery with simplified OSM buildings. These screenshots show the standard mode, not street-level photography. Optional photographic 3D scenery is integrated but not enabled or live-validated. Walking follows the ground; building collision and street navigation are not implemented.

## Project notes

[Development and setup](docs/development.md) | [Scenery options](docs/scenery.md) | [Performance](docs/performance.md) | [Security review](docs/security-review.md) | [Backend](docs/backend.md)

Parallax is an experimental explorer. Tracking quality and scene detail depend on the device, connection and location coverage. Geography challenges are casual games, not an anti-cheat platform.
