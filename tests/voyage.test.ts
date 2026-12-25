import { test } from 'node:test'
import assert from 'node:assert/strict'
import { VOYAGES, createSailing, stepSailing } from '../src/sim/voyage.ts'
import { createWind } from '../src/sim/wind.ts'
import { DEFAULT_CARGO, loadsFrom } from '../src/sim/cargo.ts'
import { keepBest, readBest } from '../src/sim/logbook.ts'
import { lookAhead, steerToward } from '../src/sim/helm.ts'
import { createClumps, driftClumps } from '../src/sim/drift.ts'

test('the same date gives the same wind and another date does not', () => {
  const at = (seed: number) => createWind(seed, 0, 5).at(12, { x: 3, y: 4 })
  assert.deepEqual(at(9), at(9))
  assert.notDeepEqual(at(9), at(10))
})

test('left alone, the raft drifts onto the bank in the first voyage', () => {
  const voyage = createSailing(0, '2026-12-25', [])
  let seconds = 0
  while (voyage.groundings === 0 && seconds < 40) {
    stepSailing(voyage, false)
    seconds += 1 / 60
  }
  assert.ok(seconds > 8 && seconds < 32, `${seconds}`)
})

test('lowering the bow centre board early clears that first bank', () => {
  const voyage = createSailing(0, '2026-12-25', [])
  for (let i = 0; i < 60 * 3; i++) stepSailing(voyage, false)
  voyage.raft.depths[0] = 0.55
  for (let i = 0; i < 60 * 7; i++) stepSailing(voyage, false)
  voyage.raft.depths[0] = 0
  for (let i = 0; i < 60 * 12; i++) stepSailing(voyage, false)
  assert.equal(voyage.groundings, 0)
})

for (const index of [0, 1]) {
  test(`voyage ${index + 1} can be completed with boards and sheet`, () => {
    const voyage = createSailing(index, '2026-12-25', index === 0 ? [] : DEFAULT_CARGO)
    for (let i = 0; i < 60 * 420 && !voyage.arrived; i++) {
      if (i % 20 === 0) steerToward(voyage, lookAhead(voyage, 16))
      stepSailing(voyage, false)
    }
    assert.ok(voyage.arrived, `stopped at ${voyage.raft.pos.x}, ${voyage.raft.pos.y}`)
  })
}

test('the tide turns during the second voyage', () => {
  assert.ok(VOYAGES[1].tide(20) > 0.3)
  assert.ok(VOYAGES[1].tide(130) < -0.3)
})

test('spondylus weighs more than cotton and cotton catches wind', () => {
  const [shell, cotton] = loadsFrom(DEFAULT_CARGO)
  assert.ok(shell.mass > cotton.mass)
  assert.ok(cotton.windage > shell.windage)
})

test('the log keeps the fastest run and remembers the hands off mark', () => {
  const memory = new Map<string, string>()
  const store = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, value),
  }
  keepBest(store, 'd', 0, { time: 90, handsOff: true, path: [] })
  keepBest(store, 'd', 0, { time: 120, handsOff: false, path: [] })
  assert.equal(readBest(store, 'd', 0)?.time, 90)
  keepBest(store, 'd', 0, { time: 70, handsOff: false, path: [] })
  assert.equal(readBest(store, 'd', 0)?.time, 70)
  assert.equal(readBest(store, 'd', 0)?.handsOff, true)
})

test('hyacinth moves exactly with the current', () => {
  const clumps = createClumps({ x: 0, y: 0 })
  const before = clumps.map((c) => ({ x: c.x, y: c.y }))
  driftClumps(clumps, { x: 0.2, y: -0.1 }, { x: 0, y: 0 }, 1)
  clumps.forEach((c, i) => {
    const dx = c.x - before[i].x
    if (Math.abs(dx) < 1) assert.ok(Math.abs(dx - 0.2) < 1e-9)
  })
})

test('holding a course for 30 s untouched earns the hands off mark', () => {
  const voyage = createSailing(0, '2026-12-25', [])
  voyage.raft.pos = { x: -9, y: -48 }
  for (let i = 0; i < 60 * 34; i++) stepSailing(voyage, false)
  assert.equal(voyage.handsOff, true)
})
