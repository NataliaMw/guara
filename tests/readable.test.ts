import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BOARD_LENGTH, DECK, boardLocal } from '../src/render/shape.ts'
import { mangroveModel } from '../src/render/models.ts'
import { plantShores } from '../src/render/shores.ts'
import { STRIDE } from '../src/render/geometry.ts'
import { createRiver } from '../src/sim/river.ts'
import { VOYAGES } from '../src/sim/voyage.ts'
import { ghostFoam } from '../src/render/ghost.ts'
import { placesOf } from '../src/render/places.ts'

test('a fully lowered board still stands well clear of the deck', () => {
  const top = boardLocal(0, 1, BOARD_LENGTH)[1]
  assert.ok(top - DECK >= 1.4, `${top - DECK}`)
  assert.ok(boardLocal(0, 0, BOARD_LENGTH)[1] - top >= 1.1, 'raised and lowered must look different')
})

const reachOf = (data: Float32Array): number => {
  let reach = 0
  for (let i = 0; i < data.length; i += STRIDE) reach = Math.max(reach, Math.hypot(data[i], data[i + 2]))
  return reach
}

test('no mangrove crown hangs more than a metre past the line where the raft grounds', () => {
  const reaches = [11, 23, 37].map((seed, variant) => reachOf(mangroveModel(seed, variant)))
  for (const [voyage, plan] of VOYAGES.entries()) {
    const river = createRiver(plan.stations)
    plantShores(river, placesOf(river, voyage)).forEach((plants, variant) => {
      for (const plant of plants) {
        const inland = river.distanceToBank({ x: plant.x, y: -plant.z })
        const overhang = reaches[variant] * plant.size - inland
        assert.ok(overhang <= 1.01, `${plan.title}: ${overhang.toFixed(2)} m`)
      }
    })
  }
})

test('the best-run ghost tapers to nothing at both ends and never reads as a bar', () => {
  const path = Array.from({ length: 120 }, (_, i): [number, number, number, number] => [i * 0.5, i * 0.6, 0, 0])
  const points = ghostFoam(path, 40)
  assert.ok(points.length > 0)
  const widthAt = (k: number) => Math.hypot(points[k] - points[k + 3], points[k + 1] - points[k + 4])
  assert.ok(widthAt(0) < 0.01 && widthAt(points.length - 6) < 0.01)
  for (let k = 0; k < points.length; k += 18) assert.ok(widthAt(k) < 0.6)
  assert.deepEqual(ghostFoam(path, 999), [])
})
