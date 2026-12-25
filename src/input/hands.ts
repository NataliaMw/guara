export type Lever = {
  label: string
  min: number
  max: number
  step: number
  read: () => number
  write: (value: number) => void
  describe: (value: number) => string
  index: number
}

export type Hands = { show: (levers: Lever[]) => void; focus: (index: number) => void; sync: () => void; focused: () => number }

export const createHands = (host: HTMLElement, held: (active: boolean) => void): Hands => {
  let levers: Lever[] = []
  let inputs: HTMLInputElement[] = []
  let focused = -1

  const sync = () => {
    levers.forEach((lever, i) => {
      const value = lever.read()
      if (Number(inputs[i].value) !== value) inputs[i].value = String(value)
      inputs[i].setAttribute('aria-valuetext', lever.describe(value))
    })
  }

  const nudge = (lever: Lever, direction: number) => {
    lever.write(Math.max(lever.min, Math.min(lever.max, lever.read() + direction * lever.step)))
    sync()
  }

  return {
    sync,
    focused: () => focused,
    focus: (index) => inputs[levers.findIndex((lever) => lever.index === index)]?.focus(),
    show: (next) => {
      levers = next
      focused = -1
      inputs = levers.map((lever) => {
        const label = document.createElement('label')
        label.textContent = lever.label
        const input = document.createElement('input')
        Object.assign(input, { type: 'range', min: String(lever.min), max: String(lever.max), step: 'any' })
        input.addEventListener('focus', () => (focused = lever.index))
        input.addEventListener('blur', () => (focused = -1))
        input.addEventListener('input', () => lever.write(Number(input.value)))
        input.addEventListener('keydown', (event) => {
          const direction = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
          if (!direction) return
          event.preventDefault()
          held(true)
          nudge(lever, direction)
        })
        input.addEventListener('keyup', () => held(false))
        label.append(input)
        return input
      })
      host.replaceChildren(...inputs.map((input) => input.parentElement!))
      sync()
    },
  }
}
