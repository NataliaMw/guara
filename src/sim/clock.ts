import { STEP } from './voyage.ts'

export const LONGEST_FRAME = 3

export const createClock = () => {
  let owed = 0
  return (seconds: number): number => {
    owed += Math.min(LONGEST_FRAME, Math.max(0, seconds))
    const steps = Math.floor(owed / STEP + 1e-6)
    owed -= steps * STEP
    return steps
  }
}
