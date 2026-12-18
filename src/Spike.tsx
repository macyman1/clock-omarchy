import { useEffect, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { Digits } from './Digits'
import { Ring } from './Ring'
import { frames, two, useWallTime } from './time'
import { statistics } from './measure'
import './spike.css'

export function Spike() {
  const now = new Date(useWallTime())
  const [report, set] = useState('Warming up')
  useEffect(() => {
    let prev = 0, start = 0
    const deltas: number[] = []
    const reset = () => { prev = start = 0; deltas.length = 0 }
    document.addEventListener('visibilitychange', reset)
    const stop = frames(t => {
      if (!start) start = t
      if (t - start < 2000) return
      if (!prev) set('Sampling 10 seconds')
      else deltas.push(t - prev)
      prev = t
      if (t - start < 12000) return
      const stats = statistics(deltas)
      set(`${stats.fps} fps · ${stats.p95} ms p95 · ${stats.missed} missed`)
      const sample = JSON.stringify({name:'roll + ring', width:innerWidth, height:innerHeight, dpr:devicePixelRatio, ...stats})
      if (isTauri()) void invoke('frame_sample', {sample})
      else document.title = sample
      stop()
    })
    return () => { stop(); document.removeEventListener('visibilitychange', reset) }
  }, [])
  return <main className="spike">
    <h1>Clock</h1>
    <div className="spike-dial">
      <Ring fraction={() => 1 - (Date.now() % 20000) / 20000} />
      <Digits text={two(now.getMinutes()) + ':' + two(now.getSeconds())} />
    </div>
    <output>{report}</output>
  </main>
}
