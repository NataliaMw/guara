import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSailing, stepSailing } from '../src/sim/voyage.ts'
import { DEFAULT_CARGO } from '../src/sim/cargo.ts'
import { DEFAULT_YARD } from '../src/sim/raft.ts'
import { clamp, degrees, radians, wrapAngle } from '../src/sim/vec.ts'

test('voyage 3 can be beaten upriver by going about between the banks', () => {
  const voyage = createSailing(2, '2026-12-25', DEFAULT_CARGO)
  const { raft } = voyage
  let side = 1
  let turning = false
  let tacks = 0
  for (let i = 0; i < 60 * 900 && !voyage.arrived; i++) {
    const course = Math.PI - side * radians(60)
    const error = degrees(wrapAngle(course - raft.heading))
    const nearBank = raft.pos.y * side > 22
    if (!turning && nearBank) {
      turning = true
      side = -side
      tacks += 1
    }
    if (turning) {
      const bearing = (degrees(raft.heading) + 360) % 360
      const crossed = side < 0 ? bearing > 180 : bearing < 180
      const swung = side < 0 ? bearing > 128 : bearing < 232
      raft.depths = crossed ? [0, 0, 0, 0.5, 1, 1, 1] : [1, 1, 1, 0.5, 0, 0, 0]
      if (swung) raft.yard = -DEFAULT_YARD * -side
      turning = !(side < 0 ? bearing > 230 : bearing < 130)
    } else if (i % 20 === 0) {
      raft.depths = [0, 0.6, 0.6, 1, 0.5, 0.5, 0.3]
      raft.yard = side * -1.2
      const push = clamp(Math.abs(error) / 30, 0, 0.8)
      if (error * side > 0) raft.depths[0] = push * 0.6
      else raft.depths[6] = Math.min(1, 0.3 + push)
    }
    stepSailing(voyage, true)
  }
  assert.ok(voyage.arrived, `after ${tacks} tacks at ${raft.pos.x.toFixed(1)}, ${raft.pos.y.toFixed(1)} heading ${degrees(raft.heading).toFixed(0)}`)
  assert.ok(tacks >= 1)
})
