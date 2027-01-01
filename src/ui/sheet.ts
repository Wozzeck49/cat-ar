import { CHANNEL_LABEL, GRADE_LABEL, REFS, SIGNAL_LABEL } from '../core/labels'
import { RULES } from '../core/rules'
import type { Channel, Interpretation } from '../core/types'

const dialog = document.getElementById('sheet') as HTMLDialogElement
const body = document.getElementById('sheet-body')!
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

function open(html: string) {
  body.innerHTML = html
  if (!dialog.open) dialog.showModal()
  body.focus({ preventScroll: true })
  dialog.scrollTop = 0
}
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close() })
export const closeSheet = () => dialog.close()

/** 어떤 신호와 규칙으로 나온 결론인지 보여준다 */
export function showDetail(it: Interpretation, unknown: Iterable<Channel> = []) {
  const rule = RULES.find((r) => r.id === it.ruleId)!
  const cond = rule.when.map((g) => g.map((s) => SIGNAL_LABEL[s]).join(' 또는 ')).join(' + ') + (rule.calm ? ' + 불안 신호 없음' : '')
  const missing = [...unknown].map((c) => CHANNEL_LABEL[c])
  open(`<h2>${esc(it.meaning)}</h2>
    ${it.translation ? `<p>고양이 말로 옮기면 “${esc(it.translation)}”</p>` : ''}
    <h3>본 신호</h3><p>${it.evidence.length ? it.evidence.map((s) => SIGNAL_LABEL[s]).join(', ') : '결론을 낼 만한 신호가 아직 없어요'}</p>
    <h3>적용한 규칙 ${it.ruleId}</h3><p>${cond || '다른 규칙에 하나도 맞지 않을 때'}</p>
    <h3>근거 수준${it.grade === '-' ? '' : ` ${it.grade}`}</h3><p>${GRADE_LABEL[it.grade]}</p>
    ${it.refs.length ? `<ul>${it.refs.map((n) => `<li><a href="${REFS[n].url}" target="_blank" rel="noopener">${esc(REFS[n].title)}</a></li>`).join('')}</ul>` : ''}
    <h3>이렇게 해 보세요</h3><p>${esc(it.tip)}</p>
    ${missing.length ? `<h3>확인하지 못한 것</h3><p>${missing.join(', ')}</p>` : ''}
    <p class="fine">행동을 바탕으로 한 추정이에요. 신호가 같으면 결론도 늘 같지만, 거리나 조명에 따라 읽어 낸 신호가 달라질 수 있어요.</p>`)
}

export interface LogItem { label: string; it: Interpretation; unknown: Channel[]; seek?: () => void }

export function showLog(items: readonly LogItem[], note: string) {
  if (!items.length) return open(`<h2>기록</h2><p>${note}</p>`)
  open(`<h2>기록</h2><p>${note}</p><ul class="entries">${items.map((x, i) =>
    `<li><button data-i="${i}"><time>${x.label}</time><span>${esc(x.it.meaning)}</span><small>${x.it.evidence.map((s) => SIGNAL_LABEL[s]).join(', ') || '신호 부족'}</small></button></li>`).join('')}</ul>`)
  body.querySelectorAll<HTMLButtonElement>('.entries button').forEach((b) => b.addEventListener('click', () => {
    const x = items[+b.dataset.i!]
    if (x.seek) { x.seek(); closeSheet() } else showDetail(x.it, x.unknown)
  }))
}

export interface Settings { earsDisabled: boolean; tailDisabled: boolean }

export function showSettings(s: Settings, onChange: (s: Settings) => void, info: string) {
  open(`<h2>설정</h2>
    <label class="switch">귀가 접힌 고양이예요<small>귀 모양을 해석에 쓰지 않아요</small><input type="checkbox" id="s-ears" ${s.earsDisabled ? 'checked' : ''}></label>
    <label class="switch">꼬리가 짧거나 없어요<small>꼬리를 해석에 쓰지 않아요</small><input type="checkbox" id="s-tail" ${s.tailDisabled ? 'checked' : ''}></label>
    <h3>개인정보</h3><p>영상과 소리는 이 기기 안에서만 분석해요. 기록은 이 화면을 닫으면 사라져요.</p>
    <h3>인식 기술</h3><p>${esc(info)}</p>
    <ul><li>고양이 찾기: RF-DETR Seg Nano, Apache 2.0</li>
    <li>얼굴 48점: Hugo Cornellier와 CatFLW 연구진, CC BY-NC 4.0 (비상업용)</li>
    <li>자세와 꼬리: RTMPose-m AP-10K(OpenMMLab), Apache 2.0</li>
    <li>소리: YAMNet, Apache 2.0</li></ul>
    <h3>준비 중인 신호</h3><p>웅크림, 등 세움, 말아 넣은 꼬리, 부풀린 꼬리는 정확도를 아직 확인하지 못해 알려드리지 않아요.</p>`)
  for (const [id, k] of [['s-ears', 'earsDisabled'], ['s-tail', 'tailDisabled']] as const)
    (document.getElementById(id) as HTMLInputElement).addEventListener('change', (e) => { s = { ...s, [k]: (e.target as HTMLInputElement).checked }; onChange(s) })
}
