export const criteria = [
  ['problem', 'Dringlichkeit des Kundenproblems', 25],
  ['access', 'Zugang zu Kunden', 20],
  ['expertise', 'Wissensvorsprung', 15],
  ['revenue', 'Monetarisierung', 15],
  ['scale', 'Skalierbarkeit', 10],
  ['ai', 'Nutzen durch bessere KI', 10],
  ['speed', 'Tempo bis zum Prototyp', 5],
] as const

export type IdeaReview = Partial<Record<typeof criteria[number][0], number>> & {
  future?: 'yes' | 'no'
  learning?: string
  feedback?: 'yes' | 'no'
}

export function reviewIdea(review: IdeaReview = {}) {
  let total = 0
  let rated = 0
  for (const [key, , weight] of criteria) {
    const value = review[key]
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 5) continue
    total += value * weight
    rated++
  }
  const score = rated === criteria.length ? total / 5 : null
  const checks = [review.future, review.feedback].filter(v => v === 'yes' || v === 'no').length
    + Number(typeof review.learning === 'string' && !!review.learning.trim())
  const priority = score === null || checks !== 3 ? null
    : score < 60 ? 'P3' : score >= 80 && review.future === 'yes' && review.feedback === 'yes' ? 'P1' : 'P2'
  return { score, rated, checks, priority }
}
