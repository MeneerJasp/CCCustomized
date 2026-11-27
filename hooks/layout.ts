import type { Arrangement, Block, FreePos, Layout, Place, Size } from '../types'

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
