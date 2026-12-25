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

type Point = { x: number; y: number }
type Sheet = { x: number; y: number; width: number; height: number }

const INK = '#4A2C1D'
const ACHIOTE = '#b23a1c'
const FONT = "'IM Fell English', serif"

export const spokenTime = (seconds: number): string => {
  const whole = Math.round(seconds)
  const minutes = Math.floor(whole / 60)
  const rest = whole % 60
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`
  return minutes ? `${part(minutes, 'minute')} and ${part(rest, 'second')}` : part(rest, 'second')
}

const sheetFor = (view: Viewport): Sheet => {
  const side = Math.max(14, view.width * 0.045)
  const top = Math.max(58, view.height * 0.09)
  return { x: side, y: top, width: view.width - side * 2, height: view.height - top - Math.max(52, view.height * 0.08) }
}

const outline = (context: CanvasRenderingContext2D, sheet: Sheet) => {
  const { x, y, width, height } = sheet
  context.beginPath()
  context.moveTo(x, y)
  context.quadraticCurveTo(x + width / 2, y + 16, x + width, y)
  context.quadraticCurveTo(x + width - 13, y + height * 0.5, x + width + 3, y + height - 6)
  context.quadraticCurveTo(x + width * 0.5, y + height + 30, x - 3, y + height - 6)
  context.quadraticCurveTo(x + 13, y + height * 0.5, x, y)
  context.closePath()
}

const water = (context: CanvasRenderingContext2D, view: Viewport) => {
  context.fillStyle = '#5E4630'
  context.fillRect(0, 0, view.width, view.height)
  for (let i = 0; i < (view.width * view.height) / 900; i++) {
    const x = valueNoise(i * 1.37, 4) * view.width * 1.6 - view.width * 0.3
    const y = valueNoise(2, i * 2.11) * view.height * 1.6 - view.height * 0.3
    const long = 14 + valueNoise(i, i) * 60
    context.strokeStyle = valueNoise(i * 3.1, 8) > 0.5 ? 'rgba(164,133,91,0.22)' : 'rgba(43,28,16,0.25)'
    context.lineWidth = 1 + valueNoise(i * 0.7, 2) * 3
    context.beginPath()
    context.moveTo(x, y)
    context.quadraticCurveTo(x + long / 2, y - 6, x + long, y + 2)
    context.stroke()
  }
}

const weave = (): HTMLCanvasElement => {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 96
  const context = tile.getContext('2d')!
  for (let i = 0; i < 96; i += 4) {
    context.fillStyle = `rgba(122,100,66,${0.08 + valueNoise(i * 0.63, 1) * 0.2})`
    context.fillRect(0, i, 96, 1.4)
    context.fillStyle = `rgba(122,100,66,${0.05 + valueNoise(5, i * 0.81) * 0.16})`
    context.fillRect(i, 0, 1.4, 96)
  }
  for (let x = 0; x < 96; x += 4)
    for (let y = (x / 4) % 2 ? 4 : 0; y < 96; y += 8) {
      context.fillStyle = 'rgba(255,247,224,0.28)'
      context.fillRect(x + 1, y + 1, 3, 3)
    }
  return tile
}

const folds = (sheet: Sheet): HTMLCanvasElement => {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(sheet.width / 4)
  canvas.height = Math.ceil(sheet.height / 4)
  const context = canvas.getContext('2d')!
  const image = context.createImageData(canvas.width, canvas.height)
  const height = (u: number, v: number): number => {
    let total = 0
    for (const [corner, turn] of [[0, 1], [1, -1]]) {
      const angle = Math.atan2(v + 0.08, (u - corner) * turn)
      const far = Math.hypot(u - corner, v)
      total += Math.sin(angle * 11 + valueNoise(angle * 3, corner) * 3) * Math.exp(-far * 1.5) * 0.055 * Math.min(1, far * 5)
    }
    const belly = Math.sin(u * Math.PI * 3 + valueNoise(u * 2, v * 2) * 1.6) * 0.022 * v
    const crumple = (valueNoise(u * 9, v * 7) - 0.5) * 0.018 + (valueNoise(u * 26, v * 20) - 0.5) * 0.005
    return total + belly + crumple
  }
  const e = 0.004
  for (let j = 0; j < canvas.height; j++)
    for (let i = 0; i < canvas.width; i++) {
      const u = i / canvas.width
      const v = j / canvas.height
      const slope = ((height(u + e, v) - height(u - e, v)) / (2 * e)) * 0.55 + ((height(u, v + e) - height(u, v - e)) / (2 * e)) * 0.3
      const sun = 1 - Math.hypot(u - 0.78, v - 0.18) * 0.3
      const light = Math.max(0.68, Math.min(1.06, sun - slope * 0.45))
      const stain = Math.max(0, valueNoise(u * 4 + 9, v * 3) * valueNoise(u * 13, v * 11) - 0.3)
      const k = (j * canvas.width + i) * 4
      image.data[k] = Math.min(255, 232 * light - stain * 60)
      image.data[k + 1] = Math.min(255, 218 * light ** 1.18 - stain * 90)
      image.data[k + 2] = Math.min(255, 190 * light ** 1.4 - stain * 100)
      image.data[k + 3] = 255
    }
  context.putImageData(image, 0, 0)
  return canvas
}

const rope = (context: CanvasRenderingContext2D, points: Point[], width: number) => {
  context.lineCap = 'round'
  context.lineJoin = 'round'
  const trace = () => {
    context.beginPath()
    points.forEach((p, i) => (i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y)))
    context.stroke()
  }
  context.strokeStyle = '#3a2716'
  context.lineWidth = width + 2
  trace()
  context.strokeStyle = '#B59B63'
  context.lineWidth = width
  trace()
  context.strokeStyle = 'rgba(94,70,48,0.8)'
  context.lineWidth = width
  context.setLineDash([1.6, 4.5])
  trace()
  context.setLineDash([])
}

const rigging = (context: CanvasRenderingContext2D, sheet: Sheet) => {
  const { x, y, width, height } = sheet
  const yard = y - 12
  const pole = context.createLinearGradient(0, yard - 9, 0, yard + 9)
  pole.addColorStop(0, '#c2a771')
  pole.addColorStop(1, '#5E4630')
  context.strokeStyle = pole
  context.lineWidth = 15
  context.lineCap = 'round'
  context.beginPath()
  context.moveTo(x - 16, yard - 2)
  context.lineTo(x + width + 16, yard + 2)
  context.stroke()
  for (let i = 0; i <= 8; i++) {
    const at = x + 8 + ((width - 16) * i) / 8
    const sag = y + 16 * 2 * (i / 8) * (1 - i / 8) + 7
    rope(context, [{ x: at - 3, y: yard - 9 }, { x: at + 3, y: yard + 9 }, { x: at, y: sag }], 3)
  }
  rope(context, [{ x: x - 3, y: y + height - 6 }, { x: x - 30, y: y + height + 40 }], 4)
  rope(context, [{ x: x + width + 3, y: y + height - 6 }, { x: x + width + 30, y: y + height + 40 }], 4)
}

const hem = (context: CanvasRenderingContext2D, sheet: Sheet) => {
  context.save()
  outline(context, sheet)
  context.clip()
  context.strokeStyle = 'rgba(94,70,48,0.2)'
  context.lineWidth = 26
  outline(context, sheet)
  context.stroke()
  context.strokeStyle = 'rgba(74,44,29,0.6)'
  context.lineWidth = 1.6
  context.setLineDash([8, 6])
  const inner = { x: sheet.x + 10, y: sheet.y + 10, width: sheet.width - 20, height: sheet.height - 20 }
  outline(context, inner)
  context.stroke()
  const panel = Math.max(150, sheet.width / 4)
  for (let x = sheet.x + panel; x < sheet.x + sheet.width - panel / 2; x += panel) {
    context.setLineDash([])
    context.strokeStyle = 'rgba(94,70,48,0.16)'
    context.lineWidth = 9
    context.beginPath()
    context.moveTo(x, sheet.y)
    context.quadraticCurveTo(x - 9, sheet.y + sheet.height / 2, x, sheet.y + sheet.height + 30)
    context.stroke()
    context.strokeStyle = 'rgba(74,44,29,0.45)'
    context.lineWidth = 1.2
    context.setLineDash([7, 5])
    context.stroke()
  }
  context.setLineDash([])
  context.restore()
}

const brush = (context: CanvasRenderingContext2D, line: Point[], colour: string, width: number, seed: number) => {
  context.lineCap = 'round'
  context.strokeStyle = colour
  for (let bristle = 0; bristle < 5; bristle++) {
    const offset = (bristle / 4 - 0.5) * width * 0.8
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i]
      const b = line[i + 1]
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const nx = -(b.y - a.y) / length
      const ny = (b.x - a.x) / length
      const load = valueNoise(i * 0.13 + seed, bristle * 3.7)
      if (load < 0.2) continue
      context.lineWidth = width * (0.18 + load * 0.42)
      context.beginPath()
      context.moveTo(a.x + nx * offset, a.y + ny * offset)
      context.lineTo(b.x + nx * offset, b.y + ny * offset)
      context.stroke()
    }
  }
}

const resample = (line: Point[], step: number): Point[] => {
  const out = line.slice(0, 1)
  for (let i = 1; i < line.length; i++) {
    const from = out[out.length - 1]
    const gap = Math.hypot(line[i].x - from.x, line[i].y - from.y)
    for (let k = 1; k <= gap / step; k++) out.push({ x: from.x + ((line[i].x - from.x) * k * step) / gap, y: from.y + ((line[i].y - from.y) * k * step) / gap })
  }
  return out
}

const handMark = (context: CanvasRenderingContext2D, x: number, y: number) => {
  context.save()
  context.translate(x, y)
  context.rotate(-0.25)
  context.fillStyle = ACHIOTE
  context.strokeStyle = ACHIOTE
  context.lineCap = 'round'
  for (let i = 0; i < 90; i++) {
    const a = valueNoise(i * 2.3, 1) * 17
    const r = Math.sqrt(valueNoise(3, i * 1.9)) * 17
    context.globalAlpha = 0.45
    context.beginPath()
    context.arc(Math.cos(a) * r, 9 + Math.sin(a) * r, 4, 0, Math.PI * 2)
    context.fill()
  }
  context.globalAlpha = 0.85
  context.lineWidth = 9
  for (const [fx, fy, tx, ty] of [[-12, 0, -22, -20], [-5, -6, -9, -31], [4, -7, 6, -33], [12, -2, 20, -24], [14, 15, 31, 4]]) {
    context.beginPath()
    context.moveTo(fx, fy)
    context.lineTo(tx, ty)
    context.stroke()
  }
  context.restore()
}

type Plan = { toScreen: (world: Vec) => Point; toWorld: (x: number, y: number) => Vec }

const planFor = (view: Viewport, sheet: Sheet, content: ChartContent): Plan => {
  const tall = view.height > view.width
  const all = [...content.path.map(([, x, y]) => ({ x, y })), content.landing]
  const span = (key: 'x' | 'y') => Math.max(...all.map((p) => p[key])) - Math.min(...all.map((p) => p[key]))
  const turned = !tall && span('x') < span('y')
  const turn = (p: Vec): Vec => (turned ? { x: p.y, y: -p.x } : p)
  const turnedAll = all.map(turn)
  const xs = turnedAll.map((p) => p.x)
  const ys = turnedAll.map((p) => p.y)
  const margin = 15
  const box = { x: sheet.x + sheet.width * 0.06, y: sheet.y + sheet.height * 0.25, width: sheet.width * 0.88, height: sheet.height * 0.66 }
  const scale = Math.min(box.width / (Math.max(...xs) - Math.min(...xs) + margin * 2), box.height / (Math.max(...ys) - Math.min(...ys) + margin * 2))
  const middle = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
  return {
    toScreen: (world) => {
      const p = turn(world)
      return { x: box.x + box.width / 2 + (p.x - middle.x) * scale, y: box.y + box.height / 2 - (p.y - middle.y) * scale }
    },
    toWorld: (x, y) => {
      const p = { x: (x - box.x - box.width / 2) / scale + middle.x, y: (box.y + box.height / 2 - y) / scale + middle.y }
      return turned ? { x: -p.y, y: p.x } : p
    },
  }
}

const banks = (context: CanvasRenderingContext2D, sheet: Sheet, content: ChartContent, plan: Plan) => {
  const written = (p: Point) => p.x < sheet.x + Math.min(sheet.width, 640) && p.y < sheet.y + Math.max(150, sheet.height * 0.23)
  const cell = 6
  const columns = Math.ceil(sheet.width / cell) + 1
  const rows = Math.ceil(sheet.height / cell) + 1
  const field: number[] = []
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) field.push(content.river.distanceToBank(plan.toWorld(sheet.x + i * cell, sheet.y + j * cell)))
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < columns - 1; i++) {
      const corners = [field[j * columns + i], field[j * columns + i + 1], field[(j + 1) * columns + i + 1], field[(j + 1) * columns + i]]
      const at = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]
      const cross: Point[] = []
      for (let e = 0; e < 4; e++) {
        const a = corners[e]
        const b = corners[(e + 1) % 4]
        if (a > 0 === b > 0) continue
        const t = a / (a - b)
        const [ax, ay] = at[e]
        const [bx, by] = at[(e + 1) % 4]
        cross.push({ x: sheet.x + (ax + (bx - ax) * t) * cell, y: sheet.y + (ay + (by - ay) * t) * cell })
      }
      if (cross.length < 2 || written(cross[0])) continue
      context.strokeStyle = 'rgba(74,44,29,0.82)'
      context.lineCap = 'round'
      context.lineWidth = 1.4 + valueNoise(cross[0].x / 23, cross[0].y / 23) * 4.5
      context.beginPath()
      context.moveTo(cross[0].x, cross[0].y)
      context.lineTo(cross[1].x, cross[1].y)
      context.stroke()
    }

  for (let y = sheet.y; y < sheet.y + sheet.height; y += 8)
    for (let x = sheet.x; x < sheet.x + sheet.width; x += 8) {
      const px = x + valueNoise(x * 0.37, y * 0.53) * 8
      const py = y + valueNoise(x * 0.61 + 5, y * 0.29) * 8
      const d = content.river.distanceToBank(plan.toWorld(px, py))
      if (d < 0.6 || d > 15 || written({ x: px, y: py })) continue
      const thicket = valueNoise(x / 41, y / 37) * 1.3 - d / 20
      if (thicket < 0.3) continue
      const green = valueNoise(x * 0.23, y * 0.19)
      context.fillStyle = `rgba(${48 + green * 40},${66 + green * 40},32,${Math.min(0.75, thicket)})`
      for (let dab = 0; dab < 3; dab++) {
        context.beginPath()
        const tilt = valueNoise(x + dab * 9, y) * 6.3
        context.ellipse(px + Math.cos(tilt) * 3.5, py + Math.sin(tilt) * 3.5, 2 + green * 3.5, 1.3 + green, tilt, 0, Math.PI * 2)
        context.fill()
      }
      if (d < 3.5 && valueNoise(x * 0.71, y * 0.67) > 0.55) {
        context.strokeStyle = 'rgba(74,44,29,0.6)'
        context.lineWidth = 0.9
        context.beginPath()
        context.moveTo(px - 4, py + 8)
        context.quadraticCurveTo(px - 3, py + 1, px, py)
        context.quadraticCurveTo(px + 3, py + 1, px + 4, py + 7)
        context.stroke()
      }
    }
}

let painted: { key: string; canvas: HTMLCanvasElement } | null = null

const backdrop = (view: Viewport, ratio: number, content: ChartContent, plan: Plan, sheet: Sheet): HTMLCanvasElement => {
  const key = `${view.width}x${view.height}@${ratio}/${content.title}/${content.path.length}/${document.fonts.status}`
  if (painted?.key === key) return painted.canvas
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(view.width * ratio)
  canvas.height = Math.round(view.height * ratio)
  const context = canvas.getContext('2d')!
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  water(context, view)
  context.save()
  context.shadowColor = 'rgba(20,12,5,0.6)'
  context.shadowBlur = 34
  context.shadowOffsetX = -18
  context.shadowOffsetY = 22
  context.fillStyle = '#d9cba8'
  outline(context, sheet)
  context.fill()
  context.restore()
  context.save()
  outline(context, sheet)
  context.clip()
  const shade = folds(sheet)
  context.drawImage(shade, sheet.x - 4, sheet.y - 4, sheet.width + 8, sheet.height + 36)
  context.globalCompositeOperation = 'multiply'
  context.fillStyle = context.createPattern(weave(), 'repeat')!
  context.fillRect(0, 0, view.width, view.height)
  banks(context, sheet, content, plan)
  context.restore()
  hem(context, sheet)
  rigging(context, sheet)
  painted = { key, canvas }
  return canvas
}

export const drawChart = (canvas: HTMLCanvasElement, view: Viewport, ratio: number, content: ChartContent, progress: number): void => {
  canvas.width = Math.round(view.width * ratio)
  canvas.height = Math.round(view.height * ratio)
  const context = canvas.getContext('2d')!
  const sheet = sheetFor(view)
  const plan = planFor(view, sheet, content)
  context.drawImage(backdrop(view, ratio, content, plan, sheet), 0, 0)
  context.setTransform(ratio, 0, 0, ratio, 0, 0)

  const track = (path: Sample[]) => path.map(([, x, y]) => plan.toScreen({ x, y }))
  if (content.best) {
    context.strokeStyle = 'rgba(94,70,48,0.55)'
    context.lineWidth = 2
    context.lineCap = 'round'
    context.setLineDash([1, 8])
    context.beginPath()
    track(content.best).forEach((p, i) => (i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y)))
    context.stroke()
    context.setLineDash([])
  }
  context.save()
  context.globalCompositeOperation = 'multiply'
  const sailed = content.path.slice(0, Math.max(2, Math.ceil(content.path.length * progress)))
  const arrived = progress >= 1 ? [plan.toScreen(content.landing)] : []
  const line = resample([...track(sailed), ...arrived], 5)
  const thick = Math.max(9, Math.min(17, view.width / 85))
  brush(context, line, 'rgba(178,58,28,0.6)', thick, 3)
  for (const [t, x, y] of sailed) {
    if (t === 0 || t % 10 >= 0.5) continue
    const p = plan.toScreen({ x, y })
    context.fillStyle = 'rgba(122,36,16,0.9)'
    context.beginPath()
    context.ellipse(p.x, p.y, thick * 0.42, thick * 0.34, t, 0, Math.PI * 2)
    context.fill()
  }
  context.restore()

  const goal = plan.toScreen(content.landing)
  context.fillStyle = ACHIOTE
  context.strokeStyle = INK
  context.lineWidth = 1.4
  context.beginPath()
  context.moveTo(goal.x, goal.y + 13)
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI + (i / 6) * Math.PI
    context.quadraticCurveTo(goal.x + Math.cos(a - 0.26) * 29, goal.y + Math.sin(a - 0.26) * 29, goal.x + Math.cos(a) * 21, goal.y + Math.sin(a) * 21)
  }
  context.closePath()
  context.fill()
  context.stroke()
  context.beginPath()
  for (let i = 1; i < 6; i++) {
    const a = Math.PI + (i / 6) * Math.PI
    context.moveTo(goal.x, goal.y + 10)
    context.lineTo(goal.x + Math.cos(a) * 19, goal.y + Math.sin(a) * 19)
  }
  context.stroke()

  const tall = view.height > view.width
  const size = Math.max(22, Math.min(46, view.width / 30))
  const left = sheet.x + Math.max(26, sheet.width * 0.04)
  const room = sheet.width - (left - sheet.x) * 2
  context.textAlign = 'left'
  context.fillStyle = INK
  context.font = `italic ${size}px ${FONT}`
  const words = content.title.split(', ')
  const heading = tall ? words : [content.title]
  heading.forEach((text, i) => context.fillText(text, left, sheet.y + size * (1.6 + i * 1.05), room))
  const under = sheet.y + size * (1.6 + heading.length * 1.05)
  context.font = `${size * 0.66}px ${FONT}`
  context.fillText(`${spokenTime(content.seconds)}, a red knot every ten`, left, under, room)
  if (content.handsOff) {
    context.fillText('She held her own course.', left, under + size * 0.85, room)
    handMark(context, sheet.x + sheet.width - 62, sheet.y + sheet.height - 62)
  }

  context.textAlign = 'center'
  context.fillStyle = '#E8DEC6'
  context.font = `italic ${Math.max(17, size * 0.6)}px ${FONT}`
  context.fillText(
    content.again ? 'Touch the cloth to sail from the Guayas again.' : 'Touch the cloth to load for the next voyage.',
    view.width / 2,
    view.height - 16,
    view.width - 24,
  )
}
