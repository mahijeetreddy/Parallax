# Phase 2 webcam acceptance

1. Refresh the app and land at Paris or another location. Enable head tracking. Confirm camera access is requested only after clicking; no microphone request appears.
2. Allow access. Confirm the preview appears, then hold still looking straight ahead for two seconds. Confirm progress reaches 100% and the status says head detected.
3. Turn gently right and left, then look up and down. Confirm the view follows the corresponding direction without changing position. Return to centre; confirm the view returns close to its initial orientation.
4. Make tiny movements inside the default 2-degree dead zone. Confirm the view remains steady. Change sensitivity and smoothing; verify the effect.
5. Cover the camera or move out of frame. Confirm motion freezes and the detection status changes. Return to frame and verify smooth tracking resumes.
6. Recalibrate while looking straight ahead. Move during calibration or leave the frame; confirm progress restarts instead of completing with a bad centre.
7. Stop tracking. Confirm the browser's camera-use indicator turns off and mouse dragging works again. Repeat with Back to globe and switching tabs.
8. Deny camera permission, disconnect the webcam, and cancel while permission/model loading is pending. Confirm errors are actionable, no camera remains active after cancellation, and the world remains usable.

Pending: real-webcam acceptance. Automated tests do not prove head movement feels natural or validate model inference on the user's hardware.
