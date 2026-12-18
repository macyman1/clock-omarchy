export const tabs = ['Clock', 'Alarm', 'Stopwatch', 'Timer'] as const
export type Tab = typeof tabs[number]

export type Settings = {
  reducedMotion: boolean
  hour24: boolean
  seconds: boolean
  analog: boolean
  dial: boolean
  cities: string[]
}

export const defaults: Settings = {
  reducedMotion: false,
  hour24: true,
  seconds: true,
  analog: false,
  dial: false,
  cities: ['Europe/London', 'America/New_York', 'Asia/Tokyo'],
}

export type Watch = {
  elapsedMs: number
  since: number | null
  laps: number[]
}
export type WatchAction = 'start' | 'stop' | 'reset' | 'lap'

export const sounds = ['Chime', 'Ripple', 'Horizon', 'Beacon', 'Silent'] as const
export type Sound = typeof sounds[number]
export type Countdown = {
  id: number
  durationMs: number
  remainingMs: number
  since: number | null
  sound: Sound
}
export type TimerAction = 'pause' | 'resume' | 'cancel'
export type TimerControls = {
  timers: Countdown[]
  create: (durationMs: number, sound: Sound) => Promise<number>
  control: (id:number, action:TimerAction) => void
}
