import { pathToFileURL } from 'node:url'

export function problems(data, now = Date.now()) {
  const issues = []
  if (data?.service !== 'life-os' || data?.ok !== true || data?.status !== 'ok') issues.push('api')
  const timestamp = Date.parse(data?.time)
  if (!Number.isFinite(timestamp) || Math.abs(now - timestamp) > 180000) issues.push('clock-or-cache')
  if (data?.database?.status !== 'ok') issues.push('postgres')
  if (data?.objectStorage?.status !== 'ok') issues.push('storage')
  if (data?.reelProcessing?.worker !== 'ok') issues.push('worker')
  for (const key of ['transcription', 'analysis']) {
    if (data?.reelProcessing?.[key] !== 'configured') issues.push(key)
  }
  return issues
}

const options = () => ({ signal: AbortSignal.timeout(12000), redirect: 'error', cache: 'no-store' })

async function checkAsset(origin, path, mime, request) {
  if (!path) return false
  try {
    const response = await request(new URL(path, origin), {
      ...options(), headers: { Range: 'bytes=0-127' },
    })
    const reader = response.body?.getReader()
    try {
      if (![200, 206].includes(response.status) || !mime.test(response.headers.get('content-type') || '')) return false
      const first = await reader?.read()
      if (!first?.value?.length) return false
      const prefix = new TextDecoder().decode(first.value.subarray(0, 128)).trimStart()
      return prefix.length > 0 && !prefix.startsWith('<')
    } finally {
      // A server can ignore Range. Do not fetch the rest of the bundle.
      await reader?.cancel()
    }
  } catch { return false }
}

async function frontend(origin, request) {
  try {
    const page = await request(new URL('/', origin), options())
    if (page.status !== 200 || !/^text\/html\b/i.test(page.headers.get('content-type') || '')) {
      await page.body?.cancel()
      return ['frontend-html']
    }
    const html = await page.text()
    if (!/<div\b[^>]*\bid=["']root["']/i.test(html)) return ['frontend-html']
    // Only the two Vite entry points on our own origin, never arbitrary links.
    const js = html.match(/<script\b[^>]*\ssrc=["'](\/assets\/index-[\w-]+\.js)["']/i)?.[1]
    const css = html.match(/<link\b[^>]*\shref=["'](\/assets\/index-[\w-]+\.css)["']/i)?.[1]
    const [script, style] = await Promise.all([
      checkAsset(origin, js, /^(text|application)\/javascript\b/i, request),
      checkAsset(origin, css, /^text\/css\b/i, request),
    ])
    return [...(script ? [] : ['frontend-js']), ...(style ? [] : ['frontend-css'])]
  } catch { return ['frontend-html'] }
}

export async function monitor(env, request = fetch) {
  let issues
  try {
    const target = new URL('/api/health', env.LIFEOS_ORIGIN || 'https://vps-01d88277.vps.ovh.net')
    if (target.protocol !== 'https:') throw Error()
    const [api, web] = await Promise.all([
      (async () => {
        try {
          const result = await request(target, options())
          const errors = problems(await result.json())
          if (!result.ok) errors.push('http-' + result.status)
          return errors
        } catch { return ['unreachable-or-invalid'] }
      })(),
      frontend(target.origin, request),
    ])
    issues = [...api, ...web]
  } catch {
    issues = ['unreachable-or-invalid']
  }
  if (env.KUMA_PUSH_URL) {
    try {
      const push = new URL(env.KUMA_PUSH_URL)
      if (push.protocol !== 'https:' || !push.pathname.includes('/api/push/')) throw Error()
      push.searchParams.set('status', issues.length ? 'down' : 'up')
      push.searchParams.set('msg', issues.join(',') || 'OK')
      const result = await request(push, { signal: AbortSignal.timeout(8000), redirect: 'error' })
      if (!result.ok || (await result.json()).ok !== true) throw Error()
    } catch { issues.push('push-failed') }
  }
  return issues
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const issues = await monitor(process.env)
  console.log(JSON.stringify({ ok: !issues.length, issues }))
  if (issues.length) process.exitCode = 1
}
