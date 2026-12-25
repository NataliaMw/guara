import { valueNoise } from '../sim/random.ts'
import type { River } from '../sim/river.ts'
import type { Sample } from '../sim/voyage.ts'
import type { Vec } from '../sim/vec.ts'
import type { Viewport } from './camera.ts'

export type ChartContent = {
  river: River
  path: Sample[]
  best: Sample[] | null
  landing: Vec
  title: string
  seconds: number
  handsOff: boolean
  again: boolean
}

const INK = '#4A2C1D'
const FONT = "'IM Fell English', serif"

export const spokenTime = (seconds: number): string => {
  const whole = Math.round(seconds)
  const minutes = Math.floor(whole / 60)
  const rest = whole % 60
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`
  return minutes ? `${part(minutes, 'minute')} and ${part(rest, 'second')}` : part(rest, 'second')
}

const cloth = (context: CanvasRenderingContext2D, view: Viewport) => {
  context.fillStyle = '#E8DEC6'
  context.fillRect(0, 0, view.width, view.height)
  for (let y = 0; y < view.height; y += 3) {
    context.fillStyle = `rgba(122,100,66,${0.035 + valueNoise(3.3, y * 0.71) * 0.085})`
    context.fillRect(0, y, view.width, 1.2)
  }
  for (let x = 0; x < view.width; x += 3) {
    context.fillStyle = `rgba(122,100,66,${0.02 + valueNoise(x * 0.67, 9.1) * 0.075})`
    context.fillRect(x, 0, 1.2, view.height)
  }
  for (let x = 0; x < view.width; x += 12)
    for (let y = 0; y < view.height; y += 12) {
      const tone = valueNoise(x / 190, y / 190) + valueNoise(x / 47 + 9, y / 61) * 0.4
      context.fillStyle = tone > 0.7 ? `rgba(150,118,74,${(tone - 0.7) * 0.2})` : `rgba(255,246,222,${(0.7 - tone) * 0.2})`
      context.fillRect(x, y, 12, 12)
    }
  const panel = Math.max(220, view.width / 4.4)
  for (let x = panel * 0.62; x < view.width; x += panel) {
    context.fillStyle = 'rgba(94,70,48,0.12)'
    context.fillRect(x, 0, 9, view.height)
    context.strokeStyle = 'rgba(94,70,48,0.45)'
    context.lineWidth = 1.3
    context.setLineDash([7, 5])
    for (const offset of [2, 7]) {
      context.beginPath()
      context.moveTo(x + offset, 0)
      context.lineTo(x + offset, view.height)
      context.stroke()
    }
    context.setLineDash([])
  }
}

const handMark = (context: CanvasRenderingContext2D, x: number, y: number) => {
  context.save()
  context.translate(x, y)
  context.fillStyle = 'rgba(74,44,29,0.85)'
  context.beginPath()
  context.ellipse(0, 8, 11, 12, 0, 0, Math.PI * 2)
  context.fill()
  context.strokeStyle = 'rgba(74,44,29,0.85)'
  context.lineCap = 'round'
  context.lineWidth = 6
  for (const [fx, fy, tx, ty] of [[-8, 2, -15, -11], [-3, -2, -6, -19], [3, -2, 4, -20], [8, 2, 13, -14], [9, 11, 20, 4]]) {
    context.beginPath()
    context.moveTo(fx, fy)
    context.lineTo(tx, ty)
    context.stroke()
  }
  context.restore()
}

export const drawChart = (canvas: HTMLCanvasElement, view: Viewport, ratio: number, content: ChartContent, progress: number): void => {
  canvas.width = Math.round(view.width * ratio)
  canvas.height = Math.round(view.height * ratio)
  const context = canvas.getContext('2d')!
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  cloth(context, view)

  const sailedY = [...content.path.map(([, , y]) => y), content.landing.y]
  const sailedX = [...content.path.map(([, x]) => x), content.landing.x]
  const tall = view.height > view.width
  const turned = !tall && Math.max(...sailedX) - Math.min(...sailedX) < Math.max(...sailedY) - Math.min(...sailedY)
  const turn = (p: Vec): Vec => (turned ? { x: p.y, y: -p.x } : p)
  const sailed = content.path.map(([, x, y]) => turn({ x, y })).concat(turn(content.landing))
  const margin = 24
  const minX = Math.min(...sailed.map((p) => p.x)) - margin
  const maxX = Math.max(...sailed.map((p) => p.x)) + margin
  const minY = Math.min(...sailed.map((p) => p.y)) - margin
  const maxY = Math.max(...sailed.map((p) => p.y)) + margin
  const box = { x: view.width * 0.08, y: view.height * 0.19, width: view.width * 0.84, height: view.height * 0.63 }
  const scale = Math.min(box.width / (maxX - minX), box.height / (maxY - minY))
  const middle = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }
  const toScreen = (world: Vec) => {
    const p = turn(world)
    return { x: box.x + box.width / 2 + (p.x - middle.x) * scale, y: box.y + box.height / 2 - (p.y - middle.y) * scale }
  }
  const toWorld = (x: number, y: number): Vec => {
    const p = { x: (x - box.x - box.width / 2) / scale + middle.x, y: (box.y + box.height / 2 - y) / scale + middle.y }
    return turned ? { x: -p.y, y: p.x } : p
  }

  const cell = 5
  const top = box.y - 20
  const bottom = box.y + box.height + 20
  const columns = Math.ceil(view.width / cell) + 1
  const rows = Math.ceil((bottom - top) / cell) + 1
  const field: number[] = []
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) field.push(content.river.distanceToBank(toWorld(i * cell, top + j * cell)))
  const value = (i: number, j: number) => field[j * columns + i]
  const fade = (x: number, y: number) => Math.min(1, Math.max(0, Math.min(x - 8, view.width - 8 - x, y - top, bottom - y) / 90))

  for (const [level, alpha, width] of [[0, 0.95, 1.8], [-1.6, 0.4, 0.9], [-3.6, 0.2, 0.8]]) {
    context.lineWidth = width
    for (let j = 0; j < rows - 1; j++)
      for (let i = 0; i < columns - 1; i++) {
        const corners = [value(i, j) - level, value(i + 1, j) - level, value(i + 1, j + 1) - level, value(i, j + 1) - level]
        const at = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]
        const cross: [number, number][] = []
        for (let e = 0; e < 4; e++) {
          const a = corners[e]
          const b = corners[(e + 1) % 4]
          if (a > 0 === b > 0) continue
          const t = a / (a - b)
          const [ax, ay] = at[e]
          const [bx, by] = at[(e + 1) % 4]
          cross.push([(ax + (bx - ax) * t) * cell, top + (ay + (by - ay) * t) * cell])
        }
        if (cross.length < 2) continue
        context.strokeStyle = `rgba(74,44,29,${alpha * fade(...cross[0])})`
        context.beginPath()
        context.moveTo(...cross[0])
        context.lineTo(...cross[1])
        context.stroke()
      }
  }

  for (let y = top; y < bottom; y += 11)
    for (let x = 0; x < view.width; x += 11) {
      const px = x + valueNoise(x * 0.37, y * 0.53) * 9
      const py = y + valueNoise(x * 0.61 + 5, y * 0.29) * 9
      const d = content.river.distanceToBank(toWorld(px, py))
      if (d < 0.8 || d > 13 || valueNoise(x * 0.19, y * 0.23) < d / 22) continue
      context.strokeStyle = `rgba(63,90,42,${0.85 * fade(px, py)})`
      context.fillStyle = `rgba(63,90,42,${0.28 * fade(px, py)})`
      context.lineWidth = 1.1
      context.beginPath()
      context.arc(px, py - 3, 4.2, 0, Math.PI * 2)
      context.fill()
      context.stroke()
      context.beginPath()
      context.moveTo(px - 3, py + 5)
      context.lineTo(px, py)
      context.lineTo(px + 3, py + 5)
      context.stroke()
    }

  const track = (path: Sample[]) => path.map(([, x, y]) => toScreen({ x, y }))
  const stroke = (line: Vec[], colour: string, width: number, dash: number[]) => {
    context.strokeStyle = colour
    context.lineWidth = width
    context.lineJoin = 'round'
    context.lineCap = 'round'
    context.setLineDash(dash)
    context.beginPath()
    line.forEach((p, i) => (i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y)))
    context.stroke()
    context.setLineDash([])
  }
  if (content.best) stroke(track(content.best), 'rgba(122,100,66,0.55)', 2, [2, 7])
  const shown = track(content.path.slice(0, Math.max(2, Math.ceil(content.path.length * progress))))
  stroke(shown, 'rgba(94,70,48,0.2)', 11, [])
  stroke(shown, INK, 2.6, [])
  for (let i = 8; i < shown.length; i += 14) {
    const a = shown[i - 1]
    const b = shown[i]
    const angle = Math.atan2(b.y - a.y, b.x - a.x)
    stroke(
      [
        { x: b.x - Math.cos(angle - 0.6) * 9, y: b.y - Math.sin(angle - 0.6) * 9 },
        b,
        { x: b.x - Math.cos(angle + 0.6) * 9, y: b.y - Math.sin(angle + 0.6) * 9 },
      ],
      INK,
      1.6,
      [],
    )
  }

  const goal = toScreen(content.landing)
  context.fillStyle = '#C4532F'
  context.strokeStyle = INK
  context.lineWidth = 1.2
  context.beginPath()
  context.moveTo(goal.x, goal.y + 10)
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI + (i / 6) * Math.PI
    context.quadraticCurveTo(
      goal.x + Math.cos(a - 0.26) * 22,
      goal.y + Math.sin(a - 0.26) * 22,
      goal.x + Math.cos(a) * 16,
      goal.y + Math.sin(a) * 16,
    )
  }
  context.closePath()
  context.fill()
  context.stroke()
  for (let i = 1; i < 6; i++) {
    const a = Math.PI + (i / 6) * Math.PI
    stroke([{ x: goal.x, y: goal.y + 8 }, { x: goal.x + Math.cos(a) * 14, y: goal.y + Math.sin(a) * 14 }], 'rgba(74,44,29,0.6)', 1, [])
  }

  context.fillStyle = INK
  context.textAlign = 'center'
  const size = Math.max(21, Math.min(40, view.width / 30))
  context.font = `italic ${size}px ${FONT}`
  context.fillText(content.title, view.width / 2, view.height * 0.09, view.width - 24)
  context.font = `${size * 0.66}px ${FONT}`
  const held = content.handsOff ? ', and she held her own course' : ''
  context.fillText(`${spokenTime(content.seconds)}${tall ? '' : held}`, view.width / 2, view.height * 0.09 + size * 1.1)
  if (tall && content.handsOff) context.fillText('She held her own course.', view.width / 2, view.height * 0.09 + size * 1.95)
  if (content.handsOff) handMark(context, tall ? view.width / 2 : view.width * 0.88, tall ? view.height * 0.86 : view.height * 0.11)
  context.font = `italic ${size * 0.62}px ${FONT}`
  context.fillText(
    content.again ? 'Touch the cloth to sail from the Guayas again.' : 'Touch the cloth to load for the next voyage.',
    view.width / 2,
    view.height * 0.93,
    view.width - 24,
  )
}
