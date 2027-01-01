/** 얼굴점 기록(JSON)에 앱과 똑같은 판정 코드를 적용한다. 사용: sh tools/run.sh classify-faces 기록.json... > 결과.json */
import { readFileSync } from 'node:fs'
import { bounds, classifyEars, earGeometry, eyeOpenness, eyePeak, FACE, faceYaw, type Pt } from '../src/vision/geometry'

type Row = [string, { pts: Pt[]; peak: number[]; cons: number } | null]
const rows = process.argv.slice(2).flatMap((f) => JSON.parse(readFileSync(f, 'utf8')) as Row[])
console.log(JSON.stringify(rows.map(([id, f]) => {
  const ok = f && f.cons < FACE.maxDisagreement && eyePeak(f) >= FACE.minEyePeak
  if (!f || !ok) return { id, face: false }
  const b = bounds(f.pts), g = earGeometry(f.pts)
  return { id, face: true, w: b.x2 - b.x1, box: [b.x1, b.y1, b.x2, b.y2], yaw: faceYaw(f.pts), ears: classifyEars(f)?.label ?? null, angles: g.angles, earH: g.height, open: eyeOpenness(f.pts) }
})))
