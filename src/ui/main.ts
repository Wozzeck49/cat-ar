import './style.css'
import { BehaviorEngine, type EngineOutput } from '../core/engine'
import type { Interpretation, Measurement } from '../core/types'
import type { View } from '../vision/pipeline'
import { Recognizer } from './client'
import { CLIP_MAX_SEC, interpretClip, measureClip, type ClipResult } from './clip'
import { Mic } from './mic'
import { Overlay } from './overlay'
import { renderPanel, type PanelState } from './panel'
import { closeSheet, showDetail, showLog, showSettings, type LogItem, type Settings } from './sheet'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const video = $<HTMLVideoElement>('video'), hint = $('hint'), live = $('live'), tip = $('tip'), status = $('status'), stage = $('stage')
const overlay = new Overlay()
const NONE: EngineOutput = { signals: { active: new Set(), unknown: new Set() }, interpretation: null }

// 설정만 기억한다. 분석 기록은 저장하지 않는다.
const load = (): Settings => { try { return { earsDisabled: false, tailDisabled: false, ...JSON.parse(localStorage.getItem('cat-ar-settings') ?? '{}') } } catch { return { earsDisabled: false, tailDisabled: false } } }
let settings = load()

let mode: 'idle' | 'camera' | 'measuring' | 'clip' = 'idle'
let engine = new BehaviorEngine(settings)
let rec: Recognizer | null = null
let cpuRec: Recognizer | null = null
let mic: PanelState['mic'] = 'off'
let facing: 'environment' | 'user' = 'environment'
let stream: MediaStream | null = null
let view: View | null = null
let out: EngineOutput = NONE
let eyeTimes: number[] = []
let pace: number[] = []
let log: LogItem[] = []
let lastRule: string | null = null
let startedAt = 0
let clip: { raw: Awaited<ReturnType<typeof measureClip>>; result: ClipResult } | null = null
let run = 0 // 모드가 바뀌면 이전 반복을 멈춘다

const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`

function render() {
  const it = out.interpretation
  overlay.update(view, it)
  renderPanel($('signals'), { out, view, mic, eyeFast: mode === 'clip' || eyeTimes.length >= 14, ...settings })
  tip.textContent = it?.tip ?? '고양이 몸 전체와 꼬리가 보이게 비춰 주세요'
  const many = (view?.cats.length ?? 0) > 1
  const text = mode === 'measuring' ? null : !it ? (view?.cat ? '고양이를 확인하고 있어요' : '고양이를 비춰 주세요') : many && mode === 'camera' ? '다른 고양이를 누르면 바꿔서 봐요' : ''
  if (text !== null) { hint.textContent = text; hint.hidden = !text }
}

function feed(ms: Measurement[]) {
  for (const m of ms) {
    out = engine.step(m)
    if (m.kind === 'eye') { eyeTimes.push(m.t); while (eyeTimes[0] < m.t - 1000) eyeTimes.shift() }
  }
  const it = out.interpretation, id = it?.ruleId ?? null
  if (it && id !== lastRule && id !== 'R99') {
    log.push({ label: clock(performance.now() - startedAt), it, unknown: [...out.signals.unknown] })
    if (log.length > 500) log.shift()
  }
  lastRule = id
}

const nextFrame = () => new Promise<void>((ok) => {
  if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(() => ok())
  else requestAnimationFrame(() => ok())
})

async function cameraLoop() {
  const me = ++run
  while (me === run) {
    await nextFrame()
    if (me !== run || !rec || video.readyState < 2) continue
    const t = performance.now()
    const r = await rec.frame(await createImageBitmap(video), t, 'auto').catch(stop)
    if (!r || me !== run) return
    view = r.view
    feed(r.measurements)
    render()
    pace.push(r.ms)
    if (pace.length > 8) pace.shift()
    const slow = pace.length === 8 && pace.every((x) => x > 350)
    live.textContent = slow ? '인식이 느린 기기예요. 찍어 둔 영상으로 보면 더 정확해요' : mic === 'on' ? '실시간, 마이크 켜짐' : '실시간, 마이크 꺼짐'
  }
}

function stop(e: Error): void {
  run++
  hint.hidden = false
  hint.textContent = `인식이 멈췄어요. 새로고침해 주세요. (${e.message})`
}

const loadingText = (loaded: number, total: number) => loaded < total
  ? `인식 기능을 받는 중이에요 ${Math.round(loaded / 1e6)}/${Math.round(total / 1e6)}MB. 처음 한 번만 받아요.` : '인식 기능을 준비하는 중이에요'

async function openCamera() {
  stream?.getTracks().forEach((t) => t.stop())
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } })
  video.removeAttribute('src')
  video.srcObject = stream
  video.muted = true
  video.controls = false
  overlay.mode = 'cover'
  stage.classList.remove('contain')
  video.style.transform = ''
  await video.play()
}

function why(e: unknown): string {
  const n = (e as DOMException)?.name
  if (!window.isSecureContext) return '카메라는 https 주소에서만 켤 수 있어요. 주소가 https로 시작하는지 확인해 주세요.'
  if (n === 'NotAllowedError') return '카메라 권한이 꺼져 있어요. 브라우저 설정에서 이 사이트의 카메라를 허용한 뒤 다시 눌러 주세요.'
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return '사용할 수 있는 카메라를 찾지 못했어요. 찍어 둔 영상으로 분석해 보세요.'
  if (n === 'NotReadableError') return '다른 앱이 카메라를 쓰고 있어요. 그 앱을 닫고 다시 눌러 주세요.'
  return `시작하지 못했어요. (${(e as Error)?.message ?? e})`
}

function audioContext(): AudioContext | null {
  try { return new AudioContext({ sampleRate: 16000 }) } catch { try { return new AudioContext() } catch { return null } }
}

async function startCamera() {
  const button = $<HTMLButtonElement>('start')
  button.disabled = true
  const ctx = mic === 'off' ? audioContext() : null // 누른 순간에 만들어야 iOS에서 켜진다
  try {
    if (!navigator.mediaDevices) throw new DOMException('', 'InsecureError')
    status.textContent = '카메라와 마이크 사용을 허용해 주세요'
    await openCamera()
    if (ctx) {
      const m = new Mic(ctx, (x, rate, t) => { if (mode === 'camera' && rec) rec.audio(x, rate, t).then((a) => { if (mode === 'camera') { feed([a]); render() } }, () => {}) })
      await m.start().then(() => { mic = 'on' }, () => { mic = 'denied'; ctx.close() })
    }
    const force = new URLSearchParams(location.search).get('gpu') === 'off' ? 'wasm' : null
    rec ??= new Recognizer(force, (a, b) => { status.textContent = loadingText(a, b) })
    await rec.ready
    beginCamera()
  } catch (e) {
    status.textContent = why(e)
    rec?.close()
    rec = null
  }
  button.disabled = false
}

function beginCamera() {
  mode = 'camera'
  rec!.reset()
  engine = new BehaviorEngine(settings)
  view = null; out = NONE; eyeTimes = []; pace = []; lastRule = null; log = []; clip = null
  startedAt = performance.now()
  $('intro').hidden = true
  live.hidden = false
  live.textContent = mic === 'on' ? '실시간, 마이크 켜짐' : '실시간, 마이크 꺼짐'
  $('flip').textContent = '카메라 전환'
  render()
  cameraLoop()
}

async function analyzeFile(file: File) {
  const me = ++run
  const before = mode
  mode = 'measuring'
  overlay.update(null, null)
  const say = (s: string) => { if (before === 'idle') status.textContent = s; else { hint.hidden = false; hint.textContent = s } }
  try {
    say('영상을 여는 중이에요')
    // GPU는 기기마다 값이 조금씩 달라질 수 있어, 영상 파일은 늘 CPU로 분석한다
    if (!cpuRec) {
      if (rec?.backend === 'wasm') cpuRec = rec
      else { cpuRec = new Recognizer('wasm', (a, b) => say(loadingText(a, b))); rec ??= null }
    }
    await cpuRec.ready
    const t0 = performance.now()
    const raw = await measureClip(cpuRec, file, (p) => {
      const left = ((performance.now() - t0) * (1 - p)) / p / 1000
      say(`영상을 한 장씩 보고 있어요. ${left > 90 ? `${Math.round(left / 60)}분` : `${Math.max(1, Math.round(left))}초`}쯤 남았어요.`)
    }, () => me !== run)
    if (me !== run) return
    clip = { raw, result: interpretClip(raw, settings) }
    Object.assign(window, { catAr: { ...(window as never as { catAr?: object }).catAr, clip: clip.result } })
    stream?.getTracks().forEach((t) => t.stop())
    stream = null
    video.srcObject = null
    video.src = URL.createObjectURL(file)
    video.muted = false
    video.controls = true
    video.loop = false
    overlay.mode = 'contain'
    stage.classList.add('contain')
    mode = 'clip'
    mic = raw.hasSound ? 'on' : 'none'
    $('intro').hidden = true
    live.hidden = false
    live.textContent = raw.seconds >= CLIP_MAX_SEC ? `영상 분석 결과, 앞 ${CLIP_MAX_SEC / 60}분` : '영상 분석 결과'
    $('flip').textContent = '카메라로'
    clipLoop()
    await video.play().catch(() => { video.muted = true; return video.play().catch(() => {}) })
    openLog()
  } catch (e) {
    mode = before
    if (before === 'camera') cameraLoop()
    say((e as Error).message)
  }
}

function clipLoop() {
  const me = ++run
  let shown = -2
  const tick = () => {
    if (me !== run || !clip) return
    const ms = clip.result.moments, t = video.currentTime * 1000
    let lo = 0, hi = ms.length - 1
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ms[m].t <= t) lo = m; else hi = m - 1 }
    if (lo !== shown && ms.length) { shown = lo; view = ms[lo].view; out = ms[lo].out; render() }
    requestAnimationFrame(tick)
  }
  tick()
}

function openLog() {
  if (mode === 'clip' && clip) {
    const items = clip.result.timeline.map((e): LogItem => ({
      label: clock(e.t), it: e, unknown: [],
      seek: () => { video.currentTime = e.t / 1000; video.pause() },
    }))
    return showLog(items, items.length ? '누르면 그 장면으로 가요. 같은 영상을 다시 분석해도 결과는 같아요.' : '이 영상에서 고양이를 찾지 못했어요. 고양이가 크게 나온 영상으로 해 보세요.')
  }
  showLog([...log].reverse(), log.length ? '이번에 본 행동이에요. 화면을 닫으면 사라져요.' : '아직 기록이 없어요. 고양이를 비추면 여기에 쌓여요.')
}

$('start').addEventListener('click', startCamera)
for (const id of ['file', 'file2']) $<HTMLInputElement>(id).addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement, f = input.files?.[0]
  input.value = ''
  if (f) analyzeFile(f)
})
$('flip').addEventListener('click', async () => {
  if (mode === 'clip') { run++; video.pause(); mic = 'off'; $('intro').hidden = false; status.textContent = ''; return startCamera() }
  if (mode !== 'camera') return
  facing = facing === 'environment' ? 'user' : 'environment'
  run++
  try { await openCamera(); beginCamera() } catch (e) { hint.hidden = false; hint.textContent = why(e) }
})
$('log').addEventListener('click', openLog)
$('settings').addEventListener('click', () => showSettings(settings, (s) => {
  settings = s
  localStorage.setItem('cat-ar-settings', JSON.stringify(s))
  engine = new BehaviorEngine(s)
  if (clip) { clip.result = interpretClip(clip.raw, s); clipLoop() } else render()
}, rec?.backend === 'webgpu' ? '이 기기에서는 GPU로 빠르게 인식하고 있어요.' : '이 기기에서는 CPU로 인식해서 눈 깜빡임을 실시간으로 보기 어려울 수 있어요. 찍어 둔 영상으로는 볼 수 있어요.'))
$('bubble').addEventListener('click', (e) => { e.stopPropagation(); if (out.interpretation) showDetail(out.interpretation as Interpretation, out.signals.unknown) })
stage.addEventListener('click', (e) => {
  const p = mode === 'camera' && (view?.cats.length ?? 0) > 1 ? overlay.toVideo(e.clientX, e.clientY) : null
  if (p) rec?.select(...p)
})
document.addEventListener('visibilitychange', () => { if (!document.hidden && mode === 'camera') video.play().catch(() => {}) })
Object.assign(window, { catAr: { overlay, state: () => ({ mode, out, view, eyeRate: eyeTimes.length, backend: rec?.backend }) } })
closeSheet()
render()

// 정적 호스팅에서도 여러 스레드를 쓰도록 필요한 헤더를 붙인다
if (!crossOriginIsolated && window.isSecureContext && 'serviceWorker' in navigator && import.meta.env.PROD)
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    if (!sessionStorage.getItem('coi')) { sessionStorage.setItem('coi', '1'); location.reload() }
  }).catch(() => {})
