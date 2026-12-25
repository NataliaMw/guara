import { createMesh } from './gl.ts'
import type { Mesh } from './gl.ts'
import { FULL_DETAIL, hyacinthModel, mangroveModel } from './models.ts'
import type { Detail } from './models.ts'
import { MANGROVE_SEEDS } from './shores.ts'
import type { Plant } from './shores.ts'
import { frustumPlanes, sphereSeen } from './frustum.ts'
import { FOV } from './camera.ts'
import { sub3 } from './math.ts'
import type { Vec3 } from './math.ts'
import type { Frame } from './frame.ts'

const HALF_DETAIL: Detail = { every: 2, swell: 1.38, segments: 3 }
const FAR_DETAIL: Detail = { every: 3, swell: 1.75, segments: 2 }
const DETAILS = [FULL_DETAIL, HALF_DETAIL, FAR_DETAIL]
const FULL_BEYOND_PIXELS = 46
const HALF_BEYOND_PIXELS = 17
const SHADOW_REACH = 34
const DRIFT_ALLOWED = 1.5
const TURN_ALLOWED = 0.04

export type Foliage = {
  plant: (plants: Plant[][]) => void
  follow: (frame: Frame, reach: number) => void
  drift: (hyacinth: Float32Array) => void
  draw: () => void
  drawShadow: () => void
}

type Seen = { plant: Plant; far: number }

const packed = (plants: Seen[]): Float32Array => {
  const data = new Float32Array(plants.length * 5)
  plants.forEach(({ plant: p }, i) => data.set([p.x, p.y, p.z, p.size, p.turn], i * 5))
  return data
}

const detailAt = (far: number, pixelsAtOneMetre: number): number => {
  const pixels = pixelsAtOneMetre / far
  return pixels > FULL_BEYOND_PIXELS ? 0 : pixels > HALF_BEYOND_PIXELS ? 1 : 2
}

export const createFoliage = (gl: WebGL2RenderingContext): Foliage => {
  const meshesFor = (detail: Detail): Mesh[] =>
    MANGROVE_SEEDS.map((seed, variant) => createMesh(gl, mangroveModel(seed, variant, detail), true))
  const levels = DETAILS.map(meshesFor)
  const shadows = meshesFor(HALF_DETAIL)
  const hyacinths = [3, 8].map((seed) => createMesh(gl, hyacinthModel(seed), true))
  let planted: Plant[][] = [[], [], []]
  let gathered: { eye: Vec3; target: Vec3; key: string } | null = null

  const stale = (frame: Frame, key: string): boolean => {
    if (!gathered || gathered.key !== key) return true
    const { eye, target } = frame.camera
    const ahead = sub3(target, eye)
    const before = sub3(gathered.target, gathered.eye)
    const turn = Math.abs(Math.atan2(ahead[2], ahead[0]) - Math.atan2(before[2], before[0]))
    return (
      Math.hypot(...sub3(eye, gathered.eye)) > DRIFT_ALLOWED ||
      Math.hypot(...sub3(target, gathered.target)) > DRIFT_ALLOWED ||
      Math.min(turn, Math.PI * 2 - turn) > TURN_ALLOWED
    )
  }

  const gather = (frame: Frame, reach: number) => {
    const { eye, target, viewProj } = frame.camera
    const planes = frustumPlanes(viewProj)
    const pixelsAtOneMetre = frame.view.height / (2 * Math.tan(FOV / 2))
    planted.forEach((list, variant) => {
      const inView: Seen[][] = DETAILS.map(() => [])
      const near: Seen[] = []
      for (const plant of list) {
        const fromTarget = Math.hypot(plant.x - target[0], plant.z - target[2])
        if (fromTarget > reach) continue
        const far = Math.hypot(plant.x - eye[0], plant.z - eye[2], eye[1] - 2)
        if (fromTarget < SHADOW_REACH) near.push({ plant, far })
        const slack = DRIFT_ALLOWED * 2 + far * TURN_ALLOWED
        if (!sphereSeen(planes, [plant.x, plant.y + plant.size * 2, plant.z], plant.size * 3.5 + slack)) continue
        inView[detailAt(far, pixelsAtOneMetre)].push({ plant, far })
      }
      inView.forEach((found, level) => levels[level][variant].instances(packed(found.sort((a, b) => a.far - b.far))))
      shadows[variant].instances(packed(near))
    })
  }

  return {
    plant: (plants) => {
      planted = plants
      gathered = null
    },
    follow: (frame, reach) => {
      const key = `${reach}:${frame.view.width}x${frame.view.height}`
      if (!stale(frame, key)) return
      gather(frame, reach)
      gathered = { eye: frame.camera.eye, target: frame.camera.target, key }
    },
    drift: (hyacinth) => {
      const count = hyacinth.length / 5
      hyacinths.forEach((mesh, v) => {
        const data: number[] = []
        for (let i = v; i < count; i += 2) data.push(...hyacinth.subarray(i * 5, i * 5 + 5))
        mesh.instances(new Float32Array(data))
      })
    },
    draw: () => {
      for (const level of levels) for (const mesh of level) mesh.draw()
      for (const mesh of hyacinths) mesh.draw()
    },
    drawShadow: () => {
      for (const mesh of [...shadows, ...hyacinths]) mesh.draw()
    },
  }
}
