import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BOARDS, DEFAULT_DEPTHS, DEFAULT_YARD, angleOffWind, createRaft, isBowBoard, isSternBoard, stepRaft } from '../src/sim/raft.ts'
import type { Raft } from '../src/sim/raft.ts'
import { degrees } from '../src/sim/vec.ts'

const wind = { x: 5, y: 0 }
const surroundings = { wind, current: { x: 0, y: 0 } }
const beamHeading = Math.PI / 2

const run = (raft: Raft, seconds: number): void => {
  for (let i = 0; i < seconds * 60; i++) stepRaft(raft, surroundings, 1 / 60)
}

const beamReach = (): Raft => {
  const raft = createRaft({ x: 0, y: 0 }, beamHeading, DEFAULT_YARD)
  for (let i = 0; i < 900; i++) {
    stepRaft(raft, surroundings, 1 / 60)
    raft.heading = beamHeading
    raft.yawRate = 0
  }
  return raft
}

const offWind = (raft: Raft): number => degrees(angleOffWind(raft, wind))

test('there are seven boards', () => {
  assert.equal(BOARDS.length, 7)
})

test('each bow board turns the raft at least 15 degrees toward the wind within 8 s', () => {
  BOARDS.forEach((board, i) => {
    if (!isBowBoard(i)) return
    const raft = beamReach()
    const before = offWind(raft)
    raft.depths[i] = 1
    run(raft, 8)
    assert.ok(before - offWind(raft) >= 15, `${board.name}: turned ${before - offWind(raft)}`)
  })
})

test('each stern board turns the raft at least 15 degrees away from the wind within 8 s', () => {
  BOARDS.forEach((board, i) => {
    if (!isSternBoard(i)) return
    const raft = beamReach()
    const before = offWind(raft)
    raft.depths[i] = 1
    run(raft, 8)
    assert.ok(offWind(raft) - before >= 15, `${board.name}: turned ${offWind(raft) - before}`)
  })
})

test('the resting board arrangement holds heading within 5 degrees for 30 s with no input', () => {
  const raft = beamReach()
  raft.depths = [...DEFAULT_DEPTHS]
  let worst = 0
  for (let i = 0; i < 30 * 60; i++) {
    stepRaft(raft, surroundings, 1 / 60)
    worst = Math.max(worst, Math.abs(offWind(raft) - 90))
  }
  assert.ok(worst <= 5, `drifted ${worst}`)
})

test('a small push settles back instead of spinning', () => {
  const raft = beamReach()
  raft.heading += 0.12
  run(raft, 45)
  assert.ok(Math.abs(offWind(raft) - 90) < 8, `${offWind(raft)}`)
})

test('bow boards down and the sail swung over take the raft through the wind', () => {
  const start = (118 * Math.PI) / 180
  const raft = createRaft({ x: 0, y: 0 }, start, DEFAULT_YARD)
  for (let i = 0; i < 1200; i++) {
    stepRaft(raft, surroundings, 1 / 60)
    raft.heading = start
    raft.yawRate = 0
  }
  raft.depths = [1, 1, 1, 0.5, 0, 0, 0]
  let swung = false
  let settled = false
  for (let i = 0; i < 60 * 60 && !settled; i++) {
    stepRaft(raft, surroundings, 1 / 60)
    const bearing = (degrees(raft.heading) + 360) % 360
    if (!swung && bearing > 128 && bearing < 300) {
      swung = true
      raft.yard = -DEFAULT_YARD
    }
    if (swung && bearing > 195) raft.depths = [0, 0, 0, 0.5, 1, 1, 1]
    settled = swung && bearing > 232
  }
  assert.ok(settled, `ended at ${degrees(raft.heading)}`)
})

test('the boards sit where the helm expects them', () => {
  assert.deepEqual(
    BOARDS.map((_, i) => (isBowBoard(i) ? 'bow' : isSternBoard(i) ? 'stern' : 'middle')),
    ['bow', 'bow', 'bow', 'middle', 'stern', 'stern', 'stern'],
  )
})
