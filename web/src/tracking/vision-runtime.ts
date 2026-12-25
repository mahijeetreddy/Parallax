// MediaPipe consumes this global during each task's initialization. ES modules
// execute only once, so importing the cached loader for a second task does not
// restore it. Reuse the exported factory, but create separate task runtimes.
export async function prepareVisionRuntime(loaderPath: string) {
  const runtime = await import(/* @vite-ignore */ loaderPath)
  if (typeof runtime.default !== 'function') {
    throw new Error('The vision runtime could not load. Reload the explorer and retry.')
  }
  const scope = globalThis as typeof globalThis & { ModuleFactory?: typeof runtime.default }
  scope.ModuleFactory = runtime.default
}
