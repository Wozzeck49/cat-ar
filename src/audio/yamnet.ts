import * as ort from 'onnxruntime-web/webgpu'
import type { AudioMeasurement } from '../core/types'
import { meowGlide, WINDOW } from './pitch'

/** AudioSet 분류 번호 */
const PURR = 77, MEOW = 78, HISS = 79, CATERWAUL = 80

export class SoundClassifier {
  constructor(private s: ort.InferenceSession) {}
  /** x: 16kHz 소리 15,600개. t는 창이 끝나는 시각이다. */
  async run(x: Float32Array, t: number): Promise<AudioMeasurement> {
    const r = await this.s.run({ [this.s.inputNames[0]]: new ort.Tensor('float32', x, [WINDOW]) })
    const p = r[this.s.outputNames[0]].data as Float32Array
    const meow = p[MEOW], howl = p[CATERWAUL]
    // 야옹과 긴 울음은 함께 높게 나오므로 더 높은 쪽만 인정한다
    const yowl = howl > meow
    return {
      kind: 'audio', t, purr: p[PURR], hiss: p[HISS], meow: yowl ? 0 : meow, yowl: yowl ? howl : 0,
      meowGlide: !yowl && meow >= 0.2 ? meowGlide(x) : null,
    }
  }
}
