// Runs inside the API container over loopback. Never print metrics or credentials.
const base = 'http://127.0.0.1:3000/api/developer'
const unauth = await fetch(base + '/infrastructure')
if (unauth.status !== 401) throw new Error('Infrastructure endpoint must reject unauthenticated access.')
const password = process.env.DEV_ADMIN_SECRET
if (!password) throw new Error('Admin access not configured.')
const response = await fetch(base + '/session', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
})
const cookie = response.headers.get('set-cookie')?.split(';')[0]
if (!response.ok || !cookie) throw new Error('Infrastructure admin authentication failed.')
const metrics = await fetch(base + '/infrastructure', { headers: { cookie } })
if (!metrics.ok || metrics.headers.get('cache-control') !== 'no-store') throw new Error('Private metrics unavailable.')
const data = await metrics.json()
if (data.stale || !data.host?.cpuCores || !data.host?.ramTotal || !data.host?.diskTotal || !data.dockerAvailable || !data.containers?.length) throw new Error('Host or Docker sample incomplete.')
console.log('INFRA_PRIVATE_METRICS_OK')
