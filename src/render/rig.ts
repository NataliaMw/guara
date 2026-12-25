import { Builder, MAT, STRIDE, arc } from './geometry.ts'
import { add3, cross3, dot3, mix3, mul3, norm3, sub3, transform } from './math.ts'
import type { Vec3 } from './math.ts'
import { DECK, MAST_HEIGHT, MAST_X, SAIL_DROP, braceShown, yardEnds } from './shape.ts'
import type { Frame } from './frame.ts'

const COLUMNS = 28
const ROWS = 20

export const sailPoint = (frame: Pick<Frame, 'yard' | 'fill' | 'flutter' | 'time'>, u: number, v: number): Vec3 => {
  const [a, b] = yardEnds(frame.yard)
  const narrow = 1 - v * 0.04
  const across = mix3(a, b, 0.5 + (u - 0.5) * narrow)
  const normal: Vec3 = [Math.cos(braceShown(frame.yard)), 0, -Math.sin(braceShown(frame.yard))]
  const full = Math.max(-1, Math.min(1, frame.fill * 1.5))
  const belly = full * 1.45 * Math.pow(Math.sin(Math.PI * Math.min(0.97, Math.max(0.03, u))), 0.8) * Math.sin(Math.PI * Math.min(0.94, v * 0.78 + 0.06))
  const shake = frame.flutter * v * (Math.sin(u * 13 - frame.time * 17) * 0.13 + Math.sin(u * 5 + v * 9 - frame.time * 11) * 0.09)
  const scallop = v * v * 0.2 * Math.sin(Math.PI * u)
  return [
    across[0] + normal[0] * (belly + shake),
    across[1] - v * SAIL_DROP + scallop + Math.abs(belly) * v * 0.12,
    across[2] + normal[2] * (belly + shake),
  ]
}

export const sailData = (frame: Frame): Float32Array => {
  const points: Vec3[] = []
  for (let j = 0; j <= ROWS; j++)
    for (let i = 0; i <= COLUMNS; i++) points.push(transform(frame.raftModel, sailPoint(frame, i / COLUMNS, j / ROWS)))
  const at = (i: number, j: number) => points[Math.max(0, Math.min(ROWS, j)) * (COLUMNS + 1) + Math.max(0, Math.min(COLUMNS, i))]
  const data = new Float32Array(COLUMNS * ROWS * 6 * STRIDE)
  let k = 0
  for (let i = 0; i < COLUMNS; i++)
    for (let j = 0; j < ROWS; j++)
      for (const [di, dj] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) {
        const x = i + di
        const y = j + dj
        const n = norm3(cross3(sub3(at(x, y + 1), at(x, y - 1)), sub3(at(x + 1, y), at(x - 1, y))))
        data.set([...at(x, y), ...n, (x / COLUMNS) * 4.8, (y / ROWS) * SAIL_DROP, MAT.cotton], k)
        k += STRIDE
      }
  return data
}

export const ropeData = (frame: Frame): { rig: Float32Array; lead: Float32Array } => {
  const b = new Builder()
  const lead = new Builder()
  const onRaft = (p: Vec3) => transform(frame.raftModel, p)
  const [a, z] = yardEnds(frame.yard)
  const apex: Vec3 = [MAST_X, MAST_HEIGHT, 0]
  const rope = (from: Vec3, to: Vec3, sag: number, radius: number) =>
    b.tube(arc(from, add3(mix3(from, to, 0.5), [0, -sag, 0]), to, 14), () => radius, 5, MAT.sisal, null)
  const pole = [add3(a, mul3(sub3(a, z), 0.06)), mix3(a, z, 0.5), add3(z, mul3(sub3(z, a), 0.06))]
  b.tube(pole.map((p) => onRaft(add3(p, [0, 0.06, 0]))), () => 0.075, 9, MAT.cane, MAT.endGrain)
  rope(onRaft(apex), onRaft(add3(mix3(a, z, 0.5), [0, 0.1, 0])), 0, 0.028)
  rope(onRaft(apex), onRaft([5.6, DECK, 0]), 0.14, 0.024)
  rope(onRaft(apex), onRaft([-5.2, DECK, 0]), 0.22, 0.024)
  const feather = onRaft(apex)
  b.tube([feather, add3(feather, [0, 0.62, 0])], () => 0.022, 5, MAT.cane)
  const corners = [sailPoint(frame, 0, 1), sailPoint(frame, 1, 1)]
  const [starboard, port] = corners[0][2] > corners[1][2] ? corners : [corners[1], corners[0]]
  rope(onRaft(starboard), onRaft([-1.6, DECK, 2.3]), 0.25, 0.026)
  rope(onRaft(port), onRaft([-1.6, DECK, -2.3]), 0.25, 0.026)
  const trailing = starboard[0] < port[0] ? starboard : port
  const side = dot3(sub3(frame.knot, onRaft([0, 0, 0])), sub3(onRaft([0, 0, 1]), onRaft([0, 0, 0]))) < 0 ? -2.62 : 2.62
  const fairlead = onRaft([-3.9, DECK + 0.12, side])
  rope(onRaft(trailing), fairlead, 0.2 + (1 - Math.abs(frame.fill)) * 0.6, 0.042)
  lead.tube(arc(fairlead, add3(mix3(fairlead, frame.knot, 0.5), [0, -0.22, 0]), frame.knot, 14), () => 0.05, 6, MAT.sisal, null)
  b.tube([onRaft([-3.9, DECK - 0.1, side * 0.96]), onRaft([-3.9, DECK + 0.3, side])], () => 0.07, 7, MAT.hardwood, MAT.endGrain)
  return { rig: b.build(), lead: lead.build() }
}
