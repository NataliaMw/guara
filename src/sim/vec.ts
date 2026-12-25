export type Vec = { x: number; y: number }

export const vec = (x: number, y: number): Vec => ({ x, y })
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y })
export const scale = (a: Vec, s: number): Vec => ({ x: a.x * s, y: a.y * s })
export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y
export const length = (a: Vec): number => Math.hypot(a.x, a.y)
export const heading = (angle: number): Vec => ({ x: Math.cos(angle), y: Math.sin(angle) })
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
export const degrees = (a: number): number => (a * 180) / Math.PI
export const radians = (a: number): number => (a * Math.PI) / 180
