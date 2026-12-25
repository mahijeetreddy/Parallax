# Phase 4 browser acceptance

1. Run Go and Vite. Open **Visits & challenges**; verify the connected status. Close it and land somewhere.
2. Walk for several seconds, then return to the globe. Reopen the journal and verify the visit's distance and observed time. Select the visit to return to its last saved coordinates.
3. Refresh the page. Verify visits remain associated with this browser. Restart Go and verify the same records reload from SQLite.
4. Start a challenge. Explore the mystery location, reopen the journal, enter a leaderboard name, and choose **Pick my guess on the globe**.
5. Click the globe. Verify an answer, distance and score appear and the leaderboard updates. There must be only one scored submission per round.
6. During a challenge, confirm normal coordinate readouts/pickers are hidden. If landing fails, use **Return to mystery location**, or exit the challenge.
7. Stop Go. Verify world controls still work and the journal reports the connection loss. Restart Go and reconnect. Offline movement is not fabricated or backfilled as saved distance.

Automated backend tests and live proxy checks pass. This browser interaction checklist has not been independently completed because browser automation has been unavailable.
