import { spawn } from 'node:child_process'
import { analyzeCreativeBeats, alignCutsToBeats } from './creative-beats.js'
import { probeVideoDurationMs } from './reel-media.js'

export const SCENE_THRESHOLD = 0.32
const MAX_DURATION_MS = 180_000
const MAX_CUTS = 300

export function creativeAnalysisEnabled(): boolean {
  return process.env.REEL_CREATIVE_ANALYSIS_ENABLED === '1'
}

export function parseSceneTimes(log: string, durationMs: number): number[] {
  return [...new Set([...log.matchAll(/\bpts_time:\s*(\d+(?:\.\d+)?)/g)]
    .map(match => Math.round(Number(match[1]) * 1000))
    .filter(ms => ms > 0 && ms < durationMs))].sort((a,b) => a-b).slice(0, MAX_CUTS)
}

export function buildCutReport(cutsMs: number[], durationMs: number) {
  const edges = [0, ...cutsMs, durationMs]
  const shots = edges.slice(1).map((endMs, i) => ({ startMs: edges[i], endMs, durationMs: endMs - edges[i] }))
  return { schemaVersion: 1, status: 'done' as const, method: 'ffmpeg-scene-threshold', threshold: SCENE_THRESHOLD,
    durationMs, cutsMs, shots, cutsPerMinute: Math.round(cutsMs.length * 60_000 / durationMs * 10) / 10,
    coverageLimited: cutsMs.length === MAX_CUTS, note: 'Candidate cuts only; flashes and motion may trigger detections. No transition classification.' }
}

export async function analyzeCreativeCuts(inputPath: string) {
  try {
    const duration = await probeVideoDurationMs(inputPath)
    if (!duration || duration > MAX_DURATION_MS) return { schemaVersion: 1, status: 'skipped', reason: 'Unsupported or over 180 seconds' }
    const log = await new Promise<string>((resolve, reject) => {
      const child = spawn('ffmpeg', ['-hide_banner', '-nostdin', '-protocol_whitelist', 'file,pipe', '-threads', '1', '-i', inputPath,
        '-an', '-sn', '-dn', '-filter_threads', '1', '-vf', "scale=320:-2,select='gt(scene,0.32)',showinfo", '-f', 'null', '-'],
        { stdio: ['ignore', 'ignore', 'pipe'] })
      let output = ''
      const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('Creative analysis timed out')) }, 45_000)
      child.stderr.on('data', chunk => {
        output += String(chunk)
        if (output.length > 1_000_000) { child.kill('SIGKILL'); reject(new Error('Analysis log exceeded limit')) }
      })
      child.on('error', error => { clearTimeout(timer); reject(error) })
      child.on('close', code => { clearTimeout(timer); if (code === 0) resolve(output); else reject(new Error('Scene detection failed')) })
    })
    const report = buildCutReport(parseSceneTimes(log, duration), duration)
    const audio = await analyzeCreativeBeats(inputPath)
    return { ...report, audio, beatAlignment: audio.status === 'done' ? alignCutsToBeats(report.cutsMs, audio.beatsMs) : [] }
  } catch {
    return { schemaVersion: 1, status: 'unavailable', reason: 'Scene analysis failed or FFmpeg unavailable' }
  }
}
