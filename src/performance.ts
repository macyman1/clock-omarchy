import { invoke, isTauri } from '@tauri-apps/api/core'
import { frames } from './time'
import { statistics } from './measure'
import type { Track } from './trace'
import './performance.css'

const tracks: Track[] = ['Tabs','Drag','Ring']
const summary = (list:number[]) => {
  if (!list.length) return '    —       —       —     —'
  const {frames, fps, p95, missed} = statistics(list)
  return [String(frames).padStart(5),fps.toFixed(1).padStart(7),String(p95).padStart(7),String(missed).padStart(5)].join(' ')
}

function display() {
  const overlay = document.createElement('div')
  overlay.className = 'frame-overlay'
  overlay.setAttribute('aria-hidden','true')
  const head = document.createElement('strong')
  const table = document.createElement('pre')
  overlay.append(head, table)
  // Dialogs are in WebKit's top layer. Attach to the last open one without
  // changing its focus, hit testing, layout or scroll range.
  const place = () => {
    const layer = Array.from(document.querySelectorAll('dialog[open]')).at(-1) ?? document.body
    if (overlay.parentElement !== layer) layer.append(overlay)
  }
  const observer = new MutationObserver(place)
  observer.observe(document.body, {childList:true})
  observer.observe(document.documentElement,{attributes:true, attributeFilter:['open'], subtree:true})
  place()

  const recent:number[] = []
  const all:Record<Track,number[]> = {Tabs:[],Drag:[],Ring:[]}
  const measuring = new Map<Track, {until:number, samples:number[]}>()
  let previous = 0
  let printed = 0
  function refresh() {
    if (recent.length) {
      const {fps,mean,missed} = statistics(recent)
      head.textContent = `${fps.toFixed(1)} fps   ${mean.toFixed(2)} ms   ${missed} missed`
    } else head.textContent = 'Sampling frames…'
    table.textContent = ['        Frames     FPS  p95 ms  Miss',
      ...tracks.map(name => (name + (measuring.has(name) ? ' •' : '')).padEnd(9) + summary(all[name]))].join('\n')
  }
  function done(name:Track) {
    const span = measuring.get(name)
    measuring.delete(name)
    if (!span?.samples.length) return
    const sample = JSON.stringify({name,width:innerWidth,height:innerHeight,dpr:devicePixelRatio,...statistics(span.samples)})
    if (isTauri()) void invoke('frame_sample',{sample})
    else console.info(sample)
  }
  function mark(event:Event) {
    const { name, duration } = (event as CustomEvent<{name:Track, duration:number}>).detail
    if (!duration) { done(name); return }
    const span = measuring.get(name) ?? {until:0,samples:[]}
    span.until = performance.now() + duration
    measuring.set(name,span)
  }
  const clear = () => {
    previous=0
    recent.length=0
    for (const name of measuring.keys()) done(name)
  }
  window.addEventListener('clock-trace',mark)
  document.addEventListener('visibilitychange',clear)
  const stop=frames(t=>{
    if (previous) {
      const delta = t - previous
      recent.push(delta)
      if (recent.length > 60) recent.shift()
      for (const [name,span] of measuring) {
        all[name].push(delta)
        if (all[name].length > 3600) all[name].shift()
        span.samples.push(delta)
        if (t >= span.until) done(name)
      }
    }
    previous = t
    if (t - printed >= 250) {
      refresh()
      printed = t
    }
  })
  refresh()
  if (document.querySelector('.countdown .ends-at svg')) {
    mark(new CustomEvent('clock-trace',{detail:{name:'Ring',duration:10000}}))
  }
  return () => {
    clear()
    stop()
    observer.disconnect()
    document.removeEventListener('visibilitychange',clear)
    window.removeEventListener('clock-trace',mark)
    overlay.remove()
  }
}

let hide:(()=>void)|undefined
window.addEventListener('keydown', event => {
  if (event.repeat || !event.ctrlKey || !event.shiftKey || event.key.toLowerCase() !== 'f') return
  event.preventDefault()
  if (hide) { hide(); hide=undefined }
  else hide=display()
},true)
