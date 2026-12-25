export const SCALES = [1.5, 1.25, 1.1, 1, 0.85, 0.72] as const

const WINDOW_MS = 500
const SLOW_MS = 19.5
const SMOOTH_MS = 17.6
const SMOOTH_BEFORE_SHARPENING_MS = 6000
const SMOOTH_BEFORE_RETRYING_MS = 30000
const COMFORTABLE_PIXELS = 1_300_000
const SETTLING_FRAMES = 2
const PAUSE_MS = 4000

export type Governor = {
  scale: () => number
  fit: (width: number, height: number, deviceRatio: number) => void
  observe: (elapsedMs: number) => boolean
}

export const createGovernor = (): Governor => {
  let level = 0
  let sharpest = 0
  let ratio = 1
  let fitted = false
  let settling = SETTLING_FRAMES
  let smoothFor = 0
  let frames: number[] = []
  let spent = 0

  const clear = () => {
    frames = []
    spent = 0
    settling = SETTLING_FRAMES
  }

  const effective = (index: number) => Math.min(ratio, SCALES[index])

  const coarser = (median: number): boolean => {
    const wanted = effective(level) * Math.max(0.7, Math.sqrt(16.7 / median))
    let next = level
    while (next < SCALES.length - 1 && effective(next) > wanted) next += 1
    if (next === level) return false
    sharpest = Math.max(sharpest, level + 1)
    level = next
    return true
  }

  const sharper = (): boolean => {
    const needed = level > sharpest ? SMOOTH_BEFORE_SHARPENING_MS : SMOOTH_BEFORE_RETRYING_MS
    if (level === 0 || smoothFor < needed || effective(level - 1) === effective(level)) return false
    level -= 1
    return true
  }

  return {
    scale: () => effective(level),
    fit: (width, height, deviceRatio) => {
      ratio = deviceRatio
      if (fitted) return clear()
      fitted = true
      const found = SCALES.findIndex((_, i) => width * height * effective(i) ** 2 <= COMFORTABLE_PIXELS)
      level = found < 0 ? SCALES.length - 1 : found
      clear()
    },
    observe: (elapsed) => {
      if (elapsed > PAUSE_MS) {
        clear()
        return false
      }
      if (settling > 0) {
        settling -= 1
        return false
      }
      frames.push(elapsed)
      spent += elapsed
      if (spent < WINDOW_MS) return false
      const median = frames.sort((a, b) => a - b)[frames.length >> 1]
      smoothFor = median <= SMOOTH_MS ? smoothFor + spent : 0
      frames = []
      spent = 0
      const changed = median > SLOW_MS ? coarser(median) : sharper()
      if (changed) {
        smoothFor = 0
        clear()
      }
      return changed
    },
  }
}
