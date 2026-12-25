export type Place = { name: string; detail: string; lon: number; lat: number; heading: number }
type Visit = { id: string; name: string; lon: number; lat: number; seconds: number; distance: number; started: number }
type Challenge = { id: string; lon: number; lat: number; heading: number }
class ApiError extends Error {
 status: number
 constructor(message: string, status: number) { super(message); this.status = status }
}
type Hooks = {
 canExplore: () => boolean
 position: () => { lon: number; lat: number } | null
 land: (place: Place) => void
 guessMode: () => void
 pause: () => void
 challengeChanged: (active: boolean) => void
}

export class SessionHub {
 private token = ''
 private socket?: WebSocket
 private socketReady = false
 private reconnectTimer?: ReturnType<typeof setTimeout>
 private timer?: ReturnType<typeof setInterval>
 private disposed = false
 private currentVisit: string | null = null
 private visitRevision = 0
 private challenge: Challenge | null = null
 private connected = false
 private connecting = false
 private guessing = false
 private submitting = false
 private startingChallenge = false
 private challengeRevision = 0
 private refreshRevision = 0
 private hooks: Hooks
 private dialog: HTMLDialogElement
 private status: HTMLElement
 private result: HTMLElement
 private visits: HTMLElement
 private leaderboard: HTMLElement
 private startButton: HTMLButtonElement
 private guessButton: HTMLButtonElement
 private exitButton: HTMLButtonElement
 private reconnectButton: HTMLButtonElement
 private player: HTMLInputElement

 constructor(hooks: Hooks) {
  this.hooks = hooks
  document.body.insertAdjacentHTML('beforeend', `
   <button id="open-journal" type="button" aria-label="Visits and challenges" aria-haspopup="dialog"><i data-lucide="book-open"></i><span>Journal</span></button>
   <dialog id="journal" aria-labelledby="journal-title"><div class="journal-heading"><h2 id="journal-title">Your world journal</h2><button id="close-journal" aria-label="Close journal">×</button></div>
    <p id="backend-status" role="status">Connecting to the Go backend…</p><button id="reconnect-backend">Reconnect</button>
    <section><h3>Where in the world?</h3><p>Explore a mystery location, then choose your guess on the globe. Each round allows one guess.</p>
    <label>Leaderboard name<input id="player-name" maxlength="32" value="Explorer"></label>
    <div class="journal-actions"><button id="new-challenge" disabled>Start challenge</button><button id="return-challenge" hidden>Return to mystery location</button><button id="guess-location" hidden>Pick my guess on the globe</button><button id="exit-challenge" hidden>Exit challenge</button></div>
    <p id="challenge-result" role="status"></p></section>
    <section><h3>Recent visits</h3><p>Visits save automatically while connected. Select one to return.</p><div id="visit-list">No saved visits yet.</div></section>
    <section><h3>Top explorers</h3><ol id="leaderboard"></ol></section>
    <p class="journal-note">Anonymous session saved in this browser. Positions and visit statistics go to your Go server; webcam video stays on your device. Challenge locations are visible to developer tools, so this is a casual game.</p>
   </dialog>`)
  this.dialog = document.querySelector('#journal')!
  this.status = document.querySelector('#backend-status')!
  this.result = document.querySelector('#challenge-result')!
  this.visits = document.querySelector('#visit-list')!
  this.leaderboard = document.querySelector('#leaderboard')!
  this.startButton = document.querySelector('#new-challenge')!
  this.guessButton = document.querySelector('#guess-location')!
  this.exitButton = document.querySelector('#exit-challenge')!
  this.reconnectButton = document.querySelector('#reconnect-backend')!
  this.player = document.querySelector('#player-name')!
  document.querySelector('#open-journal')!.addEventListener('click', () => this.open())
  document.querySelector('#close-journal')!.addEventListener('click', () => this.dialog.close())
  this.reconnectButton.addEventListener('click', () => { void this.connect() })
  this.startButton.addEventListener('click', () => { void this.startChallenge() })
  this.guessButton.addEventListener('click', () => {
   if (!this.challenge) return
   this.guessing = true
   this.dialog.close()
   this.hooks.guessMode()
  })
  this.exitButton.addEventListener('click', () => this.exitChallenge())
  document.querySelector('#return-challenge')!.addEventListener('click', () => {
   if (!this.challenge || !this.hooks.canExplore()) return
   this.guessing = false
   this.dialog.close()
   this.hooks.land({ ...this.challenge, name: 'Mystery location', detail: '' })
  })
  try { this.token = localStorage.getItem('parallax-session') ?? '' } catch { /* In-memory sessions work without storage. */ }
  void this.connect()
  this.timer = setInterval(() => this.stream(), 1100)
 }
 get activeChallenge() { return this.challenge !== null }
 get pickingGuess() { return this.guessing }
 private async api<T>(path: string, method = 'GET', body?: unknown, keepalive = false): Promise<T> {
  const response = await fetch(`/api${path}`, {
   method, headers: { 'Content-Type': 'application/json', ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}) },
   body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10_000), keepalive,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new ApiError(data.error ?? `Backend request failed (${response.status})`, response.status)
  return data as T
 }
 async connect() {
  if (this.connecting || this.disposed) return
  this.connecting = true
  this.reconnectButton.disabled = true
  this.status.textContent = 'Connecting…'
  try {
   if (this.token) {
    // Only replace genuinely expired credentials, not credentials during an outage.
    const check = await fetch('/api/session', { headers: { Authorization: `Bearer ${this.token}` }, signal: AbortSignal.timeout(5000) })
    if (this.disposed) return
    if (check.status === 401) {
     this.token = ''
     this.currentVisit = null
     this.visitRevision++
     this.closeSocket()
     this.exitChallenge()
    }
    else if (!check.ok) throw new Error('Backend is unavailable')
   }
   if (!this.token) {
    const session = await this.api<{ token: string }>('/sessions', 'POST')
    if (this.disposed) return
    this.token = session.token
    try { localStorage.setItem('parallax-session', this.token) } catch { /* Continue with memory-only session. */ }
   }
   if (this.disposed) return
   this.connected = true
   this.startButton.disabled = this.challenge !== null
   this.connectSocket()
   await this.refresh().catch(() => { if (!this.disposed) this.status.textContent = 'Connected, but saved data could not refresh. Reopen the journal to retry.' })
  } catch {
   if (this.disposed) return
   this.connected = false
   this.closeSocket()
   this.startButton.disabled = true
   this.status.textContent = 'Backend offline. Run the Go server, then reconnect. World exploration still works.'
  } finally { this.connecting = false; if (!this.disposed) this.reconnectButton.disabled = false }
 }
 private closeSocket() {
  this.socketReady = false
  if (!this.socket) return
  this.socket.onopen = this.socket.onmessage = this.socket.onclose = this.socket.onerror = null
  this.socket.close()
  this.socket = undefined
 }
 private connectSocket() {
  if (this.disposed) return
  clearTimeout(this.reconnectTimer)
  if (this.socketReady && this.socket?.readyState === WebSocket.OPEN) return
  this.closeSocket()
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`)
  this.socket = socket
  socket.onopen = () => { if (!this.disposed && this.socket === socket) socket.send(JSON.stringify({ type: 'auth', token: this.token })) }
  socket.onmessage = (event) => {
   if (this.disposed || this.socket !== socket) return
   let message
   try { message = JSON.parse(event.data) } catch { return }
   if (message.type === 'ready') { this.socketReady = true; this.status.textContent = 'Connected · visits save automatically' }
   else if (message.type === 'error') this.status.textContent = message.error
  }
  socket.onclose = (event) => {
   if (this.socket !== socket) return
   this.socketReady = false
   if (this.disposed) return
   if (event.code === 1008 || event.code === 1013) {
    this.connected = false
    this.startButton.disabled = true
    this.status.textContent = 'Session expired or already connected in another tab. Close duplicate tabs, then reconnect.'
    return
   }
   this.status.textContent = 'Live connection lost. Reconnecting…'
   this.reconnectTimer = setTimeout(() => this.connectSocket(), 5000)
  }
 }
 private stream() {
  if (!this.socketReady || this.socket?.readyState !== WebSocket.OPEN) return
  const position = this.hooks.position()
  this.socket.send(JSON.stringify(this.currentVisit && position
   ? { type: 'position', visitId: this.currentVisit, ...position }
   : { type: 'ping' }))
 }
 async beginVisit(name: string, lon: number, lat: number) {
  this.endVisit()
  if (!this.connected || this.disposed) return
  const revision = this.visitRevision
  try {
   const visit = await this.api<Visit>('/visits', 'POST', { name, lon, lat })
   if (revision !== this.visitRevision || this.disposed) {
    await this.api(`/visits/${visit.id}/finish`, 'POST')
    return
   }
   this.currentVisit = visit.id
  } catch { this.status.textContent = 'Could not save this visit. Reconnect to retry on your next landing.' }
 }
 endVisit() {
  this.visitRevision++
  const id = this.currentVisit
  this.currentVisit = null
  if (id) void this.api(`/visits/${id}/finish`, 'POST', undefined, true).catch(() => { this.status.textContent = 'Visit saved through the last position update; finish could not be confirmed.' })
 }
 private async refresh() {
  const revision = ++this.refreshRevision
  const [visits, scores] = await Promise.all([
   this.api<Visit[]>('/visits'), this.api<{player:string;score:number;distanceKm:number}[]>('/leaderboard'),
  ])
  if (this.disposed || revision !== this.refreshRevision) return
  this.visits.replaceChildren()
  if (!visits.length) this.visits.textContent = 'No saved visits yet.'
  for (const visit of visits) {
   const button = document.createElement('button')
   button.className = 'saved-visit'
   button.textContent = `${visit.name} · ${visit.distance.toFixed(1)} m · ${Math.round(visit.seconds)} s`
   button.disabled = this.challenge !== null
   button.addEventListener('click', () => {
    if (this.challenge || !this.hooks.canExplore()) return
    this.dialog.close(); this.hooks.land({ ...visit, detail: '', heading: 0 })
   })
   this.visits.append(button)
  }
  this.leaderboard.replaceChildren()
  for (const score of scores) {
   const li = document.createElement('li')
   li.textContent = `${score.player} — ${score.score} points · ${score.distanceKm.toFixed(1)} km away`
   this.leaderboard.append(li)
  }
  if (!scores.length) this.leaderboard.textContent = 'Finish a challenge to set the first score.'
 }
 open() {
  if (this.disposed) return
  this.hooks.pause()
  this.dialog.showModal()
  if (this.connected) void this.refresh().catch(() => { this.status.textContent = 'Could not refresh saved data. Try reconnecting.' })
 }
 private async startChallenge() {
  if (this.disposed || this.challenge || this.startingChallenge || this.submitting) return
  if (!this.hooks.canExplore()) { this.result.textContent = 'Wait for the world to finish connecting, then start a challenge.'; return }
  this.startingChallenge = true
  const revision = ++this.challengeRevision
  this.startButton.disabled = true
  this.result.textContent = 'Choosing a mystery location…'
  try {
   const challenge = await this.api<Challenge>('/challenges', 'POST')
   if (this.disposed || revision !== this.challengeRevision) return
   this.challenge = challenge
   this.hooks.challengeChanged(true)
   this.guessButton.hidden = false
   this.exitButton.hidden = false
   document.querySelector<HTMLElement>('#return-challenge')!.hidden = false
   this.result.textContent = 'Explore, then reopen this journal to choose your guess. Round expires in 30 minutes.'
   this.dialog.close()
   this.hooks.land({ ...this.challenge, name: 'Mystery location', detail: '' })
  } catch (error) {
   if (!this.disposed && revision === this.challengeRevision) this.result.textContent = error instanceof Error ? error.message : 'Could not start challenge'
  } finally {
   this.startingChallenge = false
   if (!this.disposed) this.startButton.disabled = !this.connected || this.challenge !== null
  }
 }
 private exitChallenge() {
  this.challengeRevision++
  this.challenge = null
  this.guessing = false
  this.hooks.challengeChanged(false)
  this.guessButton.hidden = this.exitButton.hidden = true
  document.querySelector<HTMLElement>('#return-challenge')!.hidden = true
  this.startButton.disabled = !this.connected || this.submitting || this.startingChallenge
  this.result.textContent = 'Challenge exited. You can explore freely.'
  for (const button of this.visits.querySelectorAll<HTMLButtonElement>('button')) button.disabled = false
 }
 async submitGuess(lon: number, lat: number) {
  if (this.disposed || !this.challenge || !this.guessing || this.submitting) return
  const revision = this.challengeRevision
  const challenge = this.challenge
  this.submitting = true
  this.result.textContent = 'Checking your guess…'
  this.open()
  try {
   const result = await this.api<{ score:number;distanceKm:number;place:string }>(`/challenges/${challenge.id}/guess`, 'POST', { lon, lat, player: this.player.value.trim() || 'Explorer' })
   if (this.disposed || revision !== this.challengeRevision) return
   this.exitChallenge()
   this.result.textContent = `${result.place}: ${result.distanceKm.toFixed(1)} km away — ${result.score} / 5000 points!`
   await this.refresh().catch(() => { if (!this.disposed) this.status.textContent = 'Your score was saved. Reopen the journal to refresh the leaderboard.' })
  } catch (error) {
   if (this.disposed || revision !== this.challengeRevision) return
   if (error instanceof ApiError && [404, 409, 410].includes(error.status)) this.exitChallenge()
   this.result.textContent = error instanceof Error ? error.message : 'Could not submit guess'
  }
  finally {
   this.submitting = false
   if (!this.disposed) this.startButton.disabled = !this.connected || this.challenge !== null || this.startingChallenge
  }
 }
 dispose() {
  this.endVisit()
  this.disposed = true
  this.challengeRevision++
  this.refreshRevision++
  clearInterval(this.timer)
  clearTimeout(this.reconnectTimer)
  this.closeSocket()
  this.dialog.remove()
  document.querySelector('#open-journal')?.remove()
 }
}
