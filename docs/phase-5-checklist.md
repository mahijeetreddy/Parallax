# Phase 5 acceptance

Automated: production build, 23 regression tests, production and live-server asset byte checks passed.

Manual checks remain pending; browser access was unavailable in the agent environment.

- Open a fresh browser session: the first-visit guide explains landing, calibration, gestures and keyboard controls. Dismiss it and refresh: it stays dismissed. How to explore reopens it.
- Pick Paris, the waterfront and the canyon. Check terrain landing, visible buildings where available, and readable scenery-loading feedback. Under a slow connection, the message changes after 12 seconds and the interface remains usable.
- Enable camera controls after landing. Allow permission, face the camera and hold still for two seconds. Confirm face calibration/ready and hand detected/waiting indicators reflect actual tracking.
- Deny permission: an actionable message appears and drag/WASD remain usable. Retry after granting permission.
- Reduce lighting or leave the frame: lighting guidance appears and gesture movement stops. Return to view and confirm recovery. Recalibrate if necessary.
- Open the guide or journal during a walk. Movement and camera controls stop. WASD/arrow keys inside the dialog do not move the world; Space activates focused dialog buttons normally.
- Check desktop, 390px mobile width and a short landscape viewport. Panels scroll, dialogs fit and Cesium credits remain visible. Check keyboard focus, Escape dismissal and screen-reader labels.
- Confirm camera activity ends after stopping, switching tabs or returning to globe view.

No deployment or demo recording has been performed. Real-webcam responsiveness and visual layout need user-device verification before release.
