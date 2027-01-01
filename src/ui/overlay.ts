import type { Interpretation } from '../core/types'
import { SIGNAL_LABEL } from '../core/labels'
import type { View } from '../vision/pipeline'
import { ease, fit, placeBubble, type Side } from './layout'

const $ = <T extends Element>(id: string) => document.getElementById(id) as unknown as T
const ALERT = ['R01', 'R02', 'R03', 'R04', 'R05', 'R07', 'R08'], CALM = ['R09', 'R10', 'R11', 'R12', 'R17', 'R19']
const EYES = [4, 5, 6, 7, 36, 37, 38, 8, 9, 10, 11, 39, 40, 41], EARS = [[22, 23, 24, 25, 26], [27, 28, 29, 30, 31]]

/** 영상 위에 말풍선과 측정선을 그린다. 결과를 바꾸지 않고 보여주기만 한다. */
export class Overlay {
  private stage = $<HTMLElement>('stage')
  private canvas = $<HTMLCanvasElement>('lines')
  private bubble = $<HTMLButtonElement>('bubble')
  private tail = $<SVGElement>('b-tail')
  private meaning = $<HTMLElement>('b-meaning')
  private voice = $<HTMLElement>('b-voice')
  private evidence = $<HTMLElement>('b-evidence')
  private view: View | null = null
  private shown: Interpretation | null = null
  private key = ''
  private pos: { x: number; y: number; tx: number; ty: number } | null = null
  private side: Side | null = null
  private last = 0
  private size = { w: 0, h: 0 }
  mode: 'cover' | 'contain' = 'cover'
  /** 마지막으로 초당 그린 횟수(검증용) */
  frames = 0

  constructor() {
    const loop = (now: number) => {
      this.draw(now)
      requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
  }

  update(view: View | null, it: Interpretation | null) {
    this.view = view
    this.shown = it
    const key = it ? [it.ruleId, ...it.evidence].join() : ''
    if (key === this.key) return
    this.key = key
    if (!it) return
    this.meaning.textContent = it.meaning
    this.voice.textContent = it.translation ? `“${it.translation}”` : ''
    this.evidence.textContent = it.evidence.length ? `근거: ${it.evidence.map((s) => SIGNAL_LABEL[s]).join(', ')}` : ''
    this.bubble.dataset.mood = ALERT.includes(it.ruleId) ? 'alert' : CALM.includes(it.ruleId) ? 'calm' : 'plain'
    this.bubble.dataset.rule = it.ruleId
    this.bubble.hidden = false
    this.size = { w: this.bubble.offsetWidth, h: this.bubble.offsetHeight }
  }

  /** 화면에서 누른 곳을 영상 좌표로 바꾼다 */
  toVideo(clientX: number, clientY: number): [number, number] | null {
    const r = this.stage.getBoundingClientRect(), v = this.view
    return v ? fit(v.w, v.h, r.width, r.height, this.mode).inverse(clientX - r.left, clientY - r.top) : null
  }

  private draw(now: number) {
    this.frames++
    const dt = Math.min(100, now - this.last)
    this.last = now
    const sw = this.stage.clientWidth, sh = this.stage.clientHeight, v = this.view
    const visible = !!(v?.cat && this.shown)
    // 고양이를 잠깐 놓쳐도 해석이 남아 있는 1초 동안은 마지막 자리에 둔다
    const keep = !!this.shown && !!this.pos
    this.bubble.hidden = !visible && !keep
    this.tail.toggleAttribute('hidden', !visible && !keep)
    if (!this.shown) { this.pos = null; this.side = null }

    const c = this.canvas, dpr = Math.min(2, devicePixelRatio || 1)
    if (c.width !== Math.round(sw * dpr) || c.height !== Math.round(sh * dpr)) { c.width = Math.round(sw * dpr); c.height = Math.round(sh * dpr) }
    const g = c.getContext('2d')!
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, sw, sh)
    if (!v) return
    const f = fit(v.w, v.h, sw, sh, this.mode)
    this.lines(g, v, f)
    if (!visible) return

    const cat = f.rect(v.cat!), face = v.face ? f.rect(v.face) : null
    const p = placeBubble({ w: sw, h: sh, top: 52 }, cat, face, this.size, this.side)
    const jump = this.side !== p.side
    this.side = p.side
    const q = this.pos
    const x = q ? ease(q.x, p.x, dt, jump ? 140 : 90) : p.x, y = q ? ease(q.y, p.y, dt, jump ? 140 : 90) : p.y
    const vertical = p.side === 'top' || p.side === 'bottom'
    const tx = vertical ? p.tip : p.side === 'left' ? this.size.w : 0
    const ty = vertical ? (p.side === 'top' ? this.size.h : 0) : p.tip
    this.pos = { x, y, tx, ty }
    this.bubble.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
    const turn = { top: 0, right: 90, bottom: 180, left: -90 }[p.side]
    this.tail.style.transform = `translate(${(x + tx - 12).toFixed(1)}px, ${(y + ty - 12).toFixed(1)}px) rotate(${turn}deg) translateY(11px)`
  }

  private lines(g: CanvasRenderingContext2D, v: View, f: ReturnType<typeof fit>) {
    g.lineJoin = g.lineCap = 'round'
    if (v.cats.length > 1 && v.cat)
      for (const b of v.cats) {
        const r = f.rect(b)
        const mine = Math.abs(b.x1 - v.cat.x1) + Math.abs(b.y1 - v.cat.y1) < (v.w + v.h) * 0.03
        g.strokeStyle = mine ? '#ffd23f' : 'rgb(255 255 255 / 0.8)'
        g.lineWidth = mine ? 3 : 2
        g.setLineDash(mine ? [] : [6, 8])
        g.beginPath(); g.roundRect(r.x, r.y, r.w, r.h, 18); g.stroke()
      }
    g.setLineDash([])
    const line = (pts: readonly (readonly [number, number])[], w: number, color: string) => {
      g.beginPath()
      pts.forEach(([x, y], i) => { const [a, b] = f.point(x, y); i ? g.lineTo(a, b) : g.moveTo(a, b) })
      g.strokeStyle = color; g.lineWidth = w; g.stroke()
    }
    if (v.landmarks && v.eye.reason !== 'slow') {
      for (const e of EARS) line(e.map((i) => v.landmarks![i]), 2, 'rgb(255 210 63 / 0.85)')
      g.fillStyle = '#ffd23f'
      for (const i of EYES) { const [a, b] = f.point(...v.landmarks[i]); g.beginPath(); g.arc(a, b, 1.8, 0, 7); g.fill() }
    }
    if (v.body?.tailLine && v.body.tailLine.length > 1) line(v.body.tailLine, 4, 'rgb(255 210 63 / 0.9)')
  }
}
