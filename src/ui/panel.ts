import { SIGNAL_LABEL } from '../core/labels'
import type { EngineOutput } from '../core/engine'
import type { Ear, Posture, Signal, TailPos } from '../core/types'
import type { View } from '../vision/pipeline'
import { icon } from './icons'

export interface PanelState {
  out: EngineOutput
  view: View | null
  mic: 'on' | 'denied' | 'none' | 'off'
  /** 초당 눈 측정 수가 깜빡임을 볼 만큼 충분한가 */
  eyeFast: boolean
  earsDisabled: boolean
  tailDisabled: boolean
}
interface Cell { name: string; icon: string; text: string; on: boolean }

const find = <T extends Signal>(a: ReadonlySet<Signal>, ids: readonly T[]): T | null => ids.find((i) => a.has(i)) ?? null
const POSTURES: Posture[] = ['ARCH', 'CROUCH', 'STAND', 'SIT', 'LIE']
const TAILS: TailPos[] = ['T_TUCK', 'T_UP', 'T_DOWN', 'T_MID']
const EARS: Ear[] = ['E_FLAT', 'E_SIDE', 'E_FWD']

/** 아래 상태 칸에 쓸 글과 그림. 모르는 것은 왜 모르는지 알려준다. */
export function cells(s: PanelState): Cell[] {
  const { active: a, unknown: u } = s.out.signals
  const v = s.view, seen = !!v?.cat
  const posture = find(a, POSTURES), tail = find(a, TAILS), ears = find(a, EARS)
  const extra = a.has('T_PUFF') ? 'T_PUFF' : find(a, ['T_LASH', 'T_SWAY'] as const)
  const ready = v?.bodyReady ?? true
  const wait = (known: boolean) => (!seen ? '고양이 없음' : known ? '보는 중' : '안 보여요')

  const tailText = s.tailDisabled ? '꺼 둠' : !ready ? '준비 중' : tail ? SIGNAL_LABEL[extra ?? tail].replace('꼬리 ', '') : extra ? SIGNAL_LABEL[extra].replace('꼬리 ', '') : wait(!u.has('tail'))
  const blink = find(a, ['SLOW_BLINK', 'EYES_CLOSED', 'BLINK', 'HALF_BLINK'] as const)
  const openness = seen ? v!.eye.openness : null
  const why = { closer: '더 가까이', turned: '정면으로', hidden: '더 가까이', slow: '기기가 느려요' }
  const eyeText = !seen ? '고양이 없음' : blink ? SIGNAL_LABEL[blink].replace('눈 ', '') : v!.eye.reason ? why[v!.eye.reason] : !s.eyeFast ? why.slow : u.has('eyes') ? '보는 중' : '뜨고 있음'
  const sound = find(a, ['HISS', 'YOWL', 'MEOW_RISE', 'MEOW_FALL', 'MEOW', 'PURR'] as const)
  const quiet = { denied: '마이크 꺼짐', none: '소리 없음', off: '마이크 꺼짐', on: (v?.cats.length ?? 0) > 1 ? '여러 마리' : '듣는 중' }[s.mic]
  return [
    { name: '자세', icon: icon.posture(posture), text: !ready ? '준비 중' : posture ? SIGNAL_LABEL[posture] : wait(!u.has('posture')), on: !!posture },
    { name: '꼬리', icon: icon.tail(tail), text: tailText, on: !!(tail || extra) },
    { name: '귀', icon: icon.ears(ears), text: s.earsDisabled ? '꺼 둠' : ears ? SIGNAL_LABEL[ears].replace('귀 ', '') : wait(!u.has('ears')), on: !!ears },
    { name: '눈', icon: icon.eyes(openness === null ? null : openness / 0.4), text: eyeText, on: openness !== null },
    { name: '소리', icon: icon.sound(sound ? 'on' : s.mic === 'on' ? 'idle' : 'off'), text: sound ? SIGNAL_LABEL[sound] : quiet, on: !!sound },
  ]
}

const last: string[] = []
export function renderPanel(el: HTMLElement, s: PanelState) {
  cells(s).forEach((c, i) => {
    const html = `${c.icon}<span>${c.name}</span><b>${c.text}</b>`
    const li = (el.children[i] as HTMLElement) ?? el.appendChild(document.createElement('li'))
    if (last[i] !== html || !li.firstChild) { li.innerHTML = html; last[i] = html }
    li.classList.toggle('off', !c.on)
  })
}
