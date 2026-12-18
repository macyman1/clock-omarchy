export const tabs = ['Clock', 'Alarm', 'Stopwatch', 'Timer'] as const
export type Tab = typeof tabs[number]

export type Settings = {
  reducedMotion: boolean
  hour24: boolean
  seconds: boolean
  analog: boolean
  dial: boolean
  timerSeconds: number
  timerSound: Sound
  cities: string[]
}

export const defaults: Settings = {
  reducedMotion: false,
  hour24: true,
  seconds: true,
  analog: false,
  dial: false,
  timerSeconds: 300,
  timerSound: 'Chime',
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

export type AlarmInput = {
  hour: number
  minute: number
  days: number[]
  label: string
  sound: Sound
  snooze: number
}
export type Alarm = AlarmInput & {
  id: number
  enabled: boolean
  nextMs: number | null
  snoozeUntil: number | null
}
export type AlarmControls = {
  alarms: Alarm[]
  save: (data: AlarmInput, id?: number) => Promise<boolean>
  enable: (id: number, enabled: boolean) => void
  remove: (id: number) => void
}
export type Alert = {
  id: number
  kind: 'alarm' | 'timer'
  sourceId: number
  label: string
  sound: Sound
  snooze: number
  durationMs: number
  firedMs: number
}
export type AlertAction = 'snooze' | 'stop' | 'repeat'
