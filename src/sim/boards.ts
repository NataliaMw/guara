import { clamp } from './vec.ts'
import type { Raft } from './raft.ts'

export const SINK_RATE = 1.6
export const RISE_RATE = 2.4

export const stepBoards = (raft: Raft, targets: readonly number[], dt: number): void => {
  raft.depths = raft.depths.map((depth, i) => depth + clamp(targets[i] - depth, -RISE_RATE * dt, SINK_RATE * dt))
}
