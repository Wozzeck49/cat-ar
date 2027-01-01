import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { seek } from '../src/ui/clip'

/** 이동 완료와 장면 표시를 따로 알리는 가짜 영상 */
function fakeVideo(withFrames = true) {
  const frames: (() => void)[] = []
  const v = { currentTime: 0, onseeked: null as null | (() => void), onerror: null, ...(withFrames ? { requestVideoFrameCallback: (f: () => void) => { frames.push(f); return 1 } } : {}) }
  return { v: v as unknown as HTMLVideoElement, seeked: () => v.onseeked?.(), frame: () => frames.splice(0).forEach((f) => f()) }
}
const settled = async (p: Promise<void>) => { let done = false; void p.then(() => { done = true }); await vi.advanceTimersByTimeAsync(0); return () => done }

describe('영상에서 장면 꺼내기', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('document', { hidden: false }) })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('이동이 끝났다는 신호만으로는 부족하고, 새 장면이 표시될 때까지 기다린다', async () => {
    const f = fakeVideo(), done = await settled(seek(f.v, 1.5))
    expect(f.v.currentTime).toBe(1.5)
    f.seeked()
    await vi.advanceTimersByTimeAsync(100)
    expect(done()).toBe(false)
    f.frame()
    await vi.advanceTimersByTimeAsync(0)
    expect(done()).toBe(true)
  })
  it('장면 신호가 먼저 와도 이동이 끝날 때까지 기다린다', async () => {
    const f = fakeVideo(), done = await settled(seek(f.v, 1))
    f.frame()
    await vi.advanceTimersByTimeAsync(100)
    expect(done()).toBe(false)
    f.seeked()
    await vi.advanceTimersByTimeAsync(0)
    expect(done()).toBe(true)
  })
  it('화면이 가려진 동안에는 멈춰 기다리고, 신호가 영영 없으면 1초 뒤에 넘어간다', async () => {
    vi.stubGlobal('document', { hidden: true })
    const f = fakeVideo(), done = await settled(seek(f.v, 1))
    f.seeked()
    await vi.advanceTimersByTimeAsync(5000)
    expect(done()).toBe(false)
    vi.stubGlobal('document', { hidden: false })
    await vi.advanceTimersByTimeAsync(1100)
    expect(done()).toBe(true)
  })
})
