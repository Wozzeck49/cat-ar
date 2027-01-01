import { AUDIO_HOP, RATE, WINDOW } from '../audio/pitch'

const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(2048); this.n = 0 }
  process(inputs) {
    const x = inputs[0][0]
    if (x) for (let i = 0; i < x.length; i++) {
      this.b[this.n++] = x[i]
      if (this.n === this.b.length) { this.port.postMessage(this.b.slice()); this.n = 0 }
    }
    return true
  }
})`

/** 마이크 소리를 0.25초마다 최근 1초씩 넘긴다. 소리는 기기 밖으로 나가지 않고 저장되지 않는다. */
export class Mic {
  private ring = new Float32Array(0)
  private since = 0
  private stream: MediaStream | null = null
  /** AudioContext는 iOS에서 버튼을 누른 순간에 만들어야 켜진다 */
  constructor(private ctx: AudioContext, private onWindow: (x: Float32Array, rate: number, t: number) => void) {}

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    })
    const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }))
    await this.ctx.audioWorklet.addModule(url)
    URL.revokeObjectURL(url)
    await this.ctx.resume()
    const node = new AudioWorkletNode(this.ctx, 'tap', { numberOfOutputs: 0 })
    const rate = this.ctx.sampleRate
    this.ring = new Float32Array(Math.ceil((WINDOW * rate) / RATE) + 64)
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      const x = e.data
      this.ring.copyWithin(0, x.length)
      this.ring.set(x, this.ring.length - x.length)
      this.since += x.length
      if (this.since >= (AUDIO_HOP * rate) / RATE) {
        this.since = 0
        this.onWindow(this.ring.slice(), rate, performance.now())
      }
    }
    this.ctx.createMediaStreamSource(this.stream).connect(node)
  }
  stop() { this.stream?.getTracks().forEach((t) => t.stop()) }
}
