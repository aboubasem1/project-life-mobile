// One year. The owner can end all issued tokens at any time in the integrations view.
export const accessLifetime = 365 * 86400_000

// Sign locally. The MCP client receives only this short-lived capability.
export async function makeAvenkinToken(roomId: string, deviceToken: string, read: boolean, until = Date.now() + accessLifetime, agent = false, gates = false) {
  const payload = ['av1', roomId, (gates ? 'gates-' : '') + (agent ? (read ? 'agent-agenda' : 'agent') : (read ? 'agenda' : 'capture')), until].join('.')
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(deviceToken),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload))
  return payload + '.' + Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('')
}
