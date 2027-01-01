import { AUDIO_HOP, RATE, WINDOW } from '../audio/pitch'
import { BehaviorEngine, type EngineOptions, type EngineOutput, type TimelineEntry } from '../core/engine'
import type { Measurement } from '../core/types'
import type { View } from '../vision/pipeline'
import type { Recognizer } from './client'

export const CLIP_FPS = 15
export const CLIP_MAX_SEC = 120
/** 24·25·30·60fps 영상의 장면 경계에 걸리지 않게 조금 비껴서 뽑는다 */
const OFFSET = 0.0193

export interface ClipMoment { t: number; view: View | null; out: EngineOutput }
export interface ClipResult { measurements: Measurement[]; moments: ClipMoment[]; timeline: TimelineEntry[]; hasSound: boolean; seconds: number }

export function openClip(file: Blob): Promise<HTMLVideoElement> {
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  v.src = URL.createObjectURL(file)
  return new Promise((ok, no) => {
    v.onloadeddata = () => ok(v)
    v.onerror = () => no(new Error('이 영상은 이 브라우저에서 열 수 없어요. MP4(H.264) 영상으로 바꿔서 다시 골라 주세요.'))
  })
}

const FRAME_WAIT_MS = 1000

/**
 * 영상의 한 시점으로 옮기고 그 장면이 실제로 표시될 때까지 기다린다.
 * seeked만 믿으면 기기가 바쁠 때 가끔 직전 장면이 나와, 같은 파일의 결과가 달라진다(실측 900번 중 5번).
 */
export async function seek(v: HTMLVideoElement, t: number) {
  const shown = 'requestVideoFrameCallback' in v
    ? new Promise<void>((ok) => {
      let wait = setTimeout(function check() {
        // 가려진 탭은 장면을 그리지 않으므로 다시 보일 때까지 기다린다
        if (document.hidden) wait = setTimeout(check, FRAME_WAIT_MS)
        else ok()
      }, FRAME_WAIT_MS)
      v.requestVideoFrameCallback(() => { clearTimeout(wait); ok() })
    })
    : null
  await new Promise<void>((ok, no) => {
    v.onseeked = () => ok()
    v.onerror = () => no(new Error('영상을 끝까지 읽지 못했어요.'))
    v.currentTime = t
  })
  await (shown ?? new Promise((ok) => setTimeout(ok, 50)))
}

/** 영상 파일의 모든 간격을 차례로 잰다. 재생 속도와 무관하고, 같은 파일이면 같은 기록이 나온다. */
export async function measureClip(rec: Recognizer, file: Blob, onProgress: (done: number) => void, stopped: () => boolean) {
  const v = await openClip(file)
  const seconds = Math.min(CLIP_MAX_SEC, v.duration)
  rec.reset()
  const views: { t: number; view: View }[] = []
  const ms: Measurement[] = []
  const n = Math.max(1, Math.floor((seconds - OFFSET) * CLIP_FPS) + 1)
  for (let i = 0; i < n; i++) {
    if (stopped()) break
    const s = i / CLIP_FPS + OFFSET
    await seek(v, s)
    const t = Math.round(s * 1000)
    const r = await rec.frame(await createImageBitmap(v), t, true)
    ms.push(...r.measurements)
    views.push({ t, view: r.view })
    onProgress((i + 1) / (n + 1))
  }
  URL.revokeObjectURL(v.src)

  let hasSound = false
  const pcm = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer()).catch(() => null)
  if (pcm && !stopped()) {
    hasSound = true
    const x = new Float32Array(Math.min(pcm.length, seconds * RATE | 0))
    for (let c = 0; c < pcm.numberOfChannels; c++) { const d = pcm.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] += d[i] / pcm.numberOfChannels }
    for (let end = AUDIO_HOP; end <= x.length; end += AUDIO_HOP) {
      const w = new Float32Array(WINDOW), from = Math.max(0, end - WINDOW)
      w.set(x.subarray(from, end), WINDOW - (end - from))
      ms.push(await rec.audio(w, RATE, Math.round((end / RATE) * 1000)))
    }
  }
  const order = { vision: 0, eye: 1, audio: 2 }
  ms.sort((a, b) => a.t - b.t || order[a.kind] - order[b.kind])
  return { measurements: ms, views, hasSound, seconds }
}

/** 잰 값에 실시간과 똑같은 엔진을 적용한다. 설정을 바꿔도 다시 잴 필요가 없다. */
export function interpretClip(m: Awaited<ReturnType<typeof measureClip>>, o: EngineOptions): ClipResult {
  const e = new BehaviorEngine(o)
  const view = new Map(m.views.map((x) => [x.t, x.view]))
  const moments: ClipMoment[] = [], timeline: TimelineEntry[] = []
  let cur: View | null = null, last: string | null = null
  for (const x of m.measurements) {
    const out = e.step(x)
    cur = view.get(x.t) ?? cur
    const prev = moments.at(-1)
    if (prev?.t === x.t) { prev.out = out; prev.view = cur } else moments.push({ t: x.t, view: cur, out })
    const id = out.interpretation?.ruleId ?? null
    if (id && id !== last) timeline.push({ t: x.t, ...out.interpretation! })
    last = id
  }
  return { measurements: m.measurements, moments, timeline, hasSound: m.hasSound, seconds: m.seconds }
}
