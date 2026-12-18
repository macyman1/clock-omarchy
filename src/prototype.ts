import { useState } from 'react'
import { type Watch, type WatchAction } from './model'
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
  return { watch, onWatch }
}
