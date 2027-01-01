import type { ConfirmedSignals, Grade, Interpretation, Signal } from './types'

/** 하나라도 확정되면 "편안하다"는 해석을 하지 않는다. */
export const ANXIETY: readonly Signal[] = [
  'CROUCH', 'ARCH', 'T_TUCK', 'T_PUFF', 'T_LASH', 'E_SIDE', 'E_FLAT', 'HISS', 'YOWL',
]

export interface RuleOptions {
  /** 귀가 접힌 고양이처럼 귀 판정을 끈 경우 */
  earsDisabled?: boolean
}

interface Rule {
  id: string
  /** 바깥 배열은 모두 필요(+), 안쪽 배열은 하나 이상 필요(/) */
  when: readonly (readonly Signal[])[]
  /** 불안 신호가 없어야 한다 */
  calm?: boolean
  meaning: string
  translation: string | null
  tip: string
  grade: Grade
  refs: number[]
}

/** 7장의 해석 규칙표. 위에서부터 처음 맞는 규칙 하나만 쓴다. 순서가 곧 우선순위다. */
export const RULES: readonly Rule[] = [
  { id: 'R01', when: [['HISS']], meaning: '위협을 느껴 경고하는 것 같아요', translation: '가까이 오지 마!', tip: '멈추고 물러나 피할 길을 열어주세요', grade: 'A', refs: [6, 7] },
  { id: 'R02', when: [['E_FLAT'], ['ARCH', 'T_PUFF', 'T_LASH', 'CROUCH']], meaning: '방어적으로 긴장한 것 같아요', translation: '무서워, 건드리지 마.', tip: '만지지 말고 거리를 두세요', grade: 'B', refs: [3, 8, 9] },
  { id: 'R03', when: [['ARCH'], ['T_PUFF']], meaning: '크게 놀라거나 흥분한 것 같아요', translation: '깜짝이야!', tip: '조용히 진정할 시간을 주세요', grade: 'B', refs: [8, 9] },
  { id: 'R04', when: [['CROUCH'], ['T_TUCK', 'E_SIDE']], meaning: '불안해서 몸을 작게 만든 것 같아요', translation: '좀 불안해. 숨고 싶어.', tip: '숨을 곳을 주고 먼저 다가가지 마세요', grade: 'B', refs: [8, 9] },
  { id: 'R05', when: [['T_LASH'], ['E_SIDE', 'E_FLAT']], meaning: '짜증이나 답답함을 느끼는 것 같아요', translation: '그만해 줘.', tip: '쓰다듬기나 놀이를 잠시 멈추세요', grade: 'B', refs: [9, 10] },
  { id: 'R06', when: [['YOWL']], meaning: '강하게 무언가를 알리는 것 같아요', translation: '여기 좀 봐 줘!', tip: '주변에 다른 고양이나 낯선 것이 있는지 보세요', grade: 'B', refs: [5] },
  { id: 'R07', when: [['T_LASH']], meaning: '흥분했거나 불편할 수 있어요', translation: '지금 좀 예민해.', tip: '만지고 있었다면 손을 떼고 지켜보세요', grade: 'B', refs: [9] },
  { id: 'R08', when: [['E_SIDE', 'E_FLAT']], meaning: '무언가가 신경 쓰이는 것 같아요', translation: '뭔가 거슬려.', tip: '소리나 낯선 물건이 있는지 살펴보세요', grade: 'B', refs: [8, 10] },
  { id: 'R09', when: [['SLOW_BLINK'], ['SIT', 'LIE', 'STAND']], calm: true, meaning: '편안하게 소통하는 것 같아요', translation: '너랑 있으니 편해.', tip: '눈을 천천히 가늘게 떴다 감아 답해 보세요', grade: 'A', refs: [1] },
  { id: 'R10', when: [['T_UP'], ['MEOW']], meaning: '반가워하며 말을 거는 것 같아요', translation: '왔어? 나 좀 봐 줘!', tip: '손을 내밀고 먼저 비비는지 기다려 보세요', grade: 'A', refs: [3, 4, 10] },
  { id: 'R11', when: [['T_UP']], meaning: '친근하게 다가오려는 것 같아요', translation: '반가워!', tip: '손을 내밀고 먼저 비비는지 기다려 보세요', grade: 'A', refs: [3, 4, 10] },
  { id: 'R12', when: [['PURR'], ['LIE', 'SIT']], calm: true, meaning: '편안하거나 관심을 원하는 것 같아요', translation: '이대로 좋아.', tip: '원하면 뺨과 귀 주변을 부드럽게 만져 주세요', grade: 'B', refs: [5, 10] },
  { id: 'R13', when: [['PURR']], meaning: '골골거리고 있어요. 이유는 더 봐야 해요', translation: '나 골골거리는 중이야.', tip: '자세와 귀를 함께 살펴보세요', grade: 'B', refs: [5, 11] },
  { id: 'R14', when: [['MEOW_RISE']], meaning: '무언가를 요구하는 것 같아요', translation: '저기, 부탁이 있어!', tip: '밥, 물, 문, 놀이 중 무엇인지 확인해 보세요', grade: 'B', refs: [12] },
  { id: 'R15', when: [['MEOW_FALL']], meaning: '불편함을 알리는 소리일 수 있어요', translation: '이건 별로야.', tip: '낯선 환경이나 갇힌 상황인지 보세요', grade: 'B', refs: [12] },
  { id: 'R16', when: [['MEOW']], meaning: '사람을 부르는 것 같아요', translation: '나 불렀어! 들었어?', tip: '무엇을 바라보는지 함께 보세요', grade: 'B', refs: [5, 13] },
  { id: 'R17', when: [['LIE'], ['EYES_CLOSED']], calm: true, meaning: '쉬고 있는 것 같아요', translation: '지금은 쉬는 중.', tip: '깨우지 말고 쉬게 해 주세요', grade: 'C', refs: [] },
  { id: 'R18', when: [['T_SWAY'], ['E_FWD']], meaning: '무언가에 집중한 것 같아요', translation: '저거 뭐지?', tip: '장난감으로 놀이를 제안해 보세요', grade: 'B', refs: [9] },
  { id: 'R19', when: [['LIE'], ['E_FWD']], calm: true, meaning: '편히 쉬며 주변을 보는 것 같아요', translation: '느긋하게 구경 중.', tip: '곁에 조용히 있어 주세요', grade: 'C', refs: [] },
  { id: 'R20', when: [['CROUCH']], meaning: '웅크리고 있어요. 이유는 더 봐야 해요', translation: '잠깐 지켜보는 중.', tip: '거리를 두고 귀와 꼬리를 살펴보세요', grade: 'C', refs: [] },
  { id: 'R99', when: [], meaning: '아직 판단하기 어려워요', translation: null, tip: '몸 전체와 꼬리가 보이게 비춰 주세요', grade: '-', refs: [] },
]

/** 잡힌 불안 신호가 없고, 가장 믿을 만한 단서인 귀가 실제로 보여야 "불안 신호 없음"으로 친다. */
function isCalm(s: ConfirmedSignals, o: RuleOptions): boolean {
  if (ANXIETY.some((a) => s.active.has(a))) return false
  return o.earsDisabled === true || s.active.has('E_FWD')
}

/** ③④ 확정 신호 → 해석. 난수·시각·기록을 쓰지 않는 순수 함수다. */
export function interpret(s: ConfirmedSignals, o: RuleOptions = {}): Interpretation {
  for (const r of RULES) {
    if (r.calm && !isCalm(s, o)) continue
    const evidence = r.when.flatMap((any) => any.find((x) => s.active.has(x)) ?? [])
    if (evidence.length !== r.when.length) continue
    const { id: ruleId, meaning, translation, tip, grade, refs } = r
    return { ruleId, meaning, translation, tip, evidence, grade, refs }
  }
  throw new Error('R99는 항상 맞아야 한다')
}
