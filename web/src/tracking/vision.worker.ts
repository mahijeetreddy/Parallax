import { FaceLandmarker, HandLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'
import { poseFromMatrix } from './pose'
import { classifyHand } from './gestures'
import { prepareVisionRuntime } from './vision-runtime'

let model: FaceLandmarker | undefined
let hands: HandLandmarker | undefined
const progress = (message: string) => self.postMessage({ type: 'progress', message })
self.onmessage = async (event: MessageEvent<{ type: 'init' | 'frame'; id: number; bitmap?: ImageBitmap; timestamp: number }>) => {
  const { type, id, bitmap, timestamp } = event.data
  try {
    if (type === 'init') {
      progress('Downloading the local face model…')
      const response = await fetch('/models/face_landmarker.task', { signal: AbortSignal.timeout(20_000) })
      if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw new Error('Face model file is missing. Restart the development server and reload.')
      const buffer = new Uint8Array(await response.arrayBuffer())
      if (buffer.byteLength < 1_000_000) throw new Error('Face model download is incomplete. Reload and retry.')
      progress('Starting the vision runtime (first run can take longer)…')
      // Module WASM loaders are necessary inside a module worker; classic loaders
      // rely on importScripts/document and cannot run in this environment.
      const files = await FilesetResolver.forVisionTasks('/vision/wasm', true)
      await prepareVisionRuntime(files.wasmLoaderPath)
      model = await FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetBuffer: buffer, delegate: 'CPU' },
        canvas: new OffscreenCanvas(640, 480),
        runningMode: 'VIDEO', numFaces: 1, outputFacialTransformationMatrixes: true,
        minFaceDetectionConfidence: .6, minFacePresenceConfidence: .6, minTrackingConfidence: .6,
      })
      progress('Loading hand gestures on your device…')
      const handResponse = await fetch('/models/hand_landmarker.task', { signal: AbortSignal.timeout(20_000) })
      if (!handResponse.ok || handResponse.headers.get('content-type')?.includes('text/html')) throw new Error('Hand model file is missing. Restart the server and reload.')
      await prepareVisionRuntime(files.wasmLoaderPath)
      hands = await HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetBuffer: new Uint8Array(await handResponse.arrayBuffer()), delegate: 'CPU' },
        canvas: new OffscreenCanvas(640, 480), runningMode: 'VIDEO', numHands: 1,
        minHandDetectionConfidence: .6, minHandPresenceConfidence: .6, minTrackingConfidence: .6,
      })
      self.postMessage({ type: 'ready', id })
    } else {
      if (!model || !bitmap) throw new Error('Tracking model is not ready.')
      const result = model.detectForVideo(bitmap, timestamp)
      const pose = poseFromMatrix(result.facialTransformationMatrixes[0])
      // Gestures cannot move without a face, so avoid the second model then.
      const handResult = pose ? hands?.detectForVideo(bitmap, timestamp) : undefined
      self.postMessage({ type: 'pose', id, pose, gesture: classifyHand(handResult?.landmarks[0]) })
    }
  } catch (error) {
    self.postMessage({ type: 'error', id, message: error instanceof Error ? error.message : 'Face tracking failed.' })
  } finally {
    bitmap?.close()
  }
}
