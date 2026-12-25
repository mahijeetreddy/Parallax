# Phase 3 live acceptance

1. Land at Paris. With the webcam off, hold W, S, A and D separately. Confirm the view moves along terrain at eye level. Hold two directions; confirm diagonal speed does not increase. Drag to look and use arrow keys to turn.
2. Release keys, press Space while walking, click Stop, switch tabs and change window focus. Confirm movement stops and does not resume from a held key repeat. Keyboard entry in coordinate fields must not move the camera.
3. Enable camera controls. Calibrate looking straight ahead, then show one open palm. Confirm the hand indicator changes and walking starts after a short hold. Close the hand into a fist: confirm walking stops.
4. Point one index finger left, then right, with the other fingers folded. Confirm the view turns in the corresponding direction without walking. Show an open palm again to walk.
5. Remove your hand or face from the camera. Confirm gesture movement stops. After pressing Stop, keep your palm visible; movement must remain stopped until you release and repeat the gesture.
6. Walk on a gentle slope. Confirm the view remains close to two metres above ground. Ground with unavailable terrain must block movement. Buildings, bridges, water and cliff collision are not modeled.
7. Return to the globe during camera use and land elsewhere. Confirm movement and camera tracks stop, old terrain requests do not move the new view, and the distance counter resets.

Pending real-world verification: gesture recognition, direction, low light, combined model performance and terrain quality on the user's hardware. Synthetic tests and a successful build do not replace this check.
