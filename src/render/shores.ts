import type { River } from '../sim/river.ts'
import { seededRandom } from '../sim/random.ts'

export type Plant = { x: number; y: number; z: number; size: number; turn: number }

export const plantShores = (river: River): Plant[][] => {
  const random = seededRandom(407)
  const lists: Plant[][] = [[], [], []]
  const { minX, minY, maxX, maxY } = river.bounds
  const step = 2.45
  for (let y = minY; y < maxY; y += step)
    for (let x = minX; x < maxX; x += step) {
      const p = { x: x + (random() - 0.5) * step * 1.4, y: y + (random() - 0.5) * step * 1.4 }
      const d = river.distanceToBank(p)
      const roll = random()
      const keep = d > 1.1 && d < 6 ? 0.62 : d >= 6 && d < 17 ? 0.78 : d >= 0.3 && d <= 1.1 ? 0.18 : 0
      if (roll > keep) continue
      const size = d < 1.1 ? 0.55 + random() * 0.2 : 0.75 + random() * 0.5 + (d > 7 ? 0.25 : 0)
      lists[Math.floor(random() * 3)].push({ x: p.x, y: Math.min(0.55, d * 0.15), z: -p.y, size, turn: random() * 6.28 })
    }
  return lists
}
