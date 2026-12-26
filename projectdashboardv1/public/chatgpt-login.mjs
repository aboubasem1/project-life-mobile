// Connects your ChatGPT plan to your own LifeOS server. Run it on your computer with Node 18 or newer:
//   node chatgpt-login.mjs https://your-lifeos CODE [--neu]
// The code comes from LifeOS → Einstellungen → Integrationen. The sign-in happens in your browser at OpenAI.
// Tokens are encrypted for the ChatGPT service on your server and are not saved on this computer.
import { spawn } from 'node:child_process'
import { constants, createCipheriv, createHash, publicEncrypt, randomBytes, randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'

const AUTH = 'https://auth.openai.com/api/accounts'
const RESOURCE = 'https://api.openai.com/v1'
const args = process.argv.slice(2)
const [origin, code] = args.filter(arg => !arg.startsWith('--'))
const random = () => randomBytes(32).toString('base64url')

function stop(message) {
  console.error(`\n${message}`)
  process.exit(1)
}
const server = URL.canParse(origin ?? '') ? new URL(origin) : null
if (!server || !code || (server.protocol !== 'https:' && server.hostname !== '127.0.0.1')) stop('Aufruf: node chatgpt-login.mjs https://dein-lifeos CODE')

async function lifeos(step, body) {
  const response = await fetch(new URL(`/api/chatgpt/login/${step}`, server), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, ...body }),
  }).catch(() => stop('LifeOS ist nicht erreichbar.'))
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || `LifeOS antwortet nicht richtig (${response.status}).`)
  return payload
}

/** This computer needs its own stable id. It is no secret. */
async function hostId() {
  const folder = join(homedir(), '.config', 'lifeos')
  const file = join(folder, 'chatgpt-host')
  const saved = await readFile(file, 'utf8').catch(() => '')
  if (saved.startsWith('urn:uuid:')) return saved.trim()
  const id = `urn:uuid:${randomUUID()}`
  await mkdir(folder, { recursive: true })
  await writeFile(file, id, { mode: 0o600 })
  return id
}

function seal(value, publicKey) {
  const key = randomBytes(32)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  return {
    key: publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key).toString('base64'),
    iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64'),
  }
}

const params = await lifeos('params').catch(error => stop(error.message))
const known = args.includes('--neu') ? null : params.clientId
const state = random()
const nonce = random()
const verifier = random()

async function complete(query, redirect) {
  if (query.get('state') !== state) throw new Error('Diese Rückmeldung gehört nicht zu dieser Anmeldung.')
  if (query.get('error')) throw new Error('Die Anmeldung wurde bei ChatGPT abgebrochen.')
  const issued = query.get('client_id')
  if (known && issued && issued !== known) throw new Error('ChatGPT hat eine andere Registrierung geliefert.')
  const clientId = known || issued
  if (!clientId || clientId === 'dynamic_agent_client' || !query.get('code')) throw new Error('Die Registrierung bei ChatGPT ist unvollständig.')
  const response = await fetch(`${AUTH}/oauth/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code', client_id: clientId, code: query.get('code'), code_verifier: verifier, redirect_uri: redirect, resource: RESOURCE,
    }).toString(),
  })
  const tokens = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(`ChatGPT hat die Anmeldung nicht bestätigt (${response.status}).`)
  // The service on the server checks signature, account and permission before it saves anything.
  return lifeos('finish', { sealed: seal({ clientId, nonce, tokens }, params.publicKey) })
}

let used = false
const listener = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1')
  // A foreign page may call this address. Only a request with our state counts as the answer.
  if (url.pathname !== '/auth/callback' || url.searchParams.get('state') !== state || used) {
    response.writeHead(404).end()
    return
  }
  used = true
  const redirect = `http://127.0.0.1:${listener.address().port}/auth/callback`
  complete(url.searchParams, redirect).then(
    result => ({ ok: true, line: `Verbunden${result.email ? ` mit ${result.email}` : ''}. Du kannst dieses Fenster schließen.` }),
    error => ({ ok: false, line: error.message }),
  ).then(({ ok, line }) => {
    response.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' })
    response.end(line, () => { console[ok ? 'log' : 'error'](`\n${line}`); process.exit(ok ? 0 : 1) })
  })
})

const host = await hostId()
listener.listen(0, '127.0.0.1', () => {
  const url = new URL(`${AUTH}/authorize`)
  url.search = new URLSearchParams({
    client_id: known || 'dynamic_agent_client', ...(known ? {} : { agent_name_hint: 'LifeOS' }), ext_agent_host_id: host,
    response_type: 'code', redirect_uri: `http://127.0.0.1:${listener.address().port}/auth/callback`,
    scope: 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct', resource: RESOURCE,
    state, nonce, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
  }).toString()
  console.log(`Der Browser öffnet sich. Falls nicht, öffne diese Adresse auf diesem Computer:\n\n${url.href}\n`)
  if (args.includes('--ohne-browser')) return
  const [command, ...rest] = { darwin: ['open'], win32: ['rundll32', 'url.dll,FileProtocolHandler'] }[process.platform] ?? ['xdg-open']
  spawn(command, [...rest, url.href], { stdio: 'ignore', detached: true }).on('error', () => undefined).unref()
})
setTimeout(() => stop('Die Zeit ist abgelaufen. Erzeuge in LifeOS einen neuen Code.'), 15 * 60_000)
