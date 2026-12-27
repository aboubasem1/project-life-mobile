import { BookOpen, Compass, FolderOpen, Home, LayoutGrid, Rows3, Settings } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { AppAction, AppView } from '../lib/routing'
import type { DeviceSurface } from '../lib/deviceRole'

export type View = AppView

export type ToastState = {
  isXP?: boolean
  message: string
  actionLabel?: string
  onAction?: () => void
} | null

/** Stores the date of the last splash so the intro animation only plays on the first open of a day. */
export const SPLASH_KEY = 'life-os-splash-day'

export const QUICK_NOTE_KEY = 'life-os-quick-note'

export function shouldBypassMorningGate(action: AppAction | null): boolean {
  return action?.kind === 'note'
    || action?.kind === 'log'
    || action?.kind === 'add-task'
    || action?.kind === 'focus'
    || action?.kind === 'capture'
    || action?.kind === 'yo'
}

export const SURFACE_ICONS: Record<DeviceSurface, LucideIcon> = {
  tracking: Home,
  overview: LayoutGrid,
  knowledge: BookOpen,
  arrangement: Rows3,
  files: FolderOpen,
  settings: Settings,
  run: Compass,
}

export function storageStatusLabel(syncStatus: string, isOnline: boolean, deviceSync = false): string {
  if (syncStatus === 'error') return deviceSync ? 'Sync fehlgeschlagen' : 'Speichern fehlgeschlagen'
  if (!isOnline || syncStatus === 'offline') return 'Offline · lokal'
  if (syncStatus === 'syncing') return deviceSync ? 'Synchronisiert …' : 'Speichert lokal …'
  if (syncStatus === 'synced') return deviceSync ? 'Geräte synchron' : 'Lokal gespeichert'
  return deviceSync ? 'Geräte-Sync an' : 'Lokal gespeichert'
}

export type QuickNoteState = { text: string; updatedAt: string | null }

export function loadQuickNote(): QuickNoteState {
  try {
    const stored = JSON.parse(localStorage.getItem(QUICK_NOTE_KEY) ?? 'null') as Partial<QuickNoteState> | null
    if (!stored || typeof stored.text !== 'string') return { text: '', updatedAt: null }
    return {
      text: stored.text.slice(0, 600),
      updatedAt: typeof stored.updatedAt === 'string' ? stored.updatedAt : null,
    }
  } catch {
    return { text: '', updatedAt: null }
  }
}

export function safeLocalStorageSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}
