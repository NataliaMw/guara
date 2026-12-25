import type { Sample } from './voyage.ts'

export type Entry = { time: number; handsOff: boolean; path: Sample[] }

export type Store = { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void }

const keyFor = (date: string, voyage: number): string => `guara/${date}/${voyage}`

export const readBest = (store: Store, date: string, voyage: number): Entry | null => {
  try {
    const raw = store.getItem(keyFor(date, voyage))
    if (!raw) return null
    const entry = JSON.parse(raw) as Entry
    return Array.isArray(entry.path) && typeof entry.time === 'number' ? entry : null
  } catch {
    return null
  }
}

export const keepBest = (store: Store, date: string, voyage: number, entry: Entry): Entry => {
  const before = readBest(store, date, voyage)
  const best = !before || entry.time < before.time ? entry : before
  const kept = { ...best, handsOff: entry.handsOff || (before?.handsOff ?? false) }
  try {
    store.setItem(keyFor(date, voyage), JSON.stringify(kept))
  } catch {
    return kept
  }
  return kept
}
