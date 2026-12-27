# UI improvements

Implemented December 25, 2026 in the existing Vite application.

- A single toolbar groups Places, Controls, Journal and Help with Lucide icons and visible text labels.
- Modeless Places and Controls drawers open one at a time. Close buttons and Escape restore focus to the corresponding toolbar button. Coordinates and advanced tracking settings use progressive disclosure.
- Landing clears the drawers and presents a dismissible first-landing tip. Camera setup is optional; keyboard exploration is immediately available. The full guide remains available from Help without interrupting startup.
- Stop walking remains accessible outside the drawers at ground level. Camera state and scenery-loading feedback stay in the bottom bar.
- Opaque dark surfaces, larger typography, consistent spacing, visible focus rings and 44-pixel minimum button heights improve legibility and targeting. Responsive rules adapt the toolbar and panels to narrow screens.
- Reduced-motion preferences disable animated flights in both directions as well as CSS transitions.

## Tools and validation

[Lucide](https://lucide.dev/) supplies the selected SVG icons. Decorative icons are hidden from assistive technology; controls retain text or accessible names.

[axe-core](https://github.com/dequelabs/axe-core) runs against five shell states in jsdom: Places, Controls, the landing tip, Help and an error. No detectable violations were reported for the enabled WCAG A/AA rules. Separate calculations check primary text/theme colour pairs against 4.5:1 contrast. Panel tests cover visibility, keyboard dismissal and focus restoration.

All 42 frontend tests and the production build pass. This is a DOM-level check, not a full rendered-page accessibility audit: jsdom cannot verify layout, WebGL, actual rendered contrast, screen-reader experience or touch ergonomics. The native inspection helper could not start because a required path was missing. The existing Cesium bundle-size warning remains.

## Remaining device checks

- Inspect the layout at desktop and phone sizes, including short viewports and 200% zoom.
- Use Tab, Shift+Tab and Escape through drawers and dialogs; confirm focus stays visible.
- Land at a featured place, dismiss the tip, reopen Controls and complete camera calibration.
- Check camera controls and Stop walking while terrain and buildings stream in.
- Run axe against the rendered page and review screen-reader announcements and Cesium credits.

No design-service accounts, analytics collection or paid services were introduced.

## December 27 follow-up

Places uses a smaller heading, shorter introduction and denser destination cards. Desktop drawers have more vertical room, keep their close controls visible while scrolling, and contain scroll gestures. A persistent Stop camera button appears beside movement controls while camera startup/tracking is active. Camera-off instructions no longer tell an already-landed user to land again.

The HTML now shows a loading message and reload link before the JavaScript engine starts, instead of a blank white page. The world region exposes its busy state during startup and landing. Tile failures report once per tileset instead of repeatedly reopening a dismissed alert.

The 52 frontend tests pass, including axe checks in jsdom and new provider/surface tests; the production build and static-asset integrity checks pass. Native Chrome inspection at 1536 × 816 confirmed the compact Places panel, San Francisco landing, completed terrain/imagery streaming, Controls and visible attribution. The new photographic provider remains disabled and has no live visual validation. Phone layouts, 200% zoom and full camera interaction still need device checks; these are not covered by the DOM tests.
