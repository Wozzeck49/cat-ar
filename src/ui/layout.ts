/** 말풍선 자리 계산. 화면과 분리된 순수 계산이다. */
export interface Rect { x: number; y: number; w: number; h: number }
export type Side = 'top' | 'right' | 'left' | 'bottom'
export interface Placement { side: Side; x: number; y: number; tip: number }

const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const SIDES: readonly Side[] = ['top', 'right', 'left', 'bottom']

/** 영상 좌표 → 화면 좌표(object-fit cover/contain) */
export function fit(vw: number, vh: number, sw: number, sh: number, mode: 'cover' | 'contain') {
  const k = mode === 'cover' ? Math.max(sw / vw, sh / vh) : Math.min(sw / vw, sh / vh)
  const ox = (sw - vw * k) / 2, oy = (sh - vh * k) / 2
  return {
    k,
    rect: (b: { x1: number; y1: number; x2: number; y2: number }): Rect => ({ x: b.x1 * k + ox, y: b.y1 * k + oy, w: (b.x2 - b.x1) * k, h: (b.y2 - b.y1) * k }),
    point: (x: number, y: number): [number, number] => [x * k + ox, y * k + oy],
    inverse: (x: number, y: number): [number, number] => [(x - ox) / k, (y - oy) / k],
  }
}

/**
 * 고양이 옆 네 방향 중 화면 안에 들어오면서 얼굴을 가장 적게 가리는 자리를 고른다.
 * 쓰던 자리가 아직 괜찮으면 그대로 두어 말풍선이 이리저리 튀지 않게 한다.
 */
export function placeBubble(stage: { w: number; h: number; top: number }, cat: Rect, face: Rect | null, size: { w: number; h: number }, prev: Side | null): Placement {
  const m = 10, gap = 22
  const at = (side: Side): Placement & { cost: number } => {
    const cx = cat.x + cat.w / 2, cy = cat.y + cat.h / 2
    let x = cx - size.w / 2, y = cy - size.h / 2
    if (side === 'top') y = cat.y - size.h - gap
    if (side === 'bottom') y = cat.y + cat.h + gap
    if (side === 'left') x = cat.x - size.w - gap
    if (side === 'right') x = cat.x + cat.w + gap
    x = clamp(x, m, Math.max(m, stage.w - size.w - m))
    y = clamp(y, stage.top, Math.max(stage.top, stage.h - size.h - m))
    const box = { x, y, w: size.w, h: size.h }
    const body = overlap(box, cat) / (size.w * size.h)
    const cover = face ? overlap(box, { x: face.x - 6, y: face.y - 6, w: face.w + 12, h: face.h + 12 }) / (size.w * size.h) : 0
    const tip = side === 'top' || side === 'bottom' ? clamp(cx - x, 34, size.w - 34) : clamp(cy - y, 28, size.h - 28)
    return { side, x, y, tip, cost: cover * 10 + body }
  }
  const all = SIDES.map(at)
  const best = all.reduce((a, b) => (b.cost < a.cost - 1e-6 ? b : a))
  const keep = prev ? all.find((p) => p.side === prev)! : null
  const { cost: _, ...p } = keep && keep.cost <= best.cost + 0.15 ? keep : best
  return p
}

/** 시간 기준 지수 평활. 화면 주사율이 달라도 같은 속도로 따라간다. */
export const ease = (from: number, to: number, dtMs: number, tauMs = 90) => to + (from - to) * Math.exp(-dtMs / tauMs)
