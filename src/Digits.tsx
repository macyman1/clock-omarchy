import { memo } from 'react'
import { AnimatePresence, motion } from 'motion/react'

const Digit = memo(function Digit({ value, reduced }: { value: string, reduced: boolean }) {
  return <span className="digit">
    <AnimatePresence initial={false}>
      <motion.span key={value}
        initial={reduced ? { opacity: 0 } : { y: '100%' }}
        animate={{ opacity: 1, y: '0%' }}
        exit={reduced ? { opacity: 0 } : { y: '-100%' }}
        transition={reduced ? {duration: .15} : {type:'spring', duration: .4, bounce: 0}}
      >{value}</motion.span>
    </AnimatePresence>
  </span>
})

export function Digits({ text, reduced = false }: { text: string, reduced?: boolean }) {
  return <span className="digits" aria-label={text} role="timer">
    <span aria-hidden="true">{Array.from(text, (v, i) =>
      v === ':' ? <span className="colon" key={i}>:</span> : <Digit value={v} key={i} reduced={reduced} />
    )}</span>
  </span>
}
