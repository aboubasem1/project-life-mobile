import type { Network, NetworkNode } from '../../lib/lifeos/network.js'

import type { NetworkMatch } from '../../lib/lifeos/networkMatches.js'

type Suggestions = {
  find: (node: NetworkNode, signal: AbortSignal) => Promise<NetworkMatch[]>
  connect: (from: NetworkNode, to: NetworkNode) => void
}

const palette = ['#52e3ca','#b698ff','#ffbf75','#65b7ff','#f88fae','#c3eb83','#f2d375','#93d2ee']
const kinds = { knowledge: 'Wissen', goal: 'Ziel', decision: 'Entscheidung', project: 'Projekt' }
const roles = new Map([['related_to','verwandt mit'], ['supports','stützt'], ['contradicts','widerspricht'], ['applicable_to','passend für']])
type Point = { x: number; y: number; z: number }
type Dot = Point & { node: NetworkNode; color: string; radius: number }
const tau = Math.PI * 2

export function mountNetwork(root: HTMLElement, graph: Network, open: (node: NetworkNode) => void, suggestions?: Suggestions, initialKey = '') {
  const events = new AbortController()
  const options = { signal: events.signal }
  const element = <K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, text = '') => {
    const child = document.createElement(tag)
    child.textContent = text
    parent.append(child)
    return child
  }
  const button = (parent: HTMLElement, label: string, handler: () => void) => {
    const b = element('button', parent, label)
    b.type = 'button'
    b.addEventListener('click', handler)
    return b
  }
  const toolbar = element('div', root)
  toolbar.className = 'net-tools'
  const groups = element('select', toolbar)
  groups.setAttribute('aria-label','Cluster wählen')
  groups.add(new Option('Alle Cluster', ''))
  for (const [key, g] of graph.groups) groups.add(new Option(g.name + ' (' + g.members.length + ')', key))
  let spatial = window.matchMedia('(min-width: 760px)').matches
  let zoom = 1, yaw = 0, pitch = 0, panX = 0, panY = 0
  let width = 0, height = 0
  let selected: NetworkNode | undefined
  let dots: Dot[] = [], hits: Dot[] = []
  let centers = new Map<string, Point & { name: string; color: string; size: number; labelWidth: number }>()
  let edges = graph.edges
  const mode = button(toolbar,'', () => { spatial = !spatial; reset() })
  const minus = button(toolbar,'−', () => scale(1 / 1.3))
  minus.setAttribute('aria-label','Verkleinern')
  const plus = button(toolbar,'+', () => scale(1.3))
  plus.setAttribute('aria-label','Vergrößern')
  button(toolbar,'Zentrieren',reset)

  const canvas = element('canvas',root)
  canvas.setAttribute('aria-label','Wissensnetz. Alle sichtbaren Punkte sind auch in der Auswahlliste verfügbar.')
  const context = canvas.getContext('2d')
  if (!context) { root.replaceChildren(document.createTextNode('Netzansicht nicht verfügbar. Bitte zur Liste wechseln.')); return () => root.replaceChildren() }
  const ctx = context
  const legend = element('div',root)
  legend.className = 'net-legend'
  element('span',legend,'Verknüpft')
  element('span',legend,'Gleiche Gruppe')
  const count = element('span',legend)
  const detail = element('div',root)
  detail.className = 'net-detail'
  const picker = element('select',detail)
  picker.setAttribute('aria-label','Punkt auswählen')
  const action = button(detail,'Öffnen', () => { if (selected) open(selected) })
  const info = element('div',root)
  info.className = 'net-info'
  info.setAttribute('aria-live','polite')

  let pending: AbortController | undefined
  let matches: NetworkMatch[] = []
  function follow(other: NetworkNode) {
    if (groups.value && groups.value !== other.group) {
      groups.value = other.group
      layout()
      reset()
    }
    select(other)
  }

  function addSuggestions(node: NetworkNode, service: Suggestions) {
    const panel = element('div',info)
    panel.className = 'net-suggestions'
    const trigger = button(panel,'Ähnliche Einträge finden', () => {
      const request = new AbortController()
      pending = request
      trigger.disabled = true
      trigger.textContent = 'Suche läuft…'
      void service.find(node,request.signal).then(result => {
        if (request.signal.aborted) return
        matches = result
        panel.replaceChildren()
        element('strong',panel,result.length ? 'Vorschläge · noch nicht verknüpft' : 'Keine weiteren Treffer in der Auswahl.')
        if (matches.length && groups.value && matches.some(m => m.node.group !== groups.value)) {
          groups.value = ''
          layout()
          zoom = 1
          yaw = pitch = panX = panY = 0
        }
        for (const match of matches) {
          const row = element('div',panel)
          row.className = 'net-match'
          const link = button(row,match.node.title,() => follow(match.node))
          element('small',link,match.reason)
          const save = button(row,'Verknüpfen',() => {
            save.disabled = true
            service.connect(node,match.node)
          })
          save.setAttribute('aria-label',node.title + ' mit ' + match.node.title + ' verknüpfen')
        }
        draw()
      }).catch(() => {
        if (request.signal.aborted) return
        trigger.disabled = false
        trigger.textContent = 'Erneut versuchen'
      })
    })
  }

  function select(node?: NetworkNode) {
    pending?.abort()
    matches = []
    selected = node
    picker.value = node?.key ?? ''
    action.disabled = !node
    info.replaceChildren()
    if (!node) {
      info.textContent = spatial ? 'Netz zum Drehen ziehen. Punkt auswählen, um Verbindungen zu sehen.' : 'Zum Verschieben ziehen oder einen Punkt antippen.'
    } else {
      const topics = node.topics.map(t => graph.labels.get(t)).join(' · ')
      element('strong', info, kinds[node.kind] + ' · ' + node.title)
      if (topics) element('div',info,topics)
      const related = graph.edges.filter(e => e.from === node || e.to === node)
      if (!related.length) element('div',info,'Keine gespeicherte Verbindung in dieser Auswahl.')
      if (node.kind === 'knowledge' && suggestions) addSuggestions(node,suggestions)
      for (const e of related) {
        const other = e.from === node ? e.to : e.from
        const caption = e.from.title + ' → ' + (roles.get(e.role) ?? e.role) + ' → ' + e.to.title
        button(info,caption,() => follow(other))
      }
    }
    draw()
  }

  function layout() {
    const visible = graph.groups.filter(([id]) => !groups.value || groups.value === id)
    dots = []
    centers = new Map()
    const aspect = width / height
    const targetColumns = Math.max(1, Math.round(Math.sqrt(visible.length * aspect)))
    const columns = Math.max(1, Math.ceil(visible.length / Math.ceil(visible.length / targetColumns)))
    const rows = Math.ceil(visible.length / columns)
    const cellW = width / columns, cellH = height / rows
    const size = Math.min(cellW,cellH) * .38
    const list = document.createDocumentFragment()
    list.append(new Option('Punkt auswählen',''))
    const colors = new Map(graph.groups.map(([id],i) => [id, palette[i % palette.length]]))
    visible.forEach(([key,g],i) => {
      const color = key === 'single' ? '#b7c5d6' : colors.get(key)!
      const row = Math.floor(i / columns)
      const rowCount = Math.min(columns, visible.length - row * columns)
      const x = (i % columns + .5 - rowCount / 2) * cellW
      const y = (row + .5 - rows / 2) * cellH + Math.min(8, size * .14)
      const z = visible.length === 1 ? 0 : Math.sin(i * 4.12) * size * .53
      centers.set(key,{ x,y,z,name:g.name,color,size,labelWidth:cellW - 12 })
      const members = [...g.members].sort((a,b) => (graph.neighbors.get(b.key)?.size ?? 0) - (graph.neighbors.get(a.key)?.size ?? 0) || a.title.localeCompare(b.title,'de'))
      members.forEach((node,j) => {
        const angle = j * 2.39996 + i * .72
        const r = members.length === 1 ? 0 : size * Math.sqrt((j + .45) / members.length)
        const radius = Math.max(1.6,Math.min(5,size / Math.sqrt(members.length) * .4))
        dots.push({ node, color, x:x + Math.cos(angle)*r, y:y + Math.sin(angle)*r,
          z:z + Math.cos(j*3.89) * size * .52, radius:radius + (node.kind === 'knowledge' ? 0 : 2) })
        list.append(new Option(kinds[node.kind] + ' · ' + node.title, node.key))
      })
    })
    edges = groups.value ? graph.edges.filter(e => e.from.group === groups.value && e.to.group === groups.value) : graph.edges
    count.textContent = dots.length + ' Punkte · ' + edges.length + ' Links'
    picker.replaceChildren(list)
    picker.value = selected?.key ?? ''
  }

  function project(p: Point) {
    const x = p.x * Math.cos(yaw) - p.z * Math.sin(yaw)
    const depth = p.x * Math.sin(yaw) + p.z * Math.cos(yaw)
    const y = p.y * Math.cos(pitch) - depth * Math.sin(pitch)
    const z = spatial ? depth * Math.cos(pitch) + p.y * Math.sin(pitch) : 0
    const factor = zoom / (1 - z / (Math.max(width,height) * 2.6))
    return { x:width/2 + panX + x*factor, y:height/2 + panY + y*factor, z }
  }
  function line(a: Point, b: Point, color: string, opacity: number, weight: number) {
    ctx.globalAlpha = opacity
    ctx.strokeStyle = color
    ctx.lineWidth = weight
    ctx.beginPath()
    ctx.moveTo(a.x,a.y)
    ctx.lineTo(b.x,b.y)
    ctx.stroke()
  }
  function draw() {
    if (!width || !height) return
    ctx.clearRect(0,0,width,height)
    hits = dots.map(d => ({...d, ...project(d)})).sort((a,b) => a.z - b.z)
    const points = new Map(hits.map(dot => [dot.node.key,dot]))
    const hubs = new Map([...centers].map(([key,c]) => [key, {...c,...project(c)}]))
    ctx.setLineDash([2,4])
    for (const dot of hits) {
      if (dot.node.group.startsWith('topic:')) line(dot,hubs.get(dot.node.group)!,dot.color,selected ? .14 : .34,.9)
    }
    ctx.setLineDash([])
    for (const e of edges) {
      const active = selected === e.from || selected === e.to
      line(points.get(e.from.key)!,points.get(e.to.key)!, active ? '#fff' : '#9eb6d9',active ? .96 : selected ? .12 : .52,active ? 1.8 : 1)
    }
    const origin = selected && points.get(selected.key)
    if (origin && matches.length) {
      ctx.setLineDash([6,4])
      for (const match of matches) {
        const target = points.get(match.node.key)
        if (target) line(origin,target,'#f8cb76',1,1.8)
      }
      ctx.setLineDash([])
    }
    const adjacent = selected && graph.neighbors.get(selected.key)
    for (const dot of hits) {
      const active = selected === dot.node
      const r = dot.radius * Math.min(1.65, Math.sqrt(zoom)) + (active ? 2 : 0)
      ctx.globalAlpha = selected && !active && !adjacent?.has(dot.node) && !matches.some(m => m.node === dot.node) ? .34 : 1
      ctx.fillStyle = dot.color
      ctx.beginPath()
      ctx.arc(dot.x,dot.y,r,0,tau)
      ctx.fill()
      if (active || dot.node.kind !== 'knowledge') {
        ctx.strokeStyle = active ? '#fff' : dot.color
        ctx.lineWidth = active ? 2 : 1
        ctx.beginPath()
        ctx.arc(dot.x,dot.y,r+3,0,tau)
        ctx.stroke()
      }
    }
    ctx.globalAlpha = 1
    ctx.textAlign = 'center'
    ctx.font = '600 13px system-ui'
    ctx.lineWidth = 4
    ctx.strokeStyle = '#0b1321'
    for (const h of hubs.values()) {
      if (h.size * zoom < 25) continue
      const max = Math.min(width - 18, h.labelWidth * zoom)
      let label = h.name.slice(0,45)
      if (ctx.measureText(label).width > max) {
        while (label.length > 1 && ctx.measureText(label + '…').width > max) label = label.slice(0,-1)
      }
      if (label !== h.name) label += '…'
      const y = h.y - h.size * zoom - 3
      ctx.strokeText(label,h.x,y)
      ctx.fillStyle = h.color
      ctx.fillText(label,h.x,y)
    }
  }
  function scale(amount: number) {
    const next = Math.max(.45,Math.min(6,zoom * amount))
    panX *= next / zoom
    panY *= next / zoom
    zoom = next
    draw()
  }
  function reset() {
    zoom = 1
    yaw = pitch = panX = panY = 0
    mode.textContent = spatial ? '3D' : '2D'
    mode.setAttribute('aria-label', spatial ? 'Zu 2D wechseln' : 'Zu 3D wechseln')
    select()
  }
  const resize = new ResizeObserver(() => {
    width = canvas.clientWidth
    height = canvas.clientHeight
    if (!width || !height) return
    const ratio = Math.min(window.devicePixelRatio || 1,2)
    canvas.width = width * ratio
    canvas.height = height * ratio
    ctx.setTransform(ratio,0,0,ratio,0,0)
    layout()
    draw()
  })
  let drag: { id: number; x: number; y: number; moved: boolean } | undefined
  function nearest(e: PointerEvent) {
    const rect = canvas.getBoundingClientRect()
    let best = e.pointerType === 'touch' ? 22 : 12
    let node: NetworkNode | undefined
    for (const dot of hits) {
      const distance = Math.hypot(dot.x - e.clientX + rect.left, dot.y - e.clientY + rect.top)
      if (distance <= best) { best = distance; node = dot.node }
    }
    return node
  }
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return
    drag = { id:e.pointerId,x:e.clientX,y:e.clientY,moved:false }
    canvas.setPointerCapture(e.pointerId)
  },options)
  canvas.addEventListener('pointermove', e => {
    if (!drag) {
      const over = nearest(e)
      canvas.title = over?.title ?? ''
      canvas.style.cursor = over ? 'pointer' : 'grab'
      return
    }
    if (drag.id !== e.pointerId) return
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y
    if (!drag.moved && Math.hypot(dx,dy) < 4) return
    drag = { id:e.pointerId,x:e.clientX,y:e.clientY,moved:true }
    if (spatial && !e.shiftKey) {
      yaw += dx * .009
      pitch = Math.max(-1.5,Math.min(1.5,pitch - dy * .009))
    } else { panX += dx; panY += dy }
    draw()
  },options)
  canvas.addEventListener('pointerup', e => {
    if (drag?.id !== e.pointerId) return
    if (!drag.moved) select(nearest(e))
    drag = undefined
  },options)
  canvas.addEventListener('lostpointercapture', () => { drag = undefined },options)
  groups.addEventListener('change', () => { layout(); reset() },options)
  picker.addEventListener('change', () => select(graph.nodes.get(picker.value)),options)
  reset()
  if (initialKey) select(graph.nodes.get(initialKey))
  resize.observe(canvas)
  return () => { pending?.abort(); events.abort(); resize.disconnect(); root.replaceChildren() }
}
