import { valueNoise } from './random.ts'
import type { Vec } from './vec.ts'

export type Station = { x: number; y: number; half: number }

export type River = {
  stations: Station[]
  distanceToBank: (p: Vec) => number
  flowDirection: (p: Vec) => Vec
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
}

const catmull = (a: number, b: number, c: number, d: number, t: number): number =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)

const smoothStations = (controls: readonly Station[], perSpan: number): Station[] => {
  const out: Station[] = []
  for (let i = 0; i < controls.length - 1; i++) {
    const [a, b, c, d] = [controls[Math.max(0, i - 1)], controls[i], controls[i + 1], controls[Math.min(controls.length - 1, i + 2)]]
    for (let k = 0; k < perSpan; k++) {
      const t = k / perSpan
      out.push({
        x: catmull(a.x, b.x, c.x, d.x, t),
        y: catmull(a.y, b.y, c.y, d.y, t),
        half: catmull(a.half, b.half, c.half, d.half, t),
      })
    }
  }
  out.push(controls[controls.length - 1])
  return out
}

const nearest = (stations: Station[], p: Vec): { gap: number; index: number } => {
  let gap = Infinity
  let index = 0
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i]
    const b = stations[i + 1]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
    const d = Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t) - (a.half + (b.half - a.half) * t)
    if (d < gap) {
      gap = d
      index = i
    }
  }
  return { gap, index }
}

export const createRiver = (controls: readonly Station[]): River => {
  const stations = smoothStations(controls, 10)
  const ragged = (p: Vec): number =>
    (valueNoise(p.x / 6, p.y / 6) - 0.5) * 2.6 + (valueNoise(p.x / 2.1 + 40, p.y / 2.1) - 0.5) * 0.9
  const pad = 60
  const xs = stations.map((s) => s.x)
  const ys = stations.map((s) => s.y)
  return {
    stations,
    distanceToBank: (p) => nearest(stations, p).gap + ragged(p),
    flowDirection: (p) => {
      const { index } = nearest(stations, p)
      const a = stations[index]
      const b = stations[index + 1]
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
      return { x: (b.x - a.x) / len, y: (b.y - a.y) / len }
    },
    bounds: {
      minX: Math.min(...xs) - pad,
      minY: Math.min(...ys) - pad,
      maxX: Math.max(...xs) + pad,
      maxY: Math.max(...ys) + pad,
    },
  }
}
