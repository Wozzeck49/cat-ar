import { describe, expect, it } from 'vitest'
import { ease, fit, placeBubble, type Rect } from '../src/ui/layout'

const stage = { w: 390, h: 560, top: 48 }, size = { w: 240, h: 96 }
const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

describe('말풍선 자리', () => {
  it('어디에 있어도 화면 밖으로 나가지 않는다', () => {
    for (let x = -50; x < 400; x += 45) for (let y = -50; y < 560; y += 45) for (const s of [60, 200, 380]) {
      const p = placeBubble(stage, { x, y, w: s, h: s }, null, size, null)
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeGreaterThanOrEqual(stage.top)
      expect(p.x + size.w).toBeLessThanOrEqual(stage.w)
      expect(p.y + size.h).toBeLessThanOrEqual(stage.h)
    }
  })
  it('공간이 있으면 고양이 위에 두고, 없으면 얼굴을 피한다', () => {
    expect(placeBubble(stage, { x: 100, y: 250, w: 200, h: 200 }, null, size, null).side).toBe('top')
    const cat = { x: 0, y: 30, w: 390, h: 520 }, face = { x: 60, y: 60, w: 260, h: 250 }
    const p = placeBubble(stage, cat, face, size, null)
    expect(hit({ ...p, ...size }, face)).toBe(false)
  })
  it('작은 움직임으로는 자리를 바꾸지 않는다', () => {
    const cat = { x: 80, y: 175, w: 220, h: 230 }
    expect(placeBubble(stage, cat, null, size, 'bottom').side).toBe('bottom')
  })
  it('영상 좌표와 화면 좌표가 서로 되돌아온다', () => {
    for (const mode of ['cover', 'contain'] as const) {
      const f = fit(1280, 720, 390, 560, mode)
      const [x, y] = f.inverse(...f.point(333, 222))
      expect(x).toBeCloseTo(333); expect(y).toBeCloseTo(222)
    }
  })
  it('60Hz와 120Hz에서 같은 속도로 따라간다', () => {
    let a = 0, b = 0
    for (let i = 0; i < 6; i++) a = ease(a, 100, 1000 / 60)
    for (let i = 0; i < 12; i++) b = ease(b, 100, 1000 / 120)
    expect(a).toBeCloseTo(b, 6)
  })
})
