import { trace } from './trace'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { motion, useDragControls, useIsPresent, type HTMLMotionProps } from 'motion/react'
import { createPortal } from 'react-dom'
import { type Settings, type Sound, defaults } from './model'

export const smooth = { type: 'spring', duration: .5, bounce: 0 } as const
export const snappy = { type: 'spring', duration: .4, bounce: .15 } as const
export const bouncy = { type: 'spring', duration: .5, bounce: .3 } as const
export const fade = { duration: .15, ease: 'easeOut' } as const
export const slide = { duration: .42, ease: [.32, .72, 0, 1] } as const

type UI = {
  preview: (s: Sound) => void
  settings: Settings
  update: (change: Partial<Settings>) => void
  reduced: boolean
  modal: (visible: boolean) => void
  standby: boolean
  setStandby: (open: boolean) => void
}

export const UIContext = createContext<UI>({
  preview: () => {}, settings: defaults, update: () => {}, reduced: false, modal: () => {},
  standby: false, setStandby: () => {}
})
export const useUI = () => useContext(UIContext)

export function useKeys(handler: (event: KeyboardEvent) => void, global = false) {
  const fn = useRef(handler)
  fn.current = handler
  const present = useIsPresent()
  useEffect(() => {
    if (!present) return
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.repeat) return
      if (!global && (e.metaKey || e.ctrlKey || e.altKey ||
          document.querySelector('dialog[open]') ||
          (e.target as HTMLElement)?.closest?.('input, textarea, select, [contenteditable]'))) return
      fn.current(e)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [global, present])
}

export function Press({ children, type = 'button', className = '', ...props }: HTMLMotionProps<'button'>) {
  const { reduced } = useUI()
  return <motion.button type={type} className={'press ' + className}
    whileTap={reduced ? { opacity: .62 } : { scale: .95 }}
    transition={reduced ? fade : snappy} {...props}>
    {children}
  </motion.button>
}

export function IconButton({ label, className = '', ...props }: HTMLMotionProps<'button'> & { label: string }) {
  return <Press className={'symbol-button ' + className} aria-label={label} title={label} {...props} />
}

export function Toggle({ checked, label, change, disabled }: {
  checked: boolean, label: string, change: (v: boolean) => void, disabled?: boolean
}) {
  const { reduced } = useUI()
  const [pressed, setPressed] = useState(false)
  return <motion.button type="button" role="switch" aria-label={label} aria-checked={checked}
    className="switch" disabled={disabled} onTapStart={() => setPressed(true)}
    onTapCancel={() => setPressed(false)} onTap={() => setPressed(false)}
    onClick={() => change(!checked)}>
    <motion.span className="switch-track" initial={false}
      animate={{ opacity: checked ? 1 : 0 }} transition={reduced ? fade : snappy} />
    <motion.span className="switch-knob" initial={false}
      animate={{ x: checked ? 20 : 0, scaleX: pressed && !reduced ? 1.18 : 1 }}
      transition={reduced ? { duration: 0 } : snappy} />
  </motion.button>
}

export function Action({ primary = false, ...props }: HTMLMotionProps<'button'> & { primary?: boolean }) {
  return <Press className={'action' + (primary ? ' action-primary' : '')} {...props} />
}

export function Sheet({ title, close, leading, trailing, children, className = '' }: {
  title: string, close: () => void, leading?: ReactNode, trailing?: ReactNode, children: ReactNode, className?: string
}) {
  const { reduced, modal } = useUI()
  const dialog = useRef<HTMLDialogElement>(null)
  const drag = useDragControls()
  const present = useIsPresent()
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    const focus = el.querySelector<HTMLElement>('[data-initial-focus]')
    if (focus) focus.focus({ preventScroll: true })
    return () => el.close()
  }, [])
  useEffect(() => {
    if (!present) return
    modal(true)
    return () => modal(false)
  }, [modal, present])
  const off = reduced ? { opacity: 0 } : { y: '108%' }
  return createPortal(<dialog ref={dialog} className="sheet-layer" aria-label={title}
    onCancel={e => { e.preventDefault(); if (present) close() }}>
    <motion.div className="sheet-scrim" initial={{opacity:0}} animate={{opacity:.5}} exit={{opacity:0}}
      transition={reduced ? fade : slide} onClick={close} />
    <motion.section className={'sheet ' + className}
      initial={off} animate={{opacity:1,y:0}} exit={off} transition={reduced ? fade : slide}
      drag={reduced ? false : 'y'} dragControls={drag} dragListener={false}
      dragConstraints={{top:0,bottom:0}} dragElastic={{top:.09,bottom:.85}}
      dragMomentum={false} dragTransition={{ bounceStiffness: 400, bounceDamping: 35 }}
      onDragStart={() => trace('Drag', Infinity)}
      onDragEnd={(_, info) => {
        trace('Drag', 500)
        if (info.offset.y > 125 || (info.offset.y > 10 && info.velocity.y > 550)) close()
      }}>
      <div className="sheet-head" onPointerDown={e => {
        if (!(e.target as Element).closest('button')) drag.start(e)
      }}>
        <div className="grab" />
        <div className="sheet-tools">
          <div>{leading}</div>
          <h2>{title}</h2>
          <div>{trailing ?? <Press onClick={close} className="text-button strong">Done</Press>}</div>
        </div>
      </div>
      <div className="sheet-body scroll">{children}</div>
    </motion.section>
  </dialog>, document.body)
}
