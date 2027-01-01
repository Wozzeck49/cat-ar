import type { Channel, Signal } from './types'

export const SIGNAL_LABEL: Record<Signal, string> = {
  STAND: '서 있음', SIT: '앉음', LIE: '엎드림·누움', CROUCH: '웅크림', ARCH: '등 세움',
  T_UP: '꼬리 세움', T_MID: '꼬리 중간', T_DOWN: '꼬리 내림', T_TUCK: '꼬리 말아 넣음', T_PUFF: '꼬리 부풂',
  T_LASH: '꼬리 빠르게 침', T_SWAY: '꼬리 느리게 흔듦',
  E_FWD: '귀 앞으로', E_SIDE: '귀 옆으로', E_FLAT: '귀 납작',
  BLINK: '눈 깜빡임', HALF_BLINK: '반 깜빡임', SLOW_BLINK: '느린 깜빡임', EYES_CLOSED: '눈 감고 있음',
  MEOW: '야옹', PURR: '골골송', HISS: '하악질', YOWL: '긴 울음', MEOW_RISE: '끝이 올라가는 야옹', MEOW_FALL: '끝이 내려가는 야옹',
}

export const CHANNEL_LABEL: Record<Channel, string> = {
  posture: '자세', tail: '꼬리 위치', tailPuff: '꼬리 부풂', tailMotion: '꼬리 움직임', ears: '귀', eyes: '눈 깜빡임', sound: '소리',
}

export const GRADE_LABEL = {
  A: '동료 심사 연구가 직접 뒷받침해요',
  B: '지침이나 전문가 설명, 연구의 경향에 따른 해석이에요',
  C: '일반적인 관찰에 따른 해석이에요',
  '-': '근거가 더 필요해요',
} as const

/** docs/cat-ar-prompt.md 12장의 번호 */
export const REFS: Record<number, { title: string; url: string }> = {
  1: { title: 'Humphrey 외 2020, 느린 깜빡임과 고양이-사람 소통', url: 'https://doi.org/10.1038/s41598-020-73426-0' },
  2: { title: 'Bennett 외 2017, 표정과 두려움·좌절·편안함', url: 'https://pubmed.ncbi.nlm.nih.gov/28341145/' },
  3: { title: 'Deputte 외 2021, 귀와 꼬리 신호', url: 'https://www.mdpi.com/2076-2615/11/9/2752' },
  4: { title: 'Cameron-Beaumont 1997, 꼬리 세움 실험', url: 'https://eprints.soton.ac.uk/463206' },
  5: { title: '고양이 발성 종류 정리 논문', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7000907' },
  6: { title: '고양이 발성 종류 정리 논문: 하악질의 정의', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7000907' },
  7: { title: 'Bennett 외 2017, 하악질과 좌절', url: 'https://pubmed.ncbi.nlm.nih.gov/28341145/' },
  8: { title: 'AAFP/ISFM 고양이 친화 진료 지침', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11107994' },
  9: { title: 'Live Science, 꼬리 의사소통 전문가 설명', url: 'https://www.livescience.com/animals/domestic-cats/do-cats-communicate-with-their-tails' },
  10: { title: 'Haywood 외 2021, CAT 교감 지침', url: 'https://doi.org/10.3389/fvets.2021.714143' },
  11: { title: 'McComb 외 2009, 요구하는 골골송', url: 'https://www.sciencedaily.com/releases/2009/07/090713121348.htm' },
  12: { title: 'Schötz·van de Weijer 2014, 야옹의 억양', url: 'https://portal.research.lu.se/en/publications/a-study-of-human-perception-of-intonation-in-domestic-cat-meows/' },
  13: { title: 'Prato-Previde 외 2020, 사람의 야옹 구분 능력', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7765146' },
}
