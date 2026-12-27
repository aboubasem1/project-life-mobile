// Adapted from Magic UI Number Ticker (MIT).
// https://github.com/magicuidesign/magicui/blob/e1d111a58d13ec15f094c734f0d8367e8e7ff9d3/apps/www/registry/magicui/number-ticker.tsx
// The parent supplies the actual value to assistive technology independently.
import { useEffect, useRef } from 'react'
import { useMotionValue, useReducedMotion, useSpring } from 'motion/react'

export function NumberTicker({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const initialValue = useRef(value)
  const motionValue = useMotionValue(value)
  const springValue = useSpring(motionValue, { damping: 36, stiffness: 330, mass: .55 })
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    return springValue.on('change', latest => {
      if (ref.current) ref.current.textContent = String(Math.max(0, Math.round(latest)))
    })
  }, [springValue])

  useEffect(() => {
    if (reduceMotion) {
      motionValue.jump(value)
      springValue.jump(value)
      if (ref.current) ref.current.textContent = String(value)
    } else {
      motionValue.set(value)
    }
  }, [value, motionValue, springValue, reduceMotion])

  return <span ref={ref} aria-hidden="true">{initialValue.current}</span>
}
