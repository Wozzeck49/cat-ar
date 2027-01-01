import type { Box } from './geometry'

export type Source = ImageBitmap | OffscreenCanvas
type Norm = 'imagenet-chw' | 'unit-hwc'
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225]

/** 화면 일부를 N×N으로 잘라 모델 입력으로 바꾼다. 캔버스를 재사용한다. */
export class Cropper {
  private ctx: OffscreenCanvasRenderingContext2D
  constructor(private n: number, private m = n) {
    // willReadFrequently: CPU에서 그려 기기·실행마다 결과가 흔들리지 않게 한다
    this.ctx = new OffscreenCanvas(n, m).getContext('2d', { willReadFrequently: true })!
  }

  pixels(src: Source, r: Box, pad?: { x: number; y: number; w: number; h: number }): Uint8ClampedArray {
    const c = this.ctx
    c.imageSmoothingEnabled = true
    c.imageSmoothingQuality = 'medium'
    c.fillStyle = '#000'
    c.fillRect(0, 0, this.n, this.m)
    const d = pad ?? { x: 0, y: 0, w: this.n, h: this.m }
    c.drawImage(src, r.x1, r.y1, r.x2 - r.x1, r.y2 - r.y1, d.x, d.y, d.w, d.h)
    return c.getImageData(0, 0, this.n, this.m).data
  }

  tensor(src: Source, r: Box, norm: Norm, pad?: { x: number; y: number; w: number; h: number }): Float32Array {
    const px = this.pixels(src, r, pad)
    const k = this.n * this.m
    const out = new Float32Array(k * 3)
    for (let i = 0; i < k; i++)
      for (let c = 0; c < 3; c++) {
        const v = px[i * 4 + c] / 255
        if (norm === 'unit-hwc') out[i * 3 + c] = v
        else out[c * k + i] = (v - MEAN[c]) / STD[c]
      }
    return out
  }

  gray(src: Source, r: Box): Uint8Array {
    const px = this.pixels(src, r)
    const out = new Uint8Array(this.n * this.m)
    for (let i = 0; i < out.length; i++) out[i] = (px[i * 4] * 77 + px[i * 4 + 1] * 150 + px[i * 4 + 2] * 29) >> 8
    return out
  }
}

/** 고양이 바깥 배경이 얼마나 움직였는지(가로 폭 대비). 카메라 흔들림을 꼬리 움직임으로 착각하지 않게 한다. */
export function backgroundShift(a: Uint8Array, b: Uint8Array, w: number, h: number, cat: Box): number {
  const R = 4
  let best = Infinity, shift = 0, still = Infinity, count = 0
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      let s = 0, n = 0
      for (let y = R; y < h - R; y += 1)
        for (let x = R; x < w - R; x += 1) {
          if (x >= cat.x1 - R && x <= cat.x2 + R && y >= cat.y1 - R && y <= cat.y2 + R) continue
          s += Math.abs(a[y * w + x] - b[(y + dy) * w + x + dx])
          n++
        }
      if (!n) return 0
      s /= n
      count = n
      if (dx === 0 && dy === 0) still = s
      if (s < best - 1e-9) { best = s; shift = Math.hypot(dx, dy) }
    }
  // 배경이 거의 안 보이거나 밋밋하면 판단하지 않는다
  if (count < 40 || still - best < 0.6) return 0
  return shift / w
}
