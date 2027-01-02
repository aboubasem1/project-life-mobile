import type { Subscription } from './chatgpt-client.js'
import { codeReady, gateAgents } from './jo-code.js'
import { PAID_MONTHLY_EUR, freeConfigured, paidConfigured, paidSpentEur } from './jo-models.js'

/** `unknown` is an honest answer: no provider tells how much of a plan is left, only when it is used up. */
export type JoLimit = { id: string; label: string; state: 'ok' | 'near' | 'out' | 'off' | 'unknown'; text: string; until: string | null }

const NAMES: Record<string, string> = { claude: 'Claude · Coding', codex: 'Codex · Coding' }

export async function readLimits(roomId: string, plan: Subscription, claude: { ready: boolean; on: boolean }, freeOnly: boolean): Promise<JoLimit[]> {
  const limits: JoLimit[] = []
  if (!plan.available) limits.push({ id: 'chatgpt', label: 'ChatGPT · Chat', state: 'unknown', text: 'Dienst antwortet nicht', until: null })
  else if (plan.needsLogin) limits.push({ id: 'chatgpt', label: 'ChatGPT · Chat', state: 'out', text: 'Abgemeldet', until: null })
  else if (!plan.connected) limits.push({ id: 'chatgpt', label: 'ChatGPT · Chat', state: 'off', text: 'Nicht verbunden', until: null })
  else limits.push({ id: 'chatgpt', label: 'ChatGPT · Chat', state: plan.limited ? 'out' : 'ok', text: plan.limited ? 'Limit erreicht, nächster Versuch' : 'Kein Limit bekannt', until: plan.retryAt ?? null })

  if (codeReady(roomId)) {
    const agents = await gateAgents()
    if (!agents) limits.push({ id: 'coding', label: 'Coding', state: 'unknown', text: 'Dienst antwortet nicht', until: null })
    for (const agent of agents ?? []) {
      if (!NAMES[agent.name]) continue
      const out = typeof agent.blockedUntil === 'number'
      limits.push({
        id: agent.name, label: NAMES[agent.name], until: out ? new Date(agent.blockedUntil! * 1000).toISOString() : null,
        state: !agent.installed ? 'off' : out ? 'out' : agent.near ? 'near' : agent.seenAt ? 'ok' : 'unknown',
        text: !agent.installed ? 'Nicht installiert' : out ? 'Limit erreicht, weiter' : agent.near ? 'Bald am Limit' : agent.seenAt ? 'Kein Limit bekannt' : 'Noch nicht benutzt',
      })
    }
  }

  if (paidConfigured() || claude.ready) {
    const spent = await paidSpentEur()
    const share = spent / PAID_MONTHLY_EUR
    limits.push({
      id: 'paid', label: claude.ready && claude.on ? 'Claude und bezahlte Modelle · Chat' : 'Bezahlte Modelle · Chat', until: null,
      state: freeOnly ? 'off' : share >= 0.95 ? 'out' : share >= 0.8 ? 'near' : 'ok',
      text: `${spent.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € von ${PAID_MONTHLY_EUR} € im Monat${freeOnly ? ', gesperrt durch „Kostenlos“' : ''}`,
    })
  }
  if (freeConfigured()) limits.push({ id: 'free', label: 'Gratis-Modelle · Chat', state: 'unknown', text: 'Ohne feste Zusage, oft überlastet', until: null })
  return limits
}
