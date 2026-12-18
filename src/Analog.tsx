import { memo, useEffect, useRef } from 'react'
import { frames } from './time'
import { useUI } from './ui'

const Marks = memo(function Marks({ mini }: { mini: boolean }) {
  return <>
    {Array.from({length:60}, (_,i) => <path key={i}
      d={i % 5 === 0 ? 'M0 -94v' + (mini ? 13 : 8) : 'M0 -94v4'}
      transform={'rotate(' + i * 6 + ')'} stroke="currentColor"
      strokeWidth={i % 5 === 0 ? (mini ? 4 : 1.65) : mini ? 2 : 1.1}
      opacity={i % 5 === 0 ? 1 : .46} strokeLinecap="round" />)}
    {!mini && Array.from({length:12}, (_,i) =>
      <text key={i} x={Math.sin(i * Math.PI / 6)*72} y={-Math.cos(i * Math.PI / 6)*72+6.3}
        fill="currentColor" textAnchor="middle" fontSize="17" fontWeight="470">{i || 12}</text>)}
  </>
})

export const Analog = memo(function Analog({ hour, minute, second = 0, mini = false }: {
  hour: number, minute: number, second?: number, mini?: boolean
}) {
  const { reduced, settings } = useUI()
  const hrs = useRef<SVGLineElement>(null)
  const mins = useRef<SVGLineElement>(null)
  const secs = useRef<SVGGElement>(null)
  const light = mini && hour >= 6 && hour < 18
  const sweep = !mini && !reduced && settings.seconds
  useEffect(() => {
    if (!sweep) return
    return frames(() => {
      const d = new Date()
      const s = d.getSeconds() + d.getMilliseconds() / 1000
      const m = d.getMinutes() + s / 60
      if (hrs.current) hrs.current.style.transform = 'rotate(' + (d.getHours()*30 + m / 2) + 'deg)'
      if (mins.current) mins.current.style.transform = 'rotate(' + m*6 + 'deg)'
      if (secs.current) secs.current.style.transform = 'rotate(' + s*6 + 'deg)'
    })
  }, [sweep])
  const angle = (n: number) => ({ transform: 'rotate(' + n + 'deg)' })
  return <svg className={'analog' + (mini ? ' mini-face' : '') + (light ? ' day-face' : '')}
    aria-hidden viewBox="0 0 202 202" fill="none">
    <circle cx="101" cy="101" r="100" fill={light ? '#fff' : mini ? 'var(--raised)' : 'black'} stroke={light ? 'none' : '#48484a'} strokeWidth={mini ? 2 : .8} />
    <g transform="translate(101 101)"><Marks mini={mini} /></g>
    <line x1="101" x2="101" y1="101" ref={hrs} y2={mini ? 53 : 55} stroke="currentColor" strokeWidth={mini ? 9 : 5} strokeLinecap="round"
      style={angle(hour * 30 + minute / 2)} />
    <line x1="101" x2="101" y1="101" ref={mins} y2={mini ? 27 : 21} stroke="currentColor" strokeWidth={mini ? 6 : 3.5} strokeLinecap="round"
      style={angle(minute*6 + second / 10)} />
    {!mini && settings.seconds && <g ref={secs} style={angle(second * 6)}>
      <path d="M101 120V9" stroke="currentColor" strokeWidth="1.15" />
      <circle cx="101" cy="17" r="2.6" fill="currentColor" />
    </g>}
    <circle cx="101" cy="101" r={mini ? 9 : 4} fill="currentColor" />
    <circle cx="101" cy="101" r={mini ? 3 : 1.6} fill={light ? 'white' : 'black'} />
  </svg>
})
