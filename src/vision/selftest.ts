import type { BodyReader } from './body'
import type { Detector, FaceMesh } from './models'

const N = 312
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225]
const WANT = { box: [0.565, 0.493, 0.497, 0.722], minScore: 0.45 }

/** 코드로 그린 고양이. 저작권 걱정 없이 모든 기기에서 같은 입력을 만든다. */
function drawCat(): Float32Array {
  const im = new Float32Array(3 * N * N)
  const ell = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1
  const tri = (x: number, y: number, a: number[], b: number[], c: number[]) => {
    const s = (p: number[], q: number[]) => (x - q[0]) * (p[1] - q[1]) - (p[0] - q[0]) * (y - q[1])
    const d = [s(a, b), s(b, c), s(c, a)]
    return !(d.some((v) => v < 0) && d.some((v) => v > 0))
  }
  const tail = Array.from({ length: 60 }, (_, k) => [198 + 45 * Math.sin((k / 59) * 2.2), 245 - (95 * k) / 59])
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let p = y > 230 ? [0.55, 0.42, 0.32] : [0.78, 0.74, 0.68]
      const body = ell(x, y, 150, 190, 52, 70) || ell(x, y, 150, 100, 42, 36) || tri(x, y, [112, 92], [116, 44], [146, 72]) ||
        tri(x, y, [188, 92], [184, 44], [154, 72]) || ell(x, y, 125, 250, 16, 14) || ell(x, y, 175, 250, 16, 14) ||
        (x > 185 && y > 138 && tail.some(([cx, cy]) => ell(x, y, cx, cy, 9, 9)))
      if (body) { const k = 1 + 0.25 * Math.sin(x / 5 + y / 9); p = [0.22 * k, 0.2 * k, 0.2 * k] }
      for (const cx of [132, 168]) {
        if (ell(x, y, cx, 98, 10, 8)) p = [0.75, 0.8, 0.25]
        if (ell(x, y, cx, 98, 2.5, 7)) p = [0.02, 0.02, 0.02]
      }
      if (ell(x, y, 150, 116, 5, 3.5)) p = [0.85, 0.5, 0.5]
      for (let c = 0; c < 3; c++) im[(c * N + y) * N + x] = p[c]
    }
  return im
}

/** GPU마다 드물게 틀린 값을 내는 일이 있다. 정답을 아는 그림으로 확인하고, 틀리면 그 GPU를 쓰지 않는다. */
export async function detectorWorks(d: Detector): Promise<boolean> {
  const { dets, labels } = await d.raw(drawCat().map((v, i) => { const c = Math.floor(i / (N * N)); return (v - MEAN[c]) / STD[c] }))
  const n = dets.length / 4, k = labels.length / n
  let best = 0
  for (let i = 1; i < n; i++) if (labels[i * k + 17] > labels[best * k + 17]) best = i
  const score = 1 / (1 + Math.exp(-labels[best * k + 17]))
  return score > WANT.minScore && WANT.box.every((v, i) => Math.abs(dets[best * 4 + i] - v) < 0.04)
}

/** 그림의 눈꼬리·귀 끝 위치(CPU 32비트로 잰 값) */
const FACE_WANT: [number, number, number][] = [[4, 0.287, 0.557], [37, 0.359, 0.569], [40, 0.663, 0.57], [8, 0.743, 0.554], [24, 0.229, 0.126], [29, 0.809, 0.068]]

export async function meshWorks(m: FaceMesh): Promise<boolean> {
  const im = drawCat(), K = 384, x = new Float32Array(K * K * 3)
  const at = (i: number) => Math.floor((i * 110) / K)
  for (let r = 0; r < K; r++) for (let q = 0; q < K; q++) for (let c = 0; c < 3; c++) x[(r * K + q) * 3 + c] = im[(c * N + 35 + at(r)) * N + 95 + at(q)]
  const { pts, peak } = await m.raw(x)
  return FACE_WANT.every(([i, a, b]) => Math.abs(pts[i][0] - a) < 0.03 && Math.abs(pts[i][1] - b) < 0.03 && peak[i] > 0.08)
}

/** 그림에서 눈과 목의 위치(CPU 32비트로 잰 값: 번호, x, y, 점수) */
const POSE_WANT = [[0, 0.381, 0.262, 0.34], [1, 0.432, 0.252, 0.29], [3, 0.447, 0.369, 0.31]] as const

export async function poseWorks(b: BodyReader): Promise<boolean> {
  const im = drawCat(), K = 256, x = new Float32Array(3 * K * K)
  const at = (i: number) => Math.floor((i * 284) / K)
  for (let c = 0; c < 3; c++) for (let r = 0; r < K; r++) for (let q = 0; q < K; q++) x[(c * K + r) * K + q] = (im[(c * N + 12 + at(r)) * N + 28 + at(q)] - MEAN[c]) / STD[c]
  const joints = await b.raw(x, { x1: 0, y1: 0, x2: 1, y2: 1 })
  return POSE_WANT.every(([i, a, v, s]) => Math.abs(joints[i].p[0] - a) < 0.03 && Math.abs(joints[i].p[1] - v) < 0.03 && Math.abs(joints[i].s - s) < 0.1)
}
