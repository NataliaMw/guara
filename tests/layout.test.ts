import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BOARDS } from '../src/sim/raft.ts'
import { createCamera, sailingPose } from '../src/render/camera.ts'
import { boardTarget, inside, sheetHandle } from '../src/render/shape.ts'
import type { Rect } from '../src/render/shape.ts'
import { placed } from '../src/render/math.ts'

const phone = { width: 390, height: 844 }
const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

test('every board has a 48 px target at 390 wide and none overlaps another', () => {
  const model = placed([0, 0, 0], Math.PI / 2)
  for (const lag of [-10, -5, 0, 5, 10]) {
    const camera = createCamera(phone, sailingPose(phone, [0, 0, 0], Math.PI / 2 + (lag * Math.PI) / 180))
    for (const depths of [0, 0.5, 1, -1]) {
      const rects = BOARDS.map((_, i) => boardTarget(camera, model, i, depths < 0 ? i % 2 : depths))
      rects.forEach((a, i) => {
        assert.ok(a.width >= 48 && a.height >= 48)
        assert.ok(a.x >= 0 && a.x + a.width <= phone.width && a.y >= 0 && a.y + a.height <= phone.height)
        rects.slice(i + 1).forEach((b, k) => {
          assert.ok(!overlap(a, b), `lag ${lag} depth ${depths}: ${BOARDS[i].name} over ${BOARDS[i + 1 + k].name}`)
        })
      })
    }
  }
})

test('bow boards sit in the upper half and stern boards below them', () => {
  const camera = createCamera(phone, sailingPose(phone, [0, 0, 0], Math.PI / 2))
  const model = placed([0, 0, 0], Math.PI / 2)
  BOARDS.forEach((board, i) => {
    const y = boardTarget(camera, model, i, 0.5).y + 24
    if (board.x > 2) assert.ok(y < phone.height / 2, `${board.name} at ${y}`)
    if (board.x < -2) assert.ok(y > phone.height / 2 - 24, `${board.name} at ${y}`)
  })
})

test('the sheet knot rests along the bottom edge and clear of the boards', () => {
  const camera = createCamera(phone, sailingPose(phone, [0, 0, 0], Math.PI / 2))
  const model = placed([0, 0, 0], Math.PI / 2)
  for (const yard of [-1.2, 0, 1.2]) {
    const knot = sheetHandle(phone, yard)
    assert.ok(knot.y > phone.height - 80 && knot.x > 24 && knot.x < phone.width - 24)
    BOARDS.forEach((_, i) => assert.ok(!inside(boardTarget(camera, model, i, 0), knot.x, knot.y)))
  }
})
