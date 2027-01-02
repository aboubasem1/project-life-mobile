import { handleAvenkin } from './avenkin.js'
import { handleTag } from './tag-hook.js'
import { applyHealthIngest } from './health-ingest-core.js'
import { applyInboundHook, readHookMetrics, resolveInboundHookType, type InboundHook } from './hook-core.js'
import { buildHealthStatus } from './health-status.js'
import {
  createSyncRoom,
  joinSyncRoom,
  pullSyncSnapshot,
  pushSyncSnapshot,
  readSyncJson,
  refreshPairCode,
  syncError,
  syncJson,
} from './sync-core.js'
import { type SyncSnapshot, getRoom } from './sync-store.js'
import { applyInboundConnectorWebhook, dispatchOutboundWebhook } from './lifeos-webhook-core.js'
import { runDecisionRequest } from './decision-core.js'
import { runTranscriptionRequest } from './transcription-core.js'
import { handleStorageRequest } from './storage-api.js'
import { handleReelRequest } from './reel-api.js'
import { similarKnowledge } from './network-similarity.js'
import { searchRoomKnowledge } from './knowledge-index.js'
import { handleKnowledgeQuizRequest } from './knowledge-quiz.js'
import { authorizeDevice, handleJoChatRequest } from './jo-chat.js'
import { handleChatGptLogin, handleChatGptOwner } from './chatgpt-client.js'
import { handleAgentAccess } from './agent-access.js'
import { handleAgentOAuth, isAgentOAuthPath } from './agent-oauth.js'
import { handleMemoryMcp } from './memory-mcp.js'

function bearerToken(request: Request): string {
  const header = request.headers.get('authorization') ?? ''
  return header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
}

/** Unified router for Vite middleware + optional single-endpoint use. */
export async function handleSyncRequest(request: Request): Promise<Response> {
  try {
    if (request.method === 'OPTIONS') return syncJson({ ok: true })

    const url = new URL(request.url)
    const pathname = url.pathname.replace(/\/$/, '')

    if (pathname === '/api/mcp') return await handleMemoryMcp(request)
    if (isAgentOAuthPath(pathname)) return await handleAgentOAuth(request)
    if (pathname === '/api/agents' || pathname.startsWith('/api/agents/')) return await handleAgentAccess(request)

    if (pathname === '/api/integrations/avenkin/mcp') return await handleAvenkin(request)
    if (pathname.startsWith('/api/tags/')) return await handleTag(request, pathname.slice('/api/tags/'.length))

    if (pathname === '/api/jo' || pathname.startsWith('/api/jo/')) return await handleJoChatRequest(request)

    if (pathname.startsWith('/api/chatgpt/login/')) return await handleChatGptLogin(request)
    if (pathname === '/api/chatgpt' || pathname.startsWith('/api/chatgpt/')) {
      const room = await authorizeDevice(request)
      return await handleChatGptOwner(room.roomId, pathname, request.method, request) ?? syncJson({ error: 'Not found' }, 404)
    }

    if (pathname.endsWith('/api/health/live') && (request.method === 'GET' || request.method === 'HEAD')) {
      return syncJson({ service: 'life-os', status: 'ok', ok: true })
    }

    if (pathname.endsWith('/api/health/ingest') && request.method === 'POST') {
      const body = await readSyncJson<unknown>(request)
      const result = await applyHealthIngest(request, body)
      return syncJson({ ok: true, ...result })
    }

    if (pathname.endsWith('/api/health') && (request.method === 'GET' || request.method === 'HEAD')) {
      const health = await buildHealthStatus()
      return syncJson(health, health.ok ? 200 : 503)
    }

    if (pathname.includes('/api/storage/')) {
      return await handleStorageRequest(request)
    }

    if (pathname.includes('/api/reels')) {
      return await handleReelRequest(request)
    }
    if (pathname === '/api/knowledge/similar' && request.method === 'POST') {
      const room = await authorizeDevice(request)
      const input = await readSyncJson<{ id?: unknown; version?: unknown }>(request)
      if (typeof input?.id !== 'string' || !input.id || input.id.length > 256
        || typeof input.version !== 'string' || !input.version || input.version.length > 64) {
        return syncJson({ error: 'Eintrag und Version erforderlich.' }, 400)
      }
      return syncJson({ hits: await similarKnowledge(room, input.id, input.version) })
    }
    if (pathname.endsWith('/api/knowledge/search') && request.method === 'GET') {
      const roomId = request.headers.get('x-life-os-room')?.trim() ?? ''
      const token = bearerToken(request) || request.headers.get('x-life-os-token')?.trim() || ''
      if (!roomId || !token) return syncJson({ error: 'Raum und Token sind nötig.' }, 401)
      const room = await getRoom(roomId)
      if (!room) return syncJson({ error: 'Sync-Raum nicht gefunden.' }, 404)
      if (!room.deviceTokens.includes(token)) return syncJson({ error: 'Gerät nicht mit diesem Sync verbunden.' }, 403)
      return syncJson({ ok: true, ...(await searchRoomKnowledge(roomId, url.searchParams.get('q') ?? '')) })
    }

    if (
      (pathname.endsWith('/api/knowledge/quiz') || pathname.endsWith('/api/knowledge/quiz/grade'))
      && (request.method === 'POST' || request.method === 'OPTIONS')
    ) {
      return await handleKnowledgeQuizRequest(request)
    }

    const webhookMatch = pathname.match(/\/api\/integrations\/webhooks\/([^/]+)$/)
    if (webhookMatch && request.method === 'POST') {
      const body = await readSyncJson<unknown>(request)
      return syncJson(await applyInboundConnectorWebhook({
        connector: decodeURIComponent(webhookMatch[1] ?? ''),
        request,
        body,
      }))
    }

    if (pathname.endsWith('/api/integrations/outbound') && request.method === 'POST') {
      const body = await readSyncJson<{
        roomId?: unknown
        deviceToken?: unknown
        url?: unknown
        event?: unknown
        payload?: Record<string, string>
      }>(request)
      return syncJson(await dispatchOutboundWebhook({
        roomId: String(body.roomId ?? request.headers.get('x-life-os-room') ?? ''),
        deviceToken: bearerToken(request) || String(body.deviceToken ?? ''),
        url: String(body.url ?? ''),
        event: String(body.event ?? ''),
        payload: body.payload ?? {},
      }))
    }

    if (pathname.endsWith('/api/transcribe') && (request.method === 'POST' || request.method === 'OPTIONS')) {
      return await runTranscriptionRequest(request)
    }

    if (pathname.endsWith('/api/decision') && request.method === 'POST') {
      const body = await readSyncJson<{
        input?: unknown
        content?: unknown
        source?: unknown
        context?: Record<string, unknown>
        flags?: Record<string, unknown>
      }>(request)
      const batch = await runDecisionRequest({
        input: body.input,
        content: body.content,
        source: body.source,
        context: body.context,
        flags: body.flags,
      })
      return syncJson({ ok: true, batch })
    }

    if (pathname.endsWith('/api/hooks') && request.method === 'POST') {
      const input = await readSyncJson<Partial<InboundHook> | null>(request)
      const body: Partial<InboundHook> = input && typeof input === 'object' ? input : {}
      const { values, saved, rejected } = readHookMetrics(body as Record<string, unknown>)
      const unread = rejected.length ? `Nicht gelesen: ${rejected.join(', ')}.` : ''
      if (unread && !saved.length && !body.text && !body.title && !body.energy && !body.habit) {
        // Checked after access, so a wrong token is still reported as such.
        const room = await getRoom(String(body.roomId ?? ''))
        if (room?.deviceTokens.includes(bearerToken(request) || String(body.deviceToken ?? ''))) {
          return syncJson({ ok: false, error: `Kein Wert gespeichert. ${unread} Gibt es heute schon eine Messung, und ist im Kurzbefehl „Wert“ gewählt?` }, 400)
        }
      }
      const result = await applyInboundHook({
        roomId: String(body.roomId ?? ''),
        deviceToken: bearerToken(request) || String(body.deviceToken ?? ''),
        type: resolveInboundHookType(body),
        date: typeof body.date === 'string' ? body.date : undefined,
        text: typeof body.text === 'string' ? body.text : undefined,
        title: typeof body.title === 'string' ? body.title : undefined,
        ...values,
        energy: body.energy,
        habit: typeof body.habit === 'string' ? body.habit : undefined,
      })
      const message = [saved.length ? `Gespeichert: ${saved.join(', ')}.` : '', unread].filter(Boolean).join(' ')
      return syncJson({ ok: true, ...(message ? { message } : {}), ...result })
    }

    if (pathname.endsWith('/api/sync/create') && request.method === 'POST') {
      return syncJson(await createSyncRoom())
    }

    if (pathname.endsWith('/api/sync/join') && request.method === 'POST') {
      const body = await readSyncJson<{ pairCode?: unknown }>(request)
      return syncJson(await joinSyncRoom(String(body.pairCode ?? '')))
    }

    if (pathname.endsWith('/api/sync/push') && request.method === 'POST') {
      const body = await readSyncJson<{
        roomId?: unknown
        deviceToken?: unknown
        snapshot?: SyncSnapshot
      }>(request)
      return syncJson(await pushSyncSnapshot({
        roomId: String(body.roomId ?? ''),
        deviceToken: String(body.deviceToken ?? ''),
        snapshot: body.snapshot as SyncSnapshot,
      }))
    }

    if (pathname.endsWith('/api/sync/pull')) {
      if (request.method === 'GET') {
        const authorization = request.headers.get('authorization') ?? ''
        return syncJson(await pullSyncSnapshot(
          request.headers.get('x-life-os-room') ?? url.searchParams.get('roomId') ?? '',
          authorization.toLowerCase().startsWith('bearer ')
            ? authorization.slice(7).trim()
            : request.headers.get('x-life-os-token') ?? url.searchParams.get('deviceToken') ?? '',
        ))
      }
      if (request.method === 'POST') {
        const body = await readSyncJson<{ roomId?: unknown; deviceToken?: unknown; action?: unknown }>(request)
        if (String(body.action ?? '') === 'refresh-code') {
          return syncJson(await refreshPairCode(String(body.roomId ?? ''), String(body.deviceToken ?? '')))
        }
        return syncJson({ error: 'Unbekannte Aktion.' }, 400)
      }
    }

    return syncJson({ error: 'Not found' }, 404)
  } catch (error) {
    const pathname = (() => {
      try {
        return new URL(request.url).pathname
      } catch {
        return ''
      }
    })()
    const stage = pathname.includes('/api/storage/')
      ? 'storage'
      : pathname.includes('/api/reels')
        ? 'reels'
        : pathname.includes('/api/sync/')
          ? 'sync'
          : 'api'
    return syncError(error, stage)
  }
}
