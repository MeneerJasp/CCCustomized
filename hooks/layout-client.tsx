import type { ClientModule, ClientSurface } from 'claude-code'

// The drag area in edit mode (desktop and terminal): four place cards on top, every block as a tile below.
// It only posts what the person dropped; the hooks module checks each post before changing anything.

type Tile = { id: string; title: string }
export type DragProps = {
  blocks: Tile[]
  arrangement: string
  order: string[]
  place: Record<string, string>
  free: Record<string, { x: number; y: number; w: number }>
  columns: number
}
type Drag = { id: string; offX: number; offY: number; x: number; y: number; moved: boolean }
type State = { drag: Drag | null }

const PLACES = [
  ['dashboard', 'Sidebar'],
  ['float', 'Floating'],
  ['band', 'Above box'],
  ['status', 'Status'],
] as const
const STRIP_ROWS = 3
const TOP = 4
const TILE_ROWS = 3

const placeName = (place: string | undefined) => PLACES.find(([p]) => p === place)?.[1] ?? 'Sidebar'

/** Where each tile is drawn, in cells: the same rule the hooks module uses to arrange the dashboard. */
function tiles(p: DragProps): (Tile & { x: number; y: number; w: number })[] {
  const columns = Math.max(20, p.columns)
  const wanted = p.arrangement === 'col3' ? 3 : p.arrangement === 'col2' ? 2 : 1
  const fit = Math.max(1, Math.min(wanted, Math.floor(columns / 22)))
  const w = Math.floor(columns / fit)
  const ordered = p.order.map(id => p.blocks.find(b => b.id === id)).filter((b): b is Tile => b !== undefined)
  const placed = ordered.map((b, i) => {
    if (p.arrangement === 'free') {
      const spot = p.free[b.id] ?? { x: 0, y: i * 4, w: 24 }
      const fw = Math.min(Math.max(spot.w, 10), columns)
      return { ...b, x: Math.max(0, Math.min(spot.x, columns - fw)), y: TOP + spot.y, w: fw }
    }
    return { ...b, x: (i % fit) * w, y: TOP + Math.floor(i / fit) * TILE_ROWS, w }
  })
  if (p.arrangement !== 'free') return placed
  // Tiles never cover each other: in order, one overlapping an earlier tile moves down below it.
  const out: typeof placed = []
  for (const tile of placed) {
    let t = tile
    for (let moved = true; moved; ) {
      moved = false
      for (const q of out) {
        if (t.x < q.x + q.w && q.x < t.x + t.w && t.y < q.y + TILE_ROWS && q.y < t.y + TILE_ROWS) {
          t = { ...t, y: q.y + TILE_ROWS }
          moved = true
        }
      }
    }
    out.push(t)
  }
  return out
}

const at = (list: ReturnType<typeof tiles>, x: number, y: number) =>
  list.find(t => x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + TILE_ROWS)

// Each instance's newest props: the pointer listener is set once, the props change with every redraw.
const latest = new WeakMap<object, DragProps>()

function listen(surface: ClientSurface<State>): void {
  surface.onPointer(event => {
    const props = latest.get(surface)
    if (props === undefined) return
    const drag = surface.state?.drag ?? null
    if (event.type === 'down') {
      const hit = at(tiles(props), event.x, event.y)
      if (hit) surface.setState({ drag: { id: hit.id, offX: event.x - hit.x, offY: event.y - hit.y, x: event.x, y: event.y, moved: false } })
      return
    }
    if (drag === null) return
    if (event.type === 'move') {
      surface.setState({ drag: { ...drag, x: event.x, y: event.y, moved: true } })
      return
    }
    if (event.type !== 'up') return
    surface.setState({ drag: null })
    const { x, y } = event
    if (y >= 0 && y < STRIP_ROWS) {
      const card = Math.max(0, Math.min(3, Math.floor(x / Math.floor(Math.max(20, props.columns) / 4))))
      surface.post({ kind: 'place', id: drag.id, place: PLACES[card]?.[0] ?? 'dashboard' })
    } else if (props.arrangement === 'free') {
      surface.post({ kind: 'move', id: drag.id, x: Math.max(0, x - drag.offX), y: Math.max(0, y - TOP - drag.offY) })
    } else {
      const target = at(tiles(props), x, y)
      const index = target ? props.order.indexOf(target.id) : props.order.length - 1
      if (target?.id !== drag.id && index >= 0) surface.post({ kind: 'reorder', id: drag.id, index })
    }
  })
}

const LayoutClient: ClientModule<DragProps, State> = (props, surface) => {
  const { Box, Text } = surface.elements as Record<string, any>
  if (!latest.has(surface)) listen(surface)
  latest.set(surface, props)
  const drag = surface.state?.drag ?? null
  const list = tiles(props)
  const columns = Math.max(20, props.columns)
  const cardW = Math.floor(columns / 4)
  const height = Math.max(TOP + TILE_ROWS, ...list.map(t => t.y + TILE_ROWS)) + 1
  const dragged = drag ? list.find(t => t.id === drag.id) : undefined
  return (
    <Box position="relative" width={columns} height={height}>
      {PLACES.map(([, name], i) => (
        <Box position="absolute" top={0} left={i * cardW} width={cardW} height={STRIP_ROWS} borderStyle="round">
          <Text wrap="truncate-end">{name}</Text>
        </Box>
      ))}
      {list.map(t => (
        <Box position="absolute" top={t.y} left={t.x} width={t.w} height={TILE_ROWS} borderStyle={drag?.id === t.id ? 'double' : 'round'}>
          <Text wrap="truncate-end">
            {t.title} <Text dimColor>{placeName(props.place[t.id])}</Text>
          </Text>
        </Box>
      ))}
      {drag?.moved && dragged && (
        <Box position="absolute" top={Math.max(0, drag.y - drag.offY)} left={Math.max(0, drag.x - drag.offX)} width={dragged.w} height={TILE_ROWS} borderStyle="bold">
          <Text wrap="truncate-end">{dragged.title}</Text>
        </Box>
      )}
    </Box>
  )
}

export default LayoutClient
