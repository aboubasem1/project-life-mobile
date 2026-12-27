import { Sparkles } from 'lucide-react'

/** One entrance to the existing YO capture/chat flow. */
export function YoLauncher({ onOpen, expanded, variant = 'icon' }: { onOpen: () => void; expanded: boolean; variant?: 'icon' | 'hero' }) {
  return (
    <button type="button" className={`icon-button yo-launcher${variant === 'hero' ? ' yo-launcher--hero' : ''}`} aria-label="YO öffnen"
      aria-haspopup="dialog" aria-expanded={expanded} title="YO öffnen" onClick={onOpen}>
      {variant === 'hero' ? <span className="yo-launcher__mark" aria-hidden="true">yo.</span> : <Sparkles size={21} strokeWidth={1.8} aria-hidden="true" />}
    </button>
  )
}
