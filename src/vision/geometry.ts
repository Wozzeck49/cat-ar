/** 모델 출력 → 측정값. 화면·모델과 분리된 순수 계산만 둔다. */
import type { Ear, Labeled } from '../core/types'

export interface Box { x1: number; y1: number; x2: number; y2: number }
export type Pt = readonly [number, number]

export const width = (b: Box) => b.x2 - b.x1
export const height = (b: Box) => b.y2 - b.y1
export const area = (b: Box) => Math.max(0, width(b)) * Math.max(0, height(b))
export function iou(a: Box, b: Box): number {
  const w = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1))
  const h = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1))
  return (w * h) / (area(a) + area(b) - w * h + 1e-9)
}
export function expand(b: Box, m: number, w: number, h: number): Box {
  const dx = width(b) * m, dy = height(b) * m
  return {
    x1: Math.floor(Math.max(0, b.x1 - dx)), y1: Math.floor(Math.max(0, b.y1 - dy)),
    x2: Math.floor(Math.min(w, b.x2 + dx)), y2: Math.floor(Math.min(h, b.y2 + dy)),
  }
}
export function bounds(ps: readonly Pt[]): Box {
  const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1])
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) }
}

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]]
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1]
const len = (a: Pt) => Math.hypot(a[0], a[1])
const mean = (ps: readonly Pt[]): Pt => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length]
const median = (xs: readonly number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }

/** CatFLW 48점 번호 */
const R_EYE = { outer: 4, inner: 37, top: 38, bottom: 36 }
const L_EYE = { outer: 8, inner: 40, top: 39, bottom: 41 }
const R_EYE_ALL = [4, 5, 6, 7, 36, 37, 38], L_EYE_ALL = [8, 9, 10, 11, 39, 40, 41]
const R_EAR = [22, 23, 24, 25, 26], L_EAR = [27, 28, 29, 30, 31]
const MUZZLE = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 32, 33, 34, 35, 42, 43, 44, 45, 46, 47]

export interface FaceLandmarks {
  pts: Pt[]
  /** 점마다의 확신도(열지도 최댓값). 얼굴이 안 보이면 뚝 떨어진다. */
  peak: ArrayLike<number>
}

export const FACE = {
  /** 실측: 사진 48장에서 이 값과 두 번 측정 일치도로 보임/안 보임이 나뉘었다 */
  minEyePeak: 0.18,
  maxDisagreement: 0.03,
  /** 이보다 고개를 돌리면 눈·귀 모양이 왜곡된다 */
  maxYaw: 0.35,
  /** 깜빡임을 판정할 최소 얼굴 폭(px) */
  minWidthForEyes: 160,
  /**
   * 귀가 옆으로 돌아간 정도를 점수로 바꾸는 계수. 사진 419장에서 맞췄다.
   * 순서: 귀 끝 각도(°), 귀 폭/길이, 두 귀 안쪽 밑동의 벌어짐(눈 사이 거리 단위)
   */
  earWeights: [1.9463, -0.9289, 2.2703],
  earBias: -4.1769,
  earCenter: [25.8788, 0.8337, 0.3981],
  earScale: [9.8394, 0.1574, 0.098],
  /** 점수가 이보다 낮으면 앞, 높으면 옆. 사이는 판단하지 않는다 */
  earFwdMax: -0.5,
  earSideMin: 2.5,
  earSideMinAngle: 30,
  earFlatMin: 80,
  earFlatHeight: 0.7,
}

/** 더 안 보이는 쪽 눈의 확신도 */
export function eyePeak(f: FaceLandmarks): number {
  const m = (ids: number[]) => median(ids.map((i) => f.peak[i]))
  return Math.min(m(R_EYE_ALL), m(L_EYE_ALL))
}

/** 같은 얼굴을 다시 잘라 잰 결과와의 평균 차이(얼굴 폭 단위) */
export function disagreement(a: readonly Pt[], b: readonly Pt[]): number {
  const w = Math.max(1, width(bounds(a)))
  return a.reduce((s, p, i) => s + Math.abs(p[0] - b[i][0]) + Math.abs(p[1] - b[i][1]), 0) / (2 * a.length * w)
}

/** 얼굴 좌표계: 두 눈을 잇는 축과 정수리 방향 */
function headAxes(p: readonly Pt[]) {
  const ids = (e: typeof R_EYE) => mean([p[e.outer], p[e.bottom], p[e.inner], p[e.top]])
  const re = ids(R_EYE), le = ids(L_EYE)
  const d = sub(le, re)
  const iod = Math.max(1e-6, len(d))
  const side: Pt = [d[0] / iod, d[1] / iod]
  const mid = mean([re, le])
  const muzzle = mean(MUZZLE.map((i) => p[i]))
  let up: Pt = [side[1], -side[0]]
  if (dot(sub(mid, muzzle), up) < 0) up = [-up[0], -up[1]]
  return { side, up, mid, iod, yaw: Math.abs(dot(sub(muzzle, mid), side)) / iod }
}

/** 0이면 정면, 커질수록 옆얼굴 */
export const faceYaw = (p: readonly Pt[]) => headAxes(p).yaw

/** 두 눈의 세로/가로 비율 평균 */
export function eyeOpenness(p: readonly Pt[]): number {
  const one = (e: typeof R_EYE) => {
    const ax = sub(p[e.inner], p[e.outer])
    const w = Math.max(1e-6, len(ax))
    const n: Pt = [-ax[1] / w, ax[0] / w]
    return Math.abs(dot(sub(p[e.bottom], p[e.top]), n)) / w
  }
  return (one(R_EYE) + one(L_EYE)) / 2
}

/** 귀 끝이 머리 위쪽에서 바깥으로 벌어진 각도(°), 높이(눈 사이 거리 단위), 옆으로 돌아간 점수 */
export function earGeometry(p: readonly Pt[]): { angles: [number, number]; height: number; score: number } {
  const { side, up, mid, iod } = headAxes(p)
  const one = (ids: number[], sign: number) => {
    const at = (q: Pt): Pt => { const d = sub(q, mid); return [(dot(d, side) * sign) / iod, dot(d, up) / iod] }
    const a = at(p[ids[0]]), b = at(p[ids[4]]), tip = at(p[ids[2]])
    const [vx, vy] = [tip[0] - (a[0] + b[0]) / 2, tip[1] - (a[1] + b[1]) / 2]
    return { angle: (Math.atan2(vx, vy) * 180) / Math.PI, h: tip[1], wide: Math.hypot(a[0] - b[0], a[1] - b[1]) / Math.hypot(vx, vy), inner: Math.min(a[0], b[0]) }
  }
  const r = one(R_EAR, -1), l = one(L_EAR, 1)
  const f = [(r.angle + l.angle) / 2, (r.wide + l.wide) / 2, (r.inner + l.inner) / 2]
  const score = f.reduce((s, v, i) => s + FACE.earWeights[i] * Math.max(-3, Math.min(3, (v - FACE.earCenter[i]) / FACE.earScale[i])), FACE.earBias)
  return { angles: [r.angle, l.angle], height: (r.h + l.h) / 2, score }
}

export function classifyEars(f: FaceLandmarks): Labeled<Ear> | null {
  if (eyePeak(f) < FACE.minEyePeak || faceYaw(f.pts) > FACE.maxYaw) return null
  if (Math.min(...[...R_EAR, ...L_EAR].map((i) => f.peak[i])) < FACE.minEyePeak / 3) return null
  const { angles, height: h, score } = earGeometry(f.pts)
  const a = (angles[0] + angles[1]) / 2
  if (Math.abs(angles[0] - angles[1]) > 60) return null
  if (a >= FACE.earFlatMin && h < FACE.earFlatHeight) return { label: 'E_FLAT', conf: 0.8 }
  if (score >= FACE.earSideMin && a >= FACE.earSideMinAngle) return { label: 'E_SIDE', conf: 0.8 }
  if (score <= FACE.earFwdMax) return { label: 'E_FWD', conf: 0.9 }
  return null
}

/** 눈을 판정할 수 없으면 null과 이유를 준다 */
export function readEyes(f: FaceLandmarks): { openness: number } | { reason: 'closer' | 'hidden' | 'turned' } {
  if (eyePeak(f) < FACE.minEyePeak) return { reason: 'hidden' }
  if (width(bounds(f.pts)) < FACE.minWidthForEyes) return { reason: 'closer' }
  if (faceYaw(f.pts) > FACE.maxYaw) return { reason: 'turned' }
  return { openness: eyeOpenness(f.pts) }
}
