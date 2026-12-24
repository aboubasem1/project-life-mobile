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

export async function monitor(env, request = fetch) {
  let issues
  try {
    const target = new URL('/api/health', env.LIFEOS_ORIGIN || 'https://vps-01d88277.vps.ovh.net')
    if (target.protocol !== 'https:') throw Error()
    const result = await request(target, { signal: AbortSignal.timeout(12000), redirect: 'error', cache: 'no-store' })
    issues = problems(await result.json())
    if (!result.ok) issues.push('http-' + result.status)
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
