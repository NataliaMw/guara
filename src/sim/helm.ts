import { DEFAULT_DEPTHS, DEFAULT_YARD, angleOffWind } from './raft.ts'
import { clamp, wrapAngle, degrees } from './vec.ts'
import type { Sailing } from './voyage.ts'
import type { Vec } from './vec.ts'

export const lookAhead = (voyage: Sailing, distance: number): Vec => {
  const { stations } = voyage.river
  const { pos } = voyage.raft
  let best = 0
  stations.forEach((s, i) => {
    if (Math.hypot(s.x - pos.x, s.y - pos.y) < Math.hypot(stations[best].x - pos.x, stations[best].y - pos.y)) best = i
  })
  let travelled = 0
  let i = best
  while (i < stations.length - 1 && travelled < distance) {
    travelled += Math.hypot(stations[i + 1].x - stations[i].x, stations[i + 1].y - stations[i].y)
    i += 1
  }
  return stations[i]
}

export const steerToward = (voyage: Sailing, target: Vec): void => {
  const { raft } = voyage
  const bearing = Math.atan2(target.y - raft.pos.y, target.x - raft.pos.x)
  const speed = Math.hypot(raft.vel.x, raft.vel.y)
  const course = speed > 0.3 ? Math.atan2(raft.vel.y, raft.vel.x) : raft.heading
  const leeway = clamp(wrapAngle(course - raft.heading), -0.5, 0.5)
  const error = degrees(wrapAngle(bearing - raft.heading - leeway)) - degrees(raft.yawRate) * 2.5
  const windFromPort = Math.sin(voyage.plan.windToward - raft.heading) < 0
  const beta = degrees(angleOffWind(raft, voyage.localWind))
  const wanted = windFromPort ? error : -error
  const towardWind = beta < 68 ? Math.min(wanted, (beta - 68) * 2) : wanted
  raft.depths = [...DEFAULT_DEPTHS]
  const push = clamp(Math.abs(towardWind) / 25, 0, 1)
  if (towardWind > 0) raft.depths[0] = push
  else {
    raft.depths[6] = clamp(DEFAULT_DEPTHS[6] + push, 0, 1)
    raft.depths[4] = push * 0.6
    raft.depths[5] = push * 0.6
  }
  const eased = clamp((beta - 90) / 90, 0, 1)
  raft.yard = (windFromPort ? 1 : -1) * DEFAULT_YARD * (1 - eased * 0.8)
}
