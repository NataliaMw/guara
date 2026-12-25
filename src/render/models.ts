import { Builder, MAT, arc, circle } from './geometry.ts'
import { BOARD_LENGTH, DECK, MAST_HEIGHT, MAST_X } from './shape.ts'
import { BOARDS } from '../sim/raft.ts'
import { seededRandom } from '../sim/random.ts'
import type { Random } from '../sim/random.ts'
import { add3, mul3, norm3 } from './math.ts'
import type { Vec3 } from './math.ts'

const LOG_Y = 0.06

const LOGS = [
  { z: 0, r: 0.32, aft: -5.75, fore: 6.25 },
  { z: 0.62, r: 0.31, aft: -5.55, fore: 5.6 },
  { z: 1.23, r: 0.31, aft: -5.35, fore: 5.05 },
  { z: 1.84, r: 0.31, aft: -5.05, fore: 4.4 },
  { z: 2.43, r: 0.27, aft: -4.4, fore: 3.35 },
]

export const logPlaces = LOGS.flatMap((log) => (log.z === 0 ? [log] : [log, { ...log, z: -log.z }]))

const BEAMS = [2.25, -0.25, -2.35]

const addLog = (b: Builder, random: Random, z: number, r: number, aft: number, fore: number): void => {
  const phase = random() * 6
  const steps = 22
  const path: Vec3[] = Array.from({ length: steps + 1 }, (_, i) => {
    const x = aft + ((fore - aft) * i) / steps
    return [x, LOG_Y + Math.sin(x * 0.7 + phase) * 0.012, z + Math.sin(x * 0.45 + phase * 2) * 0.022]
  })
  const radius = (t: number) => {
    const point = 1 - 0.42 * Math.max(0, (t - 0.88) / 0.12) ** 2
    const stern = 1 - 0.12 * Math.max(0, (0.06 - t) / 0.06)
    return r * point * stern * (1 + 0.025 * Math.sin(t * 31 + phase) + 0.018 * Math.sin(t * 73 + phase))
  }
  b.tube(path, radius, 18, MAT.balsa, MAT.endGrain)
}

const addLashing = (b: Builder, x: number, z: number, r: number): void => {
  for (const offset of [-0.075, 0, 0.075]) {
    b.tube(circle([x + offset, LOG_Y, z], r + 0.018, 'x', 0.15, Math.PI - 0.15, 10), () => 0.028, 5, MAT.sisal, null)
  }
  for (const turn of [-1, 1]) {
    b.tube(
      [[x - 0.17, DECK - 0.02, z - 0.1 * turn], [x, DECK + 0.2, z], [x + 0.17, DECK - 0.02, z + 0.1 * turn]],
      () => 0.024,
      5,
      MAT.sisal,
    )
  }
}

export const raftModel = (): Float32Array => {
  const b = new Builder()
  const random = seededRandom(1736)
  for (const log of logPlaces) addLog(b, random, log.z, log.r, log.aft, log.fore)
  for (const x of BEAMS) {
    const reach = x > 1 ? 2.55 : 2.75
    b.tube([[x, DECK + 0.05, -reach], [x + 0.03, DECK + 0.07, 0], [x - 0.02, DECK + 0.05, reach]], () => 0.11, 10, MAT.wood, MAT.endGrain)
    for (const log of logPlaces) addLashing(b, x, log.z, log.r)
  }
  BOARDS.forEach((board) => {
    const z = -board.y
    for (const side of [-1, 1]) b.blob([board.x + side * 0.42, DECK - 0.01, z], [0.09, 0.07, 0.19], 0.5, 10, 6, MAT.wood)
    for (const side of [-1, 1]) {
      b.tube([[board.x - 0.45, DECK + 0.03, z + side * 0.13], [board.x + 0.45, DECK + 0.03, z + side * 0.13]], () => 0.035, 6, MAT.wood, MAT.endGrain)
    }
  })
  for (const side of [-1, 1]) {
    b.tube([[MAST_X, DECK - 0.1, side * 1.5], [MAST_X, MAST_HEIGHT * 0.55, side * 0.72], [MAST_X, MAST_HEIGHT + 0.15, -side * 0.09]], (t) => 0.1 - t * 0.04, 10, MAT.wood, MAT.endGrain)
    b.tube(circle([MAST_X, DECK + 0.1, side * 1.46], 0.14, 'y', 0, Math.PI * 2, 12), () => 0.035, 5, MAT.sisal, null)
  }
  for (let i = 0; i < 6; i++) {
    b.tube(circle([MAST_X, MAST_HEIGHT - 0.14 + i * 0.045, 0], 0.13 - i * 0.006, 'y', 0, Math.PI * 2, 10), () => 0.022, 5, MAT.sisal, null)
  }
  for (const [x, z] of [[1.15, -2.05], [1.55, -1.75]]) {
    b.blob([x, DECK + 0.24, z], [0.25, 0.27, 0.25], 1, 16, 10, MAT.clay)
    b.tube([[x, DECK + 0.45, z], [x, DECK + 0.62, z]], (t) => 0.11 + t * 0.03, 12, MAT.clay)
  }
  for (let i = 0; i < 4; i++) {
    b.tube(circle([1.3, DECK + 0.04 + i * 0.045, 1.85], 0.34 - i * 0.03, 'y', 0, Math.PI * 2, 18), () => 0.035, 5, MAT.sisal, null)
  }
  for (let i = 0; i < 9; i++) {
    const z = -0.95 + i * 0.235
    b.tube([[-3.95 + random() * 0.1, DECK + 0.015, z], [-2.55 - random() * 0.1, DECK + 0.015, z]], () => 0.075, 7, MAT.cane)
  }
  b.tube([[-4.1, DECK + 0.12, 2.25], [-1.9, DECK + 0.14, 2.3]], () => 0.045, 6, MAT.wood)
  b.blob([-1.62, DECK + 0.14, 2.3], [0.34, 0.035, 0.14], 1, 12, 8, MAT.wood)
  return b.build()
}

const boardOutline = (): [number, number][] => {
  const half = 0.45
  const notches = 10
  const side = (direction: number): [number, number][] => {
    const points: [number, number][] = [[direction * half * 0.72, 0.02], [direction * half * 0.95, 0.16]]
    for (let i = 0; i < notches; i++) {
      const y = 0.45 + i * 0.235
      points.push([direction * half, y - 0.055], [direction * (half - 0.1), y], [direction * half, y + 0.022])
    }
    points.push([direction * half * 0.95, BOARD_LENGTH - 0.14], [direction * half * 0.5, BOARD_LENGTH])
    return points
  }
  return [...side(1), ...side(-1).reverse()]
}

export const boardModel = (): Float32Array => {
  const b = new Builder()
  b.extrude(boardOutline(), 0.17, MAT.hardwood)
  b.tube(circle([0, BOARD_LENGTH + 0.13, 0], 0.22, 'z', 0, Math.PI * 2, 18), () => 0.058, 7, MAT.sisal, null)
  for (const offset of [-0.03, 0.03, 0.09]) {
    b.tube(circle([0, BOARD_LENGTH - 0.14 + offset, 0], 0.2, 'y', 0, Math.PI * 2, 14), () => 0.036, 5, MAT.sisal, null)
  }
  return b.build()
}

export const baleModel = (): Float32Array => {
  const b = new Builder()
  b.blob([0, 0.45, 0], [0.62, 0.46, 0.52], 0.45, 24, 16, MAT.bale, 0.025)
  for (const x of [-0.3, 0.25]) {
    const band: Vec3[] = circle([x, 0.45, 0], 1, 'x', 0, Math.PI * 2, 28).map(([px, py, pz]) => {
      const bend = (v: number) => Math.sign(v) * Math.abs(v) ** 0.45
      return [px, 0.45 + bend(py - 0.45) * 0.47, bend(pz) * 0.53]
    })
    b.tube(band, () => 0.028, 5, MAT.sisal, null)
  }
  return b.build()
}

const addShell = (b: Builder, random: Random, at: Vec3, size: number): void => {
  b.blob(at, [size, size * 0.62, size * 0.85], 1, 10, 7, MAT.shell, 0.18)
  for (let i = 0; i < 7; i++) {
    const out = norm3([random() - 0.5, random() * 0.7, random() - 0.5])
    b.tube([add3(at, mul3(out, size * 0.5)), add3(at, mul3(out, size * 1.45))], (t) => size * 0.17 * (1 - t) + 0.006, 5, MAT.shell)
  }
}

export const basketModel = (): Float32Array => {
  const b = new Builder()
  const random = seededRandom(91)
  b.tube([[0, 0, 0], [0, 0.55, 0]], (t) => 0.42 + t * 0.12, 22, MAT.basket)
  b.tube(circle([0, 0.56, 0], 0.55, 'y', 0, Math.PI * 2, 24), () => 0.05, 6, MAT.sisal, null)
  for (let i = 0; i < 17; i++) {
    const a = random() * 6.28
    const r = Math.sqrt(random()) * 0.38
    addShell(b, random, [Math.cos(a) * r, 0.6 + (0.38 - r) * 0.45 + random() * 0.05, Math.sin(a) * r], 0.13 + random() * 0.05)
  }
  return b.build()
}

const CROWNS = [
  { height: 1.7, spread: 1.95, clumps: 12, rise: 0.4, roots: 7, leaves: 19, lift: 0.6 },
  { height: 3.1, spread: 0.95, clumps: 9, rise: 1.3, roots: 6, leaves: 21, lift: 0.8 },
  { height: 2.2, spread: 1.7, clumps: 6, rise: 0.5, roots: 14, leaves: 16, lift: 1.25 },
]

export type Detail = { every: number; swell: number; segments: number }

export const FULL_DETAIL: Detail = { every: 1, swell: 1, segments: 5 }

export const mangroveModel = (seed: number, variant: number, detail: Detail = FULL_DETAIL): Float32Array => {
  const b = new Builder()
  const random = seededRandom(seed)
  const shape = CROWNS[variant]
  const crown: Vec3 = [(random() - 0.5) * 0.6, shape.height + random() * 0.3, (random() - 0.5) * 0.6]
  b.tube(arc([0, 0.7, 0], [crown[0] * 0.3, shape.height * 0.7, crown[2] * 0.3], crown, 4), (t) => 0.17 - t * 0.09, 5, MAT.bark, null)
  for (let i = 0; i < shape.roots; i++) {
    const a = (i / shape.roots) * 6.28 + random() * 0.6
    const reach = 0.6 + random() * (variant === 2 ? 1.5 : 1)
    const high = 0.6 + random() * shape.lift
    const foot: Vec3 = [Math.cos(a) * reach, -0.3, Math.sin(a) * reach]
    b.tube(arc([0, high, 0], [foot[0] * 0.75, high + 0.35, foot[2] * 0.75], foot, detail.segments), (t) => 0.075 - t * 0.03, 3, MAT.bark, null)
  }
  for (let clump = 0; clump < shape.clumps; clump++) {
    const a = random() * 6.28
    const r = Math.sqrt(random()) * shape.spread
    const centre = add3(crown, [Math.cos(a) * r, shape.rise * (1 - r / shape.spread) - 0.1 + random() * 0.35, Math.sin(a) * r])
    if (clump % 2 === 0) b.tube([crown, add3(centre, [0, -0.25, 0])], () => 0.035, 3, MAT.bark, null)
    for (let leaf = 0; leaf < shape.leaves; leaf++) {
      const turn = random() * 6.28
      const spread = Math.sqrt(random()) * 0.6
      const base = add3(centre, [Math.cos(turn) * spread, (random() - 0.4) * 0.38 - spread * 0.2, Math.sin(turn) * spread])
      const facing = turn + (random() - 0.5) * 1.5
      const size = (0.38 + random() * 0.26) * detail.swell
      const droop = (random() - 0.55) * 0.22 * detail.swell
      const tilt = (random() - 0.5) * 0.12 * detail.swell
      if (leaf % detail.every !== 0) continue
      b.leaf(base, [Math.cos(facing) * size, droop, Math.sin(facing) * size], [-Math.sin(facing) * size * 0.56, tilt, Math.cos(facing) * size * 0.56], MAT.leaf)
    }
  }
  return b.build()
}

export const hyacinthModel = (seed: number): Float32Array => {
  const b = new Builder()
  const random = seededRandom(seed)
  for (let plant = 0; plant < 4; plant++) {
    const centre: Vec3 = plant === 0 ? [0, 0, 0] : [(random() - 0.5) * 1.3, 0, (random() - 0.5) * 1.3]
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.28 + random() * 0.5
      const reach = 0.1 + random() * 0.1
      const size = 0.24 + random() * 0.14
      const base = add3(centre, [Math.cos(a) * reach, 0.04 + random() * 0.09, Math.sin(a) * reach])
      b.blob(add3(centre, [Math.cos(a) * reach * 0.6, 0.05, Math.sin(a) * reach * 0.6]), [0.055, 0.07, 0.055], 1, 7, 5, MAT.hyacinth)
      b.leaf(base, [Math.cos(a) * size, 0.07 + random() * 0.09, Math.sin(a) * size], [-Math.sin(a) * size, 0, Math.cos(a) * size], MAT.hyacinth)
    }
  }
  return b.build()
}

export const landingModel = (): Float32Array => {
  const b = new Builder()
  const random = seededRandom(5)
  for (let i = 0; i < 16; i++) {
    const x = (i % 8) * 0.9 - 3.2
    const z = i < 8 ? -0.9 : 0.9
    b.tube([[x, -0.5, z], [x + random() * 0.12, 0.75 + random() * 0.2, z]], () => 0.11, 8, MAT.bark, MAT.endGrain)
  }
  for (let i = 0; i < 24; i++) {
    const x = -3.4 + i * 0.29
    b.tube([[x, 0.72, -1.15 - random() * 0.15], [x, 0.72, 1.15 + random() * 0.15]], () => 0.12, 7, MAT.cane, MAT.endGrain)
  }
  b.tube([[3, 0.5, 0], [3.05, 5.2, 0]], (t) => 0.09 - t * 0.04, 8, MAT.wood)
  b.surface(14, 6, (s, t) => ({ p: [3.05 + s * 2.1, 5.15 - t * (1.15 - s * 0.6), Math.sin(s * 8) * 0.14 * s], n: norm3([-Math.cos(s * 8) * 0.5, 0.2, 1]), u: s * 2, v: t }), MAT.redCloth)
  for (let i = 0; i < 40; i++) {
    const a = random() * 6.28
    const r = Math.sqrt(random()) * 0.8
    addShell(b, random, [1.6 + Math.cos(a) * r, 0.95 + (0.8 - r) * 0.55, Math.sin(a) * r], 0.17 + random() * 0.07)
  }
  return b.build()
}

export const knotModel = (): Float32Array => {
  const b = new Builder()
  b.tube([[-0.34, 0, 0], [0.34, 0, 0]], (t) => 0.1 + 0.05 * Math.abs(t - 0.5), 12, MAT.hardwood, MAT.endGrain)
  for (const x of [-0.1, 0, 0.1]) b.tube(circle([x, 0, 0], 0.14, 'x', 0, Math.PI * 2, 14), () => 0.045, 6, MAT.sisal, null)
  return b.build()
}

export const ringModel = (): Float32Array => {
  const b = new Builder()
  b.tube(circle([0, 0, 0], 0.62, 'y', 0, Math.PI * 2, 36), () => 0.075, 8, MAT.sisal, null)
  return b.build()
}

export const slotModel = (): Float32Array => {
  const b = new Builder()
  b.surface(12, 4, (s, t) => {
    const x = (s - 0.5) * 1.12
    const z = (t - 0.5) * 0.46 * Math.sqrt(Math.max(0.15, 1 - (x / 0.58) ** 2))
    return { p: [x, 0, z], n: [0, 1, 0], u: s, v: t }
  }, MAT.slot)
  return b.build()
}

export const swirlModel = (): Float32Array => {
  const b = new Builder()
  const oval = circle([0, 0, 0], 1, 'y', 0, Math.PI * 2, 30).map(([x, , z]): Vec3 => [x * 0.68, 0, z * 0.34])
  b.tube(oval, (t) => 0.045 + Math.sin(t * 25) * 0.02, 6, MAT.water, null)
  for (const side of [-1, 1]) {
    b.tube(arc([-0.45, 0, side * 0.16], [-1.1, 0.02, side * 0.3], [-1.85, -0.02, side * 0.72], 12), (t) => 0.085 * (1 - t) + 0.004, 6, MAT.water, null)
  }
  return b.build()
}

export const houseModel = (seed: number): Float32Array => {
  const b = new Builder()
  const random = seededRandom(seed)
  const high = 1.25 + random() * 0.3
  for (const x of [-1.4, 0, 1.4])
    for (const z of [-0.95, 0.95]) b.tube([[x, -0.6, z], [x, high, z]], () => 0.09, 6, MAT.bark, MAT.endGrain)
  const walls = (half: number, depth: number, from: number, to: number) => {
    for (let i = 0; i <= 18; i++) {
      const x = -half + (i * half) / 9
      for (const z of [-depth, depth]) b.tube([[x, from, z], [x, to - random() * 0.05, z]], () => half / 17, 5, MAT.cane)
    }
    for (let i = 0; i <= 10; i++) {
      const z = -depth + (i * depth) / 5
      for (const x of [-half, half]) b.tube([[x, from, z], [x, to, z]], () => depth / 10, 5, MAT.cane)
    }
  }
  walls(1.5, 1.05, high, high + 1.35)
  b.tube([[-1.75, high, 1.35], [1.75, high, 1.35]], () => 0.07, 6, MAT.wood, MAT.endGrain)
  for (const x of [-1.75, -0.6, 0.6, 1.75]) b.tube([[x, high, 1.35], [x, high + 0.55, 1.35]], () => 0.05, 5, MAT.wood)
  for (const side of [-1, 1])
    b.surface(18, 8, (s, t) => {
      const ragged = Math.sin(s * 61) * 0.06 * t
      return { p: [(s - 0.5) * 3.7, high + 2.45 - t * 1.2 + ragged, side * t * (1.45 + ragged)], n: norm3([0, 1.4, side * 1.2]), u: s * 9, v: t * 3 }
    }, MAT.thatch)
  b.tube([[-1.85, high + 2.47, 0], [1.85, high + 2.47, 0]], () => 0.09, 6, MAT.thatch)
  for (const x of [-0.75, 0.65]) b.blob([x, high + 0.65, 1.1], [0.24, 0.36, 0.03], 0.2, 8, 6, MAT.hardwood)
  return b.build()
}

export const chapelModel = (): Float32Array => {
  const b = new Builder()
  b.blob([0, 1.1, 0], [1.7, 1.15, 1.05], 0.12, 20, 10, MAT.lime)
  b.blob([2.1, 1.9, 0], [0.62, 1.9, 0.62], 0.12, 16, 10, MAT.lime)
  for (const side of [-1, 1])
    b.surface(10, 4, (s, t) => ({ p: [(s - 0.5) * 3.6, 3.1 - t * 0.95, side * t * 1.3], n: norm3([0, 1.3, side]), u: s * 9, v: t * 3 }), MAT.clay)
  b.surface(12, 1, (s, t) => {
    const a = s * Math.PI * 2
    const r = 0.85 * t
    return { p: [2.1 + Math.cos(a) * r, 4.6 - t * 0.8, Math.sin(a) * r], n: norm3([Math.cos(a), 1, Math.sin(a)]), u: s * 6, v: t }
  }, MAT.clay)
  b.tube([[2.1, 4.5, 0], [2.1, 5.5, 0]], () => 0.06, 5, MAT.wood)
  b.tube([[2.1, 5.15, -0.32], [2.1, 5.15, 0.32]], () => 0.06, 5, MAT.wood)
  b.blob([0.2, 0.55, 1.05], [0.32, 0.6, 0.04], 0.3, 8, 6, MAT.hardwood)
  return b.build()
}

export const HILL = { radius: 17, height: 13 }

export const hillHeight = (x: number, z: number): number => {
  const r = Math.hypot(x, z * 1.15) / HILL.radius
  const shoulder = 0.25 * Math.max(0, 1 - Math.hypot(x + 7, z - 5) / 8)
  return r >= 1 ? -0.3 : HILL.height * (Math.cos(r * Math.PI) * 0.5 + 0.5 + shoulder) - 0.3
}

export const hillModel = (): Float32Array => {
  const b = new Builder()
  const at = (x: number, z: number): Vec3 => [x, hillHeight(x, z) + Math.sin(x * 1.7) * Math.sin(z * 1.3) * 0.22, z]
  b.surface(40, 40, (s, t) => {
    const x = (s - 0.5) * HILL.radius * 2
    const z = (t - 0.5) * HILL.radius * 2
    const e = 0.5
    const n = norm3([at(x - e, z)[1] - at(x + e, z)[1], 2 * e, at(x, z - e)[1] - at(x, z + e)[1]])
    return { p: at(x, z), n, u: x, v: z }
  }, MAT.hill)
  return b.build()
}

export const dugoutModel = (): Float32Array => {
  const b = new Builder()
  const hull = (side: number): Vec3[] => Array.from({ length: 13 }, (_, i) => {
    const s = i / 12 - 0.5
    return [s * 3.8, 0.1 + 0.9 * s * s * s * s * 4, side * 0.38 * Math.cos(s * Math.PI)]
  })
  for (const side of [-1, 1]) b.tube(hull(side), (t) => 0.05 + Math.sin(t * Math.PI) * 0.09, 7, MAT.wood)
  b.tube(hull(0).map(([x, y, z]): Vec3 => [x, y - 0.1, z]), (t) => 0.03 + Math.sin(t * Math.PI) * 0.22, 8, MAT.hardwood)
  b.tube([[-0.9, 0.3, -0.3], [1.1, 0.36, 0.22]], () => 0.035, 5, MAT.wood)
  b.blob([1.2, 0.37, 0.24], [0.28, 0.03, 0.12], 1, 8, 6, MAT.wood)
  return b.build()
}

export const heronModel = (flap: number, flying: boolean): Float32Array => {
  const b = new Builder()
  const up = flying ? Math.sin(flap) * 0.55 : 0
  b.blob([0, 0, 0], [0.42, 0.2, 0.2], 1, 12, 8, MAT.plume)
  b.tube(arc([0.3, 0.05, 0], [0.72, 0.05, 0], [0.72, flying ? 0.22 : 0.62, 0], 8), () => 0.055, 6, MAT.plume)
  const head: Vec3 = [0.76, flying ? 0.24 : 0.66, 0]
  b.blob(head, [0.11, 0.08, 0.08], 1, 8, 6, MAT.plume)
  b.tube([head, add3(head, [0.36, -0.04, 0])], (t) => 0.03 * (1 - t) + 0.003, 5, MAT.beak)
  for (const side of [-1, 1]) {
    const tip: Vec3 = flying ? [-0.35, up, side * 1.25] : [-0.55, -0.02, side * 0.2]
    b.surface(6, 2, (s, t) => ({ p: [0.22 - t * 0.45 * (1 - s * 0.6) + tip[0] * s, tip[1] * s * s + 0.08, side * 0.14 + (tip[2] - side * 0.14) * s], n: [0, 1, 0], u: s, v: t }), MAT.plume)
    const leg: Vec3 = flying ? [-1.05, -0.08, side * 0.07] : [0.02, -0.75, side * 0.1]
    b.tube([[-0.05, -0.12, side * 0.08], leg], () => 0.018, 4, MAT.beak)
  }
  return b.build()
}
