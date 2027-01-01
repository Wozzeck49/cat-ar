import type { Ear, Posture, TailPos } from '../core/types'
/** 상태 칸 그림. 44×36 좌표계에 선으로만 그린다. */
const CAT: Record<Posture | 'NONE', string> = {
  STAND: '<path d="M8 14h20l4-6 2 3h4v7l-6 3v11M12 15v17M27 20v12M17 21v11M8 14c-4-2-4-7-3-10"/>',
  SIT: '<path d="M17 32h15V16l4-3V5l-4 3h-4l-4-3v9c-6 4-9 10-9 18zM15 32c-6 0-8-4-6-8"/>',
  LIE: '<path d="M6 30h32v-7l2-2v-9l-4 3h-3l-4-3v8c-10 0-20 0-23 10zM6 30c-3-1-4-4-2-7"/>',
  CROUCH: '<path d="M6 31h32M9 31c-2-10 4-16 13-15 6 0 9 3 10 7l2-2h5v6l-4 4M9 29c-4 0-6-2-5-6"/>',
  ARCH: '<path d="M10 32V20C12 6 26 6 29 17l3-4 2 2h4v6l-6 2v9M16 32v-8M26 32v-9M10 20C5 16 6 9 8 4"/>',
  NONE: '<path d="M8 14h20l4-6 2 3h4v7l-6 3v11M12 15v17M27 20v12M17 21v11" stroke-dasharray="2 6"/>',
}
const TAIL: Record<TailPos | 'NONE', string> = {
  T_UP: '<path d="M40 24H24c-4 0-6-4-6-9V7c0-4 5-4 6-1M30 24v8"/>',
  T_MID: '<path d="M40 17H24c-7 0-11 3-18 0M30 17v14"/>',
  T_DOWN: '<path d="M40 12H26c-6 0-9 6-10 13-1 5-5 6-9 4M32 12v19"/>',
  T_TUCK: '<path d="M40 11H20c-7 0-9 7-8 12 2 7 12 7 20 4M22 11v10"/>',
  NONE: '<path d="M40 17H24c-7 0-11 3-18 0" stroke-dasharray="2 6"/>',
}
const EAR: Record<Ear | 'NONE', string> = {
  E_FWD: '<path d="M10 30V6l9 8h6l9-8v24"/>',
  E_SIDE: '<path d="M12 30V20L2 12l15 1h10l15-1-10 8v10"/>',
  E_FLAT: '<path d="M12 31v-9L2 22l14-7h12l14 7-10 0v9"/>',
  NONE: '<path d="M10 30V6l9 8h6l9-8v24" stroke-dasharray="2 6"/>',
}
/** open: 0(감음)~1(뜸), null이면 안 보임 */
function eye(open: number | null): string {
  if (open === null) return '<path d="M5 18q17-16 34 0-17 16-34 0z" stroke-dasharray="2 6"/>'
  const h = Math.max(0, Math.min(1, open)) * 15
  const lid = `<path d="M5 18q17-${h.toFixed(1)} 34 0-17 ${h.toFixed(1)}-34 0z"/>`
  return h < 3 ? '<path d="M5 17q17 10 34 0"/>' : `${lid}<ellipse class="fill" cx="22" cy="18" rx="2.6" ry="${(h / 2.3).toFixed(1)}"/>`
}
const SOUND = { on: '<path d="M6 14v8h6l8 7V7l-8 7zM26 13q4 5 0 10M32 8q8 10 0 20"/>', idle: '<path d="M6 14v8h6l8 7V7l-8 7z"/>', off: '<path d="M6 14v8h6l8 7V7l-8 7zM27 13l10 10M37 13L27 23"/>' }
const svg = (d: string) => `<svg viewBox="0 0 44 36" aria-hidden="true">${d}</svg>`
export const icon = {
  posture: (p: Posture | null) => svg(CAT[p ?? 'NONE']),
  tail: (p: TailPos | null) => svg(TAIL[p ?? 'NONE']),
  ears: (p: Ear | null) => svg(EAR[p ?? 'NONE']),
  eyes: (o: number | null) => svg(eye(o)),
  sound: (k: keyof typeof SOUND) => svg(SOUND[k]),
}
