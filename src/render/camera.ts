import { add3, cross3, dot3, lookAt, mul3, multiply, norm3, perspective, sub3 } from './math.ts'
import type { Mat4, Vec3 } from './math.ts'

export type Viewport = { width: number; height: number }

export type CameraPose = { focus: Vec3; yaw: number; elevation: number; distance: number; shift: number }

export type Camera = {
  eye: Vec3
  target: Vec3
  viewProj: Mat4
  project: (p: Vec3) => { x: number; y: number }
  onPlane: (x: number, y: number, height: number) => Vec3
}

export const FOV = (28 * Math.PI) / 180
export const RAFT_SPAN = 11

export const isTall = (view: Viewport): boolean => view.height > view.width

export const sailingPose = (view: Viewport, raft: Vec3, yaw: number): CameraPose => {
  const tall = isTall(view)
  const elevation = ((tall ? 68 : 55) * Math.PI) / 180
  const share = tall ? 0.43 : view.width / view.height < 1.3 ? 0.3 : 0.335
  const distance = (RAFT_SPAN * Math.sin(elevation)) / (share * 2 * Math.tan(FOV / 2))
  const metresTall = distance * 2 * Math.tan(FOV / 2)
  const offset = tall ? -0.04 : 0.14
  return { focus: raft, yaw, elevation, distance, shift: (offset * metresTall) / Math.sin(elevation) }
}

export const loadingPose = (view: Viewport, raft: Vec3, yaw: number): CameraPose => {
  const tall = isTall(view)
  const elevation = ((tall ? 62 : 45) * Math.PI) / 180
  const distance = tall ? 46 : 30
  return { focus: raft, yaw: yaw + (tall ? 0 : 1.15), elevation, distance, shift: tall ? -0.4 : 0.4 }
}

export const createCamera = (view: Viewport, pose: CameraPose): Camera => {
  const forward: Vec3 = [Math.cos(pose.yaw), 0, -Math.sin(pose.yaw)]
  const target = add3(pose.focus, mul3(forward, pose.shift))
  const eye = add3(
    target,
    add3(mul3(forward, -Math.cos(pose.elevation) * pose.distance), [0, Math.sin(pose.elevation) * pose.distance, 0]),
  )
  const aspect = view.width / view.height
  const viewProj = multiply(perspective(FOV, aspect, 1, 400), lookAt(eye, target, [0, 1, 0]))
  const ahead = norm3(sub3(target, eye))
  const right = norm3(cross3(ahead, [0, 1, 0]))
  const up = cross3(right, ahead)
  const tan = Math.tan(FOV / 2)
  const project = (p: Vec3) => {
    const d = sub3(p, eye)
    const z = dot3(d, ahead)
    return {
      x: (dot3(d, right) / (z * tan * aspect) + 1) * 0.5 * view.width,
      y: (1 - dot3(d, up) / (z * tan)) * 0.5 * view.height,
    }
  }
  const onPlane = (x: number, y: number, height: number): Vec3 => {
    const ndcX = (x / view.width) * 2 - 1
    const ndcY = 1 - (y / view.height) * 2
    const ray = add3(ahead, add3(mul3(right, ndcX * tan * aspect), mul3(up, ndcY * tan)))
    const t = (height - eye[1]) / Math.min(ray[1], -0.02)
    return add3(eye, mul3(ray, t))
  }
  return { eye, target, viewProj, project, onPlane }
}
