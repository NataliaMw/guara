import { seededRandom } from './random.ts'
import type { River } from './river.ts'
import type { Vec } from './vec.ts'

export type Clump = { x: number; y: number; size: number; turn: number; spin: number; wet: boolean }

const REACH = 42

export const createClumps = (around: Vec): Clump[] => {
  const random = seededRandom(1953)
  const clumps: Clump[] = []
  for (let raft = 0; raft < 26; raft++) {
    const x = around.x + (random() - 0.5) * REACH * 2
    const y = around.y + (random() - 0.5) * REACH * 2
    const members = 1 + Math.floor(random() * 4)
    for (let i = 0; i < members; i++) {
      clumps.push({
        x: x + (random() - 0.5) * 3,
        y: y + (random() - 0.5) * 3,
        size: 0.45 + random() * 0.5,
        turn: random() * 6.28,
        spin: (random() - 0.5) * 0.08,
        wet: false,
      })
    }
  }
  return clumps
}

export const driftClumps = (clumps: Clump[], current: Vec, around: Vec, dt: number): void => {
  for (const clump of clumps) {
    clump.x += current.x * dt
    clump.y += current.y * dt
    clump.turn += clump.spin * dt
    if (Math.abs(clump.x - around.x) > REACH) clump.x -= Math.sign(clump.x - around.x) * REACH * 2
    if (Math.abs(clump.y - around.y) > REACH) clump.y -= Math.sign(clump.y - around.y) * REACH * 2
  }
}

export const surveyClumps = (clumps: Clump[], river: River): void => {
  for (const clump of clumps) clump.wet = river.distanceToBank(clump) < -1
}
