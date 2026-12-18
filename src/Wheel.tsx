import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { animate, useMotionValue, useMotionValueEvent } from 'motion/react'
import { snappy, useUI } from './ui'
import { two } from './time'
import './wheel.css'

const wrap = (n: number, count: number) => (n % count + count) % count
const slots = Array.from({length:9},(_,i) => i)

type Props = {
  label: string
  value: number
  change: (n: number) => void
  count: number
  unit?: string
  min?: number
  names?: string[]
}

export function Wheel({ label, value, change, count, unit, min = 0, names }: Props) {
  const { reduced } = useUI()
  const ref = useRef<HTMLDivElement>(null)
  const position = useMotionValue(value - min)
  const target = useRef(value - min)
  const [touching, setTouching] = useState(false)
  const down = useRef<{ id:number, y:number, origin:number, t:number, prev:number, velocity:number } | null>(null)
  const last = useRef({typed:'', t:0, wheel:0, scroll:0})
  const latestChange = useRef(change)
  latestChange.current = change
  const row = useRef(50)

  // Recycle nine elements as a drum. Each slot keeps its identity as it passes the selection.
  function render(x: number) {
    const cells = ref.current?.children
    if (!cells) return
    const center = Math.round(x)
    for (let i=-4; i<=4; i++) {
      const index = center + i
      const el = cells[wrap(index, slots.length)] as HTMLSpanElement
      const d = index - x
      const angle = d * .44
      const y = Math.sin(angle) * row.current / .44
      const scale = 1 - Math.min(1,Math.abs(d)*.21) * .38
      const n = wrap(index,count)
      const display = names?.[n] ?? two(n + min)
      if (el.textContent !== display) el.textContent = display
      el.style.opacity = String(Math.max(0, 1 - Math.abs(d)*.339) ** 1.75)
      el.style.transform = 'translate3d(0,' + y + 'px,0) rotateX(' + (-angle) + 'rad) scale(' + scale + ')'
    }
  }
  useMotionValueEvent(position, 'change', render)
  useLayoutEffect(() => {
    const el = ref.current!
    function measure() {
      row.current = parseFloat(getComputedStyle(el).getPropertyValue('--step')) || 50
      render(position.get())
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => { observer.disconnect(); position.stop() }
  }, [count, min])
  function snap(to: number, notify = true) {
    target.current = Math.round(to)
    if (reduced) position.jump(target.current)
    else void animate(position, target.current, snappy)
    if (notify) latestChange.current(wrap(target.current, count) + min)
  }
  function select(n: number, notify = true) {
    const relative = n - min - wrap(target.current, count)
    snap(target.current + relative - Math.round(relative / count)*count, notify)
  }
  useLayoutEffect(() => {
    if (value !== wrap(target.current, count) + min) select(value, false)
  }, [value, min, count])
  useLayoutEffect(() => {
    const el = ref.current!
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY) return
      e.preventDefault()
      e.stopPropagation()
      const state = last.current
      const t = performance.now()
      if (t - state.wheel > 170 || Math.sign(state.scroll) !== Math.sign(e.deltaY)) state.scroll = 0
      state.wheel = t
      state.scroll += e.deltaMode ? Math.sign(e.deltaY) * 40 : e.deltaY
      if (Math.abs(state.scroll) >= 24) {
        snap(target.current + Math.sign(e.deltaY))
        state.scroll = 0
      }
    }
    el.addEventListener('wheel',wheel,{passive:false})
    return () => el.removeEventListener('wheel',wheel)
  }, [count, min, reduced])
  function key(e: KeyboardEvent) {
    const delta: Record<string,number> = { ArrowUp:-1, ArrowDown:1, PageUp:-5, PageDown:5 }
    if (e.key in delta) snap(target.current + delta[e.key])
    else if (e.key === 'Home') select(min)
    else if (e.key === 'End') select(min + count - 1)
    else if (/^\d$/.test(e.key) && !names) {
      const t = performance.now()
      const next = (t - last.current.t < 950 ? last.current.typed : '') + e.key
      last.current.t = t
      last.current.typed = next.length >= 2 ? '' : next
      const n = Number(next)
      if (n >= min && n < min + count) select(n)
      else if (+e.key >= min) select(+e.key)
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0) return
    e.currentTarget.focus({preventScroll:true})
    e.currentTarget.setPointerCapture(e.pointerId)
    position.stop()
    down.current = { id:e.pointerId, y:e.clientY, origin:position.get(), t:performance.now(), prev:e.clientY, velocity:0 }
    setTouching(true)
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const drag = down.current
    if (!drag || e.pointerId !== drag.id) return
    const t = performance.now()
    const dt = Math.max(5,t-drag.t)
    drag.velocity = .64*(drag.prev - e.clientY)/row.current/dt + .36*drag.velocity
    drag.prev = e.clientY
    drag.t = t
    const x = drag.origin + (drag.y - e.clientY)/row.current
    position.set(reduced ? Math.round(x) : x)
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    const drag = down.current
    if (!drag || e.pointerId !== drag.id) return
    down.current = null
    setTouching(false)
    if (e.type !== 'pointerup') { snap(target.current,false); return }
    if (Math.abs(drag.y - e.clientY) < 4) {
      const box = e.currentTarget.getBoundingClientRect()
      snap(Math.round(position.get()) + Math.round((e.clientY - box.top - box.height/2)/row.current))
    } else {
      const momentum = performance.now()-drag.t > 85 || reduced ? 0 : Math.max(-10, Math.min(10, drag.velocity*145))
      snap(position.get() + momentum)
    }
  }
  return <div className={'wheel' + (touching ? ' dragging' : '')} ref={ref}
    role="spinbutton" tabIndex={0} aria-label={label} aria-valuenow={value} aria-valuemin={min} aria-valuemax={min+count-1}
    aria-valuetext={names?.[value-min] ?? String(value)} onKeyDown={key}
    onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
    {slots.map(i => <span key={i} aria-hidden className="wheel-value" />)}
    {unit && <span className="unit" aria-hidden>{unit}</span>}
  </div>
}
