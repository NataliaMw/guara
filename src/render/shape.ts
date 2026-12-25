import { BOARDS, MAX_YARD } from '../sim/raft.ts'
import { SLOTS } from '../sim/cargo.ts'
import { isTall } from './camera.ts'
import type { Camera, Viewport } from './camera.ts'
import { transform } from './math.ts'
import type { Mat4, Vec3 } from './math.ts'

export const DECK = 0.4
export const BOARD_LENGTH = 2.55
export const MAST_X = -0.85
export const MAST_HEIGHT = 6.3
export const YARD_HEIGHT = 5.65
export const SAIL_DROP = 3.6
export const SAIL_HALF = 2.4
export const braceShown = (yard: number): number => yard * 0.5
export const boardTurn = (index: number): number => (BOARDS[index].y < 0 ? -0.62 : 0.62)

export const submerged = (depth: number): number => 0.3 + 1.5 * depth

export const boardLocal = (index: number, depth: number, along: number): Vec3 => [
  BOARDS[index].x,
  DECK - submerged(depth) + along,
  -BOARDS[index].y,
]

export const slotLocal = (slot: number): Vec3 => [SLOTS[slot].x, DECK, -SLOTS[slot].y]

export const yardEnds = (brace: number): [Vec3, Vec3] => {
  const yard = braceShown(brace)
  const along: Vec3 = [-Math.sin(yard), 0, -Math.cos(yard)]
  const centre: Vec3 = [MAST_X + 0.18 * Math.cos(yard), YARD_HEIGHT, -0.18 * Math.sin(yard)]
  return [
    [centre[0] + along[0] * SAIL_HALF, YARD_HEIGHT, centre[2] + along[2] * SAIL_HALF],
    [centre[0] - along[0] * SAIL_HALF, YARD_HEIGHT, centre[2] - along[2] * SAIL_HALF],
  ]
}

export type Rect = { x: number; y: number; width: number; height: number }

export const boardTarget = (camera: Camera, model: Mat4, index: number, depth: number): Rect => {
  const top = camera.project(transform(model, boardLocal(index, depth, BOARD_LENGTH)))
  const foot = camera.project(transform(model, [BOARDS[index].x, DECK, -BOARDS[index].y]))
  const middle = { x: (top.x + foot.x) / 2, y: (top.y + foot.y) / 2 }
  const height = Math.max(48, Math.min(56, Math.abs(foot.y - top.y) + 20))
  return { x: middle.x - 24, y: middle.y - height / 2, width: 48, height }
}

export const inside = (rect: Rect, x: number, y: number): boolean =>
  x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height

export const sheetHandle = (view: Viewport, yard: number): { x: number; y: number } => {
  const share = yard / MAX_YARD
  if (isTall(view)) return { x: view.width * (0.5 - share * 0.34), y: view.height - 46 }
  return { x: view.width * (0.755 + share * 0.11), y: view.height - 96 - share * 18 }
}

export const yardFromHandle = (view: Viewport, x: number): number => {
  const share = isTall(view) ? (0.5 - x / view.width) / 0.34 : (x / view.width - 0.755) / 0.11
  return Math.max(-1, Math.min(1, share)) * MAX_YARD
}
