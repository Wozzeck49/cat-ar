import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Source } from '../src/vision/image'
import type { Models } from '../src/vision/pipeline'

/** 그림을 그리지 않는 캔버스. 늘 같은 회색 화면을 돌려준다 */
class BlankCanvas {
  constructor(public width: number, public height: number) {}
  getContext() {
    return { drawImage() {}, fillRect() {}, clearRect() {}, setTransform() {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(128) }) }
  }
}

describe('이전 분석이 다음 분석에 남지 않는다', () => {
  beforeAll(() => { vi.stubGlobal('OffscreenCanvas', BlankCanvas) })

  it('처음부터 다시 재면 측정 기록이 완전히 같다', async () => {
    const { Pipeline } = await import('../src/vision/pipeline')
    const box = { x1: 100, y1: 100, x2: 500, y2: 400 }
    const models = {
      detector: { run: async () => [{ box, score: 0.9, mask: new Float32Array(78 * 78), region: box }] },
      locator: { run: async () => box }, mesh: { run: async () => null }, body: null,
    } as unknown as Models
    const p = new Pipeline(models)
    const measure = async () => {
      p.reset()
      const all = []
      for (let t = 0; t < 1500; t += 100) all.push(...(await p.frame({} as Source, 640, 480, t, true)).measurements)
      return all
    }
    const first = await measure()
    expect(first.length).toBeGreaterThan(0)
    expect(await measure()).toEqual(first)
    expect(await measure()).toEqual(first)
  })
})
