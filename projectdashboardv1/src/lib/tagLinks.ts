/** Links for NFC tags and iPhone automations. Shared by the app and the server. */

export const TAG_ACTIONS = [
  { id: 'inbox', label: 'Diktat in den Eingang', hint: 'Scannen, sprechen, fertig. Geht auch über die Aktionstaste.' },
  { id: 'share', label: 'Teilen in den Eingang', hint: 'Links, Texte und Fotos über das Teilen-Menü schicken, auch Fotos der Brille.' },
  { id: 'focus', label: 'Fokus starten und beenden', hint: 'Erster Scan startet, der nächste beendet und zählt die Zeit.' },
  { id: 'water-250', label: 'Wasser +250 ml', hint: 'Jeder Scan zählt ein Glas dazu.' },
  { id: 'water-500', label: 'Wasser +500 ml', hint: 'Jeder Scan zählt eine Flasche dazu.' },
  { id: 'shake', label: 'Shake mit Nährwerten', hint: 'Jeder Scan zählt Protein und Kalorien dazu.' },
  { id: 'workout', label: 'Workout komplett', hint: 'Hakt Pushups, Squats, Wallsit und Plank auf einmal ab.' },
  { id: 'proteinShake', label: 'Protein Shake', hint: 'Hakt nur die Routine ab. Nährwerte zählt „Shake mit Nährwerten“.' },
  { id: 'coldShower', label: 'Cold Shower', hint: 'Hakt die Routine für heute ab.' },
  { id: 'breathingDone', label: '11 Min. Atmung', hint: 'Hakt die Routine für heute ab.' },
  { id: 'pushupsDone', label: '50 Pushups', hint: 'Hakt die Routine für heute ab.' },
  { id: 'squatsDone', label: '50 Squats', hint: 'Hakt die Routine für heute ab.' },
  { id: 'wallsitDone', label: '50s Wallsit', hint: 'Hakt die Routine für heute ab.' },
  { id: 'plankDone', label: '50s Plank', hint: 'Hakt die Routine für heute ab.' },
  { id: 'familyTimeDone', label: 'Familienzeit', hint: 'Hakt die Routine für heute ab.' },
] as const

/** Routines that one scan of the workout tag checks together. */
export const WORKOUT_HABITS = ['pushupsDone', 'squatsDone', 'wallsitDone', 'plankDone']

export type TagChoice = typeof TAG_ACTIONS[number]['id']
/** A signed shake always names its values, so a link cannot be changed later. */
export type TagActionId = Exclude<TagChoice, 'shake'> | `shake-${number}-${number}`

export function shakeAction(protein: number, calories: number): TagActionId | null {
  const valid = Number.isInteger(protein) && Number.isInteger(calories)
    && protein >= 0 && calories >= 0 && protein <= 300 && calories <= 5000 && protein + calories > 0
  return valid ? `shake-${protein}-${calories}` : null
}

export function parseShake(id: string): { protein: number; calories: number } | null {
  const match = /^shake-(\d+)-(\d+)$/.exec(id)
  if (!match) return null
  const [protein, calories] = [Number(match[1]), Number(match[2])]
  return shakeAction(protein, calories) === id ? { protein, calories } : null
}

export function tagAction(id: string): { id: TagActionId; label: string } | undefined {
  if (parseShake(id)) return { id: id as TagActionId, label: 'Shake' }
  const item = TAG_ACTIONS.find(action => action.id === id)
  return item && item.id !== 'shake' ? { id: item.id, label: item.label } : undefined
}

/**
 * Signed on the device. The link can run exactly one action. Water and shakes answer with the total of the day,
 * so the device token never has to leave the app.
 */
export async function makeTagToken(roomId: string, deviceToken: string, action: TagActionId): Promise<string> {
  const payload = ['tag1', roomId, action].join('.')
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(deviceToken),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload))
  return payload + '.' + Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('')
}
