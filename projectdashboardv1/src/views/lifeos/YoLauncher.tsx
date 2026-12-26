import { Sparkles } from 'lucide-react'

/** One entrance to the existing YO capture/chat flow. */
export function YoLauncher({ onOpen, expanded }: { onOpen: () => void; expanded: boolean }) {
  return (
    <button type="button" className="icon-button yo-launcher" aria-label="YO öffnen"
      aria-haspopup="dialog" aria-expanded={expanded} title="YO öffnen" onClick={onOpen}>
      <Sparkles size={21} strokeWidth={1.8} aria-hidden="true" />
    </button>
  )
}
