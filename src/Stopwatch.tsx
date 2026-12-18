import { memo, useEffect, useLayoutEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { type Watch, type WatchAction } from './model'
import { frames, monotonicNow, stopwatchText } from './time'
import { Action, fade, smooth, snappy, useKeys, useUI } from './ui'
import './watch.css'

function elapsed(w: Watch) {
  return w.elapsedMs + (w.since === null ? 0 : Math.max(0, monotonicNow() - w.since))
}

const DialScale = memo(function DialScale() {
  return <g stroke="currentColor">
    {Array.from({length:300}, (_,i) => <line key={i} x1="160" y1="4" x2="160"
      y2={i%25 === 0 ? 19 : i%5 === 0 ? 15 : 10} opacity={i%5 === 0 ? 1 : .55}
      transform={'rotate(' + i*1.2 + ' 160 160)'} strokeWidth={i%25 === 0 ? 1.9 : 1} />)}
    {Array.from({length:12}, (_,i) => <text key={i} fontSize="21" fill="currentColor" stroke="none" textAnchor="middle"
      x={160+Math.sin(i*Math.PI/6)*124} y={167-Math.cos(i*Math.PI/6)*124}>{i*5 || 60}</text>)}
    {Array.from({length:30},(_,i) => <line key={i} x1="160" x2="160" y1="65" y2={i%5 === 0 ? 72 : 69}
      transform={'rotate(' + i*12 + ' 160 98)'} opacity={i%5 === 0 ? 1 : .6} />)}
    {[30, 5, 10, 15, 20, 25].map((n,i) => <text key={i} fontSize="9" fill="currentColor" stroke="none" textAnchor="middle"
      x={160+Math.sin(i*Math.PI/3)*20} y={101-Math.cos(i*Math.PI/3)*20}>{n}</text>)}
  </g>
})

function Readout({watch, dial}: {watch:Watch, dial:boolean}) {
  const { reduced } = useUI()
  const text = useRef<HTMLSpanElement>(null)
  const sweep = useRef<SVGLineElement>(null)
  const minutes = useRef<SVGLineElement>(null)
  const split = useRef<SVGLineElement>(null)
  useLayoutEffect(() => {
    function paint() {
      const ms = elapsed(watch)
      const label = stopwatchText(ms)
      if (text.current && text.current.textContent !== label) {
        text.current.textContent = label
        text.current.dataset.long = label.length > 8 ? 'true' : 'false'
      }
      if (!dial) return
      const time = reduced ? Math.floor(ms / 1000)*1000 : ms
      if (sweep.current) sweep.current.style.transform = 'rotate(' + time*.006 + 'deg)'
      if (minutes.current) minutes.current.style.transform = 'rotate(' + time*.0002 + 'deg)'
      if (split.current) split.current.style.transform = 'rotate(' + (time - (watch.laps.at(-1) || 0))*.006 + 'deg)'
    }
    paint()
    if (watch.since !== null) return frames(paint)
  }, [watch, reduced, dial])
  return <>
    {dial && <svg viewBox="0 0 320 320" className="stop-dial" aria-hidden>
      <DialScale />
      <line ref={minutes} className="mini-hand" x1="160" x2="160" y1="103" y2="66" stroke="currentColor" strokeWidth="1.4" />
      {watch.laps.length > 0 && <line ref={split} className="sweep-hand" x1="160" x2="160" y1="175" y2="6" stroke="var(--secondary)" strokeWidth="1.5" />}
      <line ref={sweep} className="sweep-hand" x1="160" x2="160" y1="184" y2="5" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="160" cy="160" r="4.5" fill="currentColor" /><circle cx="160" cy="160" r="2" fill="black" />
      <circle cx="160" cy="98" r="2.5" fill="currentColor" />
    </svg>}
    <span ref={text} role="timer" className="watch-time hero" />
  </>
}

function Laps({ watch }: { watch: Watch }) {
  const { reduced } = useUI()
  const current = useRef<HTMLSpanElement>(null)
  const scroll = useRef<HTMLOListElement>(null)
  const laps = watch.laps.map((total,i,a) => total - (a[i-1] || 0))
  const fastest = Math.min(...laps)
  const slowest = Math.max(...laps)
  const active = watch.since !== null || watch.elapsedMs > 0
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0
  }, [laps.length])
  useLayoutEffect(() => {
    const paint = () => {
      if (current.current) current.current.textContent = stopwatchText(elapsed(watch) - (watch.laps.at(-1) || 0))
    }
    paint()
    if (watch.since !== null) return frames(paint)
  }, [watch])
  return <motion.ol layout={reduced ? false : "position"} transition={smooth} className="lap-list scroll" aria-label="Laps" ref={scroll}>
    <AnimatePresence>
      {active && [null, ...laps.reverse()].map((ms, i) => {
        const number = laps.length + 1 - i
        const status = fastest === slowest || ms === null ? '' : ms === fastest ? 'Fastest' : ms === slowest ? 'Slowest' : ''
        return <motion.li key={number} layout={reduced ? false : 'position'}
          className={'lap-row ' + status.toLowerCase()} initial={{opacity:0,y:reduced ? 0 : -16}}
          animate={{opacity:1,y:0}} exit={{opacity:0,scale:reduced ? 1 : .96}}
          transition={reduced ? fade : {...snappy,layout:smooth}}>
          <span>Lap {number}{status && <span className="sr-only">, {status}</span>}</span>
          {ms === null ? <span ref={current} /> : <span>{stopwatchText(ms)}</span>}
        </motion.li>
      })}
    </AnimatePresence>
  </motion.ol>
}

export function Stopwatch({watch,onWatch}: {watch:Watch, onWatch:(a: WatchAction) => void}) {
  const { settings: {dial}, reduced, update } = useUI()
  const running = watch.since !== null
  const reset = !running && watch.elapsedMs > 0
  const toggle = () => onWatch(running ? 'stop' : 'start')
  useKeys(e => {
    if (e.key === ' ') { e.preventDefault(); toggle() }
    if (e.key.toLowerCase() === 'l' && running) onWatch('lap')
    if (e.key.toLowerCase() === 'r' && reset) onWatch('reset')
    if (e.key.toLowerCase() === 'a') update({dial:!dial})
  })
  return <div className={'stopwatch' + (dial ? ' is-dial' : '') + (running || reset ? ' started' : '')}>
    <motion.div className="watch-control" layout={reduced ? false : "position"} transition={smooth}>
      <div className="watch-face">
        <AnimatePresence initial={false}>
          <motion.div className="watch-readout" key={String(dial)}
            initial={{opacity:0,scale:reduced ? 1 : .94}} animate={{opacity:1,scale:1}} exit={{opacity:0,scale:reduced ? 1 : .94}}
            transition={reduced ? fade : smooth}><Readout watch={watch} dial={dial} /></motion.div>
        </AnimatePresence>
      </div>
      <motion.div className="action-pair" layout={reduced ? false : "position"} transition={smooth}>
        <Action disabled={(!running && !reset) || (running && watch.laps.length >= 1000)}
          onClick={() => onWatch(running ? 'lap' : 'reset')}>{reset ? 'Reset' : 'Lap'}</Action>
        <Action primary onClick={toggle}>{running ? 'Stop' : 'Start'}</Action>
      </motion.div>
    </motion.div>
    <Laps watch={watch} />
  </div>
}
