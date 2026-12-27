

type QuickAddResult =
  | { kind: 'weight'; value: number }
  | { kind: 'calories'; value: number }
  | { kind: 'protein'; value: number }
  | { kind: 'fat'; value: number }
  | { kind: 'carbs'; value: number }
  | { kind: 'fiber'; value: number }
  | { kind: 'water'; value: number }
  | { kind: 'steps'; value: number }
  | { kind: 'task'; title: string }

/** Deliberately simple pattern matching, no NLP/AI — a handful of unit
 * suffixes route straight into the matching daily metric, everything else
 * becomes a new task. */
export function parseQuickAdd(raw: string): QuickAddResult {
  const text = raw.trim()
  const toNumber = (match: string) => Number(match.replace(',', '.'))

  const weight = text.match(/(\d+(?:[.,]\d+)?)\s*kg\b/i)
  if (weight) return { kind: 'weight', value: toNumber(weight[1]) }

  const calories = text.match(/(\d+(?:[.,]\d+)?)\s*kcal\b/i)
  if (calories) return { kind: 'calories', value: toNumber(calories[1]) }

  const protein = text.match(/(\d+(?:[.,]\d+)?)\s*(?:g\s*)?(?:protein|eiwei[sß])\b/i)
    ?? text.match(/(\d+(?:[.,]\d+)?)\s*g\s*p\b/i)
  if (protein) return { kind: 'protein', value: toNumber(protein[1]) }

  const fat = text.match(/(\d+(?:[.,]\d+)?)\s*(?:g\s*)?(?:fett|fat)\b/i)
  if (fat) return { kind: 'fat', value: toNumber(fat[1]) }

  const carbs = text.match(/(\d+(?:[.,]\d+)?)\s*(?:g\s*)?(?:kh|kohlenhydrate|carbs?)\b/i)
  if (carbs) return { kind: 'carbs', value: toNumber(carbs[1]) }

  const fiber = text.match(/(\d+(?:[.,]\d+)?)\s*(?:g\s*)?(?:ballaststoffe?|fiber)\b/i)
  if (fiber) return { kind: 'fiber', value: toNumber(fiber[1]) }

  const water = text.match(/(\d+(?:[.,]\d+)?)\s*(?:l|liter)\b/i)
  if (water) return { kind: 'water', value: toNumber(water[1]) }

  const steps = text.match(/(\d+(?:[.,]\d+)?)\s*(?:schritte|steps)\b/i)
  if (steps) return { kind: 'steps', value: Math.round(toNumber(steps[1])) }

  return { kind: 'task', title: text }
}

export function describeQuickAdd(parsed: QuickAddResult): string {
  switch (parsed.kind) {
    case 'weight':
      return `→ Gewicht: ${parsed.value} kg`
    case 'calories':
      return `→ Kalorien: ${parsed.value} kcal`
    case 'protein':
      return `→ Protein: ${parsed.value} g`
    case 'fat':
      return `→ Fett: ${parsed.value} g`
    case 'carbs':
      return `→ Kohlenhydrate: ${parsed.value} g`
    case 'fiber':
      return `→ Ballaststoffe: ${parsed.value} g`
    case 'water':
      return `→ Wasser: ${parsed.value} L`
    case 'steps':
      return `→ Schritte: ${parsed.value}`
    case 'task':
      return `→ Neue Aufgabe: „${parsed.title}“`
    default: {
      const _exhaustive: never = parsed
      return _exhaustive
    }
  }
}
