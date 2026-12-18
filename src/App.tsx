import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react'
import { Clock3, AlarmClock, Settings, Timer } from 'lucide-react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { isTauri } from '@tauri-apps/api/core'
import { tabs, defaults, type Tab } from './model'
import { fade, IconButton, Press, smooth, snappy, UIContext, useKeys, useUI } from './ui'
import { Preferences } from './Settings'
import { Digits } from './Digits'
import { two, useWallTime } from './time'

function CountdownIcon() {
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 2.6a9.4 9.4 0 1 1-8.08 4.6L6 5.1M2.7 5H6v3.3M12 6v6l4.2 2.4" />
  </svg>
}
const icons = [Clock3, AlarmClock, Timer, CountdownIcon]

function Navigation({ tab, choose, preferences }: { tab: Tab, choose: (t: Tab) => void, preferences: () => void }) {
  const { reduced } = useUI()
  return <header className="topbar">
    <div className="tabbar" role="tablist" aria-label="Clock tools"
      onKeyDown={e => {
        if (!['ArrowRight','ArrowLeft','Home','End'].includes(e.key)) return
        e.preventDefault()
        const i = e.key === 'Home' ? 0 : e.key === 'End' ? 3
          : (tabs.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : 3)) % 4
        choose(tabs[i])
        document.getElementById('tab-' + i)?.focus()
      }}>
      {tabs.map((t, i) => {
        const Icon = icons[i]
        return <Press key={t} id={'tab-' + i} role="tab" aria-controls="screen" aria-selected={t === tab}
          tabIndex={t === tab ? 0 : -1} aria-keyshortcuts={String(i+1)}
          onClick={() => choose(t)} className="tab">
          {tab === t && <motion.span className="pill" layoutId={reduced ? undefined : 'selection'}
            initial={reduced ? {opacity:0} : false} animate={{opacity:1}} transition={reduced ? fade : snappy} />}
          <Icon size={23} strokeWidth={1.65} aria-hidden />
          <span>{t}</span>
        </Press>
      })}
    </div>
    <IconButton label="Settings" className="preferences" onClick={preferences}>
      <Settings size={21} strokeWidth={1.6} />
    </IconButton>
  </header>
}

function LocalTime() {
  const { settings, reduced } = useUI()
  const now = new Date(useWallTime())
  return <div className="grid h-full place-content-center text-center">
    <div className="hero">
      <Digits reduced={reduced} text={[two(settings.hour24 ? now.getHours() : now.getHours() % 12 || 12), two(now.getMinutes()), ...(settings.seconds ? [two(now.getSeconds())] : [])].join(':')} />
    </div>
    <div className="secondary">{now.toLocaleDateString('en-US', { dateStyle:'full' })}</div>
  </div>
}

const panels = {
  enter: (d: number) => ({ opacity: 0, x: d * 24, scale: d ? .98 : 1 }),
  active: { opacity: 1, x: 0, scale: 1 },
  exit: (d: number) => ({ opacity: 0, x: -d * 24, scale: d ? .98 : 1 }),
}

export function App() {
  const [settings, setSettings] = useState(defaults)
  const [{tab,direction}, setTab] = useState<{tab:Tab, direction:number}>({tab:'Clock', direction:1})
  const [modalCount, setModalCount] = useState(0)
  const [prefs, setPrefs] = useState(false)
  const [standby, setStandby] = useState(false)
  const modal = useCallback((open: boolean) => setModalCount(n => n + (open ? 1 : -1)), [])
  const systemReduced = useReducedMotion()
  const reduced = settings.reducedMotion || Boolean(systemReduced)
  useEffect(() => {
    document.documentElement.classList.toggle('reduced', reduced)
  }, [reduced])
  function choose(next: Tab) {
    setTab(old => old.tab === next ? old : { tab: next, direction: Math.sign(tabs.indexOf(next) - tabs.indexOf(old.tab)) })
  }
  useKeys(e => {
    if (e.ctrlKey && ['q','w'].includes(e.key.toLowerCase())) {
      e.preventDefault()
      if (isTauri()) void getCurrentWindow().close()
    }
    if (document.querySelector('dialog[open]') || standby) return
    if ((e.ctrlKey && e.key === ',') || e.key === '?') { e.preventDefault(); setPrefs(true) }
    if (!e.altKey && !e.metaKey && !e.ctrlKey && /^[1-4]$/.test(e.key)) choose(tabs[Number(e.key) - 1])
  }, true)
  return <UIContext.Provider value={{
    settings, update: patch => setSettings(s => ({...s, ...patch})),
    reduced, modal, standby, setStandby
  }}>
    <MotionConfig reducedMotion={reduced ? 'always' : 'never'} transition={reduced ? fade : snappy}>
      <motion.div className="base" initial={false} transition={reduced ? fade : smooth}
        animate={{scale:modalCount && !reduced ? .97 : 1, opacity:modalCount ? .76 : 1}}>
        <Navigation tab={tab} choose={choose} preferences={() => setPrefs(true)} />
        <main className="screens" id="screen" role="tabpanel" aria-labelledby={'tab-' + tabs.indexOf(tab)}>
          <AnimatePresence initial={false} custom={reduced ? 0 : direction}>
            <motion.div key={tab} className="screen" variants={panels}
              custom={reduced ? 0 : direction} transition={reduced ? fade : smooth}
              initial="enter" animate="active" exit="exit">
              {tab === 'Clock' ? <LocalTime /> : <h1>{tab}</h1>}
            </motion.div>
          </AnimatePresence>
        </main>
      </motion.div>
      <AnimatePresence>{prefs && <Preferences close={() => setPrefs(false)} />}</AnimatePresence>
    </MotionConfig>
  </UIContext.Provider>
}
