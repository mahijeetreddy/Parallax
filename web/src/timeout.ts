export async function withTimeout<T>(operation: Promise<T>, milliseconds: number, disposeLate?: (value: T) => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  let expired = false
  const result = operation.then(value => {
    if (expired) disposeLate?.(value)
    return value
  })
  try {
    return await Promise.race([
      result,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => { expired = true; reject(new Error('Request timed out')) }, milliseconds)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
