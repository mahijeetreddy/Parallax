function escapeText(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function explorerShell(places: ReadonlyArray<{ name: string; detail: string }>) {
  return `
  <main id="world" aria-label="Interactive 3D world"></main>
  <header class="app-header">
    <a class="brand" href="/" aria-label="Parallax home"><i data-lucide="compass"></i><span>PARALLAX<small>A new point of view</small></span></a>
    <span class="badge" id="mode">GLOBE VIEW</span>
    <nav id="main-nav" aria-label="Explorer tools">
      <button id="open-places" aria-controls="places-panel" aria-expanded="true"><i data-lucide="map-pin"></i><span>Places</span></button>
      <button id="open-controls" aria-controls="controls-panel" aria-expanded="false"><i data-lucide="sliders-horizontal"></i><span>Controls</span></button>
      <button id="open-guide" aria-haspopup="dialog"><i data-lucide="circle-help"></i><span>Help</span></button>
    </nav>
  </header>
  <dialog id="guide" aria-labelledby="guide-title">
    <div class="eyebrow">WELCOME TO PARALLAX</div>
    <h2 id="guide-title">Your next perspective.</h2>
    <p>Explore real terrain and city buildings from two metres above the ground.</p>
    <ol class="guide-steps">
      <li><strong>Choose a place</strong><p>Pick a featured destination or click the globe. The ground surface loads first, then you fly down to eye level.</p></li>
      <li><strong>Look around</strong><p>Drag the scene to look. For head controls, enable your camera after landing. Face the camera and hold still for two seconds to set your centre.</p></li>
      <li><strong>Take a walk</strong><p>Use W/S to move forward or back, A/D to step sideways, and arrow keys to turn. With camera controls, hold an open palm to walk, a fist to stop, or point sideways to turn.</p></li>
    </ol>
    <p class="guide-tip">Press Space or Stop walking at any time. Keep your face well lit; if tracking loses your face or hand, gesture movement stops.</p>
    <p class="privacy">Camera controls are optional. Video is processed on this device, with no recording or audio. Visits and scores are saved by the journal.</p>
    <form method="dialog"><button class="primary" autofocus>Got it · explore the world</button></form>
  </dialog>
  <aside id="places-panel" class="drawer" aria-labelledby="explore-title">
    <div class="panel-heading"><div class="eyebrow">01 / CHOOSE YOUR PERSPECTIVE</div><button data-close-panel class="icon-button" aria-label="Close places"><i data-lucide="x"></i></button></div>
    <h1 id="explore-title">The world.<br><em>At eye level.</em></h1>
    <p class="intro">Choose a destination or click the globe to land.</p>
    <div class="section-label">SOMEWHERE WORTH EXPLORING</div>
    <div class="places">${places.map((p, i) => `<button class="place" data-place="${i}" disabled><span><strong>${escapeText(p.name)}</strong><small>${escapeText(p.detail)}</small></span><span aria-hidden="true">↗</span></button>`).join('')}</div>
    <details class="coordinate-details"><summary>Use coordinates instead</summary><form id="coordinates">
      <div class="fields"><label>Latitude<input id="latitude" type="number" step="any" min="-90" max="90" placeholder="48.8556" required></label><label>Longitude<input id="longitude" type="number" step="any" min="-180" max="180" placeholder="2.2985" required></label></div>
      <button id="land" class="primary" disabled>Explore this location <span aria-hidden="true">↗</span></button>
    </form></details>
    <p id="scenery-note" class="note">Aerial imagery, terrain and simplified buildings. Building facades are not photographic.</p>
  </aside>
  <div class="reticle" aria-hidden="true" hidden>+</div>
  <section id="controls-panel" class="drawer tracking-panel" aria-labelledby="controls-title" hidden>
    <div class="panel-heading"><div><div class="eyebrow">YOUR WAY TO EXPLORE</div><h2 id="controls-title">Look. Move. Discover.</h2></div><button data-close-panel class="icon-button" aria-label="Close controls"><i data-lucide="x"></i></button></div>
    <p id="control-context" class="intro">Choose a place first. Camera controls are optional.</p>
    <div class="detection-indicators"><span id="face-indicator">Face · off</span><span id="hand-indicator">Hand · off</span></div>
    <p id="tracking-status" role="status">Camera off. Mouse and keyboard controls are available.</p>
    <video id="camera-preview" muted playsinline aria-label="Mirrored webcam preview" hidden></video>
    <progress id="calibration" max="1" value="0" aria-label="Calibration progress" hidden></progress>
    <button id="tracking-toggle" class="primary" disabled>Enable camera controls</button>
    <button id="recalibrate" hidden>Recalibrate centre</button>
    <p id="hand-status" role="status">Hand: camera off</p>
    <details class="control-guide"><summary>Keyboard & gesture guide</summary>
      <dl><dt>Look around</dt><dd>Drag the scene, or gently turn your head with camera controls on.</dd><dt>Walk</dt><dd><kbd>W</kbd> <kbd>S</kbd> forward / back · <kbd>A</kbd> <kbd>D</kbd> sideways. Or hold an open palm.</dd><dt>Turn</dt><dd>Left / right arrow keys, or point your finger sideways.</dd><dt>Stop</dt><dd><kbd>Space</kbd>, a closed fist, or the Stop walking button.</dd></dl>
    </details>
    <details><summary>Tracking settings</summary>
      <label>Sensitivity <output id="sensitivity-value">2×</output><input id="sensitivity" type="range" min="0.5" max="4" step="0.1" value="2"></label>
      <label>Dead zone <output id="deadzone-value">2°</output><input id="deadzone" type="range" min="0" max="6" step="0.5" value="2"></label>
      <label>Smoothing <output id="smoothing-value">140 ms</output><input id="smoothing" type="range" min="40" max="400" step="20" value="140"></label>
    </details>
    <details><summary>Display settings</summary><label for="render-quality">Scene detail</label><select id="render-quality"><option value="balanced">Balanced — smoother on large screens</option><option value="full">Full — sharper on large screens</option></select><p class="note">Changes 3D image sharpness. Places, buildings and controls stay available.</p></details>
    <p class="privacy">Video stays on your device. No recording or audio.</p>
  </section>
  <section id="next-step" class="next-step" aria-labelledby="next-title" hidden>
    <div class="panel-heading"><span class="eyebrow">02 / MAKE YOURSELF AT HOME</span><button id="dismiss-step" class="icon-button" aria-label="Dismiss camera setup tip"><i data-lucide="x"></i></button></div>
    <h2 id="next-title">You’re here. Look around.</h2><p>Drag to look and use WASD to walk. Or make the view follow your head.</p>
    <button id="setup-camera" class="primary"><i data-lucide="camera"></i>Set up camera controls</button>
    <button id="use-keyboard" class="text-button">Continue with keyboard</button>
  </section>
  <div class="bottom-bar">
    <section class="status-card" aria-label="Explorer status"><span class="status-dot" aria-hidden="true"></span><div><p id="status" role="status">Connecting to the world…</p><p id="location">Drag to orbit · Scroll to zoom · Click to land</p><p id="walking-status" hidden>Land at a location to walk.</p><p id="stream" hidden>Loading scenery…</p></div></section>
    <nav class="explorer-actions" aria-label="Movement controls"><span id="camera-state" class="camera-state" hidden>Camera off</span><button id="quick-stop-camera" hidden><i data-lucide="camera"></i><span>Stop camera</span></button><button id="overview" disabled><i data-lucide="globe"></i><span>Back to globe</span></button><button id="stop-walking" disabled hidden><i data-lucide="square"></i><span>Stop walking</span><kbd>Space</kbd></button></nav>
  </div>
  <div id="error" role="alert" hidden><strong>We couldn’t complete that request.</strong><p id="error-message"></p><button id="retry">Retry connection</button><button id="dismiss-error">Dismiss</button></div>
`
}
