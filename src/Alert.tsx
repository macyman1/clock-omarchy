import { useLayoutEffect, useRef } from 'react'
import { AlarmClock, Timer } from 'lucide-react'
import { motion } from 'motion/react'
import { createPortal } from 'react-dom'
import { type Alert, type AlertAction } from './model'
import { LocalDigits } from './Clock'
import { useWallTime } from './time'
import { fade, Press, smooth, useUI } from './ui'

export function AlertView({ alert, act }: { alert: Alert, act:(id:number, action: AlertAction) => void }) {
  const { reduced } = useUI()
  const now = useWallTime()
  const el = useRef<HTMLDialogElement>(null)
  const alarm = alert.kind === 'alarm'
  const title = alert.label || (alarm ? 'Alarm' : 'Timer')
  const stop = () => act(alert.id,'stop')
  useLayoutEffect(() => {
    const dialog = el.current!
    dialog.showModal()
    return () => dialog.close()
  },[])
  return createPortal(
    <dialog className="ringing" ref={el} role="alertdialog" aria-label={title} onCancel={e => {e.preventDefault(); stop()}}>
      <motion.div className="alert-content" initial={{opacity:0}} animate={{opacity:1}} transition={reduced ? fade : smooth}>
        <div className="bell-ripple">
          {!reduced && [0,.65].map(delay =>
            <motion.span key={delay} initial={{opacity:.5,scale:.78}} animate={{opacity:0,scale:1.72}}
              transition={{duration:1.55, delay, repeat:Infinity,ease:'easeOut'}} />)}
          {alarm ? <AlarmClock size={37} strokeWidth={1.5}/> : <Timer size={37} strokeWidth={1.5}/>}
        </div>
        <h1>{title}</h1>
        {alarm ? <LocalDigits date={new Date(now)} seconds={false} /> : <div className="local-digits hero">00:00</div>}
        <div className="alert-actions">
          {(!alarm || alert.snooze > 0) && <Press className="alert-action alert-primary" onClick={() => act(alert.id,alarm ? 'snooze' : 'repeat')}>
            {alarm ? 'Snooze · ' + alert.snooze + ' min' : 'Repeat'}</Press>}
          <Press className="alert-action" onClick={stop}>Stop</Press>
        </div>
      </motion.div>
    </dialog>,document.body
  )
}
