export type Scenery = 'standard' | 'photorealistic'

export function sceneryMode(value?: string): Scenery {
  if (!value || value === 'standard') return 'standard'
  if (value === 'photorealistic') return value
  throw new Error('VITE_SCENERY must be standard or photorealistic.')
}
