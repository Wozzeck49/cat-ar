/** 고양이 윤곽과 꼬리 뿌리에서 꼬리를 찾는다. 모델과 분리된 순수 계산이다. */
import type { Box, Pt } from './geometry'

/** AP-10K 관절 번호 */
export const J = {
  lEye: 0, rEye: 1, nose: 2, neck: 3, tail: 4, lShoulder: 5, lElbow: 6, lFPaw: 7, rShoulder: 8, rElbow: 9, rFPaw: 10,
  lHip: 11, lKnee: 12, lBPaw: 13, rHip: 14, rKnee: 15, rBPaw: 16,
} as const
export interface Joint { p: Pt; s: number }

export interface MaskSource {
  /** n×n 윤곽 점수(0보다 크면 고양이). region 전체에 대응한다 */
  logits: ArrayLike<number>
  n: number
  region: Box
}

export interface Tail {
  /** 꼬리 뿌리에서 끝까지의 점(영상 좌표) */
  path: Pt[]
  /** 등선을 뒤로 이은 방향이 0°, 위로 들면 + */
  angle: number
  /** 지면에서 잰 높이 각도. 수평이 0°, 똑바로 위가 90° */
  elevation: number
  /** 몸길이 단위 */
  length: number
  width: number
  /** 근처에 발이나 무릎 점이 찍혀 들어 올린 다리일 수도 있다 */
  maybeLeg: boolean
}

export const TAIL = {
  grid: 160,
  minJoint: 0.35,
  /** 이보다 굵은 부분은 몸통으로 본다(몸길이 대비 반지름) */
  coreRadius: 0.085,
  /** 꼬리로 인정하는 최소 길이·폭과, 뿌리에서 떨어져 있어도 되는 거리(몸길이 대비). 폭이 더 좁으면 윤곽 가장자리의 부스러기다 */
  minLength: 0.28,
  minWidth: 0.05,
  maxGap: 0.45,
  maxGapRaised: 0.6,
}

/** 윤곽 점수를 부드럽게 늘려 작은 격자로 옮긴다 */
function toGrid(m: MaskSource, view: Box, gw: number, gh: number): Uint8Array {
  const out = new Uint8Array(gw * gh), { n, region: r, logits } = m
  const sx = n / (r.x2 - r.x1), sy = n / (r.y2 - r.y1), kx = (view.x2 - view.x1) / gw, ky = (view.y2 - view.y1) / gh
  for (let y = 0; y < gh; y++) {
    const v = (view.y1 + (y + 0.5) * ky - r.y1) * sy - 0.5
    if (v < -0.5 || v > n - 0.5) continue
    const y0 = Math.max(0, Math.min(n - 2, Math.floor(v))), fy = Math.max(0, Math.min(1, v - y0))
    for (let x = 0; x < gw; x++) {
      const u = (view.x1 + (x + 0.5) * kx - r.x1) * sx - 0.5
      if (u < -0.5 || u > n - 0.5) continue
      const x0 = Math.max(0, Math.min(n - 2, Math.floor(u))), fx = Math.max(0, Math.min(1, u - x0))
      const i = y0 * n + x0
      const z = (logits[i] * (1 - fx) + logits[i + 1] * fx) * (1 - fy) + (logits[i + n] * (1 - fx) + logits[i + n + 1] * fx) * fy
      out[y * gw + x] = z > 0 ? 1 : 0
    }
  }
  return out
}

/** 가장 가까운 0까지의 거리(대략값). from이 1인 칸만 잰다 */
function distance(from: Uint8Array, w: number, h: number): Float32Array {
  const d = new Float32Array(w * h), D = Math.SQRT2
  for (let i = 0; i < d.length; i++) d[i] = from[i] ? 1e6 : 0
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x])
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x
    if (d[i]) d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D)
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x
    if (d[i]) d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D)
  }
  return d
}

const N8 = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, 1, Math.SQRT2]] as const

/** 꼬리를 못 찾으면 null */
export function findTail(mask: MaskSource, cat: Box, joints: readonly Joint[], bodyLength: number): Tail | null {
  const root = joints[J.tail], neck = joints[J.neck]
  if (root.s < TAIL.minJoint || neck.s < TAIL.minJoint) return null
  const size = Math.max(cat.x2 - cat.x1, cat.y2 - cat.y1), pad = size * 0.06
  const view = { x1: cat.x1 - pad, y1: cat.y1 - pad, x2: cat.x2 + pad, y2: cat.y2 + pad }
  const k = TAIL.grid / (size + 2 * pad)
  const w = Math.max(8, Math.round((view.x2 - view.x1) * k)), h = Math.max(8, Math.round((view.y2 - view.y1) * k))
  const g = (p: Pt): Pt => [(p[0] - view.x1) * k, (p[1] - view.y1) * k]
  const back = (x: number, y: number): Pt => [(x + 0.5) / k + view.x1, (y + 0.5) / k + view.y1]
  const B = bodyLength * k

  const bin = toGrid(mask, view, w, h)
  const r = TAIL.coreRadius * B
  // 열림 연산: 굵은 부분만 남긴 몸통
  const inner = distance(bin, w, h)
  const notCore = Uint8Array.from(inner, (v) => (v > r ? 0 : 1))
  const toCore = distance(notCore, w, h)
  const thin = new Uint8Array(w * h)
  for (let i = 0; i < thin.length; i++) thin[i] = bin[i] && toCore[i] > r ? 1 : 0

  const [rx, ry] = g(root.p)
  const near = (ids: readonly number[], min: number) => ids.filter((i) => joints[i].s >= min).map((i) => g(joints[i].p))
  const LEGS = [J.lElbow, J.lFPaw, J.rElbow, J.rFPaw, J.lKnee, J.lBPaw, J.rKnee, J.rBPaw]
  // 등 위로 솟은 것은 다리일 리가 적다. 그쪽에는 발 점이 잘못 찍히는 일이 잦아 확실한 점만 본다
  const legs = near(LEGS, 0.25), sureLegs = near(LEGS, 0.65)
  // 귀는 두 눈 가운데에서 눈~코 길이의 네 배 안에 있다
  const eyes = near([J.lEye, J.rEye], 0.25), nose = near([J.nose], 0.25)[0]
  const brow: Pt | null = eyes.length ? [eyes.reduce((a, p) => a + p[0], 0) / eyes.length, eyes.reduce((a, p) => a + p[1], 0) / eyes.length] : null
  const headR = brow && nose ? Math.min(0.5 * B, Math.max(0.2 * B, 4 * Math.hypot(brow[0] - nose[0], brow[1] - nose[1]))) : 0.3 * B
  const seen = new Uint8Array(w * h)
  let best: { cells: number[]; gap: number; start: number; score: number; maybeLeg: boolean } | null = null
  for (let s = 0; s < thin.length; s++) {
    if (!thin[s] || seen[s]) continue
    const cells = [s]
    seen[s] = 1
    let gap = Infinity, start = s
    for (let q = 0; q < cells.length; q++) {
      const i = cells[q], x = i % w, y = (i / w) | 0
      const d = Math.hypot(x - rx, y - ry)
      if (d < gap) { gap = d; start = i }
      for (const [dx, dy] of N8) {
        const a = x + dx, b = y + dy, j = b * w + a
        if (a >= 0 && b >= 0 && a < w && b < h && thin[j] && !seen[j]) { seen[j] = 1; cells.push(j) }
      }
    }
    const raised = ry - cells.reduce((a, i) => a + ((i / w) | 0), 0) / cells.length > 0.1 * B
    const maxGap = (raised ? TAIL.maxGapRaised : TAIL.maxGap) * B
    if (gap > maxGap || cells.length < 6) continue
    const toCells = ([x, y]: Pt) => cells.reduce((m, i) => Math.min(m, Math.hypot((i % w) - x, ((i / w) | 0) - y)), Infinity)
    // 다리가 들어 있거나(발은 꼬리 위에 잘못 찍히기도 해서 뿌리 근처는 봐준다) 얼굴 둘레면(귀) 꼬리가 아니다
    const touches = (ps: Pt[]) => ps.some((p) => Math.hypot(p[0] - rx, p[1] - ry) > 0.08 * B && toCells(p) < 0.03 * B)
    const maybeLeg = touches(legs)
    if (raised ? touches(sureLegs) : maybeLeg) continue
    if ([brow, nose].some((p) => p && toCells(p) < Math.max(gap, headR))) continue
    const score = cells.length * (1 - gap / maxGap / 2)
    if (!best || score > best.score) best = { cells, gap, start, score, maybeLeg }
  }
  if (!best) return null

  // 뿌리에서 가장 먼 점까지 꼬리를 따라간다
  const inTail = new Set(best.cells), dist = new Map<number, number>([[best.start, 0]]), from = new Map<number, number>()
  const open = [best.start]
  while (open.length) {
    let m = 0
    for (let i = 1; i < open.length; i++) if (dist.get(open[i])! < dist.get(open[m])!) m = i
    const i = open[m]
    open[m] = open[open.length - 1]
    open.pop()
    const x = i % w, y = (i / w) | 0
    for (const [dx, dy, c] of N8) {
      const a = x + dx, b = y + dy, j = b * w + a
      if (a < 0 || b < 0 || a >= w || b >= h || !inTail.has(j)) continue
      const d = dist.get(i)! + c
      const old = dist.get(j)
      if (old === undefined) { dist.set(j, d); from.set(j, i); open.push(j) }
      else if (d < old - 1e-9) { dist.set(j, d); from.set(j, i) }
    }
  }
  let tip = best.start, far = 0
  for (const [i, d] of dist) if (d > far) { far = d; tip = i }
  // 뿌리에서의 거리별로 가운데를 이어 경로를 만든다
  const steps = 10, acc = Array.from({ length: steps + 1 }, () => [0, 0, 0])
  for (const [i, d] of dist) { const a = acc[Math.round((d / Math.max(far, 1)) * steps)]; a[0] += i % w; a[1] += (i / w) | 0; a[2]++ }
  const line: Pt[] = [[rx, ry], ...acc.slice(1, -1).filter((a) => a[2]).map((a): Pt => [a[0] / a[2], a[1] / a[2]]), [tip % w, (tip / w) | 0]]
  let length = 0
  for (let i = 1; i < line.length; i++) length += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
  const width = best.cells.length / Math.max(1, far) / B
  if (length < TAIL.minLength * B || width < TAIL.minWidth) return null

  const [nx, ny] = g(neck.p)
  const at = line[Math.max(1, Math.round((line.length - 1) * 0.7))]
  const dir: Pt = [at[0] - rx, at[1] - ry], axis: Pt = [rx - nx, ry - ny]
  const deg = (v: number) => (v * 180) / Math.PI
  const elevation = deg(Math.atan2(-dir[1], Math.abs(dir[0])))
  // 위쪽으로 돌면 +가 되도록, 고양이가 보는 방향에 맞춰 부호를 정한다
  const cross = axis[0] * dir[1] - axis[1] * dir[0], dot = axis[0] * dir[0] + axis[1] * dir[1]
  const angle = deg(Math.atan2(axis[0] >= 0 ? -cross : cross, dot))
  return { path: line.map(([x, y]) => back(x, y)), angle, elevation, length: length / B, width, maybeLeg: best.maybeLeg }
}
