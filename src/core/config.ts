/**
 * 신호 판정 기준. 연구에서 가져온 값이 아니라 개발용 값이며,
 * `실측`이라고 적은 것만 공개 영상·사진으로 맞췄다(docs/recognition-report.md).
 */
export const CONFIG = {
  /** 이보다 낮은 확신도의 측정값은 버린다 */
  minConfidence: 0.5,
  /** 상태 신호 창과 켜짐·꺼짐 비율 */
  stateWindowMs: 1500,
  onRatio: 0.7,
  offRatio: 0.4,
  /** 창의 이 비율 이상이 유효해야 한다. 아니면 UNKNOWN */
  minValidRatio: 0.5,
  /** 측정이 끊겼을 때 한 값이 대표할 수 있는 최대 시간 */
  maxSampleGapMs: 500,
  /** 사건 신호를 근거로 유지하는 시간 */
  eventHoldMs: 4000,
  /** 두 마리가 보인 뒤 소리를 다시 믿기까지 */
  multiCatMs: 2000,
  /** 소리 측정이 이만큼 끊기면 UNKNOWN */
  soundStaleMs: 1500,
  /** 말풍선 최소 유지 시간과 예외 */
  bubbleHoldMs: 2000,
  urgentRules: ['R01', 'R02'] as readonly string[],
  /** 고양이가 사라진 뒤 말풍선을 숨기기까지 */
  lostMs: 1000,
  /** 마지막 측정에 고양이가 있었다면, 느린 기기를 위해 다음 측정을 이만큼 기다린다 */
  visionStaleMs: 3000,

  tailMotion: {
    windowMs: 2000,
    /** 이 빈도로 측정되지 않으면 빠른 움직임을 놓치므로 판정하지 않는다 */
    minRateHz: 6,
    lashHz: 1.5,
    swayMinHz: 0.25,
    /** 좌우 폭(몸길이 단위) */
    lashAmp: 0.15,
    swayAmp: 0.08,
  },
  tailPuff: { ratio: 1.6, minBaselineMs: 5000 },

  eye: {
    /** 초당 측정 수가 이보다 적으면 깜빡임을 판정하지 않는다 */
    minRateHz: 15,
    /** 평소 뜬 정도 대비 비율. 실측: 감은 눈 0.05~0.20, 뜬 눈 0.26~0.45 */
    closedRatio: 0.5,
    narrowRatio: 0.75,
    /** 평소값을 모를 때도 감은 것으로 보는 세로/가로 비율(실측) */
    absClosed: 0.17,
    /** 한번 감은 것으로 본 눈은 이 값을 넘어야 다시 뜬 것으로 본다 */
    absReopen: 0.2,
    /** 이만큼 계속 떠 있어야 눈을 뜬 것으로 본다. 측정값이 한 번 튄 것을 거른다 */
    reopenMs: 120,
    /** 평소 뜬 정도가 이보다 작으면 계속 실눈이라 깜빡임을 구분하지 않는다(실측) */
    minOpen: 0.24,
    /** 이보다 오래 눈이 안 보이면 진행 중인 깜빡임을 취소한다 */
    maxGapMs: 150,
    blinkMaxMs: 500,
    slowMinMs: 500,
    closedMinMs: 3000,
    /** 느린 깜빡임으로 이어 볼 반 깜빡임의 최대 간격 */
    sequenceMs: 3000,
    /** 평소 뜬 정도를 정하는 최소 관찰 시간 */
    minBaselineMs: 1000,
  },

  sound: {
    meow: 0.3, purr: 0.3, hiss: 0.3, yowl: 0.3, glide: 0.15,
    /** 이보다 짧게 끊기면 같은 야옹으로 본다(실측) */
    meowGapMs: 600,
    /** 음높이를 재려고 기다리는 가장 긴 시간(실측: 대개 0.25~0.75초면 잴 수 있다) */
    meowSettleMs: 1000,
  },
}
export type Config = typeof CONFIG
