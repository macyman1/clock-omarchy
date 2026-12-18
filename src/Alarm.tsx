import { useState, useRef, useEffect } from 'react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { AlarmClock, Minus, Plus, Trash2 } from 'lucide-react'
import { type Alarm, type AlarmControls, type AlarmInput } from './model'
import { formatHour, meridiem } from './zones'
import { two, useWallTime } from './time'
import { bouncy, fade, IconButton, Press, Sheet, smooth, snappy, Toggle, useKeys, useUI } from './ui'
import { Wheel } from './Wheel'
import { SoundChoice } from './Sound'
import './alarm.css'

const weekdays = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
export function repeatSummary(days: number[]) {
  const mask = [...days].sort().join('')
  if (!mask) return 'Once'
  if (mask === '0123456') return 'Every day'
  if (mask === '01234') return 'Weekdays'
  if (mask === '56') return 'Weekends'
  if (days.length === 1) return 'Every ' + weekdays[days[0]]
  return weekdays.filter((_,i) => days.includes(i)).map(day => day.slice(0,3)).join(', ')
}

function AlarmHeader({ alarms }: {alarms: Alarm[]}) {
  const now = useWallTime()
  const next = Math.min(...alarms.filter(a => a.enabled).map(a => a.snoozeUntil ?? a.nextMs ?? Infinity))
  if (next === Infinity) return <span className="next-ring">No upcoming alarms</span>
  const diff = Math.max(0,Math.ceil((next-now)/60000))
  const hrs = Math.floor(diff/60), mins = diff%60
  const parts = []
  if (hrs) parts.push(hrs + ' hr')
  if (mins) parts.push(mins + ' min')
  return <span className="next-ring">Rings in {next-now < 60000 ? 'less than a minute' : parts.join(' ')}</span>
}

function alarmDefault(): AlarmInput {
  const t = new Date(Date.now()+60000)
  return {hour:t.getHours(), minute:t.getMinutes(), days:[], label:'', sound:'Chime', snooze:9}
}

function AlarmEditor({ alarm, close, save, remove }: {
  alarm?: Alarm, close:()=>void, save:AlarmControls['save'], remove:()=>void
}) {
  const { settings:{hour24}, reduced } = useUI()
  const [draft, set] = useState<AlarmInput>(() => alarm || alarmDefault())
  const [saving, setSaving] = useState(false)
  const lastSnooze = useRef(draft.snooze || 9)
  const {hour, minute, days, label, sound, snooze} = draft
  const edit = (fields: Partial<AlarmInput>) => set(d => ({...d,...fields}))
  async function submit() {
    if (saving) return
    setSaving(true)
    const ok = await save({ hour,minute,days:[...days].sort(), label:label.trim(),sound,snooze }, alarm?.id)
    if (ok) close()
    else setSaving(false)
  }
  return <Sheet title={alarm ? 'Edit Alarm' : 'Add Alarm'} close={close} className="alarm-editor"
    leading={<Press className="text-button" onClick={close}>Cancel</Press>}
    trailing={<Press className="text-button strong" disabled={saving} onClick={submit}>Save</Press>}>
    <form onSubmit={e => { e.preventDefault(); void submit() }}>
      <div className="drum alarm-time" role="group" aria-label="Alarm time">
        {hour24 ? <Wheel value={hour} count={24} change={v=>edit({hour:v})} label="Hour" /> :
          <Wheel value={hour%12 || 12} count={12} min={1} change={v=>edit({hour:v%12 + (hour >= 12 ? 12 : 0)})} label="Hour" />}
        <span aria-hidden className="alarm-colon">:</span>
        <Wheel value={minute} count={60} label="Minute" change={v=>edit({minute:v})} />
        {!hour24 && <Wheel value={+(hour>=12)} label="Time period" count={2} names={['AM','PM']} change={v=>edit({hour:hour%12+v*12})} />}
      </div>
      <div className="repeat-line"><span>Repeat</span><small>{repeatSummary(days)}</small></div>
      <div className="weekdays" role="group" aria-label="Repeat on">
        {weekdays.map((day,i) => <Press key={day} title={day} aria-label={day} aria-pressed={days.includes(i)}
          transition={reduced ? fade : bouncy} onClick={() => edit({days:days.includes(i) ? days.filter(d=>d!==i) : [...days,i]})}>{day[0]}</Press>)}
      </div>
      <div className="grouped">
        <label className="option">Label
          <input aria-label="Alarm label" value={label} onChange={e=>edit({label:e.target.value})} placeholder="Alarm" maxLength={60} />
        </label>
        <SoundChoice value={sound} change={v=>edit({sound:v})} />
        <div className="option snooze-option">
          <span>Snooze</span>
          {!!snooze && <div className="stepper">
            <IconButton label="Shorter snooze" disabled={snooze <= 1} onClick={() => { lastSnooze.current=snooze-1;edit({snooze:snooze-1}) }}><Minus size={15}/></IconButton>
            <span aria-live="polite">{snooze} min</span>
            <IconButton label="Longer snooze" disabled={snooze >= 30} onClick={() => { lastSnooze.current=snooze+1;edit({snooze:snooze+1}) }}><Plus size={15}/></IconButton>
          </div>}
          <Toggle label="Snooze" checked={snooze > 0} change={on => edit({snooze:on ? lastSnooze.current : 0})} />
        </div>
      </div>
      {alarm && <Press className="delete-alarm destructive" onClick={remove}><Trash2 size={17}/>Delete Alarm</Press>}
    </form>
  </Sheet>
}

function AlarmRow({ alarm, editing, open, enable, remove, index, first }: {
  alarm:Alarm, editing:boolean, open:()=>void, enable:()=>void, remove:()=>void, index:number, first:boolean
}) {
  const { settings:{hour24}, reduced } = useUI()
  const present = useIsPresent()
  const time = formatHour(alarm.hour,hour24) + ':' + two(alarm.minute)
  const suffix = hour24 ? '' : meridiem(alarm.hour)
  const label = alarm.label || 'Alarm'
  const row = useRef<HTMLLIElement>(null)
  const [at, setAt] = useState(0)
  useEffect(() => {
    if (!present || !row.current) return
    const node = row.current
    const measure = () => setAt(node.offsetTop)
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    measure()
    return () => observer.disconnect()
  }, [present,index])
  return <motion.li ref={row} layout={reduced ? false : 'position'}
    style={present ? {} : { position:'absolute', top:at, width:'100%', pointerEvents:'none' }}
    className="alarm-row" initial={{opacity:0,y:reduced ? 0 : 8}} animate={{opacity:1,y:0}}
    exit={{opacity:0,scaleY:reduced ? 1 : .45}} transition={reduced ? fade : {...snappy,delay:first ? Math.min(index,7)*.03 : 0, layout:smooth}}
    onKeyDown={e => { if (e.key === 'Delete') { e.preventDefault(); remove() } }}>
    <AnimatePresence>
      {editing && <IconButton label={'Delete ' + label + ' ' + time} className="minus-button"
        initial={{scale:reduced ? 1 : .5,opacity:0}} animate={{scale:1,opacity:1}} exit={{opacity:0,scale:reduced ? 1 : .5}}
        onClick={remove}><Minus size={18} strokeWidth={3}/></IconButton>}
    </AnimatePresence>
    <motion.div className="alarm-content" initial={false}
      animate={{x:editing ? 43 : 0}} transition={reduced ? {duration:0} : snappy}>
      <Press className="alarm-open" onClick={open} aria-label={'Edit ' + label + ' ' + time + suffix}>
        <motion.span className="alarm-info" animate={{opacity:alarm.enabled ? 1 : .45}} transition={fade}>
          <span className="alarm-digits">{time}{suffix && <span className="period">{suffix}</span>}</span>
          <span className="alarm-detail">
            <span>{label}</span><small>{alarm.snoozeUntil ? 'Snoozed' : repeatSummary(alarm.days)}</small>
          </span>
        </motion.span>
      </Press>
      <motion.div animate={{opacity:editing ? 0 : 1}} transition={fade} className="flex">
        <Toggle label={label + ' ' + time + suffix} checked={alarm.enabled} disabled={editing} change={enable}/>
      </motion.div>
    </motion.div>
  </motion.li>
}

export function Alarms({ alarms, save, remove, enable }: AlarmControls) {
  const [editing, edit] = useState(false)
  const [dialog, open] = useState<Alarm | 'new' | null>(null)
  const [first,setFirst] = useState(true)
  useEffect(() => {
    const t = setTimeout(() => setFirst(false),700)
    return () => clearTimeout(t)
  },[])
  const sorted = [...alarms].sort((a,b)=>a.hour-b.hour || a.minute-b.minute || a.id-b.id)
  function add() { if (alarms.length < 128) open('new') }
  function discard(id:number) { remove(id); if (alarms.length === 1) edit(false) }
  useKeys(e => {
    if (e.key.toLowerCase() === 'n' || e.key === '+') { e.preventDefault(); add() }
    if (e.key === 'Escape') edit(false)
  })
  return <div className="alarms-page">
    <header className="list-head alarms-head">
      <div><h1>Alarms</h1><AlarmHeader alarms={alarms} /></div>
      <div className="flex items-center gap-2">
        {sorted.length > 0 && <Press className="text-button" onClick={() => edit(!editing)}>{editing ? 'Done' : 'Edit'}</Press>}
        <IconButton className="solid" label="Add alarm" onClick={add} disabled={alarms.length >= 128}><Plus size={22}/></IconButton>
      </div>
    </header>
    <ul className="alarm-list scroll" aria-label="Alarms">
      <AnimatePresence>
        {sorted.map((a,i) => <AlarmRow key={a.id} alarm={a} first={first} index={i}
          editing={editing} open={() => open(a)} enable={() => enable(a.id,!a.enabled)} remove={() => discard(a.id)} />)}
      </AnimatePresence>
    </ul>
    {!sorted.length && <div className="empty-alarms">
      <AlarmClock size={88} strokeWidth={.85} aria-hidden />
      <h2>No alarms</h2>
      <Press className="new-alarm" onClick={add}><Plus size={18} strokeWidth={2}/>Add Alarm</Press>
    </div>}
    <AnimatePresence>
      {dialog && <AlarmEditor alarm={dialog === 'new' ? undefined : dialog} close={() => open(null)}
        save={save} remove={() => { if (dialog !== 'new') discard(dialog.id); open(null) }} />}
    </AnimatePresence>
  </div>
}
