import * as ort from 'onnxruntime-web/webgpu'
import type { Labeled, Posture, TailPos } from '../core/types'
import type { Box, Pt } from './geometry'
import { Cropper, type Source } from './image'
import { MASK, type Detection } from './models'
import { readBody, tailTip } from './posture'
import type { Joint } from './tail'

export const POSE = { size: 256, joints: 17, margin: 1.25 }

export interface BodyReading {
  posture: Labeled<Posture> | null
  tailPos: Labeled<TailPos> | null
  /** 꼬리 끝의 좌우 위치와 굵기(몸길이 단위) */
  tailTip: number | null
  tailWidth: number | null
  /** 화면 표시용: 꼬리 뿌리 → 끝, 지면에서 잰 각도(°), 관절점 */
  tailLine: Pt[] | null
  tailAngle: number | null
  joints: Joint[] | null
}

/** 가로·세로 점수(0.5픽셀 간격)에서 가장 높은 칸을 영상 좌표로 바꾼다 */
export function decodeSimcc(x: ArrayLike<number>, y: ArrayLike<number>, r: Box): Joint[] {
  const n = POSE.size * 2, kx = (r.x2 - r.x1) / n, ky = (r.y2 - r.y1) / n
  const top = (v: ArrayLike<number>, j: number) => {
    let k = j * n
    for (let i = k + 1; i < (j + 1) * n; i++) if (v[i] > v[k]) k = i
    return [k - j * n, v[k]]
  }
  return Array.from({ length: POSE.joints }, (_, j) => {
    const [a, s] = top(x, j), [b, q] = top(y, j)
    return { p: [r.x1 + a * kx, r.y1 + b * ky], s: Math.min(s, q) }
  })
}

export class BodyReader {
  private crop = new Cropper(POSE.size)
  constructor(private s: ort.InferenceSession) {}

  async raw(x: Float32Array, r: Box): Promise<Joint[]> {
    const o = await this.s.run({ input: new ort.Tensor('float32', x, [1, 3, POSE.size, POSE.size]) })
    return decodeSimcc(o.simcc_x.data as Float32Array, o.simcc_y.data as Float32Array, r)
  }

  async read(src: Source, cat: Detection, w: number, h: number): Promise<BodyReading> {
    const b = cat.box, side = (Math.max(b.x2 - b.x1, b.y2 - b.y1) * POSE.margin) / 2
    const cx = (b.x1 + b.x2) / 2, cy = (b.y1 + b.y2) / 2
    const r = { x1: cx - side, y1: cy - side, x2: cx + side, y2: cy + side }
    const joints = await this.raw(this.crop.tensor(src, r, 'imagenet-chw'), r)
    const { posture, tail, tailPos, length, visible } = readBody({ logits: cat.mask, n: MASK, region: cat.region }, b, joints, w, h)
    return {
      posture, tailPos,
      tailTip: tailTip(tail, length, w, h),
      tailWidth: tail?.width ?? null,
      tailLine: tail?.path ?? null, tailAngle: tail?.elevation ?? null,
      joints: visible ? joints : null,
    }
  }
}
