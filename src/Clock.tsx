import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Minimize2 } from 'lucide-react'
import { createPortal } from 'react-dom'
import { Analog } from './Analog'
import { Digits } from './Digits'
import { World } from './World'
import { meridiem } from './zones'
import { two, useWallTime } from './time'
import { fade, IconButton, Press, smooth, useKeys, useUI } from './ui'
import './clock.css'

const calendar = new Intl.DateTimeFormat('en-US', {dateStyle:'full'})

export function LocalDigits({ date, seconds = true }: { date: Date, seconds?: boolean }) {
  const { settings: { hour24 }, reduced } = useUI()
  const hour = date.getHours()
  const text = two(hour24 ? hour : hour % 12 || 12) + ':' + two(date.getMinutes()) + (seconds ? ':' + two(date.getSeconds()) : '')
  return <span className={'local-digits hero' + (seconds ? ' with-seconds' : '') + (!hour24 ? ' with-period' : '')}>
    <Digits text={text} reduced={reduced} />{!hour24 && <span className="period">{meridiem(hour)}</span>}
  </span>
}

function LocalClock() {
  const { settings: { seconds, analog }, update, reduced, setStandby } = useUI()
  const now = new Date(useWallTime(seconds ? 1000 : 60_000))
  const pending = useRef(0)
  useEffect(() => () => clearTimeout(pending.current), [])
  return <div className="local">
    <Press className={'local-swap' + (analog ? ' has-face' : '')}
      aria-label={'Show ' + (analog ? 'digital' : 'analog') + ' clock'} title="Switch face (A) · Double-click for StandBy (F)"
      onClick={e => {
        clearTimeout(pending.current)
        if (e.detail === 0) update({analog:!analog})
        else if (e.detail === 1) pending.current = window.setTimeout(() => update({analog:!analog}), 245)
      }}
      onDoubleClick={() => { clearTimeout(pending.current); setStandby(true) }}>
      <AnimatePresence initial={false}>
        <motion.div className="face-surface" key={String(analog)}
          initial={{opacity:0, rotateY:reduced ? 0 : 78}} animate={{opacity:1,rotateY:0}}
          exit={{opacity:0,rotateY:reduced ? 0 : -78}} transition={reduced ? fade : smooth}>
          {analog ? <Analog hour={now.getHours()} minute={now.getMinutes()} second={now.getSeconds()} /> :
            <LocalDigits date={now} seconds={seconds} />}
        </motion.div>
      </AnimatePresence>
    </Press>
    <time className="calendar-date" dateTime={now.toISOString()}>{calendar.format(now)}</time>
  </div>
}

function Standby() {
  const { settings, setStandby, reduced } = useUI()
  const d = new Date(useWallTime(settings.seconds ? 1000 : 60000))
  const dismiss = () => setStandby(false)
  return createPortal(<motion.div className="standby" role="dialog" aria-modal="true" aria-label="StandBy"
    initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={reduced ? fade : smooth}
    onDoubleClick={dismiss}>
    <LocalDigits date={d} seconds={settings.seconds} />
    <IconButton autoFocus className="exit-standby" label="Exit StandBy" onClick={dismiss}><Minimize2 size={22} /></IconButton>
  </motion.div>, document.body)
}

export function Clock() {
  const { settings, update, standby, setStandby } = useUI()
  useKeys(e => {
    if (e.key.toLowerCase() === 'f') setStandby(!standby)
    if (e.key === 'Escape') setStandby(false)
    if (!standby && e.key.toLowerCase() === 'a') update({analog:!settings.analog})
  })
  return <div className="clock-page">
    {!standby && <><LocalClock /><World /></>}
    <AnimatePresence>{standby && <Standby />}</AnimatePresence>
  </div>
}
