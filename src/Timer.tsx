import { trace } from './trace'
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AlarmClock, Pause, Play, Plus, X } from 'lucide-react'
import { type Countdown, type Sound, type TimerControls } from './model'
import { countdownText, frames, monotonicNow, useWallTime } from './time'
import { Action, bouncy, fade, IconButton, Press, Sheet, smooth, snappy, useKeys, useUI } from './ui'
import { Wheel } from './Wheel'
import { Ring } from './Ring'
import { SoundChoice } from './Sound'
import './timer.css'

export const remaining = (t: Countdown) => Math.max(0, t.remainingMs - (t.since === null ? 0 : monotonicNow()-t.since))

function EndTime({ leftMs, paused }: {leftMs: number, paused:boolean}) {
  const { settings: {hour24} } = useUI()
  const ends = new Date(Date.now() + leftMs)
  return <div className="ends-at">
    {paused ? 'Paused' : <><AlarmClock size={16} strokeWidth={1.65} aria-hidden />
      Ends at {ends.toLocaleTimeString('en-US',{hour:hour24 ? '2-digit' : 'numeric',minute:'2-digit', hourCycle:hour24?'h23':'h12'})}
    </>}
  </div>
}

function RunningTimer({ timer }: { timer: Countdown }) {
  const { reduced } = useUI()
  const [ms,set] = useState(() => remaining(timer))
  const second = useRef(-1)
  const paused = timer.since === null
  useEffect(() => {
    function update() {
      const left = remaining(timer)
      const s = Math.ceil(left/1000)
      if (s !== second.current) {
        second.current = s
        set(left)
      }
    }
    second.current = -1
    update()
    if (!paused) return frames(update)
  },[timer, paused])
  useEffect(() => {
    if (paused) return
    trace('Ring', 10000)
    return () => trace('Ring', 0)
  }, [paused])
  const sec = Math.ceil(ms/1000)
  return <div className="countdown">
    <Ring draw reduced={reduced} paused={paused} fraction={() => remaining(timer) / timer.durationMs} />
    {sec <= 10 && !paused && !reduced && <motion.span key={sec} className="second-pulse" aria-hidden
      initial={{opacity:.42,scale:.98}} animate={{opacity:0,scale:1.08}} transition={{duration:.92,ease:'easeOut'}} />}
    <motion.div className="remaining" initial={{opacity:0, y:reduced ? 0 : 24, scale:reduced ? 1 : .84}}
      animate={{opacity:1,y:0,scale:1}} transition={reduced ? fade : smooth}>
      <span className={'hero' + (sec >= 3600 ? ' hours' : '')} role="timer">{countdownText(ms)}</span>
      <EndTime leftMs={remaining(timer)} paused={paused} />
    </motion.div>
  </div>
}

function OtherTimers({ others, select, control }: { others:Countdown[], select:(id:number)=>void, control:TimerControls['control'] }) {
  const { reduced } = useUI()
  useWallTime(1000)
  return <section className="other-timers scroll" aria-label="Other timers">
    <AnimatePresence>
      {others.map((t,i) => <motion.div key={t.id} layout={reduced ? false : 'position'} className="timer-row"
        initial={{opacity:0,y:reduced ? 0 : 10}} animate={{opacity:1,y:0}} exit={{opacity:0,scale:reduced ? 1 : .95}}
        transition={reduced ? fade : {...snappy, delay:Math.min(i,7)*.03}}
        onKeyDown={e => { if (e.key === 'Delete') { e.preventDefault(); control(t.id,'cancel') } }}>
        <Press className="switch-timer" onClick={() => select(t.id)}>
          <span>{countdownText(remaining(t))}</span>
          <small>{t.since === null ? 'Paused' : countdownText(t.durationMs) + ' timer'}</small>
        </Press>
        <IconButton label={t.since === null ? 'Resume timer' : 'Pause timer'} className="solid"
          onClick={() => control(t.id,t.since === null ? 'resume' : 'pause')}>
          {t.since === null ? <Play size={16} fill="currentColor"/> : <Pause size={16} fill="currentColor"/>}
        </IconButton>
        <IconButton className="solid" label="Cancel timer" onClick={() => control(t.id,'cancel')}><X size={18}/></IconButton>
      </motion.div>)}
    </AnimatePresence>
  </section>
}

function TimerSetup({seconds, set, sound, choose}: {
  seconds:number, set:(s:number)=>void, sound:Sound, choose:(s:Sound)=>void
}) {
  const { reduced } = useUI()
  const [h,m,s] = [Math.floor(seconds/3600), Math.floor(seconds/60)%60, seconds%60]
  return <div className="timer-setup">
    <div className="drum duration" role="group" aria-label="Timer duration">
      <Wheel label="Hours" value={h} count={100} change={v => set(v*3600+m*60+s)} unit="hr" />
      <Wheel label="Minutes" value={m} count={60} change={v => set(h*3600+v*60+s)} unit="min" />
      <Wheel label="Seconds" value={s} count={60} change={v => set(h*3600+m*60+v)} unit="sec" />
    </div>
    <div className="presets">
      {[1,5,10,15,30].map(p =>
        <Press key={p} aria-pressed={seconds === p*60} className="preset" onClick={() => set(p*60)}
          aria-label={p + (p === 1 ? ' minute' : ' minutes')} transition={reduced ? fade : bouncy}>{p}m</Press>)}
    </div>
    <div className="grouped timer-sound"><SoundChoice value={sound} change={choose} label="When timer ends" /></div>
  </div>
}

export function Timers({ timers, control, create }: TimerControls) {
  const { reduced, settings, update } = useUI()
  const { timerSeconds:seconds, timerSound:sound } = settings
  const set = (timerSeconds:number) => update({timerSeconds})
  const choose = (timerSound:Sound) => update({timerSound})
  const [selected, select] = useState<number>()
  const [adding, add] = useState(false)
  const [busy, setBusy] = useState(false)
  const timer = timers.find(t => t.id === selected) || timers[0]
  const paused = timer?.since === null
  const multiple = timers.length > 1
  async function start() {
    if (!seconds || busy) return
    setBusy(true)
    try {
      const id = await create(seconds * 1000, sound)
      if (id) { select(id); add(false) }
    } finally { setBusy(false) }
  }
  const toggle = () => timer ? control(timer.id,paused ? 'resume' : 'pause') : void start()
  useKeys(e => {
    if (e.key === ' ') { e.preventDefault(); toggle() }
    if (e.key === 'Delete' && timer) control(timer.id, 'cancel')
    if (e.key.toLowerCase() === 'r' && !timer) set(0)
    if (e.key.toLowerCase() === 'n') {
      e.preventDefault()
      if (timer && timers.length < 32) add(true)
      else document.querySelector<HTMLElement>('.duration .wheel')?.focus()
    }
  })
  const setup = <TimerSetup {...{seconds,set,sound,choose}} />
  return <div className={'timer-page' + (timer ? ' running' : '') + (multiple ? ' multiple' : '')}>
    <div className="timer-stage">
      {timer && <div className="timer-head">
        <span>{countdownText(timer.durationMs)} timer</span>
        <IconButton label="Add timer" className="solid" onClick={() => add(true)} disabled={timers.length >= 32}><Plus size={21} /></IconButton>
      </div>}
      <div className="timer-stage-content">
        <AnimatePresence initial={false}>
          <motion.div key={timer?.id ?? 'picker'} className="timer-view"
            initial={{opacity:0, scale:reduced ? 1 : .9}} animate={{opacity:1, scale:1}} exit={{opacity:0,scale:reduced ? 1 : .87}}
            transition={reduced ? fade : smooth}>
            {timer ? <RunningTimer timer={timer} /> : setup}
          </motion.div>
        </AnimatePresence>
      </div>
      <motion.div layout={reduced ? false : 'position'} className="action-pair" transition={reduced ? fade : smooth}>
        <Action disabled={!timer && !seconds} onClick={() => timer ? control(timer.id,'cancel') : set(0)}>
          {timer ? 'Cancel' : 'Reset'}
        </Action>
        <Action primary disabled={busy || (!timer && !seconds)} onClick={toggle}>
          {timer ? paused ? 'Resume' : 'Pause' : 'Start'}
        </Action>
      </motion.div>
    </div>
    {multiple && <OtherTimers others={timers.filter(t => t.id !== timer.id)} select={select} control={control} />}
    <AnimatePresence>
      {adding && <Sheet title="New Timer" close={() => add(false)}
        leading={<Press className="text-button" onClick={() => add(false)}>Cancel</Press>}
        trailing={<Press className="text-button strong" disabled={!seconds || busy} onClick={start}>Start</Press>}>
        {setup}
      </Sheet>}
    </AnimatePresence>
  </div>
}
