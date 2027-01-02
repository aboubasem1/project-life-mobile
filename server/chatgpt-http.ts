import { createServer } from 'node:http'
import { createChatGptService, ServiceError } from './chatgpt-service.js'

/** Entry of the `chatgpt` container. Only the LifeOS API shares its network; it has no public port. */
const service = createChatGptService({
  dir: process.env.CHATGPT_DATA_DIR?.trim() || '/data/chatgpt', model: process.env.CHATGPT_MODEL?.trim() || undefined,
})
const routes: Record<string, (body: Record<string, unknown>) => Promise<unknown>> = {
  '/health': async () => ({ ok: true }),
  '/status': body => service.status(String(body.room)),
  '/begin': body => service.begin(String(body.room)),
  '/params': body => service.params(String(body.code)),
  '/finish': body => service.finish(String(body.code), body.sealed),
  '/ask': body => service.ask(String(body.room), String(body.instructions), body.input,
    body.effort === 'low' || body.effort === 'medium' || body.effort === 'high' ? body.effort : undefined),
  '/disconnect': body => service.disconnect(String(body.room)),
}

const server = createServer((request, response) => {
  void (async () => {
    const route = Object.hasOwn(routes, request.url ?? '') ? routes[request.url!] : undefined
    if (!route || request.method !== 'POST') throw new ServiceError(404, 'Not found')
    let raw = ''
    request.setEncoding('utf8')
    for await (const chunk of request) {
      raw += chunk
      if (raw.length > 1_000_000) throw new ServiceError(413, 'Anfrage ist zu groß.')
    }
    return await route(JSON.parse(raw || '{}') as Record<string, unknown>)
  })().then(
    result => ({ status: 200, body: result }),
    (error: unknown) => {
      if (error instanceof ServiceError) return { status: error.status, body: { error: error.message } }
      // Never the message: it could quote stored data.
      console.error('[chatgpt] failed:', error instanceof Error ? error.name : 'unknown', (error as NodeJS.ErrnoException)?.code ?? '')
      return { status: 500, body: { error: 'Der ChatGPT-Dienst hat einen Fehler.' } }
    },
  ).then(({ status, body }) => {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    response.end(JSON.stringify(body))
  })
})

const renew = () => void service.renew().catch(() => console.warn('[chatgpt] renewal postponed'))
setInterval(renew, 86_400_000).unref()
server.listen(Number(process.env.PORT) || 3200, '0.0.0.0', () => { console.info('ChatGPT service ready'); renew() })
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => { server.close(); process.exit(0) })
