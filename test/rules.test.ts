import { describe, expect, it } from 'vitest'
import { ANXIETY, RULES, interpret } from '../src/core/rules'
import type { Channel, Signal } from '../src/core/types'

const sig = (active: Signal[], unknown: Channel[] = []) => ({ active: new Set(active), unknown: new Set(unknown) })
const id = (active: Signal[], unknown: Channel[] = []) => interpret(sig(active, unknown)).ruleId

/** [규칙, 맞는 경우, 하나가 빠져 맞지 않는 경우] */
const CASES: [string, Signal[], Signal[]][] = [
  ['R01', ['HISS'], ['PURR']],
  ['R02', ['E_FLAT', 'ARCH'], ['E_FLAT', 'STAND']],
  ['R03', ['ARCH', 'T_PUFF'], ['ARCH']],
  ['R04', ['CROUCH', 'T_TUCK'], ['CROUCH']],
  ['R05', ['T_LASH', 'E_SIDE'], ['T_LASH', 'E_FWD']],
  ['R06', ['YOWL'], ['MEOW']],
  ['R07', ['T_LASH'], ['T_SWAY']],
  ['R08', ['E_SIDE'], ['E_FWD']],
  ['R09', ['SLOW_BLINK', 'SIT', 'E_FWD'], ['HALF_BLINK', 'SIT', 'E_FWD']],
  ['R10', ['T_UP', 'MEOW'], ['T_MID', 'MEOW']],
  ['R11', ['T_UP'], ['T_MID']],
  ['R12', ['PURR', 'LIE', 'E_FWD'], ['PURR', 'STAND', 'E_FWD']],
  ['R13', ['PURR'], ['MEOW']],
  ['R14', ['MEOW', 'MEOW_RISE'], ['MEOW']],
  ['R15', ['MEOW', 'MEOW_FALL'], ['MEOW']],
  ['R16', ['MEOW'], ['STAND']],
  ['R17', ['LIE', 'EYES_CLOSED', 'E_FWD'], ['SIT', 'EYES_CLOSED', 'E_FWD']],
  ['R18', ['T_SWAY', 'E_FWD'], ['T_SWAY']],
  ['R19', ['LIE', 'E_FWD'], ['SIT', 'E_FWD']],
  ['R20', ['CROUCH'], ['SIT']],
  ['R99', [], ['CROUCH']],
]

describe('규칙표', () => {
  it('21개 규칙이 순서대로 모두 있다', () => {
    expect(RULES.map((r) => r.id)).toEqual(CASES.map((c) => c[0]))
  })

  it.each(CASES)('%s: 조건이 맞으면 선택되고, 빠지면 선택되지 않는다', (rule, yes, no) => {
    expect(id(yes)).toBe(rule)
    expect(id(no)).not.toBe(rule)
  })

  it('/ 조건은 각각 단독으로도 성립한다', () => {
    for (const s of ['ARCH', 'T_PUFF', 'T_LASH', 'CROUCH'] as Signal[]) expect(id(['E_FLAT', s])).toBe('R02')
    expect(id(['CROUCH', 'E_SIDE'])).toBe('R04')
    expect(id(['T_LASH', 'E_FLAT'])).toBe('R02') // R05보다 R02가 위
    expect(id(['E_FLAT'])).toBe('R08')
    for (const s of ['SIT', 'LIE', 'STAND'] as Signal[]) expect(id(['SLOW_BLINK', s, 'E_FWD'])).toBe('R09')
    expect(id(['PURR', 'SIT', 'E_FWD'])).toBe('R12')
  })

  it('두 규칙의 조건이 함께 맞으면 항상 위쪽 규칙이 이긴다', () => {
    const order = CASES.map((c) => c[0])
    for (const [a, sa] of CASES)
      for (const [b, sb] of CASES) {
        const got = id([...sa, ...sb])
        const top = Math.min(order.indexOf(a), order.indexOf(b))
        // 불안 신호가 섞이면 "불안 신호 없음" 규칙은 빠질 수 있지만, 위쪽 규칙보다 아래로 내려가지는 않는다
        const upper = CASES[top]
        const calmRule = ['R09', 'R12', 'R17', 'R19'].includes(upper[0])
        if (!calmRule) expect(order.indexOf(got), `${a}+${b}`).toBeLessThanOrEqual(top)
      }
  })

  it('불안 신호가 하나라도 있으면 편안하다는 해석(R09·R12·R17·R19)을 하지 않는다', () => {
    const calm = ['R09', 'R12', 'R17', 'R19']
    for (const s of ANXIETY) {
      for (const base of [['SLOW_BLINK', 'SIT', 'E_FWD'], ['PURR', 'LIE', 'E_FWD'], ['LIE', 'EYES_CLOSED', 'E_FWD'], ['LIE', 'E_FWD']] as Signal[][])
        expect(calm).not.toContain(id([...base, s]))
    }
  })

  it('귀가 안 보이면 불안 신호가 없다고 단정하지 않는다', () => {
    expect(id(['SLOW_BLINK', 'SIT'], ['ears'])).not.toBe('R09')
    expect(id(['PURR', 'LIE'], ['ears'])).toBe('R13')
  })

  it('접힌 귀처럼 귀 판정을 끈 고양이는 나머지 신호로 판단한다', () => {
    expect(interpret(sig(['PURR', 'LIE'], ['ears']), { earsDisabled: true }).ruleId).toBe('R12')
  })

  it('보통 깜빡임은 해석을 바꾸지 않는다', () => {
    expect(id(['SIT', 'BLINK'])).toBe('R99')
    expect(id(['SIT', 'HALF_BLINK'])).toBe('R99')
  })

  it('근거에는 실제로 규칙을 만족시킨 신호만 담긴다', () => {
    expect(interpret(sig(['T_UP', 'MEOW', 'STAND', 'E_FWD'])).evidence).toEqual(['T_UP', 'MEOW'])
    expect(interpret(sig(['E_FLAT', 'CROUCH', 'STAND'])).evidence).toEqual(['E_FLAT', 'CROUCH'])
  })

  it('같은 신호는 넣은 순서와 상관없이 같은 결과를 낸다', () => {
    expect(interpret(sig(['MEOW', 'T_UP']))).toEqual(interpret(sig(['T_UP', 'MEOW'])))
  })

  it('번역은 R99에서만 없고, 병이나 통증을 말하지 않는다', () => {
    for (const r of RULES) {
      expect(r.translation === null).toBe(r.id === 'R99')
      expect(r.meaning + r.translation + r.tip).not.toMatch(/병|통증|아프|아파|질환|진단|치료/)
    }
  })
})
