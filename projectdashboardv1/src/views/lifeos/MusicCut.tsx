import { useEffect, useRef, useState } from 'react'
import {
  concepts,
  estimateGrid,
  paint,
  presets,
  recipe,
  timeline,
  type Shot,
} from '../../lib/reels/music-cut'
import './music-cut.css'

const looks = [
  'none',
  'contrast(1.13) saturate(1.18) hue-rotate(7deg)',
  'sepia(.23) saturate(1.24) contrast(1.08)',
  'grayscale(1) contrast(1.2)',
]

function download(blob: Blob, file: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = file
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}

export default function MusicCut() {
  const [message, status] = useState('Eigene Audiodatei wählen. Alles bleibt in diesem Tab.')
  const [songName, setSongName] = useState('')
  const [names, setNames] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [duration, setDuration] = useState(0)
  const [limit, setLimit] = useState(Infinity)
  const [bpm, setBpm] = useState(120)
  const [offset, setOffset] = useState(0)
  const [step, setStep] = useState(4)
  const [grid, setGrid] = useState({ bpm, offset, step })
  const [shots, setShots] = useState<Shot[]>([])
  const [selected, select] = useState(0)
  const [look, setLook] = useState(0)
  const [length, setLength] = useState(200)
  const [wide, setWide] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [count, setCount] = useState(0)
  const [time, setTime] = useState(0)
  const media = useRef<{ song?: HTMLAudioElement; takes: HTMLVideoElement[]; stop?: () => void }>({
    takes: [],
  })
  const canvas = useRef<HTMLCanvasElement>(null)
  const shot = shots[selected]
  const dirty = useRef(false)
  const editsOk = () => !dirty.current || window.confirm('Manuelle Schnitte verwerfen und neu planen?')

  useEffect(() => {
    const m = media.current
    return () => {
      m.stop?.()
      for (const v of [...m.takes, m.song])
        if (v) {
          v.pause()
          URL.revokeObjectURL(v.src)
        }
    }
  }, [])

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    const takes = media.current.takes
    if (!ctx || !shots.length || playing) return
    const update = () => paint(ctx, takes, shots, time * 1000, length, looks[look])
    for (const v of takes) {
      v.addEventListener('seeked', update)
      if (Math.abs(v.currentTime - time) > 0.005) v.currentTime = time
    }
    update()
    return () => takes.forEach((v) => v.removeEventListener('seeked', update))
  }, [shots, time, playing, length, look, wide, count])

  async function analyze(file?: File) {
    if (!file || !editsOk()) return
    if (file.size > 50000000) return status('Bitte eine Datei unter 50 MB wählen.')
    setBusy(true)
    status('Tempo wird lokal geschätzt …')
    try {
      const song = new Audio(URL.createObjectURL(file))
      try {
        await new Promise<void>((ok, fail) => {
          song.onloadedmetadata = () => ok()
          song.onerror = fail
        })
        if (!(song.duration > 0 && song.duration <= 360)) throw Error()
        const buffer = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await file.arrayBuffer())
        const grid = estimateGrid(buffer.getChannelData(0), buffer.sampleRate)
        const m = media.current
        if (m.song) URL.revokeObjectURL(m.song.src)
        m.song = song
        setSongName(file.name)
        setNames([])
        for (const v of m.takes) URL.revokeObjectURL(v.src)
        m.takes = []
        setLimit(Infinity)
        setCount(0)
        setShots([])
        setTime(0)
        select(0)
        dirty.current = false
        setDuration(song.duration)
        setBpm(grid?.bpm ?? 120)
        setOffset(grid?.offset ?? 0)
        status(
          grid
            ? 'Tempo geschätzt. Prüfe Start und Halbtempo.'
            : 'Kein klarer Puls. Bitte Tempo manuell setzen.',
        )
      } catch {
        URL.revokeObjectURL(song.src)
        status('Lesbare Audiodatei bis sechs Minuten wählen.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function loadTakes(files: File[]) {
    if (!files.length || !editsOk()) return
    if (files.length > 4) return status('Maximal vier Takes auswählen.')
    setBusy(true)
    const takes = files.map((file) => {
      const v = document.createElement('video')
      v.muted = true
      v.playsInline = true
      v.preload = 'auto'
      v.src = URL.createObjectURL(file)
      return v
    })
    try {
      await Promise.all(
        takes.map(
          (v) =>
            new Promise<void>((ok, fail) => {
              v.onloadeddata = () => (v.videoWidth && v.duration > 0.3 ? ok() : fail())
              v.onerror = fail
            }),
        ),
      )
      for (const v of media.current.takes) URL.revokeObjectURL(v.src)
      media.current.takes = takes
      setLimit(Math.min(...takes.map((v) => v.duration)))
      setCount(takes.length)
      setShots([])
      dirty.current = false
      status('Takes bereit. Länge richtet sich nach dem kürzesten Clip.')
    } catch {
      takes.forEach((v) => URL.revokeObjectURL(v.src))
      status('Video nicht lesbar. Bitte MP4 versuchen.')
    } finally {
      setBusy(false)
    }
  }

  const end = Math.min(duration, limit)
  function edit(patch: Partial<Shot>) {
    dirty.current = true
    setShots(shots.map((s, i) => (i === selected ? { ...s, ...patch } : s)))
  }
  function play(record: boolean) {
    const m = media.current,
      song = m.song!,
      surface = canvas.current!
    const ctx = surface?.getContext('2d')
    let frame = 0,
      last = -1,
      stopped = false
    let recorder: MediaRecorder | undefined, stream: MediaStream | undefined
    const chunks: Blob[] = []
    function stop(complete = false) {
      if (stopped) return
      stopped = true
      cancelAnimationFrame(frame)
      for (const v of [song, ...m.takes]) v.pause()
      if (recorder?.state === 'recording') {
        const mime = recorder.mimeType
        if (complete)
          recorder.onstop = () => {
            if (chunks.some((c) => c.size))
              download(new Blob(chunks, { type: mime }), mime.includes('mp4') ? 'motion.mp4' : 'motion.webm')
            else status('Videoexport fehlgeschlagen.')
          }
        recorder.stop()
      }
      stream?.getTracks().forEach((t) => t.stop())
      m.stop = undefined
      setPlaying(false)
      setTime(complete ? 0 : song.currentTime)
      status(complete ? (record ? 'Stummer Videoexport beendet.' : 'Vorschau beendet.') : 'Gestoppt.')
    }
    function tick() {
      if (record && document.hidden) {
        stop()
        status('Export unterbrochen. Tab offen lassen.')
        return
      }
      if (stopped) return
      const t = song.currentTime
      if (song.ended || t >= end) return stop(true)
      if (m.takes.some((v) => v.error || (record && Math.abs(v.currentTime - t) > 0.25))) {
        stop()
        status('Take nicht synchron. Weniger oder kleinere Videos verwenden.')
        return
      }
      for (const v of m.takes) if (Math.abs(v.currentTime - t) > 0.12 && !v.seeking) v.currentTime = t
      if (ctx) paint(ctx, m.takes, shots, t * 1000, length, looks[look])
      if (t - last > 0.08) {
        setTime(t)
        last = t
      }
      frame = requestAnimationFrame(tick)
    }
    m.stop = stop
    setPlaying(true)
    status(record ? 'Stummer Export läuft in Echtzeit. Tab offen lassen.' : 'Lokale Vorschau läuft.')
    try {
      const start = record || time >= end - 0.05 ? 0 : time
      const runs = [song, ...m.takes].map((v) => {
        v.currentTime = start
        return v.play()
      })
      Promise.all(runs)
        .then(() => {
          if (stopped) return
          if (record) {
            stream = surface.captureStream(30)
            recorder = new MediaRecorder(stream)
            recorder.ondataavailable = (e) => chunks.push(e.data)
            recorder.onerror = () => {
              stop()
              status('Aufnahme fehlgeschlagen.')
            }
            recorder.start()
          }
          tick()
        })
        .catch(() => {
          stop()
          status('Wiedergabe oder Export nicht unterstützt.')
        })
    } catch {
      stop()
      status('Browser unterstützt diese Vorschau nicht.')
    }
  }

  return (
    <section className="motion-cut">
      <p role="status">{message}</p>
      <fieldset disabled={busy || playing}>
        <label>
          {songName || 'Song bis 6 Minuten'}
          <input
            type="file"
            accept="audio/*"
            onChange={(e) => {
              void analyze(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        {duration > 0 && (
          <>
            <label>
              {count
                ? names.map((name, i) => i + 1 + ' · ' + name).join(' / ')
                : '1–4 synchron gestartete Takes · optional'}
              <input
                type="file"
                multiple
                accept="video/*"
                onChange={(e) => {
                  void loadTakes(Array.from(e.target.files || []))
                  e.target.value = ''
                }}
              />
            </label>
            <div className="mc-grid">
              <label>
                BPM
                <input
                  type="number"
                  min="40"
                  max="240"
                  value={bpm || ''}
                  onChange={(e) => setBpm(+e.target.value)}
                />
              </label>
              <label>
                Start in ms
                <input
                  type="number"
                  min="0"
                  max="5000"
                  value={offset}
                  onChange={(e) => setOffset(+e.target.value)}
                />
              </label>
              <label>
                Beats je Bild
                <select value={step} onChange={(e) => setStep(+e.target.value)}>
                  {[2, 4, 8, 16].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
            </div>
            <button
              className="primary-button"
              type="button"
              onClick={() => {
                const plan = timeline(end, bpm, offset, step, count || 2)
                if (!plan.length) return status('40–240 BPM und 0–5000 ms wählen.')
                if (!editsOk()) return
                setGrid({ bpm, offset, step })
                dirty.current = false
                setShots(plan)
                select(0)
                setTime(0)
                status(
                  count
                    ? 'Schnittpunkte prüfen und Takes zuordnen.'
                    : 'Storyboard mit zwei geplanten Takes. Für Video zuerst Takes laden.',
                )
              }}
            >
              Schnittplan {shot ? 'erneuern' : 'erstellen'} · {end.toFixed(1)} s
            </button>
          </>
        )}
      </fieldset>
      {shot && (
        <>
          {(grid.bpm !== bpm || grid.offset !== offset || grid.step !== step) && (
            <p>Neues Raster erst nach Erneuern des Schnittplans aktiv.</p>
          )}
          {count > 0 && (
            <canvas
              ref={canvas}
              width={wide ? 1280 : 720}
              height={wide ? 720 : 1280}
              aria-label="Videovorschau"
            />
          )}
          <div className="mc-line">
            {time.toFixed(2)} s · {shots.length} Einstellungen
          </div>
          <input
            type="range"
            aria-label="Abspielposition"
            disabled={playing || busy}
            min="0"
            max={end}
            step=".01"
            value={time}
            onChange={(e) => setTime(+e.target.value)}
          />
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={() => (playing ? media.current.stop?.() : play(false))}
          >
            {playing ? 'Stopp' : count ? 'Vorschau abspielen' : 'Song anhören'}
          </button>
          <fieldset disabled={busy || playing}>
            <label>
              Einstellung
              <select
                value={selected}
                onChange={(e) => {
                  const i = +e.target.value
                  select(i)
                  setTime(shots[i].ms / 1000)
                }}
              >
                {shots.map((s, i) => (
                  <option value={i} key={s.ms}>
                    {(s.ms / 1000).toFixed(2)} s · Take {s.take + 1} · {presets[s.fx]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Quelle
              <select value={shot.take} onChange={(e) => edit({ take: +e.target.value })}>
                {Array.from({ length: count || 2 }, (_, i) => (
                  <option key={i} value={i}>
                    Take {i + 1}
                  </option>
                ))}
              </select>
            </label>
            {selected > 0 && (
              <>
                <label>
                  Übergang
                  <select value={shot.fx} onChange={(e) => edit({ fx: +e.target.value })}>
                    {presets.map((p, i) => (
                      <option key={p} value={i}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
                <details>
                  <summary>KI-Regie · nur Planung</summary>
                  <select
                    aria-label="KI-Idee"
                    value={shot.idea}
                    onChange={(e) => edit({ idea: +e.target.value, brief: '' })}
                  >
                    <option value="-1">Keine</option>
                    {concepts.map((c, i) => (
                      <option key={c} value={i}>
                        {c}
                      </option>
                    ))}
                  </select>
                  {shot.idea >= 0 && (
                    <label>
                      Regieanweisung
                      <textarea
                        rows={5}
                        maxLength={1500}
                        value={shot.brief || concepts[shot.idea]}
                        onChange={(e) => edit({ brief: e.target.value })}
                      />
                    </label>
                  )}
                </details>
              </>
            )}
            <details>
              <summary>Format, Look und Dauer</summary>
              <label>
                Beschnitt
                <select value={Number(wide)} onChange={(e) => setWide(!!+e.target.value)}>
                  <option value="0">9:16</option>
                  <option value="1">16:9</option>
                </select>
              </label>
              <label>
                Bildlook
                <select value={look} onChange={(e) => setLook(+e.target.value)}>
                  {['Original', 'Kühl', 'Warm', 'Monochrom'].map((l, i) => (
                    <option key={l} value={i}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Übergang · {length} ms
                <input
                  type="range"
                  min="100"
                  max="250"
                  step="10"
                  value={length}
                  onChange={(e) => setLength(+e.target.value)}
                />
              </label>
            </details>
            <button
              type="button"
              className="secondary-button"
              onClick={() =>
                download(
                  new Blob(
                    [
                      JSON.stringify(
                        {
                          version: 1,
                          grid,
                          duration: end,
                          format: wide ? '16:9' : '9:16',
                          filter: looks[look],
                          transitionMs: length,
                          reviewStatus: 'draft',
                          rightsStatus: 'unverified',
                          shots: shots.map((s) => recipe(s, length / 1000)),
                        },
                        null,
                        2,
                      ),
                    ],
                    { type: 'application/json' },
                  ),
                  'motion.json',
                )
              }
            >
              Schnittplan speichern · JSON
            </button>
            {count > 0 && (
              <button type="button" className="secondary-button" onClick={() => play(true)}>
                Video ohne Ton exportieren
              </button>
            )}
          </fieldset>
        </>
      )}
    </section>
  )
}
