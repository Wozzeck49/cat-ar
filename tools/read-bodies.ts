/** 윤곽·관절 기록(JSON 줄)에 앱과 똑같은 꼬리·자세 코드를 적용한다. 사용: sh tools/run.sh read-bodies 기록.jsonl > 결과.jsonl */
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { readBody } from '../src/vision/posture'

for await (const line of createInterface({ input: createReadStream(process.argv[2]) })) {
  const r = JSON.parse(line)
  const b = Buffer.from(r.mask, 'base64')
  const logits = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
  console.log(JSON.stringify({ id: r.id, ...readBody({ logits, n: 78, region: r.region }, r.box, r.joints, r.w, r.h) }))
}
