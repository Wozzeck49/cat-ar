import { describe, expect, it } from 'vitest'
import { meowGlide, pitchAt, RATE, resample } from '../src/audio/pitch'
import { backgroundShift } from '../src/vision/image'
import { classifyEars, disagreement, earGeometry, eyeOpenness, faceYaw, readEyes, type Pt } from '../src/vision/geometry'

/** 정면 얼굴 48점을 만든다. open: 눈 세로/가로, ear: 귀 각도, rot: 얼굴 전체 회전 */
function face({ open = 0.4, ear = 25, rot = 0, scale = 100, yaw = 0 } = {}): Pt[] {
  const p: [number, number][] = Array.from({ length: 48 }, () => [yaw, 1]) // 주둥이
  const eye = (cx: number, out: number, ids: number[]) => {
    const [o, i, t, b] = ids
    p[o] = [cx + out * 0.25, 0]; p[i] = [cx - out * 0.25, 0]
    p[t] = [cx, -open * 0.25]; p[b] = [cx, open * 0.25]
  }
  eye(-0.5, -1, [4, 37, 38, 36]); eye(0.5, 1, [8, 40, 39, 41])
  for (const [a, e] of [[5, -0.5], [6, -0.5], [7, -0.5], [9, 0.5], [10, 0.5], [11, 0.5]]) p[a] = [e, 0]
  for (const [ids, s] of [[[22, 23, 24, 25, 26], -1], [[27, 28, 29, 30, 31], 1]] as const) {
    const r = (ear * Math.PI) / 180, bx = s * 0.7, by = -0.6
    p[ids[0]] = [bx - 0.3, by]; p[ids[4]] = [bx + 0.3, by]
    p[ids[1]] = [bx - 0.15, by]; p[ids[3]] = [bx + 0.15, by]
    p[ids[2]] = [bx + s * Math.sin(r) * 0.9, by - Math.cos(r) * 0.9]
  }
  const c = Math.cos((rot * Math.PI) / 180), s = Math.sin((rot * Math.PI) / 180)
  return p.map(([x, y]) => [300 + scale * (x * c - y * s), 300 + scale * (x * s + y * c)] as const)
}
const good = new Float32Array(48).fill(0.3)

describe('눈과 귀', () => {
  it('눈 뜬 정도는 고개를 기울여도 같다', () => {
    for (const rot of [0, 40, -90, 180]) expect(eyeOpenness(face({ open: 0.3, rot }))).toBeCloseTo(0.3, 5)
  })
  it('귀 각도는 고개를 기울여도 같다', () => {
    for (const rot of [0, 35, -120]) for (const a of earGeometry(face({ ear: 50, rot })).angles) expect(a).toBeCloseTo(50, 4)
  })
  it('귀를 앞·옆·납작으로 나누고, 경계는 판단하지 않는다', () => {
    const k = (ear: number) => classifyEars({ pts: face({ ear }), peak: good })?.label
    expect(k(25)).toBe('E_FWD')
    expect(k(43)).toBeUndefined()
    expect(k(60)).toBe('E_SIDE')
    expect(k(100)).toBe('E_FLAT')
  })
  it('얼굴이 안 보이거나, 작거나, 옆얼굴이면 눈을 판정하지 않는다', () => {
    expect(readEyes({ pts: face(), peak: new Float32Array(48).fill(0.05) })).toEqual({ reason: 'hidden' })
    expect(readEyes({ pts: face({ scale: 30 }), peak: good })).toEqual({ reason: 'closer' })
    expect(readEyes({ pts: face({ yaw: 0.6 }), peak: good })).toEqual({ reason: 'turned' })
    expect(readEyes({ pts: face(), peak: good })).toHaveProperty('openness')
  })
  it('정면은 yaw 0, 두 번 잰 결과가 같으면 차이 0', () => {
    expect(faceYaw(face())).toBeCloseTo(0, 6)
    expect(disagreement(face(), face())).toBe(0)
    expect(disagreement(face(), face({ scale: 130 }))).toBeGreaterThan(0.03)
  })
})

describe('배경 흔들림', () => {
  const W = 64, H = 36, cat = { x1: 20, y1: 8, x2: 44, y2: 30 }
  const scene = (dx: number, catDx = 0) => Uint8Array.from({ length: W * H }, (_, i) => {
    const x = i % W, y = (i / W) | 0
    const inside = x >= cat.x1 && x <= cat.x2 && y >= cat.y1 && y <= cat.y2
    const q = inside ? x - catDx : x - dx
    return 128 + 60 * Math.sin(q * 0.7) + 50 * Math.cos(y * 0.9 + q * 0.3)
  })
  it('고양이만 움직이면 0, 배경이 움직이면 그만큼 잰다', () => {
    expect(backgroundShift(scene(0), scene(0, 3), W, H, cat)).toBe(0)
    expect(backgroundShift(scene(0), scene(2), W, H, cat)).toBeCloseTo(2 / W, 5)
  })
})

describe('음높이', () => {
  /** f0 → f1로 변하는 배음 섞인 소리 */
  const call = (f0: number, f1: number, dur = 0.6, tail = 0.2) => {
    const x = new Float32Array(15600)
    let ph = 0
    const s0 = 15600 - Math.round((dur + tail) * RATE), n = Math.round(dur * RATE)
    for (let i = 0; i < n; i++) {
      ph += (2 * Math.PI * (f0 + ((f1 - f0) * i) / n)) / RATE
      x[s0 + i] = 0.3 * Math.sin(ph) + 0.15 * Math.sin(2 * ph) + 0.1 * Math.sin(3 * ph)
    }
    return x
  }
  it('기본음을 찾는다', () => {
    for (const f of [250, 440, 700, 1100]) expect(pitchAt(call(f, f), 9000)! / f).toBeCloseTo(1, 1)
  })
  it('오르는 소리와 내리는 소리를 구분한다', () => {
    expect(meowGlide(call(450, 700))!).toBeGreaterThan(0.15)
    expect(meowGlide(call(700, 450))!).toBeLessThan(-0.15)
    expect(Math.abs(meowGlide(call(500, 510))!)).toBeLessThan(0.15)
  })
  it('아직 끝나지 않은 소리나 잡음은 재지 않는다', () => {
    expect(meowGlide(call(450, 700, 0.7, 0))).toBeNull()
    let s = 1
    expect(meowGlide(Float32Array.from({ length: 15600 }, () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.3))).toBeNull()
  })
  it('표본 수를 바꿔도 음높이가 유지된다', () => {
    for (const rate of [48000, 44100]) {
      const x = Float32Array.from({ length: rate }, (_, i) => Math.sin((2 * Math.PI * 600 * i) / rate))
      const y = resample(x, rate)
      expect(y.length).toBe(RATE)
      expect(pitchAt(y, 4000)! / 600).toBeCloseTo(1, 2)
      for (let i = 2000; i < 2100; i++) expect(y[i]).toBeCloseTo(Math.sin((2 * Math.PI * 600 * i) / RATE), 2)
    }
  })
})
