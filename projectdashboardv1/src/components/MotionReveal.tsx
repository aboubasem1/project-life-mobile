import { LazyMotion, domAnimation, m, useReducedMotion } from 'motion/react'
import type { ReactNode } from 'react'
import './motionReveal.css'

/** Short, interruptible entrance for newly opened content. No scroll hijacking. */
export function MotionReveal({ children, className }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotion()
  return (
    <LazyMotion features={domAnimation} strict>
      <m.div
        className={className}
        initial={reduced ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduced ? { duration: 0 } : { duration: 0.18, ease: [0.2, 0.75, 0.25, 1] }}
      >
        {children}
      </m.div>
    </LazyMotion>
  )
}
