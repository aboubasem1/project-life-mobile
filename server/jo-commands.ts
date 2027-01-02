import { planAgentTask } from './avenkin-agent.js'

export const COMMAND_SOURCE = 'LifeOS-Befehle'
export const HELP = [
  '**YO · Befehle ohne Modell**',
  'Status quo · Projektfortschritt und Agenten\nNext Move · bis zu drei nächste Schritte\nWas fehlt · offene Planungslücken\nÜbergabe · Projektstand zum Kopieren',
  'Hänge einen Projektnamen an, etwa „Next Move LifeOS“. Ohne Namen gilt die Übersicht für alle Projekte.',
  'Agenten · Arbeitsprotokoll und YO-Kosten\nÜbernimm Code · Vorschau für öffentliches Frontend\nÜbernimm Wissen · Vorschau für nicht sensible Inhalte',
  'Die Vorschau startet keinen Auftrag. Für die Ausführung den genauen Auftrag im verbundenen Assistenten prüfen und bestätigen.',
].join('\n\n')

export function localCommand(input: string) {
  const clean = input.trim().replace(/^(?:hey\s+)?yo[,! ]+\s*/i, '').replace(/[.!?]+$/, '').trim()
  if (/^(befehle|command library|kurzbefehle)$/iu.test(clean)) return { kind: 'help' } as const
  if (/^(agenten|agentenstatus|agenten status)$/iu.test(clean)) return { kind: 'agents' } as const
  const preview = /^(übernimm|delegiere)(?:[\s,:]+([\s\S]*))?$/iu.exec(clean)
  if (preview) return { kind: 'preview', category: preview[2]?.toLowerCase() } as const
  const match = /^(next move|was fehlt|übergabe)(?:[\s,:]+(?:für\s+)?(.{1,60}))?$/iu.exec(clean)
  if (!match) return null
  const label = match[1].toLowerCase()
  const name = match[2]?.trim() ?? ''
  if (label === 'was fehlt' && /^(mir|dir|uns|noch|bei|in|an|hier|dem|der|diesem|jetzt)\b/iu.test(name)) return null
  return {
    kind: label === 'next move' ? 'next' : label === 'was fehlt' ? 'gaps' : 'handoff',
    name: /^(alle|portfolio|alles)$/iu.test(name) ? '' : name,
  } as const
}

/** Only an exact category is routed. Never pass a brief or project data to an agent. */
export function previewAnswer(roomId: string, category?: string) {
  const route = category === 'code' ? { kind: 'small_code', visibility: 'public' }
    : category === 'wissen' ? { kind: 'knowledge', visibility: 'non_sensitive' } : null
  const hint = 'Kein Auftrag gestartet. Private Inhalte bleiben in LifeOS.'
  if (!route) return hint + ' Wähle „Übernimm Code“ für öffentliche Änderungen oder „Übernimm Wissen“ für nicht sensible Notizen.'
  const plan = planAgentTask(roomId, route)
  if ('error' in plan) return hint + ' ' + plan.error
  return [hint, plan.can_submit ? (category === 'code' ? 'OpenCode · Auftrag und Ergebnis öffentlich auf GitHub' : 'Hermes · nur nicht sensible Inhalte') : '',
    plan.reason, plan.can_submit ? 'Prüfe und bestätige den genauen Auftrag im verbundenen Assistenten.' : ''].filter(Boolean).join('\n\n')
}
