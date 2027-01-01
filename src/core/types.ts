/** 확정 신호. 규칙표(7장)는 이 값만 본다. */
export type Posture = 'STAND' | 'SIT' | 'LIE' | 'CROUCH' | 'ARCH'
export type TailPos = 'T_UP' | 'T_MID' | 'T_DOWN' | 'T_TUCK'
export type TailMotion = 'T_LASH' | 'T_SWAY'
export type Ear = 'E_FWD' | 'E_SIDE' | 'E_FLAT'
export type EyeSignal = 'BLINK' | 'HALF_BLINK' | 'SLOW_BLINK' | 'EYES_CLOSED'
export type Sound = 'MEOW' | 'PURR' | 'HISS' | 'YOWL' | 'MEOW_RISE' | 'MEOW_FALL'
export type Signal = Posture | TailPos | 'T_PUFF' | TailMotion | Ear | EyeSignal | Sound

/** 신호를 읽는 통로. 안 보이면 통로 전체가 UNKNOWN이 된다. */
export type Channel = 'posture' | 'tail' | 'tailPuff' | 'tailMotion' | 'ears' | 'eyes' | 'sound'

export interface Labeled<T extends string> {
  label: T
  /** 0~1. config.minConfidence 미만이면 버린다. */
  conf: number
}

/** ① 영상 측정값 한 장. 안 보이는 항목은 null이다. */
export interface VisionMeasurement {
  kind: 'vision'
  t: number
  /** 화면에 보이는 고양이 수. 0이면 아래 값은 모두 무시한다. */
  cats: number
  /** 분석 중인 고양이 번호. 바뀌면 이전 고양이의 기록을 버린다. */
  track?: number
  posture: Labeled<Posture> | null
  tailPos: Labeled<TailPos> | null
  /** 몸통 기준 꼬리 끝의 좌우 위치(몸길이 단위). 카메라가 흔들리면 null. */
  tailTip: number | null
  /** 꼬리 굵기(몸길이 단위) */
  tailWidth: number | null
  ears: Labeled<Ear> | null
}

/** ① 눈 측정값. 얼굴이 가까울 때만 높은 빈도로 들어온다. */
export interface EyeMeasurement {
  kind: 'eye'
  t: number
  /** 눈 세로/가로 비율. 판정할 수 없으면 null. */
  openness: number | null
}

/** ① 소리 측정값 */
export interface AudioMeasurement {
  kind: 'audio'
  t: number
  meow: number
  purr: number
  hiss: number
  yowl: number
  /** 야옹의 음높이 변화율(끝/처음 - 1). 잴 수 없으면 null. */
  meowGlide: number | null
}

export type Measurement = VisionMeasurement | EyeMeasurement | AudioMeasurement

export interface ConfirmedSignals {
  active: ReadonlySet<Signal>
  unknown: ReadonlySet<Channel>
}

export type Grade = 'A' | 'B' | 'C' | '-'

export interface Interpretation {
  ruleId: string
  meaning: string
  /** 고양이 말 번역. 판단을 못 하면 null. */
  translation: string | null
  tip: string
  evidence: Signal[]
  grade: Grade
  refs: number[]
}
