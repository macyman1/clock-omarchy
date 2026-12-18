import { useLayoutEffect, useRef } from 'react'
import { frames } from './time'

const radius = 152
const length = 2 * Math.PI * radius

export function Ring({ fraction, draw = false, reduced = false, paused = false }: {
  fraction: () => number, draw?: boolean, reduced?: boolean, paused?: boolean
}) {
  const arc = useRef<SVGCircleElement>(null)
  const read = useRef(fraction)
  read.current = fraction
  const start = useRef(performance.now())
  useLayoutEffect(() => {
    const circle = arc.current!
    function update(t: number) {
      const progress = Math.min(1, Math.max(0, read.current()))
      const enter = paused || !draw || reduced ? 1 : 1 - (1 - Math.min(1, Math.max(0, (t - start.current) / 700))) ** 3
      circle.style.strokeDashoffset = String((1 - progress * enter) * length)
      circle.style.opacity = progress === 0 ? '0' : '1'
    }
    if (paused) start.current = -Infinity
    update(performance.now())
    if (!paused) return frames(update)
  }, [draw, reduced, paused])
  return <svg className="progress-arc" viewBox="0 0 320 320" fill="none" strokeWidth="7" aria-hidden="true">
    <circle cx="160" cy="160" r={radius} stroke="var(--raised-2)" />
    <circle cx="160" cy="160" r={radius} ref={arc} stroke="var(--accent)" strokeLinecap="round"
      transform="rotate(-90 160 160)" strokeDasharray={length} strokeDashoffset={draw ? length : 0} />
  </svg>
}
