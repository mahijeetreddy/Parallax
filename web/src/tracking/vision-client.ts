import type { Pose } from './pose.ts'

type WorkerPort = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>

// Deadlines run on the UI thread, separately from WASM compilation/inference.
export class VisionClient {
  private worker: WorkerPort
  private nextId = 0
  private pending = new Map<number, { resolve: (value: Pose | null) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>()
  private closed = false

  constructor(worker: WorkerPort, progress: (message: string) => void) {
    this.worker = worker
    worker.onmessage = (event: MessageEvent) => {
      const message = event.data
      if (this.closed) return
      if (message.type === 'progress') { progress(message.message); return }
      const pending = this.pending.get(message.id)
      if (!pending) return
      clearTimeout(pending.timer)
      this.pending.delete(message.id)
      if (message.type === 'error') pending.reject(new Error(message.message))
      else pending.resolve(message.pose ?? null)
    }
    worker.onerror = () => this.close(new Error('The tracking worker failed. Reload the page and retry.'))
  }

  request(type: 'init' | 'frame', timeout: number, bitmap?: ImageBitmap, timestamp?: number): Promise<Pose | null> {
    if (this.closed) { bitmap?.close(); return Promise.reject(new Error('Tracking stopped')) }
    const id = ++this.nextId
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.close(new Error(type === 'init'
        ? 'Face model startup timed out after 45 seconds. Stop other heavy tabs, then retry.'
        : 'Face detection stopped responding. Enable tracking to retry.')), timeout)
      this.pending.set(id, { resolve, reject, timer })
      try { this.worker.postMessage({ type, id, bitmap, timestamp }, bitmap ? [bitmap] : []) }
      catch { bitmap?.close(); this.close(new Error('Could not send a camera frame to the tracking worker.')) }
    })
  }

  close(error = new Error('Tracking stopped')) {
    if (this.closed) return
    this.closed = true
    this.worker.terminate()
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error) }
    this.pending.clear()
  }
}
