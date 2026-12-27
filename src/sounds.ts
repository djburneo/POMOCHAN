export const sounds = {
  alarm: ["None", "Bell", "Digital", "Chime"],
  focus: ["None", "Soft noise", "Deep noise"],
  ticking: ["None", "Clock", "Wood"]
}

export type SoundType = keyof typeof sounds
let audio: AudioContext | undefined

export function enableAudio() {
  audio ??= new AudioContext()
  if (audio.state === "suspended") void audio.resume()
  return audio
}

function source(type: SoundType, name: string, volume: number, loop: boolean) {
  if (!volume || name === "None") return
  const ctx = enableAudio()
  const seconds = type === "focus" ? 4 : 1
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate)
  const samples = buffer.getChannelData(0)
  let noise = 0
  samples.forEach((_, i) => {
    const t = i / ctx.sampleRate
    const wave = (hz: number) => Math.sin(2 * Math.PI * hz * t)
    if (type === "focus") {
      const smoothing = name === "Soft noise" ? .75 : .98
      noise = smoothing * noise + (1 - smoothing) * (Math.random() * 2 - 1)
      samples[i] = noise * (name === "Soft noise" ? .32 : 1.2)
    } else if (type === "ticking") {
      samples[i] = .35 * wave(name === "Clock" ? 1550 : 580) * Math.exp(-135 * t)
    } else if (name === "Digital") {
      samples[i] = .28 * wave(940) * Math.exp(-22 * (t % .18)) * (t < .36 ? 1 : 0)
    } else {
      const hz = name === "Bell" ? 680 : 1050
      samples[i] = (.32 * wave(hz) + .12 * wave(hz * 2.02)) * Math.exp(-5 * t)
    }
  })
  const node = ctx.createBufferSource()
  const gain = ctx.createGain()
  node.buffer = buffer
  node.loop = loop
  gain.gain.value = volume / 100
  node.connect(gain).connect(ctx.destination)
  node.start()
  if (!loop && type === "focus") node.stop(ctx.currentTime + 1.2)
  return () => {
    gain.gain.setTargetAtTime(0, ctx.currentTime, .008)
    node.stop(ctx.currentTime + .04)
  }
}

let stopSample: (() => void) | undefined
export function sample(type: SoundType, name: string, volume: number) {
  stopSample?.()
  stopSample = source(type, name, volume, false)
}

export function playLoop(type: "focus" | "ticking", name: string, volume: number) {
  return source(type, name, volume, true)
}
