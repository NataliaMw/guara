import type { Camera, Viewport } from './camera.ts'
import type { River } from '../sim/river.ts'
import type { Gust } from '../sim/wind.ts'
import type { Cargo } from '../sim/cargo.ts'
import type { Vec } from '../sim/vec.ts'
import type { Mat4, Vec3 } from './math.ts'
import type { Sample } from '../sim/voyage.ts'

export type Close = { index: number; amount: number; cut: [number, number, number] }

export type Frame = {
  view: Viewport
  camera: Camera
  time: number
  river: River
  quays: { at: Vec; turn: number }[]
  raftModel: Mat4
  raft: Vec
  heading: number
  speed: number
  depths: number[]
  loads: number[]
  wetTops: number[]
  highlight: number
  yard: number
  fill: number
  flutter: number
  knot: Vec3
  cargo: { item: Cargo; local: Vec3 }[]
  wind: Vec
  windDrift: Vec
  gusts: Gust[]
  current: Vec
  flowDrift: Vec
  flowAxis: Vec
  stamps: number[]
  ghost: Sample[] | null
  ghostTime: number
  trail: Sample[]
  hyacinth: Float32Array
  sun: Vec3
  sunColour: Vec3
  poling: boolean
  mudSide: number
  voyage: number
  velocity: Vec
  tide: number
  beckon: number | null
  close: Close | null
}

export type Renderer = {
  name: string
  render: (frame: Frame) => void
  resize: (view: Viewport, ratio: number) => void
  reset: () => void
}
