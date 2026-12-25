export type Voice = { speed: number; drag: number; strain: number; fill: number }

export type Sound = { toggle: () => boolean; follow: (voice: Voice, dt: number) => void }

export const createSound = (): Sound => {
  let context: AudioContext | null = null
  let master: GainNode
  let hull: GainNode
  let board: GainNode
  let boardTone: BiquadFilterNode
  let noise: AudioBuffer
  let on = false
  let creakWait = 0
  let lastFill = 0

  const loop = (frequency: number, q: number): [GainNode, BiquadFilterNode] => {
    const source = context!.createBufferSource()
    source.buffer = noise
    source.loop = true
    const filter = context!.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = q
    const gain = context!.createGain()
    gain.gain.value = 0
    source.connect(filter).connect(gain).connect(master)
    source.start(0, Math.random())
    return [gain, filter]
  }

  const build = () => {
    context = new AudioContext()
    master = context.createGain()
    master.connect(context.destination)
    noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
    const samples = noise.getChannelData(0)
    let brown = 0
    for (let i = 0; i < samples.length; i++) {
      const white = Math.random() * 2 - 1
      brown = brown * 0.97 + white * 0.18
      samples[i] = brown * 0.6 + white * 0.25
    }
    hull = loop(320, 0.7)[0]
    const water = loop(760, 1.4)
    board = water[0]
    boardTone = water[1]
  }

  const burst = (frequency: number, q: number, level: number, seconds: number, rate: number) => {
    const source = context!.createBufferSource()
    source.buffer = noise
    source.playbackRate.value = rate
    const filter = context!.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = q
    const gain = context!.createGain()
    const now = context!.currentTime
    gain.gain.setValueAtTime(level, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds)
    source.connect(filter).connect(gain).connect(master)
    source.start(now, Math.random(), seconds)
  }

  return {
    toggle: () => {
      if (!context) build()
      on = !on
      if (on) void context!.resume()
      master.gain.value = on ? 1 : 0
      return on
    },
    follow: (voice, dt) => {
      if (!context || !on) return
      const now = context.currentTime
      hull.gain.setTargetAtTime(0.03 + voice.speed * 0.07, now, 0.2)
      board.gain.setTargetAtTime(Math.min(0.5, voice.drag * 0.28), now, 0.12)
      boardTone.frequency.setTargetAtTime(520 + voice.drag * 260 + Math.sin(now * 5) * 90, now, 0.1)
      creakWait -= dt
      if (creakWait <= 0 && voice.strain > 0.12) {
        burst(190 + Math.random() * 120, 22, Math.min(1.4, voice.strain * 2.4), 0.22, 0.25 + Math.random() * 0.2)
        creakWait = 0.35 + Math.random() * 1.2 - Math.min(0.3, voice.strain)
      }
      if (Math.sign(voice.fill) !== Math.sign(lastFill) || (Math.abs(voice.fill) < 0.12 && Math.abs(lastFill) >= 0.12)) {
        burst(1100, 0.8, 0.5, 0.18, 1.4)
      }
      lastFill = voice.fill
    },
  }
}
