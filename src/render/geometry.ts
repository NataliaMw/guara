import { add3, cross3, mul3, norm3, sub3 } from './math.ts'
import type { Vec3 } from './math.ts'

export const STRIDE = 9

export const MAT = {
  balsa: 0,
  endGrain: 1,
  hardwood: 2,
  sisal: 3,
  cotton: 4,
  leaf: 5,
  bark: 6,
  bale: 7,
  basket: 8,
  shell: 9,
  feather: 10,
  water: 11,
  clay: 12,
  hyacinth: 13,
  redCloth: 14,
  cane: 15,
  wood: 16,
  slot: 17,
  thatch: 18,
  lime: 19,
  hill: 20,
  plume: 21,
  beak: 22,
} as const

export type Point = { p: Vec3; n: Vec3; u: number; v: number }

export class Builder {
  data: number[] = []

  vertex(point: Point, mat: number): void {
    this.data.push(...point.p, ...point.n, point.u, point.v, mat)
  }

  triangle(a: Point, b: Point, c: Point, mat: number): void {
    this.vertex(a, mat)
    this.vertex(b, mat)
    this.vertex(c, mat)
  }

  quad(a: Point, b: Point, c: Point, d: Point, mat: number): void {
    this.triangle(a, b, c, mat)
    this.triangle(a, c, d, mat)
  }

  surface(columns: number, rows: number, at: (s: number, t: number) => Point, mat: number): void {
    const grid: Point[][] = []
    for (let i = 0; i <= columns; i++) {
      grid.push([])
      for (let j = 0; j <= rows; j++) grid[i].push(at(i / columns, j / rows))
    }
    for (let i = 0; i < columns; i++)
      for (let j = 0; j < rows; j++) this.quad(grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1], mat)
  }

  tube(path: Vec3[], radius: (t: number) => number, sides: number, mat: number, capMat: number | null = mat): void {
    const frames = path.map((p, i) => {
      const ahead = norm3(sub3(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]))
      const helper: Vec3 = Math.abs(ahead[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
      const side = norm3(cross3(ahead, helper))
      return { p, ahead, side, lift: cross3(side, ahead) }
    })
    const lengths = path.map(() => 0)
    for (let i = 1; i < path.length; i++) lengths[i] = lengths[i - 1] + Math.hypot(...sub3(path[i], path[i - 1]))
    const last = path.length - 1
    const ring = (i: number, k: number): Point => {
      const a = (k / sides) * Math.PI * 2
      const n = add3(mul3(frames[i].side, Math.cos(a)), mul3(frames[i].lift, Math.sin(a)))
      const r = radius(i / last)
      return { p: add3(path[i], mul3(n, r)), n, u: lengths[i], v: (k / sides) * Math.PI * 2 * Math.max(r, 0.02) }
    }
    for (let i = 0; i < last; i++)
      for (let k = 0; k < sides; k++) this.quad(ring(i, k), ring(i + 1, k), ring(i + 1, k + 1), ring(i, k + 1), mat)
    if (capMat === null) return
    for (const [i, direction] of [[0, -1], [last, 1]] as const) {
      const n = mul3(frames[i].ahead, direction)
      const r = radius(i / last)
      const cap = (k: number): Point => {
        const a = (k / sides) * Math.PI * 2
        return { ...ring(i, k), n, u: Math.cos(a) * r, v: Math.sin(a) * r }
      }
      for (let k = 0; k < sides; k++) this.triangle({ p: path[i], n, u: 0, v: 0 }, cap(k), cap(k + 1), capMat)
    }
  }

  blob(centre: Vec3, size: Vec3, power: number, columns: number, rows: number, mat: number, rough = 0): void {
    const bend = (v: number) => Math.sign(v) * Math.abs(v) ** power
    this.surface(
      columns,
      rows,
      (s, t) => {
        const a = s * Math.PI * 2
        const b = (t - 0.5) * Math.PI
        const wobble = 1 + rough * Math.sin(a * 7 + b * 11) * Math.sin(a * 3 - b * 5)
        const unit: Vec3 = [bend(Math.cos(b)) * bend(Math.cos(a)), bend(Math.sin(b)), bend(Math.cos(b)) * bend(Math.sin(a))]
        const p = add3(centre, [unit[0] * size[0] * wobble, unit[1] * size[1] * wobble, unit[2] * size[2] * wobble])
        const n = norm3([unit[0] / size[0], unit[1] / size[1], unit[2] / size[2]])
        return { p, n, u: a * size[0], v: b * size[1] * 2 }
      },
      mat,
    )
  }

  extrude(outline: [number, number][], thickness: number, mat: number): void {
    const half = thickness / 2
    const centre = outline.reduce((a, b) => [a[0] + b[0] / outline.length, a[1] + b[1] / outline.length], [0, 0])
    const face = (p: [number, number], z: number, n: Vec3): Point => ({ p: [p[0], p[1], z], n, u: p[0], v: p[1] })
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length]
      for (const side of [-1, 1]) {
        const n: Vec3 = [0, 0, side]
        this.triangle(face([centre[0], a[1]], side * half, n), face(a, side * half, n), face(b, side * half, n), mat)
        this.triangle(face([centre[0], a[1]], side * half, n), face(b, side * half, n), face([centre[0], b[1]], side * half, n), mat)
      }
      const n = norm3([b[1] - a[1], a[0] - b[0], 0])
      const edge = (p: [number, number], z: number): Point => ({ p: [p[0], p[1], z], n, u: z, v: p[1] })
      this.quad(edge(a, -half), edge(b, -half), edge(b, half), edge(a, half), mat)
    })
  }

  leaf(base: Vec3, along: Vec3, across: Vec3, mat: number): void {
    const n = norm3(cross3(across, along))
    const up = n[1] < 0 ? mul3(n, -1) : n
    const corner = (u: number, v: number): Point => ({
      p: add3(base, add3(mul3(along, v), mul3(across, u - 0.5))),
      n: up,
      u,
      v,
    })
    this.quad(corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1), mat)
  }

  build(): Float32Array {
    return new Float32Array(this.data)
  }
}

export const arc = (from: Vec3, via: Vec3, to: Vec3, steps: number): Vec3[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const a = mul3(from, (1 - t) * (1 - t))
    const b = mul3(via, 2 * t * (1 - t))
    return add3(add3(a, b), mul3(to, t * t))
  })

export const circle = (centre: Vec3, radius: number, axis: 'x' | 'y' | 'z', from: number, to: number, steps: number): Vec3[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps
    const c = Math.cos(a) * radius
    const s = Math.sin(a) * radius
    const offset: Vec3 = axis === 'x' ? [0, s, c] : axis === 'y' ? [c, 0, s] : [c, s, 0]
    return add3(centre, offset)
  })
