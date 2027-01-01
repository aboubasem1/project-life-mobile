import type { CreativeCutReport } from './types'

export const profiles = [
  { id: 'cinematic', name: 'Cinematic', hint: 'Ruhiger Auftakt, zum Ende schnellere Schnitte', weights: [4, 3, 2, 1] },
  { id: 'retention', name: 'Retention', hint: 'Kurzer Einstieg, schnelle Bildwechsel', weights: [1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2] },
  { id: 'premium', name: 'Premium', hint: 'Drei lange Einstellungen mit sanfter Blende am Anfang und Ende', weights: [1, 1, 1] },
  { id: 'music', name: 'Music Video', hint: 'Bildwechsel zum Originalton', weights: [1, 1, 1, 1, 1, 1, 1, 1] },
  { id: 'educational', name: 'Educational', hint: 'Zusammenhängender Einstieg mit Originalton', weights: [1] },
] as const
export type Profile = typeof profiles[number]
export type Report = Extract<CreativeCutReport, { status: 'done' }>

export function planCuts(report: Report, profile: Profile) {
  const duration = Math.floor(report.durationMs)
  if (!Number.isFinite(duration) || duration < 500 || duration > 180000) throw new Error('Invalid duration')
  const music = profile.id === 'music'
  const length = profile.id === 'educational' ? Math.min(duration, 12000) : Math.min(Math.floor(duration * .75), 12000)
  const beats = music && report.audio?.status === 'done' && report.audio.bpm
    ? report.audio.beatsMs.filter(t => Number.isInteger(t) && t > 0 && t < length) : []
  const weights: readonly number[] = profile.weights.slice(0, Math.max(1, Math.floor(length / 450)))
  const total = weights.reduce((sum, w) => sum + w, 0)
  const edges = [0]
  let sum = 0
  for (const weight of weights.slice(0, -1)) {
    sum += weight
    const target = Math.round(length * sum / total)
    const near = beats.filter(t => Math.abs(t - target) <= 350)
      .sort((a,b) => Math.abs(a-target) - Math.abs(b-target))[0]
    const edge = near ?? target
    if (edge - edges[edges.length - 1] >= 180 && length - edge >= 180) edges.push(edge)
  }
  edges.push(length)
  // Reserve a separate window for every shot, with room for scene snapping.
  const gap = (duration - length) / (edges.length - 1)
  return edges.slice(1).map((end, i) => {
    const min = edges[i] + Math.floor(i * gap)
    const max = edges[i] + Math.floor((i + 1) * gap)
    const start = i === 0 ? 0 : report.cutsMs.find(t => Number.isInteger(t) && t >= min && t <= max)
      ?? Math.round((min + max) / 2)
    return { start, end: start + end - edges[i] }
  })
}
