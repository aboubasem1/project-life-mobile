/** OpenAI shuts the old chat models down on 2027-01-14 and the old speech models on 2027-02-26. */
const RETIRED: Record<string, string> = {
  'gpt-4o-mini': 'gpt-6-luna',
  'gpt-4.1-mini': 'gpt-6-luna',
  'gpt-4o-mini-transcribe': 'gpt-transcribe',
}

/** First configured name. A retired name left in a server setting is replaced, so it cannot cause an outage. */
export function openAiModel(fallback: string, ...configured: Array<string | undefined>): string {
  const name = configured.find(Boolean) || fallback
  return RETIRED[name] ?? name
}

/** Newer OpenAI models reject `max_tokens` and `temperature`. Other models and providers keep the old fields. */
export function chatParameters(model: string, options: { temperature: number; maxTokens?: number }): Record<string, unknown> {
  if (/^gpt-[5-9]/.test(model)) {
    return {
      model,
      reasoning_effort: 'none',
      ...(options.maxTokens ? { max_completion_tokens: options.maxTokens } : {}),
    }
  }
  return { model, temperature: options.temperature, ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}) }
}
