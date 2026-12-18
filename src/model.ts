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
