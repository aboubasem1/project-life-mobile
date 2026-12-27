import { Sparkles } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import type { PointerEvent } from 'react'

type YoLauncherProps = { onOpen: () => void; expanded: boolean; variant?: 'icon' | 'hero' }

// React Bits SpotlightCard, adapted directly into the LifeOS action instead of
// redistributing a component library. Source: 4731fcb3ae0d5bf760ff989c5dd12b7fc4520241.
// See the React Bits license in design-licenses.
function moveSpotlight(event: PointerEvent<HTMLButtonElement>) {
  if (event.pointerType === 'touch') return
  const button = event.currentTarget
  const rect = button.getBoundingClientRect()
  button.style.setProperty('--mouse-x', `${event.clientX - rect.left}px`)
  button.style.setProperty('--mouse-y', `${event.clientY - rect.top}px`)
}

/** One entrance to the existing YO capture/chat flow. */
export function YoLauncher({ onOpen, expanded, variant = 'icon' }: YoLauncherProps) {
  const reduceMotion = useReducedMotion()
  if (variant !== 'hero') return (
    <button type="button" className="icon-button yo-launcher" aria-label="YO öffnen"
      aria-haspopup="dialog" aria-expanded={expanded} title="YO öffnen" onClick={onOpen}>
      <Sparkles size={21} strokeWidth={1.8} aria-hidden="true" />
    </button>
  )
  return (
    <motion.button type="button" className="icon-button yo-launcher yo-launcher--hero" aria-label="YO öffnen"
      aria-haspopup="dialog" aria-expanded={expanded} title="YO öffnen" onClick={onOpen}
      onPointerMove={reduceMotion ? undefined : moveSpotlight}
      whileHover={reduceMotion ? undefined : { scale: 1.035 }}
      whileTap={reduceMotion ? undefined : { scale: .96 }}
      transition={{ duration: .16, ease: [.23, 1, .32, 1] }}>
      <span className="yo-launcher__mark" aria-hidden="true">yo.</span>
    </motion.button>
  )
}
