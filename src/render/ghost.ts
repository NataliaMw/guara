import { valueNoise } from '../sim/random.ts'
import type { Sample } from '../sim/voyage.ts'

const BEHIND = 34
const AHEAD = 6
const WIDTH = 0.2

export const ghostFoam = (path: Sample[], time: number): number[] => {
  const next = path.findIndex(([t]) => t > time)
  if (next < 1) return []
  const from = Math.max(0, next - BEHIND)
  const to = Math.min(path.length - 1, next + AHEAD)
  const points: number[] = []
  const edge = (i: number, side: number) => {
    const [, x, y] = path[i]
    const [, ax, ay] = path[Math.max(0, i - 1)]
    const [, bx, by] = path[Math.min(path.length - 1, i + 1)]
    const length = Math.hypot(bx - ax, by - ay) || 1
    const taper = Math.sin((Math.PI * (i - from)) / Math.max(1, to - from))
    const width = WIDTH * taper * (0.4 + valueNoise(x * 1.7, y * 1.7))
    const wander = (valueNoise(x * 0.6, y * 0.6) - 0.5) * 0.7
    const nx = -(by - ay) / length
    const ny = (bx - ax) / length
    return [x + nx * (side * width + wander), -(y + ny * (side * width + wander)), 0.6 * taper]
  }
  for (let i = from; i < to; i++)
    for (const [j, side] of [[i, -1], [i, 1], [i + 1, 1], [i, -1], [i + 1, 1], [i + 1, -1]]) points.push(...edge(j, side))
  return points
}
