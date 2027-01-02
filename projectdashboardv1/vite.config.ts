import { loadEnv, type Plugin, type ViteDevServer } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.dirname(fileURLToPath(import.meta.url))
const syncRouterPath = path.resolve(rootDir, '../server/sync-router.ts')

function lifeOsSyncDevPlugin(): Plugin {
  return {
    name: 'life-os-sync-dev-api',
    configureServer(server: ViteDevServer) {
      const env = loadEnv(server.config.mode, server.config.envDir, '')
      if (env.UPSTASH_REDIS_REST_URL) process.env.UPSTASH_REDIS_REST_URL = env.UPSTASH_REDIS_REST_URL
      if (env.UPSTASH_REDIS_REST_TOKEN) process.env.UPSTASH_REDIS_REST_TOKEN = env.UPSTASH_REDIS_REST_TOKEN
      if (env.OPENAI_API_KEY) process.env.OPENAI_API_KEY = env.OPENAI_API_KEY
      if (env.LLM_API_KEY) process.env.LLM_API_KEY = env.LLM_API_KEY
      if (env.TRANSCRIPTION_API_KEY) process.env.TRANSCRIPTION_API_KEY = env.TRANSCRIPTION_API_KEY
      if (env.TRANSCRIPTION_ENABLED) process.env.TRANSCRIPTION_ENABLED = env.TRANSCRIPTION_ENABLED
      if (env.TRANSCRIPTION_TIMEOUT_MS) process.env.TRANSCRIPTION_TIMEOUT_MS = env.TRANSCRIPTION_TIMEOUT_MS
      if (env.TRANSCRIPTION_MODEL) process.env.TRANSCRIPTION_MODEL = env.TRANSCRIPTION_MODEL
      if (env.DEEPINFRA_API_KEY) process.env.DEEPINFRA_API_KEY = env.DEEPINFRA_API_KEY
      if (env.TRANSCRIPTION_PROVIDER) process.env.TRANSCRIPTION_PROVIDER = env.TRANSCRIPTION_PROVIDER
      if (env.TRANSCRIPTION_LANGUAGE) process.env.TRANSCRIPTION_LANGUAGE = env.TRANSCRIPTION_LANGUAGE
      for (const key of [
        'DEEPINFRA_ENABLED',
        'DEEPINFRA_TRANSCRIPTION_ENABLED',
        'DEEPINFRA_TRANSCRIPTION_URL',
        'DEEPINFRA_TRANSCRIPTION_MODEL',
        'DEEPINFRA_TEXT_MODEL',
        'DEEPINFRA_VISION_MODEL',
        'DEEPINFRA_EMBEDDING_MODEL',
        'AI_BUDGET_MONTHLY_EUR',
        'AI_BUDGET_USD_EUR',
        'AI_BUDGET_FX_DATED',
        'AI_BUDGET_TAX_FACTOR',
        'AI_BUDGET_SAFETY_FACTOR',
        'AI_EMBEDDINGS_ENABLED',
        'REEL_WORKER_CONCURRENCY',
        'REEL_FFMPEG_TIMEOUT_MS',
        'REEL_OCR_FRAME_INTERVAL_SEC',
        'REEL_VISION_MAX_FRAMES',
        'DATABASE_URL',
        'PGHOST',
        'PGPORT',
        'PGUSER',
        'PGPASSWORD',
        'PGDATABASE',
        'R2_ACCOUNT_ID',
        'R2_ENDPOINT',
        'R2_ACCESS_KEY_ID',
        'R2_SECRET_ACCESS_KEY',
        'R2_BUCKET',
        'R2_REGION',
        'R2_REQUIRED',
        'LOCAL_OBJECT_STORAGE_ROOT',
        'OBJECT_STORAGE_SIGNING_SECRET',
        'SYNC_UPSTASH_BRIDGE',
        'JEV_API_KEY',
        'TYPESAFE_API_KEY',
        'JEV_API_URL',
        'JEV_MODEL',
        'JEV_ENABLED',
        'JEV_TIMEOUT_MS',
        'REEL_ANALYSIS_MODEL',
        'REEL_OCR_ENABLED',
        'REEL_OCR_MODEL',
        'REEL_FACTCHECK_ENABLED',
        'REEL_FACTCHECK_MODEL',
      ]) {
        if (env[key]) process.env[key] = env[key]
      }

      server.middlewares.use((req, res, next) => {
        void (async () => {
          const url = req.url ?? ''
          if (!url.startsWith('/api/sync') && !url.startsWith('/api/hooks') && !url.startsWith('/api/tags') && !url.startsWith('/api/health') && !url.startsWith('/api/storage') && !url.startsWith('/api/reels') && !url.startsWith('/api/integrations') && !url.startsWith('/api/decision') && !url.startsWith('/api/transcribe') && !url.startsWith('/api/knowledge') && !url.startsWith('/api/jo')) {
            next()
            return
          }

          try {
            const mod = await server.ssrLoadModule(`/@fs/${syncRouterPath}`) as {
              handleSyncRequest: (request: Request) => Promise<Response>
            }

            const chunks: Buffer[] = []
            await new Promise<void>((resolve, reject) => {
              req.on('data', (chunk: Buffer | string) => {
                chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
              })
              req.on('end', () => resolve())
              req.on('error', reject)
            })

            const bodyText = Buffer.concat(chunks).toString('utf8')
            const forwarded: Record<string, string> = {
              'Content-Type': req.headers['content-type'] ?? 'application/json',
            }
            if (req.headers.authorization) forwarded.Authorization = req.headers.authorization
            if (req.headers['x-life-os-room']) forwarded['X-Life-Os-Room'] = String(req.headers['x-life-os-room'])
            if (req.headers['x-life-os-token']) forwarded['X-Life-Os-Token'] = String(req.headers['x-life-os-token'])

            const request = new Request(`http://127.0.0.1${url}`, {
              method: req.method ?? 'GET',
              headers: forwarded,
              body: req.method && !['GET', 'HEAD'].includes(req.method) ? bodyText : undefined,
            })

            const response = await mod.handleSyncRequest(request)
            res.statusCode = response.status
            response.headers.forEach((value, key) => {
              res.setHeader(key, value)
            })
            res.end(Buffer.from(await response.arrayBuffer()))
          } catch (error) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({
              error: error instanceof Error ? error.message : 'Sync-Dev-Proxy Fehler',
            }))
          }
        })().catch((error: unknown) => {
          next(error instanceof Error ? error : new Error('Sync proxy failed'))
        })
      })
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    lifeOsSyncDevPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Life OS',
        short_name: 'Life OS',
        description: 'Persönliches Life-Tracking — lokal, ruhig, fokussiert',
        lang: 'de',
        theme_color: '#0f1419',
        background_color: '#0f1419',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        // Workbox's terser worker exits early on the supported local Node setup.
        // Development mode skips that fragile minification step; caching behavior is unchanged.
        mode: 'development',
        // Fetch the app shell from the network first. Pre-caching index.html made
        // installed iOS PWAs keep an obsolete UI for another launch after deploys.
        // Hashed assets remain immutable and the last successful shell stays
        // available as an offline fallback.
        globPatterns: ['**/*.{js,css,ico,png,svg,woff2}'],
        navigateFallback: null,
        runtimeCaching: [{
          // Server pages such as the agent sign-in must never be cached or replaced by the app.
          urlPattern: ({ request, url }) => request.mode === 'navigate' && !url.pathname.startsWith('/api/'),
          handler: 'NetworkFirst',
          options: {
            cacheName: 'lifeos-navigation',
            networkTimeoutSeconds: 4,
            cacheableResponse: { statuses: [0, 200] },
          },
        }],
      },
    }),
  ],
  server: {
    fs: {
      allow: [path.resolve(rootDir, '..')],
    },
  },
  test: {
    include: ['src/**/*.test.ts', '../server/**/*.test.ts'],
  },
})
