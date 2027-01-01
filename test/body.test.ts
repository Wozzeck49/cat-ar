import { describe, expect, it } from 'vitest'
import { decodeSimcc, POSE } from '../src/vision/body'
import type { Box, Pt } from '../src/vision/geometry'
import { classifyPosture, classifyTail, postureFeatures, readBody, tailRaised, tailTip } from '../src/vision/posture'
import { findTail, J, type Joint, type MaskSource } from '../src/vision/tail'

const N = 78
/** 오른쪽을 보고 선 고양이. tail: 뿌리에서 이어지는 점들 */
function standing(tail: Pt[], opt: { tailR?: number; drop?: Partial<Record<number, number>> } = {}) {
  const logits = new Float32Array(N * N).fill(-5), region: Box = { x1: 0, y1: 0, x2: 780, y2: 780 }
  const seg = (a: Pt, b: Pt, r: number) => {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const px = x * 10 + 5, py = y * 10 + 5, dx = b[0] - a[0], dy = b[1] - a[1]
      const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1)))
      if (Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy) < r) logits[y * N + x] = 5
    }
  }
  seg([300, 400], [550, 400], 75) // 몸통
  seg([610, 310], [620, 310], 60) // 머리
  for (const x of [290, 320, 530, 560]) seg([x, 420], [x, 640], 20) // 다리
  let prev: Pt = [240, 350]
  for (const p of tail) { seg(prev, p, opt.tailR ?? 15); prev = p }
  const at = (p: Pt, s = 0.9): Joint => ({ p, s })
  const joints: Joint[] = Array.from({ length: 17 }, () => at([400, 400], 0.1))
  Object.entries({
    [J.lEye]: [630, 300], [J.rEye]: [610, 300], [J.nose]: [660, 320], [J.neck]: [560, 340], [J.tail]: [240, 350],
    [J.lShoulder]: [550, 440], [J.rShoulder]: [530, 440], [J.lElbow]: [560, 530], [J.rElbow]: [530, 530], [J.lFPaw]: [560, 640], [J.rFPaw]: [530, 640],
    [J.lHip]: [290, 430], [J.rHip]: [310, 430], [J.lKnee]: [290, 530], [J.rKnee]: [320, 530], [J.lBPaw]: [290, 640], [J.rBPaw]: [320, 640],
  }).forEach(([i, p]) => { joints[+i] = at(p as unknown as Pt) })
  for (const [i, s] of Object.entries(opt.drop ?? {})) joints[+i] = at(joints[+i].p, s!)
  const mask: MaskSource = { logits, n: N, region }
  const xs: number[] = [], ys: number[] = []
  logits.forEach((v, i) => { if (v > 0) { xs.push((i % N) * 10); ys.push(Math.floor(i / N) * 10) } })
  const cat: Box = { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs) + 10, y2: Math.max(...ys) + 10 }
  return { mask, cat, joints }
}
const read = (s: ReturnType<typeof standing>) => readBody(s.mask, s.cat, s.joints, 780, 780)

describe('꼬리 찾기', () => {
  it('위로 든 꼬리의 길이와 방향을 잰다', () => {
    const b = read(standing([[200, 250], [190, 130]]))
    expect(b.tail!.elevation).toBeGreaterThan(60)
    expect(b.tail!.angle).toBeGreaterThan(60)
    expect(b.tail!.path.at(-1)![1]).toBeLessThan(170)
  })
  it('내린 꼬리는 음수 각도다', () => {
    const b = read(standing([[190, 420], [170, 560]]))
    expect(b.tail!.elevation).toBeLessThan(-45)
    expect(b.tail!.angle).toBeLessThan(-30)
  })
  it('좌우를 뒤집어도 각도가 같다', () => {
    const s = standing([[200, 250], [190, 130]]), a = read(s).tail!
    const flip = (p: Pt): Pt => [780 - p[0], p[1]]
    const logits = Float32Array.from({ length: N * N }, (_, i) => s.mask.logits[Math.floor(i / N) * N + (N - 1 - (i % N))])
    const b = readBody({ ...s.mask, logits }, { x1: 780 - s.cat.x2, y1: s.cat.y1, x2: 780 - s.cat.x1, y2: s.cat.y2 }, s.joints.map((j) => ({ ...j, p: flip(j.p) })), 780, 780).tail!
    expect(Math.abs(a.angle - b.angle)).toBeLessThan(6)
  })
  it('꼬리가 안 보이거나 뿌리를 모르면 null이다. 다리와 귀를 꼬리라고 하지 않는다', () => {
    expect(read(standing([])).tail).toBeNull()
    const s = standing([[200, 250], [190, 130]], { drop: { [J.tail]: 0.2 } })
    expect(findTail(s.mask, s.cat, s.joints, 320)).toBeNull()
  })
  it('굵은 꼬리는 더 넓게 잰다', () => {
    const thin = read(standing([[190, 250], [170, 130]], { tailR: 12 })).tail!, thick = read(standing([[190, 250], [170, 130]], { tailR: 22 })).tail!
    expect(thick.width / thin.width).toBeGreaterThan(1.3)
  })
})

describe('꼬리 위치 판정', () => {
  /** 뿌리 (100,100), 목 (200,100), 몸길이 100 */
  const t = (elevation: number, tip: Pt, angle = elevation) => ({ path: [[100, 100], tip] as Pt[], length: 0.6, width: 0.1, angle, elevation, maybeLeg: false })
  const o = { known: true, neck: [200, 100] as Pt, length: 100 }
  it('서 있을 때만 위치를 말한다', () => {
    expect(classifyTail(t(80, [90, 40]), 0.9, o)?.label).toBe('T_UP')
    expect(classifyTail(t(0, [40, 100]), 0.9, o)?.label).toBe('T_MID')
    expect(classifyTail(t(-60, [80, 160]), 0.9, o)?.label).toBe('T_DOWN')
    expect(classifyTail(t(80, [90, 40]), 0.2, o)).toBeNull()
    expect(classifyTail(null, 0.9, o)).toBeNull()
  })
  it('바닥에 놓인 꼬리를 세운 꼬리라고 하지 않는다', () => {
    // 상체를 세우면 등선의 연장이 아래를 향해, 수평으로 놓인 꼬리도 등선 기준 각도는 크다
    expect(classifyTail(t(5, [40, 95], 70), 0.9, { ...o, neck: [160, 20] })?.label).not.toBe('T_UP')
  })
  it('꼬리 끝이 등보다 높지 않으면 세운 것이 아니다', () => {
    expect(classifyTail(t(45, [90, 90]), 0.9, o)).toBeNull()
  })
  it('발이 잘려 자세를 몰라도 옆모습에서 꼬리가 등 위로 솟으면 세운 것으로 본다', () => {
    const cut = { ...o, known: false }
    expect(classifyTail(t(45, [60, 50]), 0.1, cut)?.label).toBe('T_UP')
    expect(classifyTail(t(45, [60, 50]), 0.1, { ...cut, neck: [130, 60] })).toBeNull()
    expect(classifyTail(t(0, [40, 100]), 0.1, cut)).toBeNull()
  })
})

describe('꼬리 끝 위치', () => {
  const t = (tip: Pt) => ({ path: [[100, 100], [80, 60], tip] as Pt[], length: 0.6, width: 0.1, angle: 60, elevation: 60, maybeLeg: false })
  it('꼬리 뿌리에서 좌우로 얼마나 떨어졌는지를 몸길이로 잰다', () => {
    expect(tailTip(t([60, 30]), 100, 400, 300)).toBeCloseTo(-0.4)
  })
  it('꼬리가 화면 끝에서 잘리면 움직임을 잴 수 없다', () => {
    // 잘린 자리가 카메라를 따라 바뀌어 꼬리를 흔든 것처럼 보인다
    expect(tailTip(t([2, 30]), 100, 400, 300)).toBeNull()
    expect(tailTip(t([60, 1]), 100, 400, 300)).toBeNull()
    expect(tailTip(null, 100, 400, 300)).toBeNull()
  })
})

describe('자세 판정', () => {
  it('선 고양이를 선 것으로 본다', () => {
    const b = read(standing([[200, 250], [190, 130]]))
    expect(b.stand).toBeGreaterThan(0.5)
  })
  it('관절이 잘 안 보이면 아무 판정도 하지 않는다', () => {
    const b = read(standing([], { drop: { [J.neck]: 0.1 } }))
    expect(b.visible).toBe(false)
    expect(b.posture).toBeNull()
  })
  it('얼굴만 가득 찬 화면에서는 자세를 말하지 않는다', () => {
    const s = standing([])
    s.joints[J.lEye] = { p: [700, 300], s: 0.9 }
    s.joints[J.rEye] = { p: [560, 300], s: 0.9 }
    expect(read(s).visible).toBe(false)
  })
  it('세 변이 화면 밖으로 잘리면 자세를 말하지 않는다', () => {
    const s = standing([])
    expect(readBody(s.mask, { x1: 0, y1: 0, x2: 779, y2: 600 }, s.joints, 780, 780).visible).toBe(false)
  })
  it('얼굴이 목보다 낮으면 웅크림일 수 있어 눕기로 확정하지 않는다', () => {
    const lying = [0.06, 0.95, 0.14, 0.66, 0.76, 0.21, 0.53, 0.08, 0.14, 0.39, 0.43, 0.47, 0.58, 0.13, -0.41, 0.95]
    expect(classifyPosture(lying, -0.1).posture?.label).toBe('LIE')
    expect(classifyPosture(lying, 0.2).posture).toBeNull()
  })
  it('꼬리가 등 위로 솟았으면 눕기와 어긋난다고 본다', () => {
    const t = (elevation: number, tip: Pt) => ({ path: [[100, 100], tip] as Pt[], length: 0.6, width: 0.1, angle: elevation, elevation, maybeLeg: false })
    expect(tailRaised(t(45, [60, 60]), [200, 100], 100)).toBe(true)
    expect(tailRaised(t(5, [40, 95]), [200, 100], 100)).toBe(false)
    expect(tailRaised(t(45, [60, 60]), [150, 50], 100)).toBe(false)
    expect(tailRaised(null, [200, 100], 100)).toBe(false)
  })
  it('같은 입력은 항상 같은 값이다', () => {
    const s = standing([[200, 250], [190, 130]])
    expect(postureFeatures(s.mask, s.cat, s.joints, 320)).toEqual(postureFeatures(s.mask, s.cat, s.joints, 320))
  })
})

describe('관절 좌표 읽기', () => {
  it('가장 높은 칸을 영상 좌표로 바꾼다', () => {
    const n = POSE.size * 2, x = new Float32Array(17 * n), y = new Float32Array(17 * n)
    x[3 * n + 128] = 0.9
    y[3 * n + 384] = 0.7
    const [, , , neck] = decodeSimcc(x, y, { x1: 100, y1: 200, x2: 356, y2: 456 })
    expect(neck.p).toEqual([100 + 64, 200 + 192])
    expect(neck.s).toBeCloseTo(0.7)
  })
})
