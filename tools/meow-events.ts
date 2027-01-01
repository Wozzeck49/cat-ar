/**
 * 녹음 하나에서 해석이 몇 번 바뀌는지 앱 코드 그대로 확인한다.
 * 입력(JSONL): {id, pcm: 16kHz float32 base64, p: [골골, 야옹, 하악, 긴 울음][] (0.25초 간격)}
 */
import { readFileSync } from 'node:fs'
import { AUDIO_HOP, meowGlide, RATE, WINDOW } from '../src/audio/pitch'
import { analyze } from '../src/core/engine'
import type { Measurement } from '../src/core/types'

for (const line of readFileSync(process.argv[2], 'utf8').trim().split('\n')) {
  const { id, pcm, p } = JSON.parse(line) as { id: string; pcm: string; p: number[][] }
  const b = Buffer.from(pcm, 'base64'), x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))
  const ms: Measurement[] = []
  p.forEach(([purr, meow, hiss, howl], i) => {
    const t = Math.round(((WINDOW + i * AUDIO_HOP) / RATE) * 1000), yowl = howl > meow
    ms.push({ kind: 'audio', t, purr, hiss, meow: yowl ? 0 : meow, yowl: yowl ? howl : 0, meowGlide: !yowl && meow >= 0.2 ? meowGlide(x.subarray(i * AUDIO_HOP, i * AUDIO_HOP + WINDOW)) : null })
  })
  const end = ms.at(-1)!.t
  for (let t = 0; t <= end; t += 200) ms.push({ kind: 'vision', t, cats: 1, track: 0, posture: null, tailPos: null, tailTip: null, tailWidth: null, ears: null })
  const loud = ms.filter((m) => m.kind === 'audio' && m.meow >= 0.3).map((m) => [m.t, m.kind === 'audio' && m.meowGlide !== null ? +m.meowGlide.toFixed(2) : null])
  console.log(JSON.stringify({ id, loud, rules: analyze(ms).map((e) => [e.t, e.ruleId]) }))
}
