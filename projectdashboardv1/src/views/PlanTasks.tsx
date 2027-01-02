import { useState } from 'react'
import { Check, Circle, MoreHorizontal } from 'lucide-react'
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu'
import { SwipeableRow } from '../components/SwipeableRow'

/** The day's tasks: tick or swipe to finish, everything else behind one menu. */
export function PlanTasks({ tasks, onToggle, onMove, onFocus, onCalendar, onEdit, onDelete }: {
  tasks: ReadonlyArray<{ title: string; done: boolean; minutes: number }>
  onToggle: (index: number) => void
  onMove: (index: number, direction: -1 | 1) => void
  onFocus: (index: number) => void
  onCalendar: (index: number) => void
  onEdit: (index: number) => void
  onDelete: (index: number) => void
}) {
  const [menu, setMenu] = useState<{ x: number; y: number; index: number } | null>(null)
  const chosen = menu && tasks[menu.index]
  const items: ContextMenuItem[] = menu && chosen ? [
    { id: 'focus', label: 'Fokus starten' },
    { id: 'edit', label: 'Bearbeiten' },
    ...(menu.index > 0 ? [{ id: 'up', label: 'Nach oben' }] : []),
    ...(menu.index < tasks.length - 1 ? [{ id: 'down', label: 'Nach unten' }] : []),
    ...(chosen.done ? [] : [{ id: 'calendar', label: 'In Kalender' }]),
    { id: 'delete', label: 'Löschen', danger: true },
  ] : []

  return (
    <>
      <ul className="plan-tasks">
        {tasks.map((task, index) => (
          <li key={`${task.title}-${index}`}>
            <SwipeableRow
              leftLabel={task.done ? 'Offen' : 'Erledigt'}
              rightLabel="Nach unten"
              onSwipeLeft={() => onToggle(index)}
              onSwipeRight={index < tasks.length - 1 ? () => onMove(index, 1) : undefined}
              onLongPress={point => setMenu({ ...point, index })}
            >
              <div className={task.done ? 'plan-task is-done' : 'plan-task'}>
                <button type="button" className="task-check" aria-pressed={task.done} onClick={() => onToggle(index)}
                  aria-label={task.done ? `${task.title} als offen markieren` : `${task.title} erledigen`}>
                  {task.done ? <Check size={18} /> : <Circle size={18} />}
                </button>
                <div><strong>{task.title}</strong><span>{task.minutes} Min.</span></div>
                <button type="button" className="plan-task__more" aria-haspopup="menu" aria-label={`Aktionen für ${task.title}`}
                  onClick={event => {
                    const box = event.currentTarget.getBoundingClientRect()
                    setMenu({ x: box.right - 190, y: box.bottom, index })
                  }}>
                  <MoreHorizontal size={20} />
                </button>
              </div>
            </SwipeableRow>
          </li>
        ))}
      </ul>
      {menu && chosen && (
        <ContextMenu x={menu.x} y={menu.y} title={chosen.title} items={items} onClose={() => setMenu(null)} onSelect={id => {
          if (id === 'focus') onFocus(menu.index)
          if (id === 'edit') onEdit(menu.index)
          if (id === 'up') onMove(menu.index, -1)
          if (id === 'down') onMove(menu.index, 1)
          if (id === 'calendar') onCalendar(menu.index)
          if (id === 'delete') onDelete(menu.index)
        }} />
      )}
    </>
  )
}
