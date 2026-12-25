import { heading, scale } from './vec.ts'
import type { Vec } from './vec.ts'
import { seededRandom } from './random.ts'

export type Gust = { x: number; y: number; radius: number; strength: number }

export type Wind = {
  velocity: (t: number) => Vec
  gusts: (t: number, around: Vec) => Gust[]
  at: (t: number, p: Vec) => Vec
}

const TILE = 90
const GUSTS = 9

const wrapAround = (v: number, centre: number): number => {
  const d = v - centre
  return centre + d - Math.round(d / TILE) * TILE
}

export const createWind = (seed: number, direction: number, speed: number): Wind => {
  const random = seededRandom(seed)
  const phaseA = random() * 6.28
  const phaseB = random() * 6.28
  const lean = (random() - 0.5) * 0.09
  const bases = Array.from({ length: GUSTS }, () => ({
    x: random() * TILE,
    y: random() * TILE,
    radius: 6 + random() * 8,
    strength: 0.18 + random() * 0.3,
  }))
  const velocity = (t: number): Vec => {
    const swing = lean + 0.05 * Math.sin(t / 17 + phaseA) + 0.03 * Math.sin(t / 7 + phaseB)
    return scale(heading(direction + swing), speed * (1 + 0.05 * Math.sin(t / 11 + phaseB)))
  }
  const gusts = (t: number, around: Vec): Gust[] => {
    const drift = scale(heading(direction + lean), speed * 0.8 * t)
    return bases.map((g) => ({
      x: wrapAround(g.x + drift.x, around.x),
      y: wrapAround(g.y + drift.y, around.y),
      radius: g.radius,
      strength: g.strength,
    }))
  }
  const at = (t: number, p: Vec): Vec => {
    const boost = gusts(t, p).reduce((sum, g) => {
      const d = Math.hypot(p.x - g.x, p.y - g.y) / g.radius
      return d < 1 ? sum + g.strength * (1 - d * d) : sum
    }, 0)
    return scale(velocity(t), 1 + Math.min(boost, 0.4))
  }
  return { velocity, gusts, at }
}
