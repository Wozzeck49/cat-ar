/** 소리 처리. 모두 순수 계산이다. */
export const RATE = 16000
/** 소리 모델이 한 번에 보는 길이(0.975초)와 재는 간격(0.25초) */
export const WINDOW = 15600, AUDIO_HOP = 4000

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/** 창함수를 씌운 sinc로 16kHz로 바꾼다. 같은 위상의 계수를 재사용해 빠르다. */
export function resample(x: Float32Array, from: number, to = RATE): Float32Array {
  if (from === to) return x
  const g = gcd(from, to), up = to / g, down = from / g
  const cut = Math.min(1, to / from) * 0.95, half = Math.ceil(16 / cut)
  const kernels = Array.from({ length: up }, (_, p) => {
    const frac = ((p * down) % up) / up
    const k = new Float32Array(2 * half)
    let sum = 0
    for (let j = 0; j < k.length; j++) {
      const d = j - half + 1 - frac, a = Math.PI * d * cut
      k[j] = Math.abs(d) >= half ? 0 : (a === 0 ? 1 : Math.sin(a) / a) * (0.5 + 0.5 * Math.cos((Math.PI * d) / half))
      sum += k[j]
    }
    return k.map((v) => v / sum)
  })
  const out = new Float32Array(Math.floor((x.length * up) / down))
  for (let i = 0; i < out.length; i++) {
    const base = Math.floor((i * down) / up) - half + 1, k = kernels[i % up]
    let s = 0
    for (let j = Math.max(0, -base), e = Math.min(k.length, x.length - base); j < e; j++) s += x[base + j] * k[j]
    out[i] = s
  }
  return out
}

const FRAME = 1024, HOP = 160, F_MIN = 200, F_MAX = 1400

/** YIN 방식 음높이. 울림소리가 아니면 null. */
export function pitchAt(x: Float32Array, start: number): number | null {
  const n = FRAME / 2, tMax = Math.floor(RATE / F_MIN), tMin = Math.floor(RATE / F_MAX)
  if (start + n + tMax + 1 > x.length) return null
  let e = 0
  for (let i = 0; i < n; i++) e += x[start + i] ** 2
  if (e / n < 1e-6) return null
  const d = new Float32Array(tMax + 2)
  let run = 0
  d[0] = 1
  for (let t = 1; t <= tMax + 1; t++) {
    let s = 0
    for (let i = 0; i < n; i++) { const v = x[start + i] - x[start + i + t]; s += v * v }
    run += s
    d[t] = run > 0 ? (s * t) / run : 1
  }
  for (let t = Math.max(2, tMin); t <= tMax; t++) {
    if (d[t] >= 0.15) continue
    while (t < tMax && d[t + 1] < d[t]) t++
    const a = d[t - 1], b = d[t], c = d[t + 1], k = a + c - 2 * b
    return RATE / (t + (k > 0 ? (a - c) / (2 * k) : 0))
  }
  return null
}

/**
 * 가장 긴 울림 구간의 음높이가 처음보다 끝에서 얼마나 변했는지(끝/처음 - 1).
 * 소리가 창 안에서 끝났을 때만 잰다. 아직 이어지면 null이다.
 */
export function meowGlide(x: Float32Array): number | null {
  const f: (number | null)[] = []
  for (let s = 0; s + FRAME <= x.length; s += HOP) f.push(pitchAt(x, s))
  let best: [number, number] | null = null
  for (let i = 0; i < f.length; i++) {
    if (f[i] === null) continue
    let j = i
    // 옥타브 튐이나 끊김이 나오면 같은 소리로 잇지 않는다
    while (j + 1 < f.length && f[j + 1] !== null && Math.abs(Math.log2(f[j + 1]! / f[j]!)) < 0.25) j++
    if (!best || j - i > best[1] - best[0]) best = [i, j]
    i = j
  }
  if (!best || best[1] - best[0] < 20 || best[1] > f.length - 5 || best[0] < 1) return null
  const seg = f.slice(best[0], best[1] + 1) as number[]
  const k = Math.max(3, Math.round(seg.length * 0.2))
  const med = (a: number[]) => [...a].sort((p, q) => p - q)[a.length >> 1]
  return med(seg.slice(-k)) / med(seg.slice(0, k)) - 1
}
