import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronRight } from 'lucide-react'
import { sounds, type Sound } from './model'
import { fade, Press, Sheet, snappy, useUI } from './ui'

export function SoundChoice({ value, change, label = 'Sound' }: { value: Sound, change: (v: Sound) => void, label?: string }) {
  const [open, set] = useState(false)
  const { reduced, preview } = useUI()
  return <>
    <Press className="sound-option option" onClick={() => set(true)} aria-haspopup="dialog">
      <span>{label}</span><span className="flex items-center gap-1 secondary">{value}<ChevronRight size={17} /></span>
    </Press>
    <AnimatePresence>
      {open && <Sheet title="Sound" close={() => { preview('Silent'); set(false) }}>
        <div className="grouped">{sounds.map(sound =>
          <Press key={sound} className="sound-option option" aria-pressed={value === sound} onClick={() => { change(sound); preview(sound) }}>
            {sound}
            {value === sound && <motion.span initial={{scale:reduced ? 1 : .7, opacity:0}} animate={{scale:1,opacity:1}} transition={reduced ? fade : snappy}>
              <Check size={20} />
            </motion.span>}
          </Press>)}</div>
      </Sheet>}
    </AnimatePresence>
  </>
}
