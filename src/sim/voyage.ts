import { createRiver } from './river.ts'
import type { River, Station } from './river.ts'
import { createWind } from './wind.ts'
import type { Wind } from './wind.ts'
import { createRaft, DEFAULT_YARD, stepRaft, forwardAxis, portAxis } from './raft.ts'
import type { Raft, SailState } from './raft.ts'
import { loadsFrom } from './cargo.ts'
import type { Cargo } from './cargo.ts'
import { hashText } from './random.ts'
import { add, clamp, scale, sub, length, wrapAngle, radians, degrees } from './vec.ts'
import type { Vec } from './vec.ts'

export type VoyagePlan = {
  title: string
  stations: Station[]
  start: Vec
  heading: number
  windToward: number
  windSpeed: number
  landing: Vec
  tide: (t: number) => number
}

export const VOYAGES: readonly VoyagePlan[] = [
  {
    title: 'The first voyage, out past the bend',
    stations: [
      { x: -2, y: -60, half: 22 },
      { x: 0, y: -10, half: 14.5 },
      { x: -1, y: 24, half: 12.5 },
      { x: -6, y: 52, half: 15 },
      { x: -5, y: 80, half: 17 },
      { x: 6, y: 104, half: 17 },
      { x: 24, y: 124, half: 18 },
      { x: 44, y: 142, half: 22 },
      { x: 70, y: 164, half: 30 },
    ],
    start: { x: 6, y: -4 },
    heading: Math.PI / 2,
    windToward: 0,
    windSpeed: 5,
    landing: { x: 45, y: 143 },
    tide: () => 0.12,
  },
  {
    title: 'The second voyage, when the tide turned',
    stations: [
      { x: 0, y: -60, half: 26 },
      { x: 0, y: 0, half: 22 },
      { x: 1, y: 40, half: 21 },
      { x: -8, y: 76, half: 21 },
      { x: -20, y: 108, half: 21 },
      { x: -19, y: 140, half: 20 },
      { x: -8, y: 170, half: 23 },
      { x: -4, y: 214, half: 30 },
    ],
    start: { x: 0, y: -4 },
    heading: Math.PI / 2,
    windToward: radians(10),
    windSpeed: 5,
    landing: { x: -7, y: 178 },
    tide: (t) => -0.4 * Math.tanh((t - 70) / 18),
  },
  {
    title: 'The third voyage, against the wind',
    stations: [
      { x: 60, y: 0, half: 40 },
      { x: 0, y: 0, half: 44 },
      { x: -40, y: 3, half: 44 },
      { x: -80, y: -2, half: 42 },
      { x: -130, y: 0, half: 44 },
    ],
    start: { x: 6, y: -12 },
    heading: radians(118),
    windToward: 0,
    windSpeed: 5,
    landing: { x: -60, y: 0 },
    tide: () => 0.22,
  },
]

export const LANDING_RADIUS = 9
export const STEP = 1 / 60
export const HANDS_OFF_SECONDS = 30
export const HANDS_OFF_DRIFT = 5

export type Sample = [t: number, x: number, y: number, heading: number]

export type Sailing = {
  index: number
  plan: VoyagePlan
  river: River
  wind: Wind
  raft: Raft
  time: number
  sail: SailState
  current: Vec
  localWind: Vec
  path: Sample[]
  calmFor: number
  calmHeading: number
  handsOff: boolean
  groundings: number
  aground: number
  stuckFor: number
  arrived: boolean
}

export const currentAt = (voyage: Sailing, p: Vec): Vec =>
  scale(voyage.river.flowDirection(p), voyage.plan.tide(voyage.time))

export const createSailing = (index: number, date: string, cargo: readonly Cargo[]): Sailing => {
  const plan = VOYAGES[index]
  const raft = createRaft(plan.start, plan.heading, DEFAULT_YARD)
  raft.load = loadsFrom(cargo)
  const wind = createWind(hashText(`${date}/${index}`), plan.windToward, plan.windSpeed)
  return {
    index,
    plan,
    river: createRiver(plan.stations),
    wind,
    raft,
    time: 0,
    sail: { force: { x: 0, y: 0 }, lever: 0, fill: 0.6, swing: 0 },
    current: { x: 0, y: 0 },
    localWind: wind.velocity(0),
    path: [[0, raft.pos.x, raft.pos.y, raft.heading]],
    calmFor: 0,
    calmHeading: raft.heading,
    handsOff: false,
    groundings: 0,
    aground: 0,
    stuckFor: 0,
    arrived: false,
  }
}

const HULL_POINTS: readonly Vec[] = [
  { x: 5.4, y: 0 },
  { x: 4, y: 2 },
  { x: 4, y: -2 },
  { x: -5, y: 2 },
  { x: -5, y: -2 },
  { x: 0, y: 2.3 },
  { x: 0, y: -2.3 },
]

const ground = (voyage: Sailing): void => {
  const { raft, river } = voyage
  let worst = -Infinity
  let at = raft.pos
  for (const p of HULL_POINTS) {
    const world = add(raft.pos, add(scale(forwardAxis(raft), p.x), scale(portAxis(raft), p.y)))
    const d = river.distanceToBank(world)
    if (d > worst) {
      worst = d
      at = world
    }
  }
  if (worst <= 0) {
    voyage.aground = Math.max(0, voyage.aground - STEP)
    if (length(raft.vel) > 0.6) voyage.stuckFor = 0
    return
  }
  if (voyage.aground === 0) voyage.groundings += 1
  voyage.aground = 1
  const e = 0.5
  const gradient = {
    x: river.distanceToBank({ x: at.x + e, y: at.y }) - river.distanceToBank({ x: at.x - e, y: at.y }),
    y: river.distanceToBank({ x: at.x, y: at.y + e }) - river.distanceToBank({ x: at.x, y: at.y - e }),
  }
  const size = length(gradient) || 1
  const inward = scale(gradient, -1 / size)
  raft.pos = add(raft.pos, scale(inward, Math.min(worst, 0.06)))
  const into = -(raft.vel.x * inward.x + raft.vel.y * inward.y)
  if (into > 0) raft.vel = add(raft.vel, scale(inward, into * 1.15))
  raft.vel = scale(raft.vel, 0.985)
  voyage.stuckFor = length(raft.vel) < 0.35 ? voyage.stuckFor + STEP : 0
  if (voyage.stuckFor > 2.5) {
    const down = river.flowDirection(raft.pos)
    const turn = wrapAngle(Math.atan2(down.y, down.x) - raft.heading)
    raft.heading = wrapAngle(raft.heading + clamp(turn, -0.25, 0.25) * STEP)
    raft.pos = add(raft.pos, scale(inward, 0.7 * STEP))
  }
  const lever = sub(at, raft.pos)
  raft.yawRate = raft.yawRate * 0.96 + (lever.x * inward.y - lever.y * inward.x) * 0.0007
}

const watchHands = (voyage: Sailing, touching: boolean): void => {
  const drift = Math.abs(degrees(wrapAngle(voyage.raft.heading - voyage.calmHeading)))
  if (touching || voyage.aground > 0 || drift > HANDS_OFF_DRIFT) {
    voyage.calmFor = 0
    voyage.calmHeading = voyage.raft.heading
    return
  }
  voyage.calmFor += STEP
  if (voyage.calmFor >= HANDS_OFF_SECONDS) voyage.handsOff = true
}

export const stepSailing = (voyage: Sailing, touching: boolean): void => {
  if (voyage.arrived) return
  voyage.time += STEP
  voyage.current = currentAt(voyage, voyage.raft.pos)
  voyage.localWind = voyage.wind.at(voyage.time, voyage.raft.pos)
  voyage.sail = stepRaft(voyage.raft, { wind: voyage.localWind, current: voyage.current }, STEP)
  ground(voyage)
  watchHands(voyage, touching)
  const last = voyage.path[voyage.path.length - 1]
  if (voyage.time - last[0] >= 0.5) {
    voyage.path.push([voyage.time, voyage.raft.pos.x, voyage.raft.pos.y, voyage.raft.heading])
  }
  voyage.arrived = length(sub(voyage.raft.pos, voyage.plan.landing)) < LANDING_RADIUS
}
