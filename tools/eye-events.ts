/** 영상별 얼굴점 기록에 앱의 눈 판정을 적용해 나온 사건을 출력한다. 사용: sh tools/run.sh eye-events 기록.json */
import { readFileSync } from 'node:fs'
import { CONFIG } from '../src/core/config'
import { EyeMeter } from '../src/core/filters'
import { readEyes, type FaceLandmarks } from '../src/vision/geometry'

const d = JSON.parse(readFileSync(process.argv[2], 'utf8')) as Record<string, [number, FaceLandmarks | null][]>
for (const [name, rows] of Object.entries(d)) {
  const m = new EyeMeter(CONFIG.eye), ev: string[] = []
  let closed = 0, valid = 0
  for (const [t, f] of rows) {
    const e = f ? readEyes(f) : null, o = e && 'openness' in e ? e.openness : null
    if (o !== null) valid++
    const x = m.push(t, o)
    if (x) ev.push(`${(t / 1000).toFixed(1)}s ${x}`)
    if (m.closed) closed++
  }
  console.log(name, '눈 측정', valid, '/', rows.length, '사건', ev.join(', ') || '없음', 'EYES_CLOSED 장면', closed)
}
