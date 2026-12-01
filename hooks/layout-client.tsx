import type { ClientModule, ClientSurface } from 'claude-code'

// The drag area in edit mode (desktop and terminal): four place cards on top, every block as a tile below.
// While a tile is dragged the others make room for it where it would land, and the place card under the pointer
// lights; a click selects a tile, and the arrow keys then move it. It only posts what the person did; the hooks
// module checks each post before changing anything.

type Tile = { id: string; title: string }
export type DragProps = {
  blocks: Tile[]
  arrangement: string
  order: string[]
  place: Record<string, string>
  free: Record<string, { x: number; y: number; w: number }>
  columns: number
  selected: string | null
}
/** A drag: where it started, the pointer now, and in the grids the place in the order it would take. */
type Drag = { id: string; offX: number; offY: number; fromX: number; fromY: number; x: number; y: number; moved: boolean; slot: number }
type State = { drag: Drag | null; hover: string | null }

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
const cardWidth = (p: DragProps) => Math.floor(Math.max(20, p.columns) / 4)
/** The place card under column x of the strip. */
const cardAt = (p: DragProps, x: number) => Math.max(0, Math.min(3, Math.floor(x / cardWidth(p))))

/** The order with `id` taken out and put back at `index`, as the hooks module's reorder does. */
function moveTo(order: string[], id: string, index: number): string[] {
  const rest = order.filter(o => o !== id)
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, id)
  return rest
}

/** Where each tile is drawn, in cells: the same rule the hooks module uses to arrange the dashboard. */
function tiles(p: DragProps, order = p.order): (Tile & { x: number; y: number; w: number })[] {
  const columns = Math.max(20, p.columns)
  const wanted = p.arrangement === 'col3' ? 3 : p.arrangement === 'col2' ? 2 : 1
  const fit = Math.max(1, Math.min(wanted, Math.floor(columns / 22)))
  const w = Math.floor(columns / fit)
  const ordered = order.map(id => p.blocks.find(b => b.id === id)).filter((b): b is Tile => b !== undefined)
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

/** Whether the drag is over the strip of place cards. */
const overStrip = (d: Drag) => d.moved && d.y >= 0 && d.y < STRIP_ROWS

/**
 * The slot a grid drag would land in with the pointer at x, y: the slot of the tile under it, laid out as the
 * drag already shows them (so a tile that made room is not hit again), else the last slot below every tile.
 */
function slotAt(p: DragProps, d: Drag, x: number, y: number): number {
  const order = moveTo(p.order, d.id, d.slot)
  const list = tiles(p, order)
  const hit = at(list, x, y)
  if (hit) return order.indexOf(hit.id)
  const bottom = Math.max(TOP, ...list.map(t => t.y + TILE_ROWS))
  return y >= bottom ? p.order.length - 1 : d.slot
}

// Each instance's newest props: the listeners are set once, the props change with every redraw.
const latest = new WeakMap<object, DragProps>()

function listen(surface: ClientSurface<State>): void {
  const state = (): State => surface.state ?? { drag: null, hover: null }
  surface.onPointer(event => {
    const props = latest.get(surface)
    if (props === undefined) return
    const now = state()
    const drag = now.drag
    if (event.type === 'leave') {
      if (now.hover !== null && drag === null) surface.setState({ ...now, hover: null })
      return
    }
    if (event.type === 'down') {
      const hit = at(tiles(props), event.x, event.y)
      if (hit) {
        const slot = props.order.indexOf(hit.id)
        surface.setState({ ...now, drag: { id: hit.id, offX: event.x - hit.x, offY: event.y - hit.y, fromX: event.x, fromY: event.y, x: event.x, y: event.y, moved: false, slot } })
      }
      return
    }
    if (drag === null) {
      // No button down: light the tile under the pointer.
      if (event.type === 'move') {
        const hover = at(tiles(props), event.x, event.y)?.id ?? null
        if (hover !== now.hover) surface.setState({ ...now, hover })
      }
      return
    }
    const moved = { ...drag, x: event.x, y: event.y, moved: drag.moved || event.x !== drag.fromX || event.y !== drag.fromY }
    const grid = props.arrangement !== 'free'
    if (event.type === 'move') {
      const slot = grid && !overStrip(moved) && event.y >= TOP ? slotAt(props, moved, event.x, event.y) : moved.slot
      surface.setState({ ...now, drag: { ...moved, slot } })
      return
    }
    if (event.type !== 'up') return
    surface.setState({ ...now, drag: null })
    const { x, y } = event
    if (!moved.moved) {
      surface.post({ kind: 'select', id: drag.id })
    } else if (y >= 0 && y < STRIP_ROWS) {
      surface.post({ kind: 'place', id: drag.id, place: PLACES[cardAt(props, x)]?.[0] ?? 'dashboard' })
    } else if (!grid) {
      surface.post({ kind: 'move', id: drag.id, x: Math.max(0, x - drag.offX), y: Math.max(0, y - TOP - drag.offY) })
    } else {
      const index = y >= TOP ? slotAt(props, moved, x, y) : moved.slot
      if (index !== props.order.indexOf(drag.id)) surface.post({ kind: 'reorder', id: drag.id, index })
    }
  })
  // The arrow keys move the selected tile: one place in the order in the grids, one cell in Free.
  surface.onKey(event => {
    const props = latest.get(surface)
    const id = props?.selected
    if (props === undefined || id === null || id === undefined || !props.order.includes(id)) return
    const back = event.key === 'up' || event.key === 'left'
    if (!back && event.key !== 'down' && event.key !== 'right') return
    if (props.arrangement === 'free') {
      const spot = props.free[id] ?? { x: 0, y: props.order.indexOf(id) * 4 }
      const dx = event.key === 'left' ? -1 : event.key === 'right' ? 1 : 0
      const dy = event.key === 'up' ? -1 : event.key === 'down' ? 1 : 0
      surface.post({ kind: 'move', id, x: Math.max(0, spot.x + dx), y: Math.max(0, spot.y + dy) })
      return
    }
    const index = props.order.indexOf(id) + (back ? -1 : 1)
    if (index >= 0 && index < props.order.length) surface.post({ kind: 'reorder', id, index })
  })
}

const LayoutClient: ClientModule<DragProps, State> = (props, surface) => {
  const { Box, Text } = surface.elements as Record<string, any>
  if (!latest.has(surface)) listen(surface)
  latest.set(surface, props)
  const drag = surface.state?.drag ?? null
  const hover = surface.state?.hover ?? null
  const dragging = drag !== null && drag.moved
  const onStrip = dragging && overStrip(drag)
  const target = onStrip ? cardAt(props, drag.x) : -1
  const grid = props.arrangement !== 'free'
  // In the grids the other tiles make room where the dragged one would land.
  const list = tiles(props, dragging && grid && !onStrip ? moveTo(props.order, drag.id, drag.slot) : props.order)
  const columns = Math.max(20, props.columns)
  const cardW = cardWidth(props)
  const height = Math.max(TOP + TILE_ROWS, ...list.map(t => t.y + TILE_ROWS)) + 1
  const dragged = dragging ? list.find(t => t.id === drag.id) : undefined
  const counts = PLACES.map(([place]) => props.blocks.filter(b => (props.place[b.id] ?? 'dashboard') === place).length)
  const ghostW = dragged?.w ?? 20
  const ghostX = dragging ? Math.max(0, Math.min(drag.x - drag.offX, columns - ghostW)) : 0
  const ghostY = dragging ? Math.max(0, drag.y - drag.offY) : 0
  return (
    <Box position="relative" width={columns} height={height}>
      {PLACES.map(([, name], i) => {
        const lit = i === target
        return (
          <Box position="absolute" top={0} left={i * cardW} width={cardW} height={STRIP_ROWS} borderStyle={lit ? 'bold' : 'round'} {...(lit ? { borderColor: 'claude' } : { borderDimColor: true })}>
            <Text wrap="truncate-end" {...(lit ? { color: 'claude', bold: true } : {})}>
              {name} <Text dimColor>{String(counts[i])}</Text>
            </Text>
          </Box>
        )
      })}
      {list.map(t => {
        // The dragged tile leaves a dim outline where it would land (or where it was, over the strip).
        if (dragging && t.id === drag.id) {
          return (
            <Box position="absolute" top={t.y} left={t.x} width={t.w} height={TILE_ROWS} borderStyle="round" borderDimColor>
              <Text dimColor wrap="truncate-end">
                {onStrip || !grid ? t.title : '·'}
              </Text>
            </Box>
          )
        }
        const chosen = t.id === props.selected
        const lit = !dragging && t.id === hover
        return (
          <Box position="absolute" top={t.y} left={t.x} width={t.w} height={TILE_ROWS} borderStyle="round" {...(chosen ? { borderColor: 'claude' } : lit ? {} : { borderDimColor: true })}>
            <Text wrap="truncate-end" {...(chosen ? { color: 'claude', bold: true } : {})}>
              {t.title} <Text dimColor>{placeName(props.place[t.id])}</Text>
            </Text>
          </Box>
        )
      })}
      {dragging && dragged && (
        <Box position="absolute" top={ghostY} left={ghostX} width={ghostW} height={TILE_ROWS} borderStyle="bold" borderColor="claude">
          <Text wrap="truncate-end" bold color="claude">
            {dragged.title}
            {onStrip ? ` → ${PLACES[target]?.[1] ?? ''}` : ''}
          </Text>
        </Box>
      )}
    </Box>
  )
}

export default LayoutClient
