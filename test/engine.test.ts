import { describe, expect, it } from 'vitest'
import { BehaviorEngine, analyze } from '../src/core/engine'
import type { Measurement, Signal, VisionMeasurement } from '../src/core/types'

const V = (t: number, p: Partial<VisionMeasurement> = {}): VisionMeasurement => ({
  kind: 'vision', t, cats: 1, posture: null, tailPos: null, tailTip: null, tailWidth: null, ears: null, ...p,
})
const L = <T extends string>(label: T, conf = 0.9) => ({ label, conf })
const run = (n: number, hz: number, f: (t: number, i: number) => Measurement, t0 = 0) =>
  Array.from({ length: n }, (_, i) => f(Math.round(t0 + (i * 1000) / hz), i))
const A = (t: number, p: object = {}): Measurement => ({ kind: 'audio', t, meow: 0, purr: 0, hiss: 0, yowl: 0, meowGlide: null, ...p })
const feed = (ms: Measurement[], opt = {}) => {
  const e = new BehaviorEngine(opt)
  let out = e.output
  for (const m of ms) out = e.step(m)
  return out
}
const has = (ms: Measurement[], s: Signal) => feed(ms).signals.active.has(s)

describe('야옹 한 번에는 판정도 한 번', () => {
  /** 0.25초마다 잰 소리. g: 그때 잰 음높이 변화 */
  const meow = (from: number, g: (number | null)[], tail = 24) => [
    ...g.map((meowGlide, i) => A(from + i * 250, { meow: 0.9, meowGlide })),
    ...Array.from({ length: tail }, (_, i) => A(from + (g.length + i) * 250)),
  ]
  const rules = (audio: Measurement[]) => analyze([...run(50, 5, (t) => V(t)), ...audio]).map((e) => e.ruleId).filter((r) => r !== 'R99')

  it('소리가 끝나 음높이를 재기 전에는 뜻을 말하지 않는다', () => {
    expect(rules(meow(2000, [null, null, -0.3, -0.3, null]))).toEqual(['R15'])
    expect(rules(meow(2000, [null, null, 0.3, 0.3, null]))).toEqual(['R14'])
  })
  it('음높이를 잴 수 없으면 그냥 야옹으로 본다', () => {
    expect(rules(meow(2000, [null]))).toEqual(['R16'])
    expect(rules(meow(2000, Array(12).fill(null)))).toEqual(['R16'])
  })
  it('길게 이어지는 동안 처음 판정을 바꾸지 않는다', () => {
    expect(rules(meow(2000, [null, -0.02, -0.02, null, null, null, -0.3, null]))).toEqual(['R16'])
  })
  it('1초 안에는 반드시 판정한다', () => {
    expect(has([...run(20, 10, (t) => V(t)), ...meow(1000, Array(5).fill(null), 0)], 'MEOW')).toBe(true)
  })
})

describe('상태 신호 필터', () => {
  it('1.5초 창의 절반을 채우기 전에는 확정하지 않는다', () => {
    expect(has(run(5, 10, (t) => V(t, { posture: L('SIT') })), 'SIT')).toBe(false)
    expect(has(run(20, 10, (t) => V(t, { posture: L('SIT') })), 'SIT')).toBe(true)
  })
  it('신뢰도가 낮으면 버리고 UNKNOWN으로 둔다', () => {
    const o = feed(run(30, 10, (t) => V(t, { posture: L('SIT', 0.4) })))
    expect(o.signals.active.size).toBe(0)
    expect(o.signals.unknown.has('posture')).toBe(true)
  })
  it('70% 미만이면 켜지 않고, 켜진 뒤에는 40% 아래로 내려가야 끈다', () => {
    const mix = (k: number) => (t: number, i: number) => V(t, { posture: L((i * 7) % 10 < k ? 'SIT' : 'LIE') })
    expect(has(run(40, 20, mix(6)), 'SIT')).toBe(false)
    expect(has([...run(40, 20, mix(10)), ...run(40, 20, mix(6), 2000)], 'SIT')).toBe(true)
    expect(has([...run(40, 20, mix(10)), ...run(40, 20, mix(2), 2000)], 'SIT')).toBe(false)
  })
  it('측정 속도가 달라도 같은 장면이면 같은 신호가 나온다', () => {
    for (const hz of [4, 10, 30]) expect(has(run(hz * 2, hz, (t) => V(t, { tailPos: L('T_UP') })), 'T_UP')).toBe(true)
  })
})

describe('꼬리 움직임', () => {
  const wag = (hz: number, amp: number, rate = 15, s = 3) =>
    run(rate * s, rate, (t) => V(t, { tailPos: L('T_MID'), tailTip: amp * Math.sin((2 * Math.PI * hz * t) / 1000) }))
  it('빠르고 크면 T_LASH, 느리면 T_SWAY, 거의 안 움직이면 없음', () => {
    expect(has(wag(2, 0.2), 'T_LASH')).toBe(true)
    expect(has(wag(0.7, 0.2), 'T_SWAY')).toBe(true)
    expect(has(wag(0.7, 0.2), 'T_LASH')).toBe(false)
    expect(has(wag(2, 0.01), 'T_LASH')).toBe(false)
    expect(has(wag(2, 0.01), 'T_SWAY')).toBe(false)
  })
  it('측정이 느리거나 카메라가 흔들리면 UNKNOWN이다', () => {
    expect(feed(wag(2, 0.2, 4)).signals.unknown.has('tailMotion')).toBe(true)
    expect(feed(run(45, 15, (t) => V(t, { tailPos: L('T_MID') }))).signals.unknown.has('tailMotion')).toBe(true)
  })
})

describe('꼬리 부풂', () => {
  const w = (n: number, x: number, t0 = 0) => run(n, 10, (t) => V(t, { tailPos: L('T_UP'), tailWidth: x }), t0)
  it('평소값보다 1.6배 굵어지면 켜지고, 평소값이 없으면 UNKNOWN이다', () => {
    expect(feed(w(20, 0.05)).signals.unknown.has('tailPuff')).toBe(true)
    expect(has([...w(80, 0.05), ...w(20, 0.09, 8000)], 'T_PUFF')).toBe(true)
    expect(has([...w(80, 0.05), ...w(20, 0.06, 8000)], 'T_PUFF')).toBe(false)
  })
})

describe('눈', () => {
  /** [열린 정도, 지속 ms] 목록을 이어 30Hz 눈 측정으로 만든다 */
  const eye = (segs: [number, number][], hz = 30) => {
    const ms: Measurement[] = []
    let t = 0
    for (const [o, d] of segs) for (const end = t + d; t < end; t += 1000 / hz) ms.push({ kind: 'eye', t: Math.round(t), openness: o })
    return ms
  }
  const withCat = (ms: Measurement[]) =>
    [...ms, ...run(Math.ceil((ms.at(-1)!.t + 1) / 100), 10, (t) => V(t))].sort((a, b) => a.t - b.t)
  const sig = (segs: [number, number][], hz?: number) => feed(withCat(eye(segs, hz))).signals

  it('0.5초 안에 감았다 뜨면 BLINK', () => {
    const s = sig([[0.6, 2000], [0.05, 200], [0.6, 500]]).active
    expect(s.has('BLINK')).toBe(true)
    expect(s.has('SLOW_BLINK')).toBe(false)
  })
  it('완전히 감지 않고 가늘어졌다 돌아오면 HALF_BLINK', () => {
    const s = sig([[0.6, 2000], [0.33, 250], [0.6, 500]]).active
    expect(s.has('HALF_BLINK')).toBe(true)
    expect(s.has('BLINK')).toBe(false)
  })
  it('반 깜빡임 뒤 0.5초 이상 가늘게 뜨거나 감았다 뜨면 SLOW_BLINK', () => {
    expect(sig([[0.6, 2000], [0.33, 250], [0.6, 400], [0.33, 900], [0.6, 400]]).active.has('SLOW_BLINK')).toBe(true)
    expect(sig([[0.6, 2000], [0.33, 250], [0.6, 400], [0.05, 900], [0.6, 400]]).active.has('SLOW_BLINK')).toBe(true)
  })
  it('반 깜빡임 없이 길게 감기만 하면 SLOW_BLINK가 아니다', () => {
    expect(sig([[0.6, 2000], [0.05, 900], [0.6, 400]]).active.has('SLOW_BLINK')).toBe(false)
  })
  it('3초 이상 감으면 EYES_CLOSED', () => {
    expect(sig([[0.6, 1500], [0.05, 3300]]).active.has('EYES_CLOSED')).toBe(true)
    expect(sig([[0.6, 1500], [0.05, 2000]]).active.has('EYES_CLOSED')).toBe(false)
  })
  it('감은 눈의 측정값이 한 번 튀어도 눈 감은 시간을 처음부터 다시 세지 않는다', () => {
    const e = new BehaviorEngine()
    const at = (i: number, openness: number) => {
      const t = Math.round(i * 1000 / 15)
      e.step({ kind: 'vision', t, cats: 1, posture: null, tailPos: null, tailTip: null, tailWidth: null, ears: null })
      return e.step({ kind: 'eye', t, openness }).signals.active.has('EYES_CLOSED')
    }
    let last = false
    for (let i = 0; i < 70; i++) last = at(i, i % 20 === 19 ? 0.24 : 0.11)
    expect(last).toBe(true)
    at(70, 0.35); at(71, 0.35); at(72, 0.35)
    expect(at(73, 0.35)).toBe(false)
  })
  it('눈을 계속 가늘게 뜬 고양이의 측정 흔들림을 깜빡임으로 착각하지 않는다', () => {
    // 실제 영상(계속 실눈)에서 잰 값
    const v = [.17, .16, .19, .17, .16, .14, .17, .12, .14, .14, .14, .13, .16, .14, .14, .15, .14, .16, .15, .19, .18, .18, .16, .15, .17, .16, .15, .15, .18, .18, .15, .16, .17, .12, .13]
    const e = new BehaviorEngine()
    for (let i = 0; i < 90; i++) {
      const t = Math.round(i * 1000 / 15)
      e.step({ kind: 'vision', t, cats: 1, posture: null, tailPos: null, tailTip: null, tailWidth: null, ears: null })
      const a = e.step({ kind: 'eye', t, openness: v[i % v.length] }).signals.active
      for (const s of ['BLINK', 'HALF_BLINK', 'SLOW_BLINK'] as const) expect(a.has(s), `${t}ms ${s}`).toBe(false)
    }
  })
  it('뜬 눈의 측정 흔들림은 깜빡임이 아니고, 그 속의 진짜 깜빡임은 잡는다', () => {
    const e = new BehaviorEngine()
    const got: string[] = []
    for (let i = 0; i < 75; i++) {
      const t = Math.round(i * 1000 / 15), noise = ((i * 7) % 10) / 10 * .08 - .04
      e.step({ kind: 'vision', t, cats: 1, posture: null, tailPos: null, tailTip: null, tailWidth: null, ears: null })
      const a = e.step({ kind: 'eye', t, openness: i >= 45 && i < 48 ? .1 : .36 + noise }).signals.active
      for (const s of ['BLINK', 'HALF_BLINK', 'SLOW_BLINK'] as const) if (a.has(s) && !got.includes(s)) { got.push(s); expect(t).toBeGreaterThanOrEqual(3000) }
    }
    expect(got).toEqual(['BLINK'])
  })
  it('처음부터 감고 있어도 EYES_CLOSED를 찾는다', () => {
    expect(sig([[0.05, 4000]]).active.has('EYES_CLOSED')).toBe(true)
  })
  it('초당 15회보다 느리면 눈은 UNKNOWN이다', () => {
    const s = sig([[0.6, 2000], [0.05, 300], [0.6, 500]], 8)
    expect(s.unknown.has('eyes')).toBe(true)
    expect(s.active.has('BLINK')).toBe(false)
  })
  it('눈이 안 보이는 구간을 깜빡임으로 세지 않는다', () => {
    const ms = withCat([...eye([[0.6, 2000]]), ...run(9, 30, (t) => ({ kind: 'eye', t, openness: null }) as Measurement, 2000),
      ...eye([[0.6, 500]]).map((m) => ({ ...m, t: m.t + 2300 }))])
    expect(feed(ms).signals.active.has('BLINK')).toBe(false)
  })
})

describe('소리와 사건 유지', () => {
  const scene = (end: number, extra: Measurement[], cats = 1) =>
    [...run(end / 100, 10, (t) => V(t, { cats })), ...extra].sort((a, b) => a.t - b.t)
  it('야옹은 4초 동안 근거로 남고 그 뒤 사라진다', () => {
    const m = [A(1000, { meow: 0.9 })]
    expect(has(scene(4900, m), 'MEOW')).toBe(true)
    expect(has(scene(5300, m), 'MEOW')).toBe(false)
  })
  it('음높이가 15% 이상 변할 때만 오름·내림을 붙인다', () => {
    expect(has(scene(2000, [A(1000, { meow: 0.9, meowGlide: 0.2 })]), 'MEOW_RISE')).toBe(true)
    expect(has(scene(2000, [A(1000, { meow: 0.9, meowGlide: -0.2 })]), 'MEOW_FALL')).toBe(true)
    expect(has(scene(2000, [A(1000, { meow: 0.9, meowGlide: 0.1 })]), 'MEOW_RISE')).toBe(false)
  })
  it('골골송은 이어질 때만 켜진다', () => {
    const purr = (k: number) => run(8, 4, (t, i) => A(t, { purr: i < k ? 0.9 : 0 }))
    expect(has(scene(2000, purr(8)), 'PURR')).toBe(true)
    expect(has(scene(2000, purr(1)), 'PURR')).toBe(false)
  })
  it('두 마리 이상이면 소리를 근거에서 뺀다', () => {
    const o = feed(scene(2000, [A(1000, { hiss: 0.9 })], 2))
    expect(o.signals.active.has('HISS')).toBe(false)
    expect(o.signals.unknown.has('sound')).toBe(true)
  })
  it('마이크가 없으면 소리는 UNKNOWN이고 나머지는 작동한다', () => {
    const o = feed(run(30, 10, (t) => V(t, { tailPos: L('T_UP') })))
    expect(o.signals.unknown.has('sound')).toBe(true)
    expect(o.interpretation?.ruleId).toBe('R11')
  })
})

describe('말풍선', () => {
  const up = (n: number, t0: number) => run(n, 10, (t) => V(t, { tailPos: L('T_UP') }), t0)
  it('고양이가 사라지고 1초가 지나면 숨기고, 그 전에는 유지한다', () => {
    const gone = (n: number) => run(n, 10, (t) => V(t, { cats: 0 }), 3000)
    expect(feed([...up(30, 0), ...gone(8)]).interpretation?.ruleId).toBe('R11')
    expect(feed([...up(30, 0), ...gone(13)]).interpretation).toBeNull()
  })
  it('고양이가 없으면 소리만으로 해석하지 않는다', () => {
    expect(feed([...run(20, 10, (t) => V(t, { cats: 0 })), A(2000, { hiss: 0.95 }), V(2100, { cats: 0 })]).interpretation).toBeNull()
  })
  it('새 해석은 이전 해석을 2초 보여준 뒤에 바뀐다', () => {
    // R11이 처음 뜬 직후 야옹이 들려도 2초는 유지한다
    const e = new BehaviorEngine()
    const shown: [number, string][] = []
    for (const m of [...up(60, 0), A(1000, { meow: 0.9 })].sort((a, b) => a.t - b.t)) {
      const r = e.step(m).interpretation?.ruleId
      if (r && shown.at(-1)?.[1] !== r) shown.push([m.t, r])
    }
    const i11 = shown.findIndex((x) => x[1] === 'R11')
    expect(shown[i11 + 1][1]).toBe('R10')
    expect(shown[i11 + 1][0] - shown[i11][0]).toBeGreaterThanOrEqual(2000)
  })
  it('하악질(R01)은 기다리지 않고 바로 바꾼다', () => {
    const o = feed([...up(12, 0), A(1150, { hiss: 0.95 }), V(1200, { tailPos: L('T_UP') })])
    expect(o.interpretation?.ruleId).toBe('R01')
  })
})

describe('일관성', () => {
  it('같은 측정 기록은 몇 번을 분석해도 같은 결과 기록을 낸다', () => {
    let s = 7
    const r = () => (s = (s * 48271) % 2147483647) / 2147483647
    const P = ['STAND', 'SIT', 'LIE', 'CROUCH', 'ARCH'] as const
    const T = ['T_UP', 'T_MID', 'T_DOWN', 'T_TUCK'] as const
    const E = ['E_FWD', 'E_SIDE', 'E_FLAT'] as const
    const ms: Measurement[] = []
    for (let t = 0; t < 60000; t += 66) {
      const k = Math.floor(t / 4000)
      ms.push(V(t, { posture: L(P[k % 5], r()), tailPos: L(T[k % 4], r()), ears: L(E[k % 3], r()), tailTip: r() * 0.3, tailWidth: 0.05 + r() * 0.05 }))
      ms.push({ kind: 'eye', t: t + 1, openness: r() < 0.1 ? null : r() * 0.7 })
      if (t % 264 === 0) ms.push(A(t + 2, { meow: k % 3 === 1 ? r() : 0, purr: k % 5 === 2 ? 0.5 + r() : 0, hiss: k % 4 === 3 ? r() : 0, yowl: r() * 0.31, meowGlide: r() - 0.5 }))
    }
    const first = JSON.stringify(analyze(ms))
    for (let i = 0; i < 10; i++) expect(JSON.stringify(analyze(ms))).toBe(first)
    expect(analyze(ms).length).toBeGreaterThan(3)
  })
  it('시작 시각이 달라도 결과가 같다', () => {
    const ms = run(60, 10, (t) => V(t, { tailPos: L('T_UP') }))
    const shift = ms.map((m) => ({ ...m, t: m.t + 123456 }))
    expect(analyze(shift).map((e) => ({ ...e, t: e.t - 123456 }))).toEqual(analyze(ms))
  })
})

describe('느린 기기', () => {
  const see = (t: number, cats: number): Measurement => ({ kind: 'vision', t, cats, posture: null, tailPos: null, tailTip: null, tailWidth: null, ears: null })
  const hear = (t: number): Measurement => ({ kind: 'audio', t, meow: 0, purr: 0, hiss: 0, yowl: 0, meowGlide: null })
  /** 0초까지 계속 고양이를 본 상태 */
  const watched = () => {
    const e = new BehaviorEngine()
    for (let t = -2000; t <= 0; t += 250) e.step(see(t, 1))
    return e
  }
  it('영상 측정이 1초 넘게 늦어도 마지막에 고양이가 있었으면 말풍선을 지우지 않는다', () => {
    const e = watched()
    for (let t = 250; t <= 2500; t += 250) expect(e.step(hear(t)).interpretation, `${t}ms`).not.toBeNull()
  })
  it('영상 측정이 아예 끊기면 지운다', () => {
    const e = watched()
    expect(e.step(hear(3000)).interpretation).not.toBeNull()
    expect(e.step(hear(3250)).interpretation).toBeNull()
  })
  it('고양이가 안 보인다는 측정이 오면 마지막으로 본 지 1초 뒤에 지운다', () => {
    const e = watched()
    expect(e.step(see(900, 0)).interpretation).not.toBeNull()
    expect(e.step(see(1100, 0)).interpretation).toBeNull()
  })
})

describe('고양이 확인', () => {
  const see = (t: number, cats: number): Measurement => ({ kind: 'vision', t, cats, posture: null, tailPos: null, tailTip: null, tailWidth: null, ears: null })
  const shown = (seen: (i: number) => boolean) => {
    const e = new BehaviorEngine()
    return Array.from({ length: 60 }, (_, i) => e.step(see(i * 100, seen(i) ? 1 : 0)).interpretation !== null)
  }
  it('한두 장면만 고양이로 잡힌 것에는 말풍선을 띄우지 않는다', () => {
    expect(shown((i) => i % 20 < 3).some(Boolean)).toBe(false)
  })
  it('계속 보이면 1.2초 안에 띄운다', () => {
    const s = shown((i) => i >= 20)
    expect(s.slice(0, 21).some(Boolean)).toBe(false)
    expect(s.slice(32).every(Boolean)).toBe(true)
  })
  it('띄운 뒤에는 잠깐 놓쳐도 유지한다', () => {
    expect(shown((i) => i < 20 || i > 27).slice(12).every(Boolean)).toBe(true)
  })
})
