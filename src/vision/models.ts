import * as ort from 'onnxruntime-web/webgpu'
import type { Box, FaceLandmarks, Pt } from './geometry'
import { iou } from './geometry'
import { Cropper, type Source } from './image'

export type Backend = 'webgpu' | 'wasm'
export const MASK = 78
const DET = 312
const CAT = 17 // COCO 91종 번호의 고양이

export interface Detection {
  box: Box
  score: number
  /** region 기준 78×78 윤곽 점수. 0보다 크면 고양이. */
  mask: Float32Array
  region: Box
}

const cache = async (url: string, onBytes: (n: number) => void): Promise<Uint8Array> => {
  const store = 'caches' in self ? await caches.open('cat-ar-models-v1').catch(() => null) : null
  let res = await store?.match(url)
  if (!res) {
    res = await fetch(url)
    if (!res.ok) throw new Error(`모델을 내려받지 못했어요 (${url}, ${res.status})`)
    store?.put(url, res.clone()).catch(() => {})
  }
  const reader = res.body!.getReader()
  const parts: Uint8Array[] = []
  let n = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    n += value.length
    onBytes(value.length)
  }
  const out = new Uint8Array(n)
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

export function setupOrt(base: string) {
  ort.env.wasm.wasmPaths = `${base}ort/`
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1
  ort.env.logLevel = 'error'
}

export async function open(url: string, ep: Backend, onBytes: (n: number) => void): Promise<ort.InferenceSession> {
  return ort.InferenceSession.create(await cache(url, onBytes), { executionProviders: [ep] })
}

export class Detector {
  private crop = new Cropper(DET)
  constructor(private s: ort.InferenceSession) {}

  async run(src: Source, region: Box, minScore: number): Promise<Detection[]> {
    return this.decode(await this.raw(this.crop.tensor(src, region, 'imagenet-chw')), region, minScore)
  }

  async raw(x: Float32Array) {
    const r = await this.s.run({ input: new ort.Tensor('float32', x, [1, 3, DET, DET]) })
    return { dets: r.dets.data as Float32Array, labels: r.labels.data as Float32Array, masks: r.masks.data as Float32Array }
  }

  private decode(o: { dets: Float32Array; labels: Float32Array; masks: Float32Array }, region: Box, minScore: number): Detection[] {
    const W = region.x2 - region.x1, H = region.y2 - region.y1
    const n = o.dets.length / 4, classes = o.labels.length / n
    const all = Array.from({ length: n }, (_, i) => ({ i, score: 1 / (1 + Math.exp(-o.labels[i * classes + CAT])) }))
      .filter((d) => d.score >= minScore)
      .sort((a, b) => b.score - a.score || a.i - b.i)
    const out: Detection[] = []
    for (const { i, score } of all) {
      const [cx, cy, w, h] = o.dets.subarray(i * 4, i * 4 + 4)
      const box = {
        x1: region.x1 + Math.max(0, cx - w / 2) * W, y1: region.y1 + Math.max(0, cy - h / 2) * H,
        x2: region.x1 + Math.min(1, cx + w / 2) * W, y2: region.y1 + Math.min(1, cy + h / 2) * H,
      }
      if (out.some((d) => iou(d.box, box) > 0.7)) continue
      out.push({ box, score, mask: o.masks.slice(i * MASK * MASK, (i + 1) * MASK * MASK), region })
    }
    return out
  }
}

export class FaceLocator {
  private crop = new Cropper(224)
  constructor(private s: ort.InferenceSession) {}
  /** 고양이 영역 안에서 얼굴 상자를 찾는다. 얼굴이 없어도 상자를 내므로 반드시 48점으로 검증해야 한다. */
  async run(src: Source, r: Box): Promise<Box> {
    const w = r.x2 - r.x1, h = r.y2 - r.y1, k = 224 / Math.max(w, h)
    const pad = { w: Math.round(w * k), h: Math.round(h * k), x: 0, y: 0 }
    pad.x = Math.floor((224 - pad.w) / 2)
    pad.y = Math.floor((224 - pad.h) / 2)
    const x = this.crop.tensor(src, r, 'unit-hwc', pad)
    const out = await this.s.run({ [this.s.inputNames[0]]: new ort.Tensor('float32', x, [1, 224, 224, 3]) })
    const v = Array.from(out[this.s.outputNames[0]].data as Float32Array, (q) => Math.min(1, Math.max(0, q)) * 224)
    const fx = (q: number) => r.x1 + (q - pad.x) / k, fy = (q: number) => r.y1 + (q - pad.y) / k
    return { x1: fx(Math.min(v[0], v[2])), y1: fy(Math.min(v[1], v[3])), x2: fx(Math.max(v[0], v[2])), y2: fy(Math.max(v[1], v[3])) }
  }
}

export class FaceMesh {
  private crop = new Cropper(384)
  constructor(private s: ort.InferenceSession) {}
  async run(src: Source, r: Box): Promise<FaceLandmarks | null> {
    const w = r.x2 - r.x1, h = r.y2 - r.y1
    if (w < 8 || h < 8) return null
    const o = await this.raw(this.crop.tensor(src, r, 'unit-hwc'))
    return { pts: o.pts.map(([x, y]) => [r.x1 + x * w, r.y1 + y * h] as const), peak: o.peak }
  }
  async raw(x: Float32Array): Promise<FaceLandmarks> {
    const out = await this.s.run({ [this.s.inputNames[0]]: new ort.Tensor('float32', x, [1, 384, 384, 3]) })
    const v = out[this.s.outputNames.find((n) => n !== 'peak')!].data as Float32Array
    const pts: Pt[] = Array.from({ length: 48 }, (_, i) => [v[i * 2], v[i * 2 + 1]])
    return { pts, peak: (out.peak.data as Float32Array).slice() }
  }
}
