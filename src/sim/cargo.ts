import type { Load } from './raft.ts'

export type CargoKind = 'cotton' | 'spondylus'

export type Slot = { x: number; y: number }

export const SLOTS: readonly Slot[] = [
  { x: 2.3, y: 0 },
  { x: 1.9, y: -1.5 },
  { x: -0.2, y: 1.5 },
  { x: -0.2, y: -1.5 },
  { x: -2.2, y: 0 },
  { x: -3.9, y: 1.5 },
  { x: -3.9, y: -1.5 },
]

export type Cargo = { kind: CargoKind; slot: number }

export const DEFAULT_CARGO: readonly Cargo[] = [
  { kind: 'spondylus', slot: 4 },
  { kind: 'cotton', slot: 2 },
  { kind: 'cotton', slot: 3 },
]

const WEIGHTS: Record<CargoKind, Omit<Load, 'x' | 'y'>> = {
  spondylus: { mass: 0.22, grip: 0.07, windage: 0 },
  cotton: { mass: 0.07, grip: 0, windage: 0.0018 },
}

export const loadsFrom = (cargo: readonly Cargo[]): Load[] =>
  cargo.map((item) => ({ ...SLOTS[item.slot], ...WEIGHTS[item.kind] }))
