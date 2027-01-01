import { buildCreativeRecipe, CREATIVE_RECIPES } from './creative-recipes'

// 5 ms RMS envelope, positive transients and normalized autocorrelation.
// A regular grid is only a starting point. Half-time and syncopation are ambiguous.
export function estimateGrid(samples: Float32Array, rate: number) {
  const hop = Math.round(rate / 200)
  if (hop < 1 || samples.length < 4 * rate) return null
  const flux = new Float32Array(Math.floor(samples.length / hop))
  let prev = 0,
    power = 0
  for (let i = 0; i < flux.length; i++) {
    let energy = 0
    for (let j = i * hop; j < (i + 1) * hop; j++) energy += samples[j] ** 2
    const level = Math.sqrt(energy / hop)
    flux[i] = Math.max(0, level - prev)
    power += flux[i] ** 2
    prev = level
  }
  if (power < 0.0001) return null
  const hz = rate / hop
  let best = 0,
    lag = 0
  for (let k = Math.ceil(hz / 3); k <= (60 * hz) / 65; k++) {
    let score = 0
    for (let i = k; i < flux.length; i++) score += flux[i] * flux[i - k]
    if (score > best) {
      best = score
      lag = k
    }
  }
  if (best / power < 0.14) return null
  // Refine period across multiple beats to limit drift over the edit.
  let peak = 0,
    bpm = 0,
    phase = 0
  for (
    let b = Math.max(65, Math.floor((60 * hz) / (lag + 1)));
    b <= Math.min(180, Math.ceil((60 * hz) / (lag - 1)));
    b++
  ) {
    const bins = new Float32Array(100)
    for (let i = 0; i < flux.length; i++) bins[Math.round((i * b * 100) / (60 * hz)) % 100] += flux[i]
    bins.forEach((v, i) => {
      const score = v + 0.6 * (bins[(i + 99) % 100] + bins[(i + 1) % 100])
      if (score > peak) {
        peak = score
        bpm = b
        phase = i
      }
    })
  }
  return bpm ? { bpm, offset: Math.round((600 * phase) / bpm) } : null
}

export const moves = [
  'Zoom',
  'Sog',
  'Links',
  'Rechts',
  'Hoch',
  'Runter',
  'Drehung',
  'Impuls',
  'Blende',
  'Iris',
]
export const presets = [
  'Hart',
  ...moves.flatMap((name) => ['sanft', 'mittel', 'stark'].map((level) => name + ' · ' + level)),
]
export const concepts = [
  'Durch eine runde Öffnung in Bild B fliegen',
  'Durch die Spiegelung in Bild B fahren',
  'Das zentrale Objekt in sein Gegenstück verwandeln',
  'Die Umgebung hinter der Person wechseln',
  'Die Szene einfrieren und die Kamera seitlich versetzen',
  'Die Silhouette in Pixel zerlegen und neu aufbauen',
  'Die Kamera aus einer Makroaufnahme herausziehen',
  'Die Szene über eine vorbeiziehende Fläche wechseln',
  'Ein Kleidungsstück bei gleicher Pose wechseln',
  'Das Licht von Nacht zu Sonnenaufgang wandern lassen',
  'Die Person kurz mehrfach im Raum zeigen',
  'In einer Pfütze zur neuen Szene abtauchen',
  'Den Vordergrund gegen den Hintergrund verschieben',
  'Die Architektur wie Papier auffalten',
  'Durch einen Bildschirm in die nächste Szene fahren',
]

export function timeline(duration: number, bpm: number, offset: number, step: number, count: number) {
  if (
    ![duration, bpm, offset, step, count].every(Number.isFinite) ||
    duration <= 0 ||
    duration > 360 ||
    bpm < 40 ||
    bpm > 240 ||
    offset < 0 ||
    offset > 5000 ||
    ![2, 4, 8, 16].includes(step) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 4
  )
    return []
  const starts = [0]
  for (let n = offset ? 0 : 1; ; n++) {
    const t = Math.round(offset + (n * 60000 * step) / bpm)
    if (t >= duration * 1000 - 250) break
    if (t >= 250) starts.push(t)
  }
  return starts.map((ms, i) => ({ ms, take: i % count, fx: i && i % 4 === 0 ? 2 : 0, idea: -1, brief: '' }))
}
export type Shot = ReturnType<typeof timeline>[number]

export function recipe(s: Shot, seconds: number) {
  const name = moves[Math.floor((s.fx - 1) / 3)]
  const index = ['Blende', 'Links', 'Rechts', 'Hoch', 'Runter', 'Iris'].indexOf(name)
  const id = ['fade', 'wipeleft', 'wiperight', 'wipeup', 'wipedown', 'circleopen'][index]
  const note = 'Take ' + (s.take + 1) + ' ab ' + s.ms + ' ms. Blickachse und Bewegung prüfen.'
  const suggestion = CREATIVE_RECIPES.some((e) => e.id === id)
    ? buildCreativeRecipe('local-cut', id, seconds, null, note)
    : null
  return {
    ...s,
    preset: presets[s.fx],
    shotPlan: note,
    alternativeRecipe: suggestion,
    aiBrief:
      s.idea < 0
        ? null
        : (s.brief.trim() || concepts[s.idea]) +
          '. Endbild A und Startbild B verbinden. Identität, Licht und Bewegungsrichtung erhalten. Ohne Ton.',
  }
}

export function paint(
  ctx: CanvasRenderingContext2D,
  takes: HTMLVideoElement[],
  shots: Shot[],
  ms: number,
  length: number,
  look: string,
) {
  const { width: w, height: h } = ctx.canvas
  let index = shots.length - 1
  while (index > 0 && shots[index].ms > ms) index--
  const s = shots[index]
  const p = Math.min(1, Math.max(0, (ms - s.ms) / length))
  const q = (1 - p) ** 2
  const amount = [0.25, 0.6, 1][(s.fx - 1) % 3] || 0
  const move = moves[Math.floor((s.fx - 1) / 3)]
  function draw(take: number) {
    const v = takes[take]
    if (!v?.videoWidth || v.readyState < 2) return
    const scale = Math.max(w / v.videoWidth, h / v.videoHeight)
    const x = v.videoWidth * scale,
      y = v.videoHeight * scale
    ctx.drawImage(v, (w - x) / 2, (h - y) / 2, x, y)
  }
  ctx.save()
  ctx.filter = look
  ctx.fillStyle = '#080c14'
  ctx.fillRect(0, 0, w, h)
  if (index && s.fx && p < 1) {
    draw(shots[index - 1].take)
    const edge = q ** (1.5 - amount)
    ctx.beginPath()
    switch (move) {
      case 'Blende':
        ctx.globalAlpha = 1 - edge
        break
      case 'Links':
        ctx.rect(w * edge, 0, w, h)
        ctx.clip()
        break
      case 'Rechts':
        ctx.rect(0, 0, w * (1 - edge), h)
        ctx.clip()
        break
      case 'Hoch':
        ctx.rect(0, h * edge, w, h)
        ctx.clip()
        break
      case 'Runter':
        ctx.rect(0, 0, w, h * (1 - edge))
        ctx.clip()
        break
      case 'Iris':
        ctx.arc(w / 2, h / 2, (Math.hypot(w, h) * (1 - edge)) / 2, 0, Math.PI * 2)
        ctx.clip()
        break
      default: {
        ctx.translate(w / 2, h / 2)
        if (move === 'Drehung') ctx.rotate(q * amount * 0.35)
        if (move === 'Impuls') ctx.translate(w * 0.04 * q * amount * Math.sin(p * 22), 0)
        const zoom =
          1 + q * amount * (move === 'Sog' ? 1.7 : move === 'Drehung' ? 0.85 : move === 'Impuls' ? 0.1 : 0.55)
        ctx.scale(zoom, zoom)
        ctx.translate(-w / 2, -h / 2)
      }
    }
  }
  draw(s.take)
  ctx.restore()
}
