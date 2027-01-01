/// <reference lib="webworker" />
import { resample, WINDOW } from '../audio/pitch'
import { SoundClassifier } from '../audio/yamnet'
import manifest from './manifest.json'
import { BodyReader } from './body'
import { Detector, FaceLocator, FaceMesh, open, setupOrt, type Backend } from './models'
import { Pipeline } from './pipeline'
import { detectorWorks, meshWorks, poseWorks } from './selftest'
import type { FromWorker, ToWorker } from './protocol'

const post = (m: FromWorker) => postMessage(m)
let pipe: Pipeline
let sound: SoundClassifier
let lastDetect = -Infinity
let detectMs = 200
let slow = false

/** 16비트 계산이 되는 GPU면 더 빠른 모델을 쓴다 */
async function probeGpu(): Promise<'f16' | 'f32' | null> {
  const a = await navigator.gpu?.requestAdapter().catch(() => null)
  return a ? (a.features.has('shader-f16') ? 'f16' : 'f32') : null
}

async function init(base: string, force: Backend | null) {
  setupOrt(base)
  const f = manifest.files
  const url = (k: keyof typeof f) => `${base}models/${f[k].file}`
  const gpu = force ? null : await probeGpu()
  let backend: Backend = force ?? (gpu ? 'webgpu' : 'wasm')
  const onGpu = gpu === 'f16' ? 'detectorGpu' : 'detectorGpu32'
  const shared = [f.faceLocator, f.faceMesh, f.sound, f.pose].reduce((s, x) => s + x.bytes, 0)
  let total = shared + (backend === 'webgpu' ? f[onGpu] : f.detectorCpu).bytes
  let loaded = 0
  const on = (n: number) => post({ type: 'progress', loaded: (loaded += n), total })

  let detector: Detector | null = null
  if (backend === 'webgpu') {
    try {
      const d = new Detector(await open(url(onGpu), 'webgpu', on))
      if (await detectorWorks(d)) detector = d
    } catch (e) {
      console.warn('WebGPU를 쓸 수 없어 CPU로 바꿉니다', e)
    }
    if (!detector) {
      backend = 'wasm'
      total += f.detectorCpu.bytes
    }
  }
  detector ??= new Detector(await open(url('detectorCpu'), 'wasm', on))
  const locator = new FaceLocator(await open(url('faceLocator'), backend, on))
  let mesh = new FaceMesh(await open(url('faceMesh'), backend, on))
  if (backend === 'webgpu' && !(await meshWorks(mesh))) mesh = new FaceMesh(await open(url('faceMesh'), 'wasm', () => {}))
  slow = backend === 'wasm'
  sound = new SoundClassifier(await open(url('sound'), 'wasm', on))
  let body = new BodyReader(await open(url('pose'), backend, on))
  if (backend === 'webgpu' && !(await poseWorks(body))) body = new BodyReader(await open(url('pose'), 'wasm', () => {}))
  pipe = new Pipeline({ detector, locator, mesh, body })
  post({ type: 'ready', backend, bodyReady: true })
}

// 모델은 한 번에 하나씩만 돌린다
let queue: Promise<void> = Promise.resolve()
self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data
  queue = queue.then(() => handle(m)).catch((err) => {
    console.error(err)
    post({ type: 'failed', message: String(err?.message ?? err) })
  })
}

async function handle(m: ToWorker) {
  switch (m.type) {
    case 'init': return init(m.base, m.force)
    case 'reset': lastDetect = -Infinity; return pipe.reset()
    case 'select': return pipe.select(m.x, m.y)
    case 'audio': {
      let x = resample(m.samples, m.rate)
      if (x.length < WINDOW) { const p = new Float32Array(WINDOW); p.set(x, WINDOW - x.length); x = p }
      return post({ type: 'audio', id: m.id, measurement: await sound.run(x.slice(-WINDOW), m.t) })
    }
    case 'frame': {
      const t0 = performance.now()
      // 얼굴을 따라가는 동안에는 깜빡임을 놓치지 않게 탐지를 띄엄띄엄 한다
      const gap = pipe.hasFace ? Math.min(400, Math.max(100, detectMs * 1.5)) : 0
      const detect = m.detect === 'auto' ? m.t - lastDetect >= gap : m.detect
      if (detect) lastDetect = m.t
      const { width: w, height: h } = m.bitmap
      const r = await pipe.frame(m.bitmap, w, h, m.t, detect, slow && m.detect === 'auto')
      m.bitmap.close()
      const ms = performance.now() - t0
      if (detect) detectMs = detectMs * 0.7 + ms * 0.3
      return post({ type: 'frame', id: m.id, ...r, ms, detected: detect })
    }
  }
}
