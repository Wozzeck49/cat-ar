/** 관절과 윤곽에서 자세를 읽는다. 순수 계산이다. */
import type { Labeled, Posture, TailPos } from '../core/types'
import type { Box, Pt } from './geometry'
import weights from './posture-weights.json'
import { findTail, J, TAIL, type Joint, type MaskSource, type Tail } from './tail'

export interface Body {
  /** 몸길이(픽셀) */
  length: number
  visible: boolean
  features: number[] | null
  posture: Labeled<Posture> | null
  /** 서 있을 가능성 */
  stand: number
  tail: Tail | null
  tailPos: Labeled<TailPos> | null
}

const CLASSES = ['STAND', 'SIT', 'LIE'] as const
/** 얼굴이 목보다 이만큼(몸길이 대비) 낮으면 웅크림일 수 있다 */
const FACE_BELOW_NECK = 0.08
/**
 * 꼬리 위치는 서 있을 때만 뜻이 있다. 앉거나 누우면 바닥에 놓인 것뿐이다.
 * up·down은 지면에서 잰 각도(°), over는 꼬리 끝이 등보다 높은 정도(몸길이 대비)다.
 */
const TAIL_POS = { minStand: 0.5, up: 40, down: -30, over: 0.2, minSpan: 0.7, lieMax: 30 }

const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** 화면에 무엇이 얼마나 보이는가(실측으로 정한 기준) */
export function visibility(cat: Box, joints: readonly Joint[], w: number, h: number) {
  const s = (i: number) => joints[i].s, m = 0.015 * Math.max(w, h)
  const size = Math.max(cat.x2 - cat.x1, cat.y2 - cat.y1), eyes = [joints[J.lEye].p, joints[J.rEye].p] as const
  const face = Math.max(dist(...eyes), dist(mid(...eyes), joints[J.nose].p)) / size
  const back = s(J.neck) >= TAIL.minJoint && s(J.tail) >= TAIL.minJoint && face <= 0.2
  const cut = [cat.x1 < m, cat.y1 < m, cat.x2 > w - m, cat.y2 > h - m]
  const paw = [J.lFPaw, J.rFPaw, J.lBPaw, J.rBPaw].some((i) => s(i) >= 0.5 && joints[i].p[1] < h - 2 * m)
  const [x, y] = joints[J.tail].p
  return {
    /** 얼굴만 가득 차거나 세 변 이상이 잘리면 모델이 없는 관절을 지어낸다 */
    body: back && cut.filter(Boolean).length < 3 && Math.max(s(J.lHip), s(J.rHip)) >= TAIL.minJoint && Math.max(s(J.lShoulder), s(J.rShoulder)) >= TAIL.minJoint,
    /** 꼬리는 등과 꼬리 뿌리만 보여도 찾을 수 있다 */
    tail: back && x > 2 * m && x < w - 2 * m && y > 2 * m && y < h - 2 * m,
    /** 발이 화면 아래로 잘려 서 있는지 누웠는지 알 수 없다 */
    feetCut: cut[3] && !paw,
  }
}

/** 몸길이. 앞이나 뒤에서 봐 짧아 보일 때를 대비해 여러 길이 중 큰 값을 쓴다. */
export function bodyLength(cat: Box, joints: readonly Joint[]): number {
  const size = Math.max(cat.x2 - cat.x1, cat.y2 - cat.y1)
  return Math.max(dist(joints[J.neck].p, joints[J.tail].p), dist(mid(joints[J.lShoulder].p, joints[J.rShoulder].p), joints[J.tail].p), size * 0.4)
}

const inside = (m: MaskSource, x: number, y: number) => {
  const u = Math.floor(((x - m.region.x1) / (m.region.x2 - m.region.x1)) * m.n), v = Math.floor(((y - m.region.y1) / (m.region.y2 - m.region.y1)) * m.n)
  return u >= 0 && v >= 0 && u < m.n && v < m.n && m.logits[v * m.n + u] > 0
}

/** 자세 판정에 쓰는 측정값. 길이는 모두 몸길이로 나눈다. */
export function postureFeatures(mask: MaskSource, cat: Box, joints: readonly Joint[], length: number): number[] {
  const p = (i: number) => joints[i].p, s = (i: number) => clamp(joints[i].s, 0, 1)
  const shoulder = mid(p(J.lShoulder), p(J.rShoulder)), hip = mid(p(J.lHip), p(J.rHip)), L = length
  const leg = (a: number, b: number, c: number) => {
    const upper = dist(p(a), p(b)), lower = dist(p(b), p(c))
    return { stretch: dist(p(a), p(c)) / Math.max(1, upper + lower), drop: (p(c)[1] - p(a)[1]) / L, s: Math.min(s(b), s(c)) }
  }
  // 더 잘 보이는 쪽 다리에 무게를 둔다
  const mix = (a: ReturnType<typeof leg>, b: ReturnType<typeof leg>) => {
    const w = a.s + 0.05, v = b.s + 0.05
    return [(a.stretch * w + b.stretch * v) / (w + v), (a.drop * w + b.drop * v) / (w + v), Math.max(a.s, b.s)]
  }
  const front = mix(leg(J.lShoulder, J.lElbow, J.lFPaw), leg(J.rShoulder, J.rElbow, J.rFPaw))
  const hind = mix(leg(J.lHip, J.lKnee, J.lBPaw), leg(J.rHip, J.rKnee, J.rBPaw))
  const root = p(J.tail), neck = p(J.neck)
  const pitch = Math.atan2(root[1] - neck[1], Math.abs(root[0] - neck[0]))
  // 몸통 아래의 빈 공간: 등선에서 아래로 내려가며 윤곽이 끝나는 곳을 찾는다
  const step = L / 40
  let bottom = -Infinity, top = Infinity
  for (let y = cat.y1; y <= cat.y2; y += step) for (let x = cat.x1; x <= cat.x2; x += step * 2) if (inside(mask, x, y)) { if (y > bottom) bottom = y; if (y < top) top = y }
  const gaps: number[] = []
  for (let t = 0.3; t < 0.75; t += 0.1) {
    const x = shoulder[0] + (hip[0] - shoulder[0]) * t
    let y = shoulder[1] + (hip[1] - shoulder[1]) * t
    while (y < bottom && inside(mask, x, y)) y += step
    gaps.push(clamp((bottom - y) / L, 0, 1))
  }
  gaps.sort((a, b) => a - b)
  return [
    Math.sin(pitch), front[0], front[1], front[2], hind[0], hind[1], hind[2],
    gaps[2], gaps[gaps.length - 1],
    (bottom - shoulder[1]) / L, (bottom - hip[1]) / L, (bottom - root[1]) / L, (bottom - neck[1]) / L,
    (shoulder[1] - p(J.nose)[1]) / L, Math.log((cat.y2 - cat.y1) / (cat.x2 - cat.x1)), Math.abs(root[0] - neck[0]) / L,
  ]
}

/** 얼굴 가운데가 목보다 얼마나 아래인가 */
function faceDrop(joints: readonly Joint[], length: number): number {
  const face = mid(mid(joints[J.lEye].p, joints[J.rEye].p), joints[J.nose].p)
  return (face[1] - joints[J.neck].p[1]) / length
}

/** 사진 478장의 손 라벨로 맞춘 작은 신경망 다섯 개의 평균(posture-weights.json). 문턱은 교차 검증 정밀도 95% 이상인 지점이다. */
export function classifyPosture(features: readonly number[], drop: number): { posture: Labeled<Posture> | null; stand: number } {
  const z = features.map((v, i) => (v - weights.mean[i]) / weights.sd[i])
  const p = [0, 0, 0]
  for (const n of weights.nets) {
    const h = n.w.map((row, i) => Math.tanh(row.reduce((a, w, j) => a + w * z[j], n.b[i])))
    const o = n.v.map((row, i) => row.reduce((a, w, j) => a + w * h[j], n.c[i]))
    const top = Math.max(...o), e = o.map((v) => Math.exp(v - top)), sum = e.reduce((a, v) => a + v, 0)
    e.forEach((v, i) => (p[i] += v / sum / weights.nets.length))
  }
  const k = p.indexOf(Math.max(...p))
  const sure = p[k] >= weights.th[k] && !(CLASSES[k] === 'LIE' && drop > FACE_BELOW_NECK)
  return { posture: sure ? { label: CLASSES[k], conf: p[k] } : null, stand: p[0] }
}

/** 꼬리가 등보다 얼마나 높이 솟았는지(몸길이 대비) */
const tailRise = (tail: Tail, neck: Pt, length: number) => (Math.min(tail.path[0][1], neck[1]) - tail.path.at(-1)![1]) / length

/** 다리가 가려지면 서 있어도 누운 것처럼 보인다. 꼬리가 솟아 있으면 '누움'과 어긋나므로 판정하지 않는다 */
export const tailRaised = (tail: Tail | null, neck: Pt, length: number) =>
  tail !== null && tail.elevation >= TAIL_POS.lieMax && tailRise(tail, neck, length) >= TAIL_POS.over

/** 몸이나 발이 화면에서 잘려 자세를 모를 때(known=false)는, 옆모습이고 꼬리 끝이 등보다 확실히 높을 때만 세운 것으로 본다 */
export function classifyTail(tail: Tail | null, stand: number, o: { known: boolean; neck: Pt; length: number }): Labeled<TailPos> | null {
  if (!tail) return null
  const e = tail.elevation, span = Math.abs(tail.path[0][0] - o.neck[0]) / o.length
  const up = e >= TAIL_POS.up && tailRise(tail, o.neck, o.length) >= TAIL_POS.over
  if (stand < TAIL_POS.minStand) return !o.known && up && span >= TAIL_POS.minSpan ? { label: 'T_UP', conf: 0.6 } : null
  if (up) return { label: 'T_UP', conf: stand }
  if (e <= TAIL_POS.down && tail.angle <= TAIL_POS.down) return { label: 'T_DOWN', conf: stand }
  return e > TAIL_POS.down && e < TAIL_POS.up ? { label: 'T_MID', conf: stand } : null
}

/** 몸길이로 잰 꼬리 끝의 좌우 위치. 끝이 화면 밖으로 잘렸으면 움직임을 알 수 없다 */
export function tailTip(tail: Tail | null, length: number, w: number, h: number): number | null {
  if (!tail) return null
  const m = 0.02 * Math.max(w, h), tip = tail.path.at(-1)!
  if (tail.path.some(([x, y]) => x < m || y < m || x > w - m || y > h - m)) return null
  return (tip[0] - tail.path[0][0]) / length
}

export function readBody(mask: MaskSource, cat: Box, joints: readonly Joint[], w: number, h: number): Body {
  const length = bodyLength(cat, joints), v = visibility(cat, joints, w, h)
  const features = v.body ? postureFeatures(mask, cat, joints, length) : null
  const p = features ? classifyPosture(features, faceDrop(joints, length)) : { posture: null, stand: 0 }
  const found = v.tail ? findTail(mask, cat, joints, length) : null
  // 누워서 든 뒷다리는 꼬리와 모양이 같다. 서 있다고 확인될 때만 믿는다
  const tail = found?.maybeLeg && p.stand < TAIL_POS.minStand ? null : found
  const neck = joints[J.neck].p
  return {
    length, visible: v.body, features, stand: p.stand,
    posture: p.posture?.label === 'LIE' && (v.feetCut || tailRaised(tail, neck, length)) ? null : p.posture,
    tail, tailPos: classifyTail(tail, p.stand, { known: v.body && !v.feetCut, neck, length }),
  }
}
