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
  const half = 0.36
  const notches = 8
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

export const featherModel = (): Float32Array => {
  const b = new Builder()
  b.tube([[0, 0, 0], [0.6, 0.04, 0], [1.2, -0.05, 0]], (t) => 0.016 * (1 - t) + 0.004, 5, MAT.cane)
  for (let i = 0; i < 26; i++) {
    const t = i / 26
    const at: Vec3 = [0.06 + t * 1.05, 0.03 - t * t * 0.08, 0]
    const width = Math.sin(Math.PI * (t * 0.85 + 0.1)) * 0.22
    for (const side of [-1, 1]) b.leaf(at, [0.16, -0.02, side * width], [0.13, 0, 0], MAT.feather)
  }
  return b.build()
}

export const mangroveModel = (seed: number): Float32Array => {
  const b = new Builder()
  const random = seededRandom(seed)
  const crown: Vec3 = [(random() - 0.5) * 0.6, 1.9 + random() * 0.7, (random() - 0.5) * 0.6]
  b.tube(arc([0, 0.7, 0], [crown[0] * 0.3, 1.4, crown[2] * 0.3], crown, 4), (t) => 0.16 - t * 0.08, 5, MAT.bark, null)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.28 + random() * 0.6
    const reach = 0.8 + random() * 1.1
    const high = 0.6 + random() * 0.8
    const foot: Vec3 = [Math.cos(a) * reach, -0.3, Math.sin(a) * reach]
    b.tube(arc([0, high, 0], [foot[0] * 0.75, high + 0.35, foot[2] * 0.75], foot, 5), (t) => 0.075 - t * 0.03, 3, MAT.bark, null)
  }
  for (let clump = 0; clump < 11; clump++) {
    const a = random() * 6.28
    const r = Math.sqrt(random()) * 1.75
    const centre = add3(crown, [Math.cos(a) * r, 0.55 - r * r * 0.22 + random() * 0.35, Math.sin(a) * r])
    if (clump % 3 === 0) b.tube([crown, add3(centre, [0, -0.25, 0])], () => 0.03, 3, MAT.bark, null)
    for (let leaf = 0; leaf < 19; leaf++) {
      const turn = random() * 6.28
      const spread = Math.sqrt(random()) * 0.62
      const base = add3(centre, [Math.cos(turn) * spread, (random() - 0.4) * 0.38 - spread * 0.2, Math.sin(turn) * spread])
      const facing = turn + (random() - 0.5) * 1.5
      const size = 0.4 + random() * 0.26
      b.leaf(base, [Math.cos(facing) * size, (random() - 0.55) * 0.22, Math.sin(facing) * size], [-Math.sin(facing) * size * 0.56, (random() - 0.5) * 0.12, Math.cos(facing) * size * 0.56], MAT.leaf)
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

export const moundModel = (): Float32Array => {
  const b = new Builder()
  b.blob([0, 0, 0], [1, 1, 1], 1, 20, 10, MAT.water, 0.06)
  return b.build()
}
