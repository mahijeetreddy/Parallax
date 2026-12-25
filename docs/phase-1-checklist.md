# Phase 1 browser acceptance

Open http://localhost:5173 with the dev server running and WebGL enabled. Restart Vite if you changed the token.

1. Confirm the globe appears, the status becomes “Choose your first perspective”, and the Cesium/data attribution is visible at the bottom.
2. Drag and zoom the globe. Click land. Confirm a flight ends looking at the horizon, with “2 m above terrain” and the selected coordinates displayed.
3. Try San Francisco, Paris and Grand Canyon. Wait for the streaming indicator to clear. Check buildings appear in the cities and terrain relief appears at the canyon. Imagery is intentionally low resolution, not photorealistic.
4. Drag at eye level. Confirm the camera rotates without moving its location.
5. Select Back to globe during a flight or terrain request. Confirm it returns to the globe and does not jump back when the old request finishes.
6. Enter valid coordinates and land. Confirm empty inputs and out-of-range values are rejected.
7. Temporarily disconnect the network and try another landing. Confirm a failed request produces an error and permits retrying a location. Restore the connection.
8. Check a narrow/mobile viewport: controls remain scrollable, credits remain visible, and Back to globe restores the picker after landing.

Pending: this checklist could not be executed by the agent because the browser access host was unavailable. Passing the build and asset endpoint checks does not verify WebGL rendering or camera behavior.
