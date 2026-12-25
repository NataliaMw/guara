import { BOARDS, DEFAULT_YARD, MAX_YARD, boardLoad } from './sim/raft.ts'
import { STEP, VOYAGES, createSailing, currentAt, stepSailing } from './sim/voyage.ts'
import type { Sailing } from './sim/voyage.ts'
import { DEFAULT_CARGO, SLOTS, loadsFrom } from './sim/cargo.ts'
import type { Cargo } from './sim/cargo.ts'
import { keepBest, readBest } from './sim/logbook.ts'
import type { Entry, Store } from './sim/logbook.ts'
import { createClumps, driftClumps, surveyClumps } from './sim/drift.ts'
import { lookAhead, steerToward } from './sim/helm.ts'
import { add, scale, clamp, degrees, wrapAngle, lerp } from './sim/vec.ts'
import type { Vec } from './sim/vec.ts'
import { boardPose, createCamera, departurePose, loadingPose, mixPose, sailingPose } from './render/camera.ts'
import type { Camera, CameraPose } from './render/camera.ts'
import { DECK, boardTarget, inside, sheetHandle, slotLocal, submerged, yardFromHandle } from './render/shape.ts'
import { placed, transform, norm3 } from './render/math.ts'
import type { Mat4, Vec3 } from './render/math.ts'
import { createScene } from './render/scene.ts'
import { createFlat } from './render/flat.ts'
import { drawChart, spokenTime } from './render/chart.ts'
import type { Close, Frame } from './render/frame.ts'
import { createSound } from './audio/sound.ts'
import { createHands } from './input/hands.ts'
import type { Lever } from './input/hands.ts'

type Mode = 'sail' | 'load' | 'chart'

type Grip =
  | { kind: 'board'; index: number; fromY: number; fromDepth: number }
  | { kind: 'sheet'; fromX: number; fromY: number; fromYard: number }
  | { kind: 'cargo'; index: number }

const SINK_RATE = 1.6
const RISE_RATE = 2.4
const TRAVEL = 120
const SHARPNESS = [1.5, 1.2, 1]

const today = (): string => {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

const memoryStore = (): Store => {
  try {
    window.localStorage.getItem('guara')
    return window.localStorage
  } catch {
    const map = new Map<string, string>()
    return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) }
  }
}

export const start = (): void => {
  const water = document.querySelector<HTMLCanvasElement>('#water')!
  const chart = document.querySelector<HTMLCanvasElement>('#chart')!
  const line = document.querySelector<HTMLElement>('#line')!
  const say = document.querySelector<HTMLElement>('#say')!
  const gourd = document.querySelector<HTMLButtonElement>('#gourd')!
  const query = new URLSearchParams(location.search)
  const date = query.get('date') ?? today()
  const stillness = window.matchMedia('(prefers-reduced-motion: reduce)')
  const renderer = (query.has('flat') ? null : createScene(water)) ?? createFlat(water)
  const sound = createSound()
  const store = memoryStore()

  let view = { width: 0, height: 0 }
  let mode: Mode = 'sail'
  let voyage: Sailing
  let cargo: Cargo[] = DEFAULT_CARGO.map((c) => ({ ...c }))
  let targets: number[] = []
  let wetTops = BOARDS.map(() => 0)
  let released = BOARDS.map(() => -10)
  let grip: Grip | null = null
  let keyHeld = false
  let keyboard = false
  let camera: Camera
  let pose: CameraPose | null = null
  let yaw = 0
  let raftModel: Mat4
  let clock = 0
  let arrivedAt = -1
  let chartAt = 0
  let chartDone = false
  let quality = 0
  let lean = 0
  let entry: Entry | null = null
  let ghost: Entry | null = null
  let dragged: Vec3 | null = null
  let windDrift: Vec = { x: 0, y: 0 }
  let flowDrift: Vec = { x: 0, y: 0 }
  let clumps = createClumps({ x: 0, y: 0 })
  let surveyed = 0
  let stampWait = 0
  let lastYawRate = 0
  let strain = 0
  let announced = { groundings: 0, handsOff: false }
  let touched = false
  let departing = -1
  let closeness = 0
  let closeIndex = 0
  let heldFor = 0
  let linger = 0
  let listing = 0
  let mudSide = 1
  let mudWait = 0
  let moored: { voyage: Sailing; list: { at: Vec; turn: number }[] } | null = null

  const hands = createHands(document.querySelector<HTMLElement>('#hands')!, (active) => {
    keyHeld = active
    keyboard = true
  })

  const tell = (text: string) => (say.textContent = text)

  const depthWords = (value: number) => (value < 0.03 ? 'raised' : `lowered ${Math.round(value * 100)} percent`)

  const sailLevers = (): Lever[] => [
    ...BOARDS.map((board, i) => ({
      label: board.name,
      index: i,
      min: 0,
      max: 1,
      step: 0.1,
      read: () => targets[i],
      write: (v: number) => (targets[i] = v),
      describe: depthWords,
    })),
    {
      label: 'sheet rope',
      index: 7,
      min: -MAX_YARD,
      max: MAX_YARD,
      step: 0.12,
      read: () => voyage.raft.yard,
      write: (v: number) => (voyage.raft.yard = v),
      describe: (v: number) => `sail yard at ${Math.round(degrees(v))} degrees`,
    },
  ]

  const cargoLevers = (): Lever[] =>
    cargo.map((item, i) => ({
      label: `${item.kind === 'cotton' ? 'cotton bale' : 'spondylus basket'} ${i + 1} position`,
      index: i,
      min: 0,
      max: SLOTS.length - 1,
      step: 1,
      read: () => item.slot,
      write: (v: number) => stow(i, Math.round(v)),
      describe: (v: number) => {
        const slot = SLOTS[Math.round(v)]
        return `${slot.x > 1 ? 'bow' : slot.x < -1 ? 'stern' : 'midship'} ${slot.y > 0 ? 'port' : slot.y < 0 ? 'starboard' : 'centre'}`
      },
    }))

  const stow = (index: number, slot: number) => {
    const other = cargo.find((c) => c.slot === slot)
    if (other) other.slot = cargo[index].slot
    cargo[index].slot = slot
  }

  const begin = (index: number, next: Mode) => {
    mode = next
    voyage = createSailing(index, date, next === 'sail' && index > 0 ? cargo : [])
    targets = [...voyage.raft.depths]
    wetTops = BOARDS.map((_, i) => (i === 0 ? 1.05 : 0))
    departing = next === 'sail' && index === 0 && !stillness.matches && renderer.name !== 'canvas 2d' ? 0 : -1
    closeness = 0
    heldFor = 0
    linger = 0
    released = BOARDS.map(() => -10)
    yaw = voyage.raft.heading
    pose = null
    clock = 0
    arrivedAt = -1
    grip = null
    dragged = null
    ghost = readBest(store, date, index)
    clumps = createClumps(voyage.raft.pos)
    surveyed = -1
    windDrift = { x: 0, y: 0 }
    flowDrift = { x: 0, y: 0 }
    announced = { groundings: 0, handsOff: false }
    renderer.reset()
    chart.hidden = true
    water.hidden = false
    line.hidden = next !== 'load' && departing < 0
    line.textContent = next === 'load' ? 'Stow the cargo, then haul the sheet to push off.' : 'Guayaquil, under Cerro Santa Ana'
    hands.show(next === 'load' ? cargoLevers() : sailLevers())
  }

  const pushOff = () => {
    mode = 'sail'
    voyage.raft.load = loadsFrom(cargo)
    voyage.raft.yard = DEFAULT_YARD
    line.hidden = true
    grip = null
    dragged = null
    hands.show(sailLevers())
    tell(voyage.plan.title)
  }

  const showChart = () => {
    mode = 'chart'
    chartAt = clock
    water.hidden = true
    chart.hidden = false
    line.hidden = true
    hands.show([])
    const time = voyage.time
    chart.setAttribute('aria-label', `${voyage.plan.title}. ${spokenTime(time)}. Press Enter to continue.`)
    chart.tabIndex = 0
    chartDone = false
    chart.focus({ preventScroll: true })
    paintChart()
  }

  const progress = () => (stillness.matches ? 1 : Math.min(1, (clock - chartAt) / 2.6))

  const paintChart = () => {
    if (!entry) return
    drawChart(
      chart,
      view,
      Math.min(2, window.devicePixelRatio),
      {
        river: voyage.river,
        path: voyage.path,
        best: ghost?.path ?? null,
        landing: voyage.plan.landing,
        title: voyage.plan.title,
        seconds: voyage.time,
        handsOff: voyage.handsOff,
        again: voyage.index === VOYAGES.length - 1,
      },
      progress(),
    )
    chartDone = progress() >= 1
  }

  const leaveChart = () => {
    if (voyage.index === VOYAGES.length - 1) begin(0, 'sail')
    else begin(voyage.index + 1, 'load')
  }

  const resize = () => {
    view = { width: window.innerWidth, height: window.innerHeight }
    renderer.resize(view, Math.min(window.devicePixelRatio, SHARPNESS[quality]))
    pose = null
    if (mode === 'chart') paintChart()
  }

  const relax = (from: CameraPose, to: CameraPose, dt: number): CameraPose => {
    const t = 1 - Math.exp(-dt * 2.2)
    return {
      focus: to.focus,
      yaw: from.yaw + wrapAngle(to.yaw - from.yaw) * t,
      elevation: lerp(from.elevation, to.elevation, t),
      distance: lerp(from.distance, to.distance, t),
      shift: lerp(from.shift, to.shift, t),
    }
  }

  const poseRaft = (dt: number) => {
    const { raft } = voyage
    const calm = stillness.matches
    const heave = calm ? 0 : Math.sin(clock * 1.35) * 0.018 + Math.sin(clock * 2.1) * 0.008
    listing += ((voyage.aground > 0 ? mudSide * 0.065 : 0) - listing) * (1 - Math.exp(-dt * 3))
    const roll = listing + (calm ? 0 : Math.sin(clock * 1.1) * 0.007 + voyage.sail.force.y * 0.02)
    const pitch = calm ? 0 : Math.sin(clock * 0.83 + 1) * 0.004
    raftModel = placed([raft.pos.x, heave, -raft.pos.y], raft.heading, pitch, roll)
    const lag = wrapAngle(raft.heading - yaw)
    yaw += lag * (1 - Math.exp(-dt / 5))
    const limit = 0.17
    const behind = wrapAngle(raft.heading - yaw)
    if (Math.abs(behind) > limit) yaw = raft.heading - Math.sign(behind) * limit
    const sway = calm ? 0 : Math.sin(clock * 0.31) * 0.006
    const aside = { x: Math.sin(yaw), y: -Math.cos(yaw) }
    const room = (side: number) => voyage.river.distanceToBank(add(raft.pos, scale(aside, side * 8)))
    const wantedLean = view.height > view.width && mode === 'sail' ? clamp((room(1) - room(-1)) * 0.3, -1.4, 1.4) : 0
    lean += (wantedLean - lean) * (pose ? 1 - Math.exp(-dt / 1.5) : 1)
    const focus: Vec3 = [raft.pos.x + aside.x * lean, 0, -(raft.pos.y + aside.y * lean)]
    const wanted = mode === 'load' ? loadingPose(view, focus, yaw) : sailingPose(view, focus, yaw + sway)
    pose = pose ? relax(pose, wanted, dt) : wanted
    let shown = pose
    if (departing >= 0) {
      departing += dt
      shown = mixPose(departurePose(view, [raft.pos.x, 0, -raft.pos.y], raft.heading), pose, (departing - 1.4) / 2.4)
      if (departing >= 3.8) {
        departing = -1
        line.hidden = true
      }
    }
    camera = createCamera(view, closeUp(shown, dt))
  }

  const heldBoard = (): number => {
    if (mode !== 'sail') return -1
    if (grip?.kind === 'board') return grip.index
    const lever = hands.focused()
    return keyHeld && lever >= 0 && lever < BOARDS.length ? lever : -1
  }

  const closeUp = (from: CameraPose, dt: number): CameraPose => {
    const index = heldBoard()
    heldFor = index >= 0 ? heldFor + dt : 0
    if (heldFor > 0.4 && departing < 0) {
      closeIndex = index
      linger = 0.25
    } else linger -= dt
    const wanted = linger > 0 && mode === 'sail' ? 1 : 0
    closeness = stillness.matches ? wanted : clamp(closeness + (wanted ? dt / 0.7 : -dt / 0.4), 0, 1)
    if (closeness === 0) return from
    return mixPose(from, boardPose(view, boardFoot(closeIndex), closeYaw()), closeness)
  }

  const boardFoot = (index: number): Vec3 => transform(raftModel, [BOARDS[index].x, DECK, -BOARDS[index].y])

  const closeYaw = (): number => {
    const side = BOARDS[closeIndex].y || (Math.sin(voyage.raft.heading + Math.PI / 2) < 0 ? 1 : -1)
    return voyage.raft.heading - Math.sign(side) * (Math.PI / 2 - 0.34)
  }

  const closeFrame = (): Close | null => {
    if (closeness < 0.02) return null
    const dx = camera.target[0] - camera.eye[0]
    const dz = camera.target[2] - camera.eye[2]
    const length = Math.hypot(dx, dz) || 1
    const nx = dx / length
    const nz = dz / length
    const foot = boardFoot(closeIndex)
    const eased = closeness * closeness * (3 - 2 * closeness)
    return { index: closeIndex, amount: eased, cut: [nx, nz, foot[0] * nx + foot[2] * nz - 0.4 - (1 - eased) * 16] }
  }

  const beckoning = () => mode === 'sail' && voyage.index === 0 && !touched && departing < 0 && !stillness.matches

  const moveBoards = (dt: number) => {
    voyage.raft.depths = voyage.raft.depths.map((depth, i) => depth + clamp(targets[i] - depth, -RISE_RATE * dt, SINK_RATE * dt))
  }

  const shownDepths = (): number[] =>
    voyage.raft.depths.map((depth, i) => {
      const since = clock - released[i]
      const pop = since < 1 ? Math.sin(since * 16) * Math.exp(-since * 6) * -0.07 : 0
      const bob = i === 0 && beckoning() ? Math.max(0, Math.sin(clock * 3.2)) * 0.3 : 0
      return depth + pop + bob
    })

  const soak = (dt: number, depths: number[]) => {
    wetTops = wetTops.map((top, i) => Math.max(top - dt * 0.035, submerged(depths[i]) + 0.04))
  }

  const stampsFor = (loads: number[]): number[] => {
    const out: number[] = []
    const stamp = (x: number, y: number, size: number, alpha: number, light: number, dark: number) => {
      const p = transform(raftModel, [x, 0, y])
      out.push(p[0] - flowDrift.x, p[2] - flowDrift.y, size, alpha, light, dark)
    }
    const speed = Math.min(1.5, Math.hypot(voyage.raft.vel.x - voyage.current.x, voyage.raft.vel.y - voyage.current.y))
    if (speed < 0.1) return out
    const waver = Math.sin(clock * 5.2)
    for (const side of [-2.5, 2.5]) stamp(-5.1, side + waver * 0.2, 1.3, 0.24 * speed, 1, 0)
    stamp(-5.9, waver * 1.1, 2.9, 0.13 * speed, 0, 1)
    stamp(-6.2, -waver * 1.4, 1.1, 0.12 * speed, 1, 0)
    const c = Math.cos(voyage.raft.heading)
    const s = Math.sin(voyage.raft.heading)
    const lee = Math.sign(-voyage.localWind.x * s + voyage.localWind.y * c) || 1
    BOARDS.forEach((board, i) => {
      if (loads[i] < 0.04) return
      const swirl = Math.sin(clock * 4 + i * 2)
      stamp(board.x - 0.5 - Math.abs(swirl) * 0.3, -lee * (3.1 + swirl * 0.3), 1 + loads[i] * 1.4, Math.min(0.34, loads[i] * 0.55), 0, 1)
      stamp(board.x + 0.2, -lee * (3.0 - swirl * 0.25), 0.7 + loads[i] * 0.6, Math.min(0.3, loads[i] * 0.45), 1, 0)
      stamp(board.x - 0.8, -board.y + swirl * 0.45, 0.8 + loads[i], Math.min(0.2, loads[i] * 0.3), 0, 1)
      stamp(board.x - 1.1, -board.y - swirl * 0.55, 0.55, Math.min(0.13, loads[i] * 0.2), 1, 0)
    })
    return out
  }

  const mudStamps = (): number[] => {
    if (voyage.aground === 0 || voyage.arrived) return []
    const out: number[] = []
    const reach = (side: number) => voyage.river.distanceToBank(add(voyage.raft.pos, scale({ x: -Math.sin(voyage.raft.heading), y: Math.cos(voyage.raft.heading) }, side * 3)))
    mudSide = reach(1) > reach(-1) ? -1 : 1
    for (let i = 0; i < 5; i++) {
      const p = transform(raftModel, [-4.5 + Math.random() * 8.5, 0, mudSide * (2.8 + Math.random() * 1.6)])
      out.push(p[0] - flowDrift.x, p[2] - flowDrift.y, 1.6 + Math.random() * 2.2, 0.5, 0, 1)
      const churn = transform(raftModel, [-6.4 + Math.random() * 5, 0, -mudSide * (2.7 + Math.random() * 2.4)])
      out.push(churn[0] - flowDrift.x, churn[2] - flowDrift.y, 1.4 + Math.random() * 2.6, 0.34, 1, 0)
    }
    return out
  }

  const sunAt = (time: number): { sun: Vec3; colour: Vec3 } => {
    const day = Math.min(1, time / 320)
    const azimuth = 2.42 + day * 0.75 + voyage.index * 0.25
    const height = 0.66 - day * 0.22
    const sun = norm3([Math.cos(azimuth) * Math.cos(height), Math.sin(height), -Math.sin(azimuth) * Math.cos(height)])
    return { sun, colour: [1, 0.91 - day * 0.1, 0.76 - day * 0.18] }
  }

  const quayBeside = (from: Vec): { at: Vec; turn: number } => {
    const flow = voyage.river.flowDirection(from)
    const across = { x: flow.y, y: -flow.x }
    let at = from
    for (let i = 0; i < 80 && voyage.river.distanceToBank(at) < -1.2; i++) at = add(at, scale(across, 0.5))
    return { at, turn: Math.atan2(across.y, across.x) }
  }

  const quays = (): { at: Vec; turn: number }[] => {
    if (moored?.voyage !== voyage) {
      const flow = voyage.river.flowDirection(voyage.plan.start)
      const astern = add(voyage.plan.start, scale(flow, -3))
      moored = { voyage, list: [quayBeside(voyage.plan.landing), ...(voyage.index > 0 ? [quayBeside(astern)] : [])] }
    }
    return moored.list
  }

  const knotPosition = (): Vec3 => {
    if (mode === 'load') return transform(raftModel, [-5.4, DECK + 0.5, 3.4])
    const handle = sheetHandle(view, voyage.raft.yard)
    return camera.onPlane(handle.x, handle.y, 0.3)
  }

  const cargoPlaces = () =>
    (voyage.index === 0 && mode !== 'load' ? [] : cargo).map((item, i) => ({
      item,
      local: grip?.kind === 'cargo' && grip.index === i && dragged ? dragged : slotLocal(item.slot),
    }))

  const hyacinthData = (): Float32Array => {
    const c = Math.cos(voyage.raft.heading)
    const s = Math.sin(voyage.raft.heading)
    const data: number[] = []
    for (const clump of clumps) {
      const dx = clump.x - voyage.raft.pos.x
      const dy = clump.y - voyage.raft.pos.y
      const under = Math.abs(dx * c + dy * s) < 6.6 && Math.abs(dy * c - dx * s) < 3.5
      if (clump.wet && !under) data.push(clump.x, 0.01, -clump.y, clump.size, clump.turn)
    }
    return new Float32Array(data)
  }

  const frame = (dt: number): Frame => {
    const { raft } = voyage
    const depths = shownDepths()
    const surroundings = { wind: voyage.localWind, current: voyage.current }
    const loads = BOARDS.map((_, i) => (mode === 'sail' ? boardLoad(raft, surroundings, i) : 0))
    soak(dt, depths)
    stampWait -= dt
    const first = !touched || grip?.kind === 'board'
    const stamps = mode === 'sail' && stampWait <= 0 ? [...stampsFor(voyage.index === 0 && first ? loads.map((l) => Math.min(1, l * 2)) : loads), ...(mudWait-- <= 0 ? mudStamps() : [])] : []
    if (mudWait < 0) mudWait = 1
    if (stampWait <= 0) stampWait = 0.08
    const { sun, colour } = sunAt(voyage.time)
    const fill = voyage.sail.fill
    return {
      view,
      camera,
      time: clock,
      river: voyage.river,
      quays: quays(),
      raftModel,
      raft: raft.pos,
      heading: raft.heading,
      speed: Math.hypot(raft.vel.x, raft.vel.y),
      depths,
      loads,
      wetTops,
      voyage: voyage.index,
      velocity: raft.vel,
      tide: clamp(0.55 + voyage.plan.tide(voyage.time) * 0.8, 0.2, 0.9),
      beckon: beckoning() ? 0 : null,
      close: closeFrame(),
      mudSide,
      highlight: keyboard && mode === 'sail' ? hands.focused() : grip?.kind === 'board' ? grip.index : -1,
      yard: raft.yard,
      fill,
      flutter: clamp(1 - Math.abs(fill) * 2.6, 0, 1) * (stillness.matches ? 0.4 : 1) + 0.04,
      knot: knotPosition(),
      cargo: cargoPlaces(),
      wind: voyage.localWind,
      windDrift,
      gusts: voyage.wind.gusts(voyage.time + (mode === 'sail' ? 0 : clock), raft.pos),
      current: voyage.current,
      flowDrift,
      flowAxis: voyage.river.flowDirection(raft.pos),
      stamps,
      ghost: mode === 'sail' ? (ghost?.path ?? null) : null,
      ghostTime: voyage.time,
      trail: voyage.path,
      hyacinth: hyacinthData(),
      sun,
      sunColour: colour,
      poling: voyage.aground > 0,
    }
  }

  const tick = (dt: number) => {
    clock += dt
    if (mode === 'chart') {
      if (!chartDone) paintChart()
      return
    }
    if (mode === 'sail') moveBoards(dt)
    else {
      voyage.current = currentAt(voyage, voyage.raft.pos)
      voyage.localWind = voyage.wind.at(clock, voyage.raft.pos)
      voyage.sail = { ...voyage.sail, fill: 0.55 }
    }
    windDrift = add(windDrift, scale(voyage.localWind, dt))
    flowDrift = add(flowDrift, { x: voyage.current.x * dt, y: -voyage.current.y * dt })
    driftClumps(clumps, voyage.current, voyage.raft.pos, dt)
    if (clock - surveyed > 0.7 || surveyed < 0) {
      surveyClumps(clumps, voyage.river)
      surveyed = clock
    }
    poseRaft(dt)
    renderer.render(frame(dt))
    strain = lerp(strain, Math.abs(voyage.raft.yawRate - lastYawRate) / Math.max(dt, 0.001) * 6 + Math.abs(voyage.raft.yawRate) * 1.6 + (grip?.kind === 'board' ? 0.16 : 0), 0.08)
    lastYawRate = voyage.raft.yawRate
    sound.follow(
      {
        speed: Math.hypot(voyage.raft.vel.x, voyage.raft.vel.y),
        drag: voyage.raft.depths.reduce((sum, d) => sum + d, 0) * 0.25,
        strain,
        fill: voyage.sail.fill,
      },
      dt,
    )
  }

  const sailOn = (seconds: number) => {
    for (let t = 0; t < seconds - STEP / 2 && mode === 'sail'; t += STEP) {
      stepSailing(voyage, grip !== null || keyHeld)
      if (voyage.groundings > announced.groundings) {
        announced.groundings = voyage.groundings
        tell('The raft has touched the mud.')
      }
      if (voyage.handsOff && !announced.handsOff) {
        announced.handsOff = true
        tell('Hands off. She holds her own course.')
      }
      if (voyage.arrived && arrivedAt < 0) {
        arrivedAt = clock
        ghost = readBest(store, date, voyage.index)
        entry = keepBest(store, date, voyage.index, { time: voyage.time, handsOff: voyage.handsOff, path: voyage.path })
        tell(`Landed after ${spokenTime(voyage.time)}.`)
      }
    }
  }

  let last = performance.now()
  let slowness = 16
  let owed = 0
  const pace = (elapsed: number) => {
    if (elapsed > 250 || mode === 'chart') return
    slowness = lerp(slowness, elapsed, 0.03)
    if (slowness < 24 || quality === SHARPNESS.length - 1) return
    quality += 1
    slowness = 16
    resize()
  }

  const loop = (now: number) => {
    pace(now - last)
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
    last = now
    if (mode === 'sail') {
      owed += dt
      const steps = Math.floor(owed / STEP)
      owed -= steps * STEP
      sailOn(steps * STEP)
      if (arrivedAt >= 0 && clock - arrivedAt > 1.6) showChart()
    }
    tick(dt)
    requestAnimationFrame(loop)
  }

  const localFrom = (x: number, y: number): Vec3 => {
    const p = camera.onPlane(x, y, DECK + 0.4)
    const c = Math.cos(voyage.raft.heading)
    const s = Math.sin(voyage.raft.heading)
    const dx = p[0] - voyage.raft.pos.x
    const dz = p[2] + voyage.raft.pos.y
    return [clamp(dx * c - dz * s, -4.6, 4), DECK + 0.25, clamp(dx * s + dz * c, -2.2, 2.2)]
  }

  const boardAt = (x: number, y: number): number => {
    let found = -1
    let gap = Infinity
    BOARDS.forEach((_, i) => {
      const rect = boardTarget(camera, raftModel, i, voyage.raft.depths[i])
      const d = Math.hypot(rect.x + rect.width / 2 - x, rect.y + rect.height / 2 - y)
      if (inside(rect, x, y) && d < gap) {
        found = i
        gap = d
      }
    })
    return found
  }

  const cargoAt = (x: number, y: number): number =>
    cargo.findIndex((item) => {
      const [sx, , sz] = slotLocal(item.slot)
      const p = camera.project(transform(raftModel, [sx, DECK + 0.45, sz]))
      return Math.hypot(p.x - x, p.y - y) < 34
    })

  const gripAt = (x: number, y: number): Grip | null => {
    const knot = camera.project(knotPosition())
    const onKnot = Math.hypot(knot.x - x, knot.y - y) < 40
    if (mode === 'load') {
      const item = cargoAt(x, y)
      if (item >= 0) return { kind: 'cargo', index: item }
      return onKnot ? { kind: 'sheet', fromX: x, fromY: y, fromYard: voyage.raft.yard } : null
    }
    const index = boardAt(x, y)
    if (index >= 0) return { kind: 'board', index, fromY: y, fromDepth: targets[index] }
    return onKnot ? { kind: 'sheet', fromX: x, fromY: y, fromYard: voyage.raft.yard } : null
  }

  const skipDeparture = () => {
    if (departing >= 0) departing = Math.max(departing, 3.8)
  }

  water.addEventListener('pointerdown', (event) => {
    skipDeparture()
    keyboard = false
    grip = gripAt(event.clientX, event.clientY)
    if (!grip) return
    water.setPointerCapture(event.pointerId)
    water.className = 'held'
  })

  water.addEventListener('pointermove', (event) => {
    const { clientX: x, clientY: y } = event
    if (!grip) {
      water.className = camera && gripAt(x, y) ? 'grab' : ''
      return
    }
    if (grip.kind === 'board') {
      touched = true
      targets[grip.index] = clamp(grip.fromDepth + (y - grip.fromY) / TRAVEL, 0, 1)
    }
    if (grip.kind === 'cargo') dragged = localFrom(x, y)
    if (grip.kind === 'sheet') {
      if (mode === 'load') {
        if (Math.hypot(x - grip.fromX, y - grip.fromY) > 36) pushOff()
      } else {
        voyage.raft.yard = clamp(grip.fromYard + yardFromHandle(view, x) - yardFromHandle(view, grip.fromX), -MAX_YARD, MAX_YARD)
      }
    }
    hands.sync()
  })

  const letGo = () => {
    if (grip?.kind === 'board') released[grip.index] = clock
    if (grip?.kind === 'cargo' && dragged) {
      const at = dragged
      const distance = (slot: number) => Math.hypot(slotLocal(slot)[0] - at[0], slotLocal(slot)[2] - at[2])
      const nearest = SLOTS.map((_, i) => i).reduce((best, i) => (distance(i) < distance(best) ? i : best), 0)
      stow(grip.index, nearest)
    }
    grip = null
    dragged = null
    water.className = ''
    hands.sync()
  }
  water.addEventListener('pointerup', letGo)
  water.addEventListener('pointercancel', letGo)

  chart.addEventListener('click', () => clock - chartAt > 0.8 && leaveChart())

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    skipDeparture()
    keyboard = true
    if (event.key.startsWith('Arrow') && hands.focused() >= 0 && hands.focused() < BOARDS.length) touched = true
    const key = event.key.toLowerCase()
    if (mode === 'chart' && (key === 'enter' || key === ' ')) {
      event.preventDefault()
      leaveChart()
    } else if (mode === 'load' && key === 'enter') pushOff()
    else if (mode === 'sail' && /^[1-7]$/.test(key)) hands.focus(Number(key) - 1)
    else if (mode === 'sail' && key === 's') hands.focus(7)
    else if (key === 'r') begin(voyage.index, mode === 'load' ? 'load' : 'sail')
  })

  gourd.addEventListener('click', () => gourd.setAttribute('aria-pressed', String(sound.toggle())))
  window.addEventListener('resize', resize)
  void Promise.all(["20px 'IM Fell English'", "italic 20px 'IM Fell English'"].map((font) => document.fonts.load(font))).then(() => {
    if (mode === 'chart') paintChart()
  })

  resize()
  const first = clamp(Number(query.get('voyage') ?? 1) - 1 || 0, 0, VOYAGES.length - 1)
  begin(first, query.has('load') ? 'load' : 'sail')

  Object.assign(window, {
    guara: {
      renderer: renderer.name,
      state: () => ({
        mode,
        time: voyage.time,
        heading: degrees(voyage.raft.heading),
        depths: voyage.raft.depths.map((d) => +d.toFixed(2)),
        yard: voyage.raft.yard,
        groundings: voyage.groundings,
        stuck: voyage.stuckFor,
        arrived: voyage.arrived,
        clock,
        arrivedAt,
        pos: [voyage.raft.pos.x, voyage.raft.pos.y],
      }),
      openWater: () => {
        const points: { x: number; y: number }[] = []
        for (let x = 40; x < view.width; x += 60)
          for (let y = 60; y < view.height; y += 60) {
            const p = camera.onPlane(x, y, 0)
            const world = { x: p[0], y: -p[2] }
            const clear =
              Math.hypot(world.x - voyage.raft.pos.x, world.y - voyage.raft.pos.y) > 10 &&
              clumps.every((c) => Math.hypot(world.x - c.x, world.y - c.y) > 1.6)
            if (clear && voyage.river.distanceToBank(world) < -7) points.push({ x, y })
          }
        return points
      },
      quality: () => SHARPNESS[quality],
      boards: () => BOARDS.map((_, i) => boardTarget(camera, raftModel, i, voyage.raft.depths[i])),
      knot: () => camera.project(knotPosition()),
      helm: (seconds: number) => {
        for (let t = 0; t < seconds && mode === 'sail' && !voyage.arrived; t += 0.1) {
          steerToward(voyage, lookAhead(voyage, 16))
          targets = [...voyage.raft.depths]
          sailOn(0.1)
          tick(0.1)
        }
      },
      wait: (seconds: number) => {
        for (let t = 0; t < seconds; t += 0.05) {
          if (mode === 'sail') sailOn(0.05)
          tick(0.05)
        }
      },
      chart: () => {
        entry = { time: voyage.time, handsOff: voyage.handsOff, path: voyage.path }
        showChart()
        chartAt = clock - 10
        paintChart()
      },
      bench: (frames: number) => {
        const probe = water.getContext('webgl2')
        const pixel = new Uint8Array(4)
        const times: number[] = []
        for (let i = 0; i < frames; i++) {
          const from = performance.now()
          if (mode === 'sail') sailOn(STEP)
          tick(STEP)
          probe?.readPixels(0, 0, 1, 1, probe.RGBA, probe.UNSIGNED_BYTE, pixel)
          times.push(performance.now() - from)
        }
        times.sort((a, b) => a - b)
        return { median: times[frames >> 1], p95: times[Math.floor(frames * 0.95)], max: times[frames - 1] }
      },
    },
  })

  requestAnimationFrame(loop)
}
