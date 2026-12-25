export const CREATIVE_RECIPES = [
  { id:'fade', label:'Crossfade', family:'Blend', seconds:0.35, technique:'Überblenden bei ähnlicher Belichtung. Vermeide Geisterbilder bei schnellen Bewegungen.', sound:'Kurzer weicher Rise' },
  { id:'wipeleft', label:'Wipe Left', family:'Movement', seconds:0.3, technique:'Objekt oder Kante bewegt sich von rechts nach links. Bewegungsrichtung beibehalten.', sound:'Linksgerichteter Whoosh' },
  { id:'wiperight', label:'Wipe Right', family:'Movement', seconds:0.3, technique:'Objekt oder Kante bewegt sich von links nach rechts. Kanten und Tempo angleichen.', sound:'Rechtsgerichteter Whoosh' },
  { id:'wipeup', label:'Wipe Up', family:'Movement', seconds:0.3, technique:'Vertikale Kamerabewegung oder verdeckende Fläche als Motivation.', sound:'Kurzer Aufwärts-Riser' },
  { id:'wipedown', label:'Wipe Down', family:'Movement', seconds:0.3, technique:'Vertikale Bewegung nach unten über beide Einstellungen fortsetzen.', sound:'Abwärts-Whoosh' },
  { id:'slideleft', label:'Slide Left', family:'Movement', seconds:0.25, technique:'Beide Einstellungen mit konsistenter horizontaler Bewegung aufnehmen.', sound:'Schneller Swish' },
  { id:'slideright', label:'Slide Right', family:'Movement', seconds:0.25, technique:'Kamera- oder Objektbewegung nach rechts motiviert den Wechsel.', sound:'Schneller Swish' },
  { id:'circleopen', label:'Circle Open', family:'Shape', seconds:0.4, technique:'Kreisförmiges Motiv im Zentrum der Komposition, z. B. Linse oder Öffnung.', sound:'Kurzer Zoom-Rise' },
  { id:'circleclose', label:'Circle Close', family:'Shape', seconds:0.4, technique:'Zentriertes Motiv, symmetrischer Abschluss. Nicht bei dezentralen Gesichtern.', sound:'Suction-Foley' },
  { id:'pixelize', label:'Pixel Glitch', family:'Texture', seconds:0.25, technique:'Kurzer digitaler Akzent; nicht bei jedem Schnitt einsetzen.', sound:'Digitaler Tick' },
  { id:'dissolve', label:'Dissolve', family:'Texture', seconds:0.45, technique:'Texturen und Kontrast beider Szenen angleichen.', sound:'Textur-Riser' },
  { id:'radial', label:'Radial', family:'Shape', seconds:0.4, technique:'Radiale Komposition, gleichbleibender Bildmittelpunkt.', sound:'Rotations-Whoosh' },
  { id:'smoothleft', label:'Smooth Left', family:'Movement', seconds:0.25, technique:'Whip-Pan-ähnlicher Aufbau; echte Bewegungsunschärfe getrennt aufnehmen.', sound:'Whip-Impact' },
  { id:'smoothright', label:'Smooth Right', family:'Movement', seconds:0.25, technique:'Richtung und Bewegungsenergie angleichen; kein echter Optical Flow.', sound:'Whip-Impact' },
] as const

export function buildCreativeRecipe(referenceId: string, effectId: string, seconds: number, evidenceMs: number | null, notes: string) {
  const effect = CREATIVE_RECIPES.find(item => item.id === effectId)
  if (!effect || !Number.isFinite(seconds) || seconds < 0.1 || seconds > 2) throw new Error('Ungültiges Rezept')
  if (evidenceMs !== null && (!Number.isFinite(evidenceMs) || evidenceMs < 0)) throw new Error('Ungültiger Timecode')
  return { schemaVersion: 1, referenceId, evidenceTimecodesMs: evidenceMs === null ? [] : [evidenceMs],
    technique: effect.technique, transition: effect.id, overlapSeconds: seconds,
    shotPlan: notes.trim().slice(0,2000), soundPlan: effect.sound, confidence: null,
    rightsStatus: 'unverified', reviewStatus: 'draft', renderer: 'ffmpeg-xfade', audioIncluded: false }
}
