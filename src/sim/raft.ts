import { clamp, heading, length, radians, scale, sub, dot, wrapAngle } from './vec.ts'
import type { Vec } from './vec.ts'
import { TUNING } from './tuning.ts'

export type Board = { x: number; y: number; name: string }

export const BOARDS: readonly Board[] = [
  { x: 5.2, y: 0, name: 'bow centre board' },
  { x: 3.3, y: 1.45, name: 'bow port board' },
  { x: 3.3, y: -1.45, name: 'bow starboard board' },
  { x: -1.3, y: 0, name: 'middle board' },
  { x: -3.15, y: 1.45, name: 'stern port board' },
  { x: -3.15, y: -1.45, name: 'stern starboard board' },
  { x: -5.0, y: 0, name: 'stern centre board' },
]

export const isBowBoard = (index: number): boolean => BOARDS[index].x > 2
export const isSternBoard = (index: number): boolean => BOARDS[index].x < -2

export type Load = { x: number; y: number; mass: number; grip: number; windage: number }

export type Raft = {
  pos: Vec
  vel: Vec
  heading: number
  yawRate: number
  depths: number[]
  yard: number
  load: Load[]
}

export type Surroundings = { wind: Vec; current: Vec }

export const DEFAULT_DEPTHS: readonly number[] = [0, 0, 0, 0.5, 0, 0, 0.0598]
export const DEFAULT_YARD = -0.96
export const MAX_YARD = 1.2

export const createRaft = (pos: Vec, headingAngle: number, yard: number): Raft => ({
  pos: { ...pos },
  vel: scale(heading(headingAngle), 1.1),
  heading: headingAngle,
  yawRate: 0,
  depths: [...DEFAULT_DEPTHS],
  yard,
  load: [],
})

export const forwardAxis = (raft: Raft): Vec => heading(raft.heading)
export const portAxis = (raft: Raft): Vec => heading(raft.heading + Math.PI / 2)

export const toRaftFrame = (raft: Raft, v: Vec): Vec => ({
  x: dot(v, forwardAxis(raft)),
  y: dot(v, portAxis(raft)),
})

export const apparentWind = (raft: Raft, surroundings: Surroundings): Vec =>
  toRaftFrame(raft, sub(surroundings.wind, raft.vel))

export const angleOffWind = (raft: Raft, wind: Vec): number =>
  Math.abs(wrapAngle(Math.atan2(-wind.y, -wind.x) - raft.heading))

export type SailState = { force: Vec; lever: number; fill: number; swing: number }

export const sailState = (raft: Raft, apparent: Vec): SailState => {
  const speed = length(apparent)
  const normal = { x: Math.cos(raft.yard), y: Math.sin(raft.yard) }
  const through = apparent.x * normal.x + apparent.y * normal.y
  const pressure = TUNING.sailArea * through * Math.abs(through)
  const fill = speed < 0.05 ? 0 : through / speed
  const upwindness = speed < 0.05 ? 0 : -apparent.x / speed
  return {
    force: { x: pressure * normal.x, y: pressure * normal.y },
    lever: TUNING.mastX + (through < 0 ? TUNING.abackLever : TUNING.pressureShift * upwindness),
    fill,
    swing: TUNING.yardSwing * raft.yard * Math.max(0, upwindness - 0.8) * speed,
  }
}

type Push = { x: number; y: number; torque: number }

const boardPush = (raft: Raft, water: Vec, speed: number, index: number): Push => {
  const board = BOARDS[index]
  const depth = raft.depths[index]
  const slip = water.y + raft.yawRate * board.x
  const lift = -TUNING.boardGrip * depth * slip * (speed + TUNING.stillGrip)
  const drag = -TUNING.boardDrag * depth * water.x * Math.abs(water.x)
  return { x: drag, y: lift, torque: board.x * lift }
}

const loadPush = (raft: Raft, water: Vec, apparent: Vec, speed: number, load: Load): Push => {
  const slip = water.y + raft.yawRate * load.x
  const lift = -load.grip * slip * (speed + TUNING.stillGrip)
  const gust = load.windage * length(apparent)
  const fx = gust * apparent.x
  const fy = lift + gust * apparent.y
  return { x: fx, y: fy, torque: load.x * fy - load.y * fx }
}

const hullPush = (raft: Raft, water: Vec, speed: number): Push => {
  const lift = -TUNING.hullGrip * water.y * (speed + TUNING.stillGrip)
  const drag = -TUNING.hullDrag * water.x * Math.abs(water.x) - TUNING.hullSkin * water.x
  return { x: drag, y: lift, torque: -TUNING.yawDrag * raft.yawRate * (1 + speed) }
}

export const boardLoad = (raft: Raft, surroundings: Surroundings, index: number): number => {
  const water = toRaftFrame(raft, sub(raft.vel, surroundings.current))
  const slip = water.y + raft.yawRate * BOARDS[index].x
  return raft.depths[index] * (Math.abs(slip) * 2.4 + Math.abs(water.x) * 0.22)
}

export const stepRaft = (raft: Raft, surroundings: Surroundings, dt: number): SailState => {
  const water = toRaftFrame(raft, sub(raft.vel, surroundings.current))
  const speed = length(water)
  const apparent = apparentWind(raft, surroundings)
  const sail = sailState(raft, apparent)
  const pushes = [
    hullPush(raft, water, speed),
    ...BOARDS.map((_, i) => boardPush(raft, water, speed, i)),
    ...raft.load.map((load) => loadPush(raft, water, apparent, speed, load)),
    { x: sail.force.x, y: sail.force.y, torque: sail.lever * sail.force.y + sail.swing },
  ]
  const total = pushes.reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y, torque: a.torque + b.torque }))
  const cargoMass = raft.load.reduce((sum, load) => sum + load.mass, 0)
  const mass = 1 + cargoMass
  const inertia = TUNING.inertia * (1 + cargoMass * 0.8)
  const f = forwardAxis(raft)
  const p = portAxis(raft)
  raft.vel.x += ((f.x * total.x + p.x * total.y) / mass) * dt
  raft.vel.y += ((f.y * total.x + p.y * total.y) / mass) * dt
  raft.yawRate = clamp(raft.yawRate + (total.torque / inertia) * dt, -radians(20), radians(20))
  raft.heading = wrapAngle(raft.heading + raft.yawRate * dt)
  raft.pos.x += raft.vel.x * dt
  raft.pos.y += raft.vel.y * dt
  return sail
}
