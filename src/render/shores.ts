import type { River } from '../sim/river.ts'
import { seededRandom, valueNoise } from '../sim/random.ts'
import { STRIDE } from './geometry.ts'
import { mangroveModel, HILL } from './models.ts'
import { creekDistance } from './places.ts'
import type { Places } from './places.ts'

export type Plant = { x: number; y: number; z: number; size: number; turn: number }

export const MANGROVE_SEEDS = [11, 23, 37]
export const OVERHANG = 1

let reaches: number[] | null = null

const reachOf = (data: Float32Array): number => {
  let reach = 0
  for (let i = 0; i < data.length; i += STRIDE) reach = Math.max(reach, Math.hypot(data[i], data[i + 2]))
  return reach
}

export const plantShores = (river: River, places?: Places): Plant[][] => {
  reaches ??= MANGROVE_SEEDS.map((seed, variant) => reachOf(mangroveModel(seed, variant)))
  const random = seededRandom(407)
  const lists: Plant[][] = [[], [], []]
  const { minX, minY, maxX, maxY } = river.bounds
  const step = 2.45
  for (let y = minY; y < maxY; y += step)
    for (let x = minX; x < maxX; x += step) {
      const p = { x: x + (random() - 0.5) * step * 1.4, y: y + (random() - 0.5) * step * 1.4 }
      const d = river.distanceToBank(p)
      const roll = random()
      const keep = d > 0.6 && d < 6 ? 0.7 : d >= 6 && d < 17 ? 0.8 : 0
      if (roll > keep || (d > 3 && valueNoise(p.x / 8, p.y / 8) < 0.3)) continue
      if (places && (cleared(places, p) || places.creeks.some((creek) => creekDistance(creek, p) < 1.2))) continue
      const variant = Math.min(2, Math.floor(valueNoise(p.x / 13 + 7, p.y / 13) * 2.4 + random() * 0.9))
      const wanted = d < 1.6 ? 0.55 + random() * 0.25 : 0.75 + random() * 0.5 + (d > 7 ? 0.25 : 0)
      const size = Math.min(wanted, (d + OVERHANG) / reaches[variant])
      if (size < 0.4) continue
      lists[variant].push({ x: p.x, y: Math.min(0.55, d * 0.15), z: -p.y, size, turn: random() * 6.28 })
    }
  return lists
}

const cleared = (places: Places, p: { x: number; y: number }): boolean => {
  const near = (q: { x: number; y: number }, r: number) => Math.hypot(p.x - q.x, p.y - q.y) < r
  if (places.houses.some((h) => near(h, 5))) return true
  if (places.herons.some((h) => near(h, 3.5))) return true
  if (!places.hill) return false
  return near(places.hill, HILL.radius + 3) || (p.x < -6 && p.y > -30 && p.y < 36)
}
