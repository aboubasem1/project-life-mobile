/** Links for NFC tags and iPhone automations. Shared by the app and the server. */

export const TAG_ACTIONS = [
  { id: 'focus', label: 'Fokus starten und beenden', hint: 'Erster Scan startet, der nächste beendet und zählt die Zeit.' },
  { id: 'water-250', label: 'Wasser +250 ml', hint: 'Jeder Scan zählt ein Glas dazu.' },
  { id: 'water-500', label: 'Wasser +500 ml', hint: 'Jeder Scan zählt eine Flasche dazu.' },
  { id: 'proteinShake', label: 'Protein Shake', hint: 'Hakt die Routine für heute ab.' },
  { id: 'coldShower', label: 'Cold Shower', hint: 'Hakt die Routine für heute ab.' },
  { id: 'breathingDone', label: '11 Min. Atmung', hint: 'Hakt die Routine für heute ab.' },
  { id: 'pushupsDone', label: '50 Pushups', hint: 'Hakt die Routine für heute ab.' },
  { id: 'squatsDone', label: '50 Squats', hint: 'Hakt die Routine für heute ab.' },
  { id: 'wallsitDone', label: '50s Wallsit', hint: 'Hakt die Routine für heute ab.' },
  { id: 'plankDone', label: '50s Plank', hint: 'Hakt die Routine für heute ab.' },
  { id: 'familyTimeDone', label: 'Familienzeit', hint: 'Hakt die Routine für heute ab.' },
] as const

export type TagActionId = typeof TAG_ACTIONS[number]['id']

export function tagAction(id: string) {
  return TAG_ACTIONS.find(item => item.id === id)
}

/**
 * Signed on the device. The link can run exactly one action and read nothing,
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
