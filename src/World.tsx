import { AnimatePresence, Reorder } from 'motion/react'
import { ArrowDown, ArrowUp, Check, GripHorizontal, Minus, Plus, Search, X } from 'lucide-react'
import { useState, useRef, useEffect, useMemo } from 'react'
import { Analog } from './Analog'
import { city, formatHour, meridiem, normalize, usable, worldTime, zones } from './zones'
import { fade, IconButton, Press, Sheet, smooth, snappy, useKeys, useUI } from './ui'
import { two, useWallTime } from './time'

function CitySearch({ close }: { close: () => void }) {
  const { settings: {cities}, update } = useUI()
  const [query, search] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const filter = normalize(query.trim())
  const supported = useMemo(() => zones.filter(entry => usable(entry.zone)), [])
  const results = supported.filter(entry => entry.find.includes(filter))
    .sort((a,b) => +b.find.startsWith(filter) - +a.find.startsWith(filter))
  function choose(zone: string) {
    if (cities.includes(zone)) return
    update({cities: [...cities, zone]})
    close()
  }
  useEffect(() => { if (list.current) list.current.scrollTop = 0 }, [query])
  return <Sheet title="Add City" close={close} className="cities-sheet"
    trailing={<Press onClick={close} className="text-button">Cancel</Press>}>
    <div className="search-field">
      <Search size={18} />
      <input type="text" aria-label="Search cities" placeholder="City or country" data-initial-focus
        value={query} onChange={e => search(e.target.value)} maxLength={80}
        onKeyDown={e => { if (e.key === 'Enter' && results.length) choose(results[0].zone) }} />
      {query && <IconButton label="Clear search" onClick={() => search('')}><X size={17}/></IconButton>}
    </div>
    <div className="city-results scroll" ref={list}>
      {results.map(({zone,name,region}) =>
        <button key={zone} className="search-row" disabled={cities.includes(zone)} onClick={() => choose(zone)}>
          <span>{name}<span className="secondary">, {region}</span></span>
          {cities.includes(zone) && <Check size={16} />}
        </button>)}
      {!results.length && <p className="no-results" role="status">No matching cities</p>}
    </div>
  </Sheet>
}

function WorldRow({ zone, i, count, now, editing, remove, move, finish, initial }: {
  zone: string, i: number, count: number, now: number, editing: boolean, remove: () => void,
  move: (delta: number) => void, finish: () => void, initial: boolean
}) {
  const { settings, reduced } = useUI()
  const timeZone = useMemo(() => usable(zone), [zone])
  const { hour, minute, detail } = worldTime(timeZone, now)
  const name = city(zone)
  return <Reorder.Item value={zone} className="city-line" dragListener={!reduced} layout="position"
    initial={{opacity:0,y:reduced ? 0 : 8}} animate={{opacity:1,y:0}} exit={{opacity:0, scale:reduced ? 1 : .94}}
    transition={reduced ? fade : {...snappy, delay:initial ? Math.min(i,7)*.03 : 0, layout:smooth}}
    whileDrag={{scale:1.025}} onDragEnd={finish} tabIndex={0} aria-label={name + ', ' + two(hour) + ':' + two(minute) + ', ' + detail}
    onKeyDown={e => {
      if (e.key === 'Delete') remove()
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault()
        move(e.key === 'ArrowUp' ? -1 : 1)
      }
    }}>
    <div className="world-row">
      {editing ? <IconButton label={'Remove ' + name} className="minus-button" onClick={remove}><Minus size={18} strokeWidth={3} /></IconButton> :
        <Analog mini hour={hour} minute={minute} />}
      <div className="city-info">
        <div>{name}</div>
        <small>{detail}</small>
      </div>
      {editing ? <div className="flex items-center">
        <IconButton label={'Move ' + name + ' up'} disabled={!i} onClick={() => move(-1)}><ArrowUp size={17} /></IconButton>
        <IconButton label={'Move ' + name + ' down'} disabled={i === count-1} onClick={() => move(1)}><ArrowDown size={17} /></IconButton>
        {!reduced && <GripHorizontal size={21} className="ml-2 secondary" aria-hidden />}
      </div> : <div className="city-time">
        {formatHour(hour, settings.hour24)}:{two(minute)}
        {!settings.hour24 && <span className="period">{meridiem(hour)}</span>}
      </div>}
    </div>
  </Reorder.Item>
}

export function World() {
  const { settings: { cities }, update, standby } = useUI()
  const [editing, edit] = useState(false)
  const [adding, add] = useState(false)
  const [order, setOrder] = useState<string[] | null>(null)
  const [initial, setInitial] = useState(true)
  const now = useWallTime(60000)
  const values = order ?? cities
  useEffect(() => {
    const t = setTimeout(() => setInitial(false), 700)
    return () => clearTimeout(t)
  }, [])
  useKeys(e => {
    if (standby) return
    if (e.key === 'Escape') edit(false)
    if (e.key === '+' || e.key === 'n' || e.key === 'N') { e.preventDefault(); add(true) }
  })
  return <section className="world" aria-label="World Clock">
    <header className="list-head">
      <h2>World Clock</h2>
      <div className="flex items-center gap-2">
        {cities.length > 0 && <Press className="text-button" onClick={() => edit(!editing)}>{editing ? 'Done' : 'Edit'}</Press>}
        <IconButton className="solid" label="Add city" onClick={() => add(true)} disabled={cities.length >= 64}><Plus size={21} /></IconButton>
      </div>
    </header>
    <Reorder.Group values={values} axis="y" onReorder={setOrder} className="world-list scroll" layoutScroll>
      <AnimatePresence initial>
        {values.map((zone,i) => <WorldRow key={zone} zone={zone} i={i} count={values.length} now={now} initial={initial}
          editing={editing} finish={() => {
            if (order) update({cities:order})
            setOrder(null)
          }}
          remove={() => { update({cities:values.filter(z => z !== zone)}); if (values.length === 1) edit(false) }}
          move={delta => {
            if (i + delta < 0 || i + delta >= values.length) return
            const next = [...values]
            next.splice(i,1)
            next.splice(i + delta,0,zone)
            update({cities:next})
          }} />)}
      </AnimatePresence>
    </Reorder.Group>
    {cities.length === 0 && <Press className="add-city" onClick={() => add(true)}>Add a city</Press>}
    <AnimatePresence>{adding && <CitySearch close={() => add(false)} />}</AnimatePresence>
  </section>
}
