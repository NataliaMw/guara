import type { Mat4, Vec3 } from './math.ts'

export type Plane = [number, number, number, number]

export const frustumPlanes = (m: Mat4): Plane[] =>
  [0, 1, 2].flatMap((axis) =>
    [1, -1].map((side): Plane => {
      const [x, y, z, w] = [0, 4, 8, 12].map((column) => m[column + 3] + side * m[column + axis])
      const length = Math.hypot(x, y, z)
      return [x / length, y / length, z / length, w / length]
    }),
  )

export const sphereSeen = (planes: Plane[], [x, y, z]: Vec3, radius: number): boolean =>
  planes.every(([a, b, c, d]) => a * x + b * y + c * z + d > -radius)
