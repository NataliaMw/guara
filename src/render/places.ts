import type { River } from '../sim/river.ts'
import type { Vec } from '../sim/vec.ts'
import { seededRandom } from '../sim/random.ts'

export type Spot = { x: number; y: number; turn: number }

export type Creek = { points: Vec[]; width: number }

export type Places = {
  hill: Vec | null
  chapel: Spot | null
  houses: (Spot & { inland: number })[]
  dugouts: Spot[]
  herons: Spot[]
  creeks: Creek[]
}

const bankAt = (river: River, station: number, side: number, inland: number): Spot => {
  const a = river.stations[station]
  const b = river.stations[Math.min(river.stations.length - 1, station + 1)]
  const flow = Math.atan2(b.y - a.y, b.x - a.x)
  const out = flow + (Math.PI / 2) * side
  let p = { x: a.x, y: a.y }
  for (let i = 0; i < 300 && river.distanceToBank(p) < inland; i++) p = { x: p.x + Math.cos(out) * 0.4, y: p.y + Math.sin(out) * 0.4 }
  return { ...p, turn: flow }
}

const stationNear = (river: River, y: number): number =>
  river.stations.reduce((best, s, i) => (Math.abs(s.y - y) < Math.abs(river.stations[best].y - y) ? i : best), 0)

const creekFrom = (river: River, station: number, side: number, turn: number): Creek => {
  const mouth = bankAt(river, station, side, -1)
  const out = mouth.turn + (Math.PI / 2) * side
  const points: Vec[] = [{ x: mouth.x, y: mouth.y }]
  let angle = out + turn
  for (let i = 0; i < 6; i++) {
    const last = points[points.length - 1]
    angle += Math.sin(i * 2.1 + station) * 0.45
    points.push({ x: last.x + Math.cos(angle) * 3.4, y: last.y + Math.sin(angle) * 3.4 })
  }
  return { points, width: 1.7 }
}

export const creekDistance = (creek: Creek, p: Vec): number => {
  let found = Infinity
  for (let i = 0; i + 1 < creek.points.length; i++) {
    const a = creek.points[i]
    const b = creek.points[i + 1]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
    const width = creek.width * (1 - (i + t) / creek.points.length)
    found = Math.min(found, Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t) - width)
  }
  return found
}

export const placesOf = (river: River, voyage: number): Places => {
  const random = seededRandom(1547 + voyage)
  const count = river.stations.length
  const herons = [0.3, 0.38, 0.52, 0.66, 0.8].map((share, i) =>
    bankAt(river, Math.floor(share * (count - 1)) + Math.floor(random() * 4), i % 2 ? 1 : -1, -0.2),
  )
  const creeks = [0.36, 0.47, 0.6, 0.72, 0.84].map((share, i) =>
    creekFrom(river, Math.floor(share * (count - 1)), i % 2 ? -1 : 1, (random() - 0.5) * 0.8),
  )
  const house = (y: number, side: number, inland: number) => ({ ...bankAt(river, stationNear(river, y), side, inland), inland })
  if (voyage === 0) {
    const houses = [-14, -5, 5, 13, 22].map((y, i) => house(y, 1, i % 2 ? 2.6 : 1.3))
    houses.push(house(1, 1, 7), house(17, 1, 8), house(-10, 1, 9))
    const hill = { x: -37, y: 38 }
    const dugouts = [bankAt(river, stationNear(river, 9), 1, -1.3), bankAt(river, stationNear(river, -2), -1, -1.2)]
    return { hill, chapel: { x: hill.x, y: hill.y, turn: -0.5 }, houses, dugouts, herons, creeks }
  }
  const at = voyage === 1 ? [96, 172] : [-4, 4]
  return {
    hill: null,
    chapel: null,
    houses: at.map((y, i) => house(y, i % 2 ? -1 : 1, 1.6)),
    dugouts: at.map((y, i) => bankAt(river, stationNear(river, y + 6), i % 2 ? -1 : 1, -1.2)),
    herons,
    creeks,
  }
}
