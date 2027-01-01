import { CONFIG, type Config } from './config'
import { EyeMeter, Histogram, StateFilter, TailMotionMeter } from './filters'
import { interpret } from './rules'
import type {
  AudioMeasurement, Channel, ConfirmedSignals, Ear, Interpretation, Labeled, Measurement, Posture, Signal, TailPos, VisionMeasurement,
} from './types'

export interface EngineOptions {
  /** 귀가 접힌 고양이 */
  earsDisabled?: boolean
  /** 꼬리가 짧거나 없는 고양이 */
  tailDisabled?: boolean
  config?: Config
}

export interface EngineOutput {
  signals: ConfirmedSignals
  /** 고양이가 안 보이면 null */
  interpretation: Interpretation | null
}

/** 고양이 한 마리에 딸린 기록. 고양이가 바뀌거나 사라지면 통째로 버린다. */
class CatMemory {
  posture: StateFilter<Posture>
  tailPos: StateFilter<TailPos>
  tailMove: StateFilter<'T_LASH' | 'T_SWAY' | 'none'>
  tailPuff: StateFilter<'T_PUFF' | 'none'>
  ears: StateFilter<Ear>
  purr: StateFilter<'PURR' | 'none'>
  motion: TailMotionMeter
  eye: EyeMeter
  width = new Histogram(0.002)
  lastWidthT: number | null = null
  events = new Map<Signal, number>()
  /** 지금 들리는 야옹 한 번. kind는 처음 잰 음높이 변화로, 그 야옹이 끝날 때까지 바꾸지 않는다 */
  meow: { start: number; last: number; kind: 'MEOW_RISE' | 'MEOW_FALL' | 'flat' | null; settled: boolean } | null = null
  constructor(c: Config) {
    this.posture = new StateFilter(c)
    this.tailPos = new StateFilter(c)
    this.tailMove = new StateFilter(c)
    this.tailPuff = new StateFilter(c)
    this.ears = new StateFilter(c)
    this.purr = new StateFilter(c)
    this.motion = new TailMotionMeter(c.tailMotion)
    this.eye = new EyeMeter(c.eye)
  }
}

const EMPTY: EngineOutput = { signals: { active: new Set(), unknown: new Set() }, interpretation: null }

/** ② 신호 확정 → ③ 규칙표 → ④ 문구. 입력된 측정값과 그 시각만으로 결과가 정해진다. */
export class BehaviorEngine {
  private c: Config
  private mem: CatMemory
  private now = -Infinity
  private lastSeen = -Infinity
  private inView = false
  /** 잠깐 스친 다른 물체를 고양이로 착각하지 않도록 상태 신호와 같은 기준으로 확인한다 */
  private presence: StateFilter<'CAT' | 'none'>
  private confirmed = false
  private lastMulti = -Infinity
  private lastAudio = -Infinity
  private track: number | undefined
  private shown: { it: Interpretation; since: number } | null = null
  output: EngineOutput = EMPTY

  constructor(private o: EngineOptions = {}) {
    this.c = o.config ?? CONFIG
    this.mem = new CatMemory(this.c)
    this.presence = new StateFilter(this.c)
  }

  step(m: Measurement): EngineOutput {
    this.now = Math.max(this.now, m.t)
    if (m.kind === 'vision') this.vision(m)
    else if (m.kind === 'eye') this.eye(m.t, m.openness)
    else this.audio(m)

    if (this.now - this.lastSeen > (this.inView ? this.c.visionStaleMs : this.c.lostMs)) {
      if (this.shown) this.mem = new CatMemory(this.c)
      this.shown = null
      this.confirmed = false
      return (this.output = { signals: this.confirm(), interpretation: null })
    }
    const signals = this.confirm()
    this.confirmed ||= this.presence.at(this.now) === 'CAT'
    if (!this.confirmed) return (this.output = { signals, interpretation: null })
    const next = interpret(signals, { earsDisabled: this.o.earsDisabled })
    const cur = this.shown
    const mayReplace = !cur || cur.it.ruleId === 'R99' || this.now - cur.since >= this.c.bubbleHoldMs || this.c.urgentRules.includes(next.ruleId)
    if (cur?.it.ruleId === next.ruleId) cur.it = next
    else if (mayReplace) this.shown = { it: next, since: this.now }
    return (this.output = { signals, interpretation: this.shown!.it })
  }

  private sure<T extends string>(x: Labeled<T> | null): T | null {
    return x && x.conf >= this.c.minConfidence ? x.label : null
  }

  private vision(m: VisionMeasurement) {
    this.inView = m.cats > 0
    this.presence.push(m.t, this.inView ? 'CAT' : 'none')
    if (m.cats > 0) {
      if (m.track !== this.track) {
        this.mem = new CatMemory(this.c)
        this.track = m.track
        this.shown = null
      }
      this.lastSeen = m.t
    }
    if (m.cats > 1) this.lastMulti = m.t
    const seen = m.cats > 0
    const tail = seen && !this.o.tailDisabled
    const { mem } = this
    mem.posture.push(m.t, seen ? this.sure(m.posture) : null)
    mem.ears.push(m.t, seen && !this.o.earsDisabled ? this.sure(m.ears) : null)
    mem.tailPos.push(m.t, tail ? this.sure(m.tailPos) : null)
    mem.tailMove.push(m.t, mem.motion.push(m.t, tail ? m.tailTip : null))
    mem.tailPuff.push(m.t, tail ? this.puff(m.t, m.tailWidth) : null)
  }

  /** 같은 세션의 평소 굵기와 비교한다. 부푼 값은 평소값에 섞지 않는다. */
  private puff(t: number, w: number | null): 'T_PUFF' | 'none' | null {
    const { mem } = this
    const gap = mem.lastWidthT === null ? 0 : Math.min(t - mem.lastWidthT, this.c.maxSampleGapMs)
    mem.lastWidthT = t
    if (w === null) return null
    const ready = mem.width.total >= this.c.tailPuff.minBaselineMs
    if (ready && w >= this.c.tailPuff.ratio * mem.width.quantile(0.5)) return 'T_PUFF'
    mem.width.add(w, gap)
    return ready ? 'none' : null
  }

  private eye(t: number, openness: number | null) {
    const e = this.mem.eye.push(t, openness)
    if (e) this.mem.events.set(e, t)
  }

  private audio(m: AudioMeasurement) {
    this.lastAudio = m.t
    const s = this.c.sound
    const { events, purr } = this.mem
    purr.push(m.t, m.purr >= s.purr ? 'PURR' : 'none')
    if (m.hiss >= s.hiss) events.set('HISS', m.t)
    if (m.yowl >= s.yowl) events.set('YOWL', m.t)
    const { mem } = this
    if (m.meow >= s.meow) {
      if (!mem.meow || m.t - mem.meow.last > s.meowGapMs) mem.meow = { start: m.t, last: m.t, kind: null, settled: false }
      mem.meow.last = m.t
      if (m.meowGlide !== null && !mem.meow.settled) {
        mem.meow.kind = Math.abs(m.meowGlide) < s.glide ? 'flat' : m.meowGlide > 0 ? 'MEOW_RISE' : 'MEOW_FALL'
        mem.meow.settled = true
      }
    } else if (mem.meow) mem.meow.settled = true
  }

  /** 야옹은 음높이를 쟀거나, 소리가 끝났거나, 정한 시간이 지나야 확정한다. 한 번의 야옹에 말이 바뀌지 않는다 */
  private settleMeow() {
    const { meow, events } = this.mem
    if (!meow) return
    meow.settled ||= this.now - meow.start >= this.c.sound.meowSettleMs
    if (!meow.settled || events.get('MEOW') === meow.last) return
    events.set('MEOW', meow.last)
    if (!meow.kind) return
    events.delete('MEOW_RISE')
    events.delete('MEOW_FALL')
    if (meow.kind !== 'flat') events.set(meow.kind, meow.last)
  }

  private confirm(): ConfirmedSignals {
    this.settleMeow()
    const { mem, now } = this
    const active = new Set<Signal>()
    const unknown = new Set<Channel>()
    const state = <T extends string>(ch: Channel, f: StateFilter<T>) => {
      const v = f.at(now)
      if (f.unknown) unknown.add(ch)
      if (v !== null && v !== 'none') active.add(v as unknown as Signal)
    }
    state('posture', mem.posture)
    state('tail', mem.tailPos)
    state('tailPuff', mem.tailPuff)
    state('tailMotion', mem.tailMove)
    state('ears', mem.ears)
    if (mem.eye.unknown) unknown.add('eyes')
    if (mem.eye.closed) active.add('EYES_CLOSED')

    const soundOk = now - this.lastMulti > this.c.multiCatMs
    if (!soundOk || now - this.lastAudio > this.c.soundStaleMs) unknown.add('sound')
    if (soundOk && mem.purr.at(now) === 'PURR') active.add('PURR')
    for (const [s, t] of mem.events) {
      if (now - t > this.c.eventHoldMs) mem.events.delete(s)
      else if (soundOk || s.includes('BLINK')) active.add(s)
    }
    return { active, unknown }
  }
}

export interface TimelineEntry extends Interpretation {
  t: number
}

/** 측정 기록 전체를 분석해 해석이 바뀐 시점만 돌려준다. 영상 파일 모드와 시험이 함께 쓴다. */
export function analyze(ms: readonly Measurement[], o: EngineOptions = {}): TimelineEntry[] {
  const e = new BehaviorEngine(o)
  const out: TimelineEntry[] = []
  let last: string | null = null
  for (const m of [...ms].sort((a, b) => a.t - b.t)) {
    const it = e.step(m).interpretation
    const id = it?.ruleId ?? null
    if (it && id !== last) out.push({ t: m.t, ...it })
    last = id
  }
  return out
}
