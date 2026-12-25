import { BOARDS } from '../sim/raft.ts'
import { valueNoise } from '../sim/random.ts'
import { BOARD_LENGTH, DECK, boardLocal } from './shape.ts'
import { sailPoint } from './rig.ts'
import { logPlaces } from './models.ts'
import { transform } from './math.ts'
import type { Vec3 } from './math.ts'
import type { Frame, Renderer } from './frame.ts'

export const createFlat = (canvas: HTMLCanvasElement): Renderer => {
  const context = canvas.getContext('2d')!
  let scaleBy = 1

  const render = (frame: Frame) => {
    context.setTransform(scaleBy, 0, 0, scaleBy, 0, 0)
    context.fillStyle = '#8C6A45'
    context.fillRect(0, 0, frame.view.width, frame.view.height)
    const project = (p: Vec3) => frame.camera.project(p)
    const onRaft = (p: Vec3) => project(transform(frame.raftModel, p))
    const line = (points: { x: number; y: number }[], colour: string, width: number) => {
      context.strokeStyle = colour
      context.lineWidth = width
      context.lineCap = 'round'
      context.beginPath()
      points.forEach((p, i) => (i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y)))
      context.stroke()
    }
    const perMetre = Math.hypot(onRaft([1, 0, 0]).x - onRaft([0, 0, 0]).x, onRaft([1, 0, 0]).y - onRaft([0, 0, 0]).y) || 30

    const { minX, minY, maxX, maxY } = frame.river.bounds
    context.fillStyle = '#5E4630'
    const step = 2
    for (let x = Math.max(minX, frame.raft.x - 36); x < Math.min(maxX, frame.raft.x + 36); x += step)
      for (let y = Math.max(minY, frame.raft.y - 36); y < Math.min(maxY, frame.raft.y + 36); y += step) {
        const d = frame.river.distanceToBank({ x, y })
        if (d < 0) continue
        const p = project([x, 0, -y])
        const mottle = valueNoise(x * 0.9, y * 0.9)
        context.fillStyle = d > 2 ? (mottle > 0.55 ? '#4c6b31' : mottle > 0.3 ? '#3F5A2A' : '#334a23') : '#5E4630'
        context.beginPath()
        context.arc(p.x + (mottle - 0.5) * perMetre, p.y + (valueNoise(y, x) - 0.5) * perMetre, perMetre * step * (0.6 + mottle * 0.35), 0, Math.PI * 2)
        context.fill()
      }

    const wind = Math.atan2(frame.wind.y, frame.wind.x)
    for (const gust of frame.gusts) {
      for (let i = -2; i <= 2; i++) {
        const x = gust.x + Math.cos(wind + Math.PI / 2) * i * 2
        const y = gust.y + Math.sin(wind + Math.PI / 2) * i * 2
        if (frame.river.distanceToBank({ x, y }) > -1) continue
        line([project([x, 0, -y]), project([x + Math.cos(wind) * 3, 0, -(y + Math.sin(wind) * 3)])], 'rgba(199,183,160,0.4)', 1.5)
      }
    }
    line(frame.trail.slice(-60).map(([, x, y]) => project([x, 0, -y])), 'rgba(94,70,48,0.8)', perMetre * 1.2)
    if (frame.ghost) line(frame.ghost.map(([, x, y]) => project([x, 0, -y])), 'rgba(199,183,160,0.35)', 2)

    for (const log of logPlaces) line([onRaft([log.aft, DECK, log.z]), onRaft([log.fore, DECK, log.z])], '#D9C9A3', perMetre * 0.56)
    for (const x of [2.25, -0.25, -2.35]) line([onRaft([x, DECK + 0.1, -2.6]), onRaft([x, DECK + 0.1, 2.6])], '#7A6442', perMetre * 0.18)
    for (const { item, local } of frame.cargo) {
      const p = onRaft([local[0], local[1] + 0.4, local[2]])
      context.fillStyle = item.kind === 'cotton' ? '#E8DEC6' : '#C4532F'
      context.beginPath()
      context.arc(p.x, p.y, perMetre * 0.55, 0, Math.PI * 2)
      context.fill()
    }
    BOARDS.forEach((_, i) => {
      const top = onRaft(boardLocal(i, frame.depths[i], BOARD_LENGTH))
      const foot = onRaft([BOARDS[i].x, DECK, -BOARDS[i].y])
      line([foot, top], frame.highlight === i ? '#B59B63' : '#4A2C1D', perMetre * 0.5)
    })
    context.fillStyle = 'rgba(232,222,198,0.92)'
    context.beginPath()
    const edge: Vec3[] = []
    for (let i = 0; i <= 12; i++) edge.push(sailPoint(frame, i / 12, 0))
    for (let i = 12; i >= 0; i--) edge.push(sailPoint(frame, i / 12, 1))
    edge.map(onRaft).forEach((p, i) => (i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y)))
    context.fill()
    line([onRaft(sailPoint(frame, 0.5, 1)), project(frame.knot)], '#B59B63', 3)
    line([onRaft([0, 6, 0]), project([transform(frame.raftModel, [0, 6, 0])[0] + Math.cos(wind) * 1.4, 6, transform(frame.raftModel, [0, 6, 0])[2] - Math.sin(wind) * 1.4])], '#3b2a1c', 4)
    const knot = project(frame.knot)
    context.fillStyle = '#4A2C1D'
    context.fillRect(knot.x - 14, knot.y - 5, 28, 10)
  }

  return {
    name: 'canvas 2d',
    render,
    resize: (view, ratio) => {
      scaleBy = ratio
      canvas.width = Math.round(view.width * ratio)
      canvas.height = Math.round(view.height * ratio)
    },
    reset: () => undefined,
  }
}
