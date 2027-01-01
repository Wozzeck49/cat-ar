import type { Config } from './config'

/** 일정 간격으로 나눈 분포. 값을 모두 쌓아두지 않고도 항상 같은 중앙값·백분위수를 낸다. */
export class Histogram {
  private bins = new Map<number, number>()
  total = 0
  constructor(private step: number) {}
  add(v: number, weight: number) {
    const k = Math.round(v / this.step)
    this.bins.set(k, (this.bins.get(k) ?? 0) + weight)
    this.total += weight
  }
  quantile(q: number): number {
    let acc = 0
    const keys = [...this.bins.keys()].sort((a, b) => a - b)
    for (const k of keys) {
      acc += this.bins.get(k)!
      if (acc >= q * this.total) return k * this.step
    }
    return 0
  }
}

/**
 * 상태 신호 필터. 프레임 수가 아니라 시간으로 비율을 재므로 기기 속도와 무관하다.
 * 각 측정값은 다음 측정값이 올 때까지의 시간을 대표한다.
 */
export class StateFilter<T extends string> {
  private samples: { t: number; label: T | null }[] = []
  private current: T | null = null
  unknown = true
  constructor(private c: Config) {}

  push(t: number, label: T | null) {
    this.samples.push({ t, label })
  }

  at(now: number): T | null {
    const { stateWindowMs: win, maxSampleGapMs: gap } = this.c
    const from = now - win
    while (this.samples.length > 1 && this.samples[1].t <= from) this.samples.shift()
    const weight = new Map<T, number>()
    let valid = 0
    this.samples.forEach((s, i) => {
      const end = Math.min(this.samples[i + 1]?.t ?? now, s.t + gap, now)
      const w = end - Math.max(s.t, from)
      if (w <= 0 || s.label === null) return
      valid += w
      weight.set(s.label, (weight.get(s.label) ?? 0) + w)
    })
    this.unknown = valid < win * this.c.minValidRatio
    if (this.unknown) return (this.current = null)
    const ratio = (l: T) => (weight.get(l) ?? 0) / valid
    if (this.current !== null && ratio(this.current) < this.c.offRatio) this.current = null
    for (const l of weight.keys()) if (ratio(l) >= this.c.onRatio) this.current = l
    return this.current
  }
}

/** 좌우로 오간 흔적에서 빈도와 폭을 잰다. */
export class TailMotionMeter {
  private s: { t: number; x: number }[] = []
  constructor(private c: Config['tailMotion']) {}

  /** 'none'은 움직임이 거의 없음, null은 판정 불가 */
  push(t: number, x: number | null): 'T_LASH' | 'T_SWAY' | 'none' | null {
    const c = this.c
    while (this.s.length && this.s[0].t < t - c.windowMs) this.s.shift()
    if (x === null) return null
    this.s.push({ t, x })
    const span = t - this.s[0].t
    if (span < c.windowMs / 2 || ((this.s.length - 1) * 1000) / span < c.minRateHz) return null

    // swayAmp보다 크게 되돌아온 지점만 방향 전환으로 센다
    const turns: { t: number; x: number }[] = []
    let hi = this.s[0], lo = this.s[0], dir = 0
    for (const p of this.s) {
      if (p.x > hi.x) hi = p
      if (p.x < lo.x) lo = p
      if (dir >= 0 && hi.x - p.x >= c.swayAmp) { turns.push(hi); dir = -1; lo = p }
      else if (dir <= 0 && p.x - lo.x >= c.swayAmp) { turns.push(lo); dir = 1; hi = p }
    }
    if (turns.length < 2) return 'none'
    const hz = ((turns.length - 1) * 500) / (turns.at(-1)!.t - turns[0].t)
    const swings = turns.slice(1).map((p, i) => Math.abs(p.x - turns[i].x)).sort((a, b) => a - b)
    const amp = swings[swings.length >> 1]
    if (hz >= c.lashHz) return turns.length >= 4 && amp >= c.lashAmp ? 'T_LASH' : 'none'
    return hz >= c.swayMinHz ? 'T_SWAY' : 'none'
  }
}

export type EyeEvent = 'BLINK' | 'HALF_BLINK' | 'SLOW_BLINK'

/** 눈 뜬 정도의 흐름에서 깜빡임을 찾는다. */
export class EyeMeter {
  private recent: { t: number; ok: boolean }[] = []
  private base = new Histogram(0.01)
  private lastValid = -Infinity
  private episode: { start: number; min: number } | null = null
  private closedSince: number | null = null
  private openSince: number | null = null
  private lastHalfEnd = -Infinity
  unknown = true
  closed = false
  constructor(private c: Config['eye']) {}

  push(t: number, o: number | null): EyeEvent | null {
    const c = this.c
    this.recent.push({ t, ok: o !== null })
    while (this.recent[0].t < t - 1000) this.recent.shift()
    const n = this.recent.length
    const span = t - this.recent[0].t
    const fast = span >= 400 && ((n - 1) * 1000) / span >= c.minRateHz * 0.95
    this.unknown = !fast || this.recent.filter((r) => r.ok).length < n / 2
    if (this.unknown) {
      this.reset()
      // 평소 뜬 정도는 측정이 느려도 배울 수 있다
    }
    if (o === null) {
      if (t - this.lastValid > c.maxGapMs) this.reset()
      return null
    }
    const gap = t - this.lastValid
    if (gap > c.maxGapMs) this.reset()
    this.base.add(o, Math.min(gap, c.maxGapMs))
    this.lastValid = t
    if (this.unknown) return null

    const open = this.base.quantile(0.85)
    const known = this.base.total >= c.minBaselineMs && open >= c.minOpen
    const shut = Math.max(c.absClosed, known ? c.closedRatio * open : 0)
    const isClosed = o < (this.closedSince === null ? shut : Math.max(shut, c.absReopen))
    if (isClosed) {
      this.openSince = null
      this.closedSince ??= t
      this.closed = t - this.closedSince >= c.closedMinMs
    } else {
      this.openSince ??= t
      if (t - this.openSince >= c.reopenMs) {
        this.closedSince = null
        this.closed = false
      }
    }
    if (!known) return null

    if (o < c.narrowRatio * open || isClosed) {
      this.episode ??= { start: t, min: o }
      this.episode.min = Math.min(this.episode.min, o)
      return null
    }
    const e = this.episode
    this.episode = null
    if (!e) return null
    const d = t - e.start
    if (d < c.blinkMaxMs) {
      if (e.min < shut) return 'BLINK'
      this.lastHalfEnd = t
      return 'HALF_BLINK'
    }
    return e.start - this.lastHalfEnd <= c.sequenceMs ? 'SLOW_BLINK' : null
  }

  private reset() {
    this.episode = null
    this.closedSince = null
    this.openSince = null
    this.closed = false
  }
}
