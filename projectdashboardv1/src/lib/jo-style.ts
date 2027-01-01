/** Shared allowlist. Style is presentation only, never a routing or consent decision. */
export const JO_STYLES = [
  { id: 'precise', label: 'Präzise' },
  { id: 'eli5', label: 'ELI5' },
  { id: 'interactive', label: 'Interaktiv' },
  { id: 'deep', label: 'Deep Dive' },
] as const
export type JoStyle = typeof JO_STYLES[number]['id']
export const DEFAULT_JO_STYLE: JoStyle = 'precise'
export function isJoStyle(value: unknown): value is JoStyle {
  return JO_STYLES.some(style => style.id === value)
}

const INSTRUCTIONS: Record<JoStyle, string> = {
  precise: 'Beginne direkt mit der Antwort. Verwende so wenig Text wie nötig, klare kurze Sätze und bei Bedarf eine kurze Liste. Keine Floskeln. Wichtige Einschränkungen bleiben erhalten.',
  eli5: 'Erkläre in einfacher Alltagssprache, ohne Fachjargon oder mit kurzer Begriffserklärung. Nutze ein konkretes Beispiel oder eine Analogie, keine unnötigen Details.',
  interactive: 'Gib eine verständliche kurze Erklärung mit Quellenverweisen und genau eine passende Verständnisfrage mit 2 bis 4 unterschiedlichen Auswahlantworten. Antworte ausschließlich als JSON-Objekt mit kind="yo-learning-v1", answer (Erklärung als String), question (String), options (Array von Strings), correctIndex (nullbasierter Index der richtigen Antwort), explanation (kurzes Feedback als String). Wenn eine Lernfrage nicht sinnvoll ist, antworte normal als Text. Keine ausführbaren Inhalte.',
  deep: 'Erkläre strukturiert mit Hintergründen, Varianten, Abwägungen und konkreten nächsten Schritten. Bleibe sachlich und erfinde keine Details.',
}
export function joStyleInstruction(style: JoStyle): string {
  return INSTRUCTIONS[style]
}

export type JoLearning = {
  kind: 'yo-learning-v1'
  answer: string
  question: string
  options: string[]
  correctIndex: number
  explanation: string
}

const boundedText = (value: unknown, limit: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= limit

/** Model content is untrusted. Only bounded plain-text quiz data can render controls. */
export function parseJoLearning(raw: string): JoLearning | null {
  if (raw.length > 16_000) return null
  let value: unknown
  try { value = JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, '').replace(/\s*\x60\x60\x60$/, '')) }
  catch { return null }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const obj = value as Record<string, unknown>
  const options = obj.options
  if (obj.kind !== 'yo-learning-v1' || !boundedText(obj.answer, 7000) ||
      !boundedText(obj.question, 500) || !boundedText(obj.explanation, 1200) ||
      !Array.isArray(options) || options.length < 2 || options.length > 4 ||
      !options.every(option => boundedText(option, 240)) ||
      new Set(options.map(option => option.trim().toLowerCase())).size !== options.length ||
      typeof obj.correctIndex !== 'number' || !Number.isInteger(obj.correctIndex) ||
      obj.correctIndex < 0 || obj.correctIndex >= options.length) return null
  return { kind: 'yo-learning-v1', answer: obj.answer, question: obj.question,
    options, correctIndex: obj.correctIndex, explanation: obj.explanation }
}

export function joAnswerText(raw: string): string {
  const quiz = parseJoLearning(raw)
  if (!quiz) return raw
  return [quiz.answer, quiz.question, ...quiz.options.map((option, i) => `${i + 1}. ${option}`),
    `Lösung: ${quiz.options[quiz.correctIndex]}`, quiz.explanation].join('\n')
}

/** Only fixed prompts enter the composer. Never copy model output into a request. */
export function learningFollowUp(correct: boolean, confident: boolean): string {
  if (correct) return confident
    ? 'Gib mir zum letzten Thema eine schwierigere Praxisaufgabe. Verrate die Lösung erst im Feedback.'
    : 'Ich war unsicher. Übe denselben Gedanken mit mir an einem neuen, einfachen Beispiel.'
  return confident
    ? 'Ich lag trotz sicherer Antwort falsch. Zeige mir einen typischen Denkfehler zur letzten Frage mit einem Gegenbeispiel und prüfe ihn erneut.'
    : 'Erkläre mir die Grundlage der letzten Frage in einem einfachen Schritt und prüfe sie mit einer leichteren Aufgabe.'
}
