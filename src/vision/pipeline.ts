import type { Measurement } from '../core/types'
import type { BodyReader, BodyReading } from './body'
import {
  area, bounds, classifyEars, disagreement, earGeometry, expand, eyeOpenness, eyePeak, FACE, height, iou, readEyes, width,
  type Box, type FaceLandmarks,
} from './geometry'
import { backgroundShift, Cropper, type Source } from './image'
import type { Detection, Detector, FaceLocator, FaceMesh } from './models'

export interface Models {
  detector: Detector
  locator: FaceLocator
  mesh: FaceMesh
  body: BodyReader | null
}

/** 화면에 그릴 값. 좌표는 입력 영상의 픽셀이다. */
export interface View {
  w: number
  h: number
  cats: Box[]
  cat: Box | null
  face: Box | null
  landmarks: FaceLandmarks['pts'] | null
  eye: { openness: number | null; reason: 'closer' | 'hidden' | 'turned' | 'slow' | null }
  earAngle: number | null
  body: BodyReading | null
  bodyReady: boolean
}

export interface FrameResult {
  measurements: Measurement[]
  view: View
}

const ACQUIRE = 0.5, KEEP = 0.35
const FULL_SCAN_MS = 1000
/** 고양이가 화면에서 이보다 작으면 그 부분만 확대해 다시 본다 */
const ZOOM_BELOW = 0.5
const GW = 64, GH = 36
/** 배경이 이만큼(화면 폭 대비) 움직이면 꼬리 움직임을 재지 않는다 */
const SHAKE = 0.03

/** 영상 한 장 → 측정값. 이전 장의 위치만 기억하고, 해석에는 관여하지 않는다. */
export class Pipeline {
  private cat: Detection | null = null
  private track = 0
  private lastSeen = -Infinity
  private lastFull = -Infinity
  private cats: Box[] = []
  private mesh: FaceLandmarks | null = null
  private bodyView: BodyReading | null = null
  private grayCrop = new Cropper(GW, GH)
  private gray: Uint8Array | null = null
  private tap: { x: number; y: number } | null = null

  private lastMesh = -Infinity

  constructor(private m: Models) {}

  reset() {
    this.cat = null
    this.track = 0
    this.lastSeen = this.lastFull = this.lastMesh = -Infinity
    this.cats = []
    this.mesh = null
    this.bodyView = null
    this.gray = null
    this.tap = null
  }

  /** 누른 위치의 고양이로 바꾼다 */
  select(x: number, y: number) {
    this.tap = { x, y }
    this.lastFull = -Infinity
  }

  get hasFace() {
    return this.mesh !== null
  }

  /** eco: 느린 기기의 실시간 모드. 깜빡임은 어차피 볼 수 없으니 얼굴은 0.6초마다만 재고 추적에 힘을 쓴다. */
  async frame(src: Source, w: number, h: number, t: number, detect: boolean, eco = false): Promise<FrameResult> {
    const out: Measurement[] = []
    if (detect) await this.findCat(src, w, h, t)
    const face = !eco || t - this.lastMesh >= 600
    if (face) this.lastMesh = t
    const eyes = face ? await this.readFace(src, w, h, detect) : null
    if (detect) {
      const shake = this.shake(src, w, h)
      const body = this.cat && this.m.body ? await this.m.body.read(src, this.cat, w, h) : null
      this.bodyView = body
      const f = this.mesh
      out.push({
        kind: 'vision', t, cats: this.cat ? Math.max(1, this.cats.length) : 0, track: this.track,
        posture: body?.posture ?? null,
        tailPos: body?.tailPos ?? null,
        tailTip: shake > SHAKE ? null : body?.tailTip ?? null,
        // 꼬리 부풀림은 맞는지 확인할 영상이 없어 아직 쓰지 않는다(준비 중)
        tailWidth: null,
        ears: f ? classifyEars(f) : null,
      })
    }
    out.push({ kind: 'eye', t, openness: eyes && 'openness' in eyes ? eyes.openness : null })
    const f = this.mesh
    return {
      measurements: out,
      view: {
        w, h, cats: this.cats, cat: this.cat?.box ?? null, face: f ? bounds(f.pts) : null, landmarks: f?.pts ?? null,
        eye: { openness: f && eyes && 'openness' in eyes ? eyeOpenness(f.pts) : null, reason: eco && f ? 'slow' : eyes && 'reason' in eyes ? eyes.reason : f ? null : 'hidden' },
        earAngle: f ? (earGeometry(f.pts).angles[0] + earGeometry(f.pts).angles[1]) / 2 : null,
        body: this.bodyView, bodyReady: this.m.body !== null,
      },
    }
  }

  private async findCat(src: Source, w: number, h: number, t: number) {
    const whole = { x1: 0, y1: 0, x2: w, y2: h }
    const prev = this.cat
    const small = prev && Math.max(width(prev.box) / w, height(prev.box) / h) < ZOOM_BELOW
    const full = !small || t - this.lastFull >= FULL_SCAN_MS

    let found: Detection | null = null
    if (full) {
      this.lastFull = t
      const all = await this.m.detector.run(src, whole, KEEP)
      this.cats = all.filter((d) => d.score >= ACQUIRE).map((d) => d.box)
      const sure = all.filter((d) => d.score >= ACQUIRE)
      const tap = this.tap
      this.tap = null
      if (tap) found = sure.find((d) => tap.x >= d.box.x1 && tap.x <= d.box.x2 && tap.y >= d.box.y1 && tap.y <= d.box.y2) ?? null
      if (found && prev && iou(found.box, prev.box) < 0.3) this.track++
      if (!found && prev) {
        const near = all.map((d) => ({ d, o: iou(d.box, prev.box) })).sort((a, b) => b.o - a.o)[0]
        if (near && near.o > 0.15) found = near.d
        // 한 마리뿐이면 빠르게 움직여 겹치지 않아도 같은 고양이로 본다
        else if (sure.length === 1) found = sure[0]
      }
      if (!found && sure.length) {
        found = sure.reduce((a, b) => (area(b.box) > area(a.box) ? b : a))
        if (prev || t - this.lastSeen < 1000) this.track++
      }
    }
    const base = found?.box ?? (full ? null : prev!.box)
    if (base && Math.max(width(base) / w, height(base) / h) < ZOOM_BELOW) {
      const side = Math.max(width(base), height(base)) * 1.7
      const cx = (base.x1 + base.x2) / 2, cy = (base.y1 + base.y2) / 2
      const region = { x1: Math.floor(Math.max(0, cx - side / 2)), y1: Math.floor(Math.max(0, cy - side / 2)), x2: Math.floor(Math.min(w, cx + side / 2)), y2: Math.floor(Math.min(h, cy + side / 2)) }
      const near = (await this.m.detector.run(src, region, KEEP)).map((d) => ({ d, o: iou(d.box, base) })).sort((a, b) => b.o - a.o)[0]
      if (near && near.o > 0.3) found = near.d
    }
    this.cat = found
    if (found) this.lastSeen = t
    else this.mesh = null
  }

  /** 얼굴을 새로 찾을 때는 두 번 재어 서로 맞을 때만 믿는다. 그 뒤에는 이전 위치를 따라간다. */
  private async readFace(src: Source, w: number, h: number, mayAcquire: boolean) {
    if (!this.cat) return null
    if (this.mesh) {
      const next = await this.m.mesh.run(src, expand(bounds(this.mesh.pts), 0.2, w, h))
      this.mesh = next && eyePeak(next) >= FACE.minEyePeak ? next : null
    }
    if (!this.mesh && mayAcquire) {
      const face = await this.m.locator.run(src, expand(this.cat.box, 0.1, w, h))
      const a = await this.m.mesh.run(src, expand(face, 0.2, w, h))
      const b = a && eyePeak(a) > FACE.minEyePeak / 2 ? await this.m.mesh.run(src, expand(bounds(a.pts), 0.2, w, h)) : null
      if (a && b && eyePeak(b) >= FACE.minEyePeak && disagreement(b.pts, a.pts) < FACE.maxDisagreement) this.mesh = b
    }
    return this.mesh ? readEyes(this.mesh) : null
  }

  private shake(src: Source, w: number, h: number): number {
    const g = this.grayCrop.gray(src, { x1: 0, y1: 0, x2: w, y2: h })
    const prev = this.gray
    this.gray = g
    if (!prev || !this.cat) return 0
    const b = this.cat.box
    return backgroundShift(prev, g, GW, GH, { x1: (b.x1 / w) * GW, y1: (b.y1 / h) * GH, x2: (b.x2 / w) * GW, y2: (b.y2 / h) * GH })
  }
}
