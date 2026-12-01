import type { Arrangement, Block, FreePos, Layout, Place, Size } from '../types'
import { err, ok, type Result } from './result'

export const PLACES: readonly Place[] = ['dashboard', 'float', 'band', 'status']
export const ARRANGEMENTS: readonly Arrangement[] = ['col1', 'col2', 'col3', 'list', 'free']
export const SIZES: readonly Size[] = ['S', 'M', 'Wide']

export const DEFAULT_LAYOUT: Layout = { v: 1, arrangement: 'col2', order: [], place: {}, size: {}, free: {} }

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}

const isFree = (v: unknown): v is FreePos => {
  const p = record(v)
  return [p.x, p.y, p.w].every(n => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 500)
}

/**
 * A stored layout made consistent with the blocks: unknown ids dropped, missing ones added in order,
 * every block given a place (dashboard) and a size (M). Anything unusable falls back to the default. Never throws.
 */
export function validateLayout(raw: unknown, blocks: Block[]): Layout {
  const ids = blocks.map(b => b.id)
  const o = record(raw)
  const valid = o.v === 1
  const arrangement = valid && ARRANGEMENTS.includes(o.arrangement as Arrangement) ? (o.arrangement as Arrangement) : 'col2'
  const kept = valid && Array.isArray(o.order) ? [...new Set(o.order.filter((id): id is string => typeof id === 'string' && ids.includes(id)))] : []
  const order = [...kept, ...ids.filter(id => !kept.includes(id))]
  const places = valid ? record(o.place) : {}
  const sizes = valid ? record(o.size) : {}
  const frees = valid ? record(o.free) : {}
  const layout: Layout = { v: 1, arrangement, order, place: {}, size: {}, free: {} }
  for (const id of ids) {
    layout.place[id] = PLACES.includes(places[id] as Place) ? (places[id] as Place) : 'dashboard'
    layout.size[id] = SIZES.includes(sizes[id] as Size) ? (sizes[id] as Size) : 'M'
    if (isFree(frees[id])) layout.free[id] = { x: frees[id].x, y: frees[id].y, w: frees[id].w }
  }
  return layout
}

export const DASHBOARD = 'cccustomized-dashboard'
export const FLOAT = 'cccustomized-float'

/** Where a block sits in Free before it was ever moved: stacked down the left. */
export const defaultFree = (index: number): FreePos => ({ x: 0, y: index * 4, w: 24 })

/** A Free position kept inside a pane of `columns` × `rows` cells, at least 10 wide. */
export function clampFree(pos: FreePos, columns: number, rows: number): FreePos {
  const w = Math.max(1, Math.min(Math.max(pos.w, 10), columns))
  return { x: Math.max(0, Math.min(pos.x, columns - w)), y: Math.max(0, Math.min(pos.y, rows - 3)), w }
}

/**
 * Free spots that never cover each other: in order, a spot overlapping an earlier one moves down below it.
 * `height` is how many rows a block takes.
 */
export function stackFree(spots: FreePos[], height = 5): FreePos[] {
  const out: FreePos[] = []
  for (const spot of spots) {
    let p = { ...spot }
    for (let moved = true; moved; ) {
      moved = false
      for (const q of out) {
        if (p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + height && q.y < p.y + height) {
          p = { ...p, y: q.y + height }
          moved = true
        }
      }
    }
    out.push(p)
  }
  return out
}

const isIndex = (n: unknown, max: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= max

/** One edit to the layout, from a press or a drag: checked against the blocks there are. */
export function applyLayoutAction(layout: Layout, action: unknown, blocks: Block[]): Result<Layout> {
  const a = record(action) as Partial<Record<string, unknown>>
  const next: Layout = JSON.parse(JSON.stringify(layout))
  const known = (id: unknown): id is string => typeof id === 'string' && blocks.some(b => b.id === id)
  switch (a.kind) {
    case 'arrange':
      if (!ARRANGEMENTS.includes(a.arrangement as Arrangement)) return err(`arrangement: one of ${ARRANGEMENTS.join(', ')}`)
      next.arrangement = a.arrangement as Arrangement
      return ok(next)
    case 'place':
      if (!known(a.id)) return err('id: no such block')
      if (!PLACES.includes(a.place as Place)) return err(`place: one of ${PLACES.join(', ')}`)
      next.place[a.id] = a.place as Place
      return ok(next)
    case 'size':
      if (!known(a.id)) return err('id: no such block')
      if (!SIZES.includes(a.size as Size)) return err(`size: one of ${SIZES.join(', ')}`)
      next.size[a.id] = a.size as Size
      return ok(next)
    case 'move': {
      if (!known(a.id)) return err('id: no such block')
      if (!isIndex(a.x, 500) || !isIndex(a.y, 500)) return err('x, y: whole numbers 0–500')
      next.free[a.id] = { x: a.x, y: a.y, w: next.free[a.id]?.w ?? 24 }
      return ok(next)
    }
    case 'reorder': {
      if (!known(a.id)) return err('id: no such block')
      if (!isIndex(a.index, next.order.length - 1)) return err('index: a position in the order')
      const rest = next.order.filter(id => id !== a.id)
      rest.splice(a.index, 0, a.id)
      next.order = rest
      return ok(next)
    }
    default:
      return err('kind: one of arrange, place, size, move, reorder')
  }
}
