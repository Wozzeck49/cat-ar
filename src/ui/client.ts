import type { Measurement } from '../core/types'
import type { Backend } from '../vision/models'
import type { View } from '../vision/pipeline'
import type { FromWorker, ToWorker } from '../vision/protocol'

export interface FrameOut { measurements: Measurement[]; view: View; ms: number; detected: boolean }

/** 인식 워커와 주고받는다. 화면 스레드는 멈추지 않는다. */
export class Recognizer {
  private w = new Worker(new URL('../vision/worker.ts', import.meta.url), { type: 'module' })
  private id = 0
  private wait = new Map<number, { ok: (v: never) => void; no: (e: Error) => void }>()
  backend: Backend = 'wasm'
  bodyReady = false
  readonly ready: Promise<void>

  constructor(force: Backend | null, onProgress: (loaded: number, total: number) => void) {
    this.ready = new Promise((ok, no) => {
      const fail = (e: Error) => { no(e); for (const p of this.wait.values()) p.no(e); this.wait.clear() }
      this.w.onerror = (e) => fail(new Error(e.message || '인식 기능을 시작하지 못했어요'))
      this.w.onmessage = (e: MessageEvent<FromWorker>) => {
        const m = e.data
        if (m.type === 'progress') onProgress(m.loaded, m.total)
        else if (m.type === 'ready') { this.backend = m.backend; this.bodyReady = m.bodyReady; ok() }
        else if (m.type === 'failed') fail(new Error(m.message))
        else {
          const p = this.wait.get(m.id)
          this.wait.delete(m.id)
          p?.ok((m.type === 'frame' ? m : m.measurement) as never)
        }
      }
    })
    this.ready.catch(() => {})
    this.send({ type: 'init', base: new URL(import.meta.env.BASE_URL, location.href).href, force })
  }

  private send(m: ToWorker, transfer: Transferable[] = []) { this.w.postMessage(m, transfer) }
  private ask<T>(make: (id: number) => ToWorker, transfer: Transferable[]): Promise<T> {
    const id = ++this.id
    return new Promise<T>((ok, no) => { this.wait.set(id, { ok: ok as never, no }); this.send(make(id), transfer) })
  }
  frame(bitmap: ImageBitmap, t: number, detect: 'auto' | boolean) {
    return this.ask<FrameOut>((id) => ({ type: 'frame', id, bitmap, t, detect }), [bitmap])
  }
  audio(samples: Float32Array, rate: number, t: number) {
    return this.ask<Measurement>((id) => ({ type: 'audio', id, samples, rate, t }), [samples.buffer])
  }
  select(x: number, y: number) { this.send({ type: 'select', x, y }) }
  reset() { this.send({ type: 'reset' }) }
  close() { this.w.terminate() }
}
