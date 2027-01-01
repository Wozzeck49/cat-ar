import type { Measurement } from '../core/types'
import type { Backend } from './models'
import type { View } from './pipeline'

export type ToWorker =
  | { type: 'init'; base: string; force: Backend | null }
  | { type: 'frame'; id: number; bitmap: ImageBitmap; t: number; detect: 'auto' | boolean }
  | { type: 'audio'; id: number; samples: Float32Array; rate: number; t: number }
  | { type: 'select'; x: number; y: number }
  | { type: 'reset' }

export type FromWorker =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; backend: Backend; bodyReady: boolean }
  | { type: 'failed'; message: string }
  | { type: 'frame'; id: number; measurements: Measurement[]; view: View; ms: number; detected: boolean }
  | { type: 'audio'; id: number; measurement: Measurement }
