import { useEffect, useRef } from 'react'
import { Moon, Sun, X } from 'lucide-react'

export function RoutineModeSelector({
  onClose,
  onSelectMorning,
  onSelectEvening,
}: {
  onClose: () => void
  onSelectMorning: () => void
  onSelectEvening: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = dialogRef.current
    dialog?.querySelector<HTMLButtonElement>('.routine-selector__mode')?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeRef.current()
      } else if (event.key === 'Tab' && dialog) {
        const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
        const first = buttons[0]
        const last = buttons[buttons.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first?.focus()
        }
      }
    }
    dialog?.addEventListener('keydown', onKey)
    return () => {
      dialog?.removeEventListener('keydown', onKey)
      requestAnimationFrame(() => {
        if (trigger?.isConnected && !trigger.closest('[inert]') && !document.querySelector('[aria-modal="true"]')) trigger.focus()
      })
    }
  }, [])

  return (
    <div
      className="modal-backdrop routine-selector-backdrop"
      role="presentation"
      onMouseDown={event => event.target === event.currentTarget && onClose()}
    >
      <div ref={dialogRef} className="routine-selector" role="dialog" aria-modal="true" aria-labelledby="routine-selector-title">
        <header className="routine-selector__top">
          <span className="eyebrow">Routine</span>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Schließen">
            <X size={18} />
          </button>
        </header>
        <h2 id="routine-selector-title">Welcher Modus?</h2>
        <div className="routine-selector__modes">
          <button type="button" className="routine-selector__mode" onClick={onSelectMorning}>
            <span className="routine-selector__icon" aria-hidden="true"><Sun size={28} /></span>
            <strong>Morning</strong>
            <span>Tag beginnen</span>
          </button>
          <button type="button" className="routine-selector__mode is-night" onClick={onSelectEvening}>
            <span className="routine-selector__icon" aria-hidden="true"><Moon size={28} /></span>
            <strong>Evening</strong>
            <span>Tag schließen</span>
          </button>
        </div>
      </div>
    </div>
  )
}
