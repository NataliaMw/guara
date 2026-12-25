import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createClock } from '../src/sim/clock.ts'
import { stepBoards } from '../src/sim/boards.ts'
import { STEP, createSailing, stepSailing } from '../src/sim/voyage.ts'
import { createGovernor } from '../src/render/governor.ts'

const sailAt = (frameSeconds: number) => {
  const voyage = createSailing(0, '2026-12-25', [])
  const targets = [0.8, 0, 0, 0.3, 0, 0, 0.2]
  const stepsFor = createClock()
  for (let frame = 0; frame < Math.round(12 / frameSeconds); frame++)
    for (let step = stepsFor(frameSeconds); step > 0; step--) {
      stepBoards(voyage.raft, targets, STEP)
      stepSailing(voyage, false)
    }
  return { time: voyage.time, raft: voyage.raft }
}

test('slow frames sail exactly the same as fast frames', () => {
  const smooth = sailAt(1 / 60)
  assert.deepEqual(sailAt(1 / 5), smooth)
  assert.deepEqual(sailAt(2), smooth)
})

const run = (governor: ReturnType<typeof createGovernor>, frameMs: number, seconds: number) => {
  for (let spent = 0; spent < seconds * 1000; spent += frameMs) governor.observe(frameMs)
}

test('resolution drops within a second of slow frames', () => {
  const governor = createGovernor()
  governor.fit(1408, 840, 2)
  const before = governor.scale()
  run(governor, 40, 1)
  assert.ok(governor.scale() < before)
})

test('very slow frames are not ignored', () => {
  const governor = createGovernor()
  governor.fit(1408, 840, 2)
  const before = governor.scale()
  run(governor, 2000, 10)
  assert.ok(governor.scale() < before)
})

test('smooth frames keep the resolution', () => {
  const governor = createGovernor()
  governor.fit(1408, 840, 2)
  const before = governor.scale()
  run(governor, 16.7, 4)
  assert.equal(governor.scale(), before)
})

test('a transient stall does not leave the picture soft for good', () => {
  const governor = createGovernor()
  governor.fit(1408, 840, 2)
  const before = governor.scale()
  run(governor, 40, 1)
  run(governor, 16.7, 45)
  assert.ok(governor.scale() >= before)
})
