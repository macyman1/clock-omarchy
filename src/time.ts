import { useEffect, useState } from 'react'

export const two = (n: number) => String(n).padStart(2, '0')

// Stop asking for frames entirely while the window is hidden.
export function frames(paint: (now: number) => void) {
  let id = 0
  function tick(now: number) {
    id = requestAnimationFrame(tick)
    paint(now)
  }
  function visibility() {
    cancelAnimationFrame(id)
    if (!document.hidden) id = requestAnimationFrame(tick)
  }
  document.addEventListener('visibilitychange', visibility)
  visibility()
  return () => {
    document.removeEventListener('visibilitychange', visibility)
    cancelAnimationFrame(id)
  }
}

// Reschedule from the current clock boundary after every wake, including resume.
export function useWallTime(period = 1000) {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    let id = 0
    function wake() {
      clearTimeout(id)
      if (document.hidden) return
      const instant = Date.now()
      set(instant)
      id = window.setTimeout(wake, period - instant % period + 2)
    }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('focus', wake)
    wake()
    return () => {
      clearTimeout(id)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('focus', wake)
    }
  }, [period])
  return now
}

export function useFullscreen(active: boolean) {
  useEffect(() => {
    if (!active || !('__TAURI_INTERNALS__' in window)) return
    let canceled = false
    let restore = () => {}
    void import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
      const w = getCurrentWindow()
      if (await w.isFullscreen() || canceled) return
      await w.setFullscreen(true)
      restore = () => { void w.setFullscreen(false) }
      if (canceled) restore()
    })
    return () => { canceled = true; restore() }
  }, [active])
}

let offset = 0
export function syncMonotonic(boot: number) {
  offset = boot - performance.now()
}
export const monotonicNow = () => performance.now() + offset

export function stopwatchText(ms: number) {
  const cs = Math.floor(Math.max(0,ms) / 10)
  const hours = Math.floor(cs / 360000)
  return (hours ? two(hours) + ':' : '') + two(Math.floor(cs / 6000) % 60) + ':' + two(Math.floor(cs / 100) % 60) + '.' + two(cs % 100)
}

export function countdownText(ms: number) {
  const seconds = Math.ceil(Math.max(0,ms)/1000)
  const hours = Math.floor(seconds/3600)
  return (hours ? two(hours) + ':' : '') + two(Math.floor(seconds/60) % 60) + ':' + two(seconds % 60)
}
