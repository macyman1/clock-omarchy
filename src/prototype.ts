import { useState } from 'react'
import { type Alarm, type AlarmControls, type Alert, type AlertAction, type Watch, type WatchAction, type Countdown, type TimerControls } from './model'
import { monotonicNow } from './time'

export function usePrototype() {
  const [watch, set] = useState<Watch>({ elapsedMs: 0, since: null, laps: [] })
  const onWatch = (action: WatchAction) => set(old => {
    const now = monotonicNow()
    if (old.since === null) {
      if (action === 'start') return {...old, since:now}
      if (action === 'reset') return { elapsedMs: 0, since:null, laps:[] }
      return old
    }
    const elapsedMs = old.elapsedMs + now - old.since
    if (action === 'stop') return {...old, elapsedMs, since: null}
    if (action === 'lap') return {...old, laps:[...old.laps, elapsedMs]}
    return old
  })
  const [timers, setTimers] = useState<Countdown[]>([])
  const timer: TimerControls = {
    timers,
    create: async (durationMs, sound) => {
      const id = Date.now()
      setTimers(all => [{ id,durationMs,remainingMs:durationMs,since:monotonicNow(),sound }, ...all])
      return id
    },
    control: (id, action) => setTimers(all => action === 'cancel' ? all.filter(t => t.id !== id) : all.map(t => {
      if (t.id !== id) return t
      const now = monotonicNow()
      if (action === 'pause' && t.since !== null) return {...t, remainingMs:t.remainingMs - (now - t.since), since:null}
      return {...t, since:now}
    }))
  }
  const [alarms, setAlarms] = useState<Alarm[]>([])
  const [alert] = useState<Alert | null>(null)
  const act = (_id:number, _action:AlertAction) => {}
  const alarm:AlarmControls = {
    alarms,
    save: async (fields,id) => {
      const next = new Date()
      next.setHours(fields.hour,fields.minute,0,0)
      while (next.getTime() <= Date.now() || (fields.days.length && !fields.days.includes((next.getDay()+6)%7))) next.setDate(next.getDate()+1)
      setAlarms(all => [...all.filter(a=>a.id!==id), {...fields, id:id??Date.now(), nextMs: +next, snoozeUntil:null, enabled:true}])
      return true
    },
    remove:id=>setAlarms(all => all.filter(a=>a.id!==id)),
    enable:(id,enabled)=>setAlarms(all => all.map(a => a.id===id ? {...a, enabled} : a))
  }
  return { watch, onWatch, timer, alarm, alert, act }
}
