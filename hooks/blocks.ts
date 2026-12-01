import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Block, BlockData, BlockLayoutKind, Layout, Place, Source } from '../types'
import { applyLayoutAction, DEFAULT_LAYOUT, validateLayout } from './layout'
import { err, ok, type Result } from './result'
import { syncClock } from './sources'
import { refreshStatus } from './status'

// Blocks are data, never code. Everything a caller sends passes validateBlock / validateData here,
// and every write re-reads the store first so two sessions can't drop each other's blocks.

export const MAX_BLOCKS = 24
export const MAX_PER_MOD = 8
export const MAX_PROJECTS = 50
const ID = /^[a-z0-9-]{1,32}$/
const KINDS: readonly BlockLayoutKind[] = ['stat', 'list', 'progress', 'text']
const SOURCES: readonly Source[] = ['context', 'limits', 'cost', 'model', 'branch', 'turns', 'tools', 'clock', 'weather', 'manual']
const FIELDS = ['id', 'title', 'layout', 'source', 'data', 'perProject', 'owner', 'updatedAt']

const blocksAtom = atom({ plugin: 'cccustomized', key: 'blocks' } as const, [] as Block[], { shape: 'blocks-1' })
const layoutAtom = atom({ plugin: 'cccustomized', key: 'layout' } as const, DEFAULT_LAYOUT, { shape: 'layout-1' })
const projectDataAtom = atom({ plugin: 'cccustomized', key: 'projectData' } as const, {} as Record<string, BlockData>)

/** Claude and the person may change any block; a mod only its own. */
export const hasFullRights = (caller: string): boolean => caller === 'claude' || caller === 'person'
const canEdit = (caller: string, owner: string): boolean => hasFullRights(caller) || caller === owner

// Control characters out (newline and tab stay), before any length is measured.
const clean = (s: string): string => s.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')

const text = (v: unknown, path: string, max: number): Result<string> => {
  if (typeof v !== 'string') return err(`${path}: text`)
  const c = clean(v)
  return c.length > max ? err(`${path}: at most ${max} characters`) : ok(c)
}

export function validateData(_kind: BlockLayoutKind, data: unknown, path = 'data'): Result<BlockData> {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return err(`${path}: an object`)
  const out: BlockData = {}
  for (const [key, value] of Object.entries(data)) {
    if (key === 'value' || key === 'label') {
      const t = text(value, `${path}.${key}`, 64)
      if (!t.ok) return t
      out[key] = t.value
    } else if (key === 'text') {
      const t = text(value, `${path}.text`, 2000)
      if (!t.ok) return t
      out.text = t.value
    } else if (key === 'items') {
      if (!Array.isArray(value) || value.length > 20) return err(`${path}.items: a list of at most 20`)
      const items: string[] = []
      for (const [i, item] of value.entries()) {
        const t = text(item, `${path}.items[${i}]`, 200)
        if (!t.ok) return t
        items.push(t.value)
      }
      out.items = items
    } else if (key === 'progress') {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) return err(`${path}.progress: a number 0–1`)
      out.progress = value
    } else {
      return err(`${path}.${key}: not a known field (value, label, items, progress, text)`)
    }
  }
  return ok(out)
}

/** A block from outside, owned by `owner` (taken from the caller, never from the input). */
export function validateBlock(input: unknown, owner: string): Result<Block> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return err('block: an object')
  const o = input as Record<string, unknown>
  for (const key of Object.keys(o)) {
    if (!FIELDS.includes(key)) return err(`${key}: not a known field (id, title, layout, source, data, perProject)`)
  }
  if (typeof o.id !== 'string' || !ID.test(o.id)) return err('id: 1–32 of a-z, 0-9 and -')
  const title = text(o.title, 'title', 64)
  if (!title.ok) return title
  if (title.value.length === 0) return err('title: text of 1–64 characters')
  if (!KINDS.includes(o.layout as BlockLayoutKind)) return err(`layout: one of ${KINDS.join(', ')}`)
  if (!SOURCES.includes(o.source as Source)) return err(`source: one of ${SOURCES.join(', ')}`)
  if (o.perProject !== undefined && typeof o.perProject !== 'boolean') return err('perProject: true or false')
  let data: BlockData | undefined
  if (o.data !== undefined) {
    if (o.source !== 'manual') return err('data: only for source manual')
    const checked = validateData(o.layout as BlockLayoutKind, o.data)
    if (!checked.ok) return checked
    data = checked.value
  }
  return ok({
    id: o.id,
    title: title.value,
    layout: o.layout as BlockLayoutKind,
    source: o.source as Source,
    ...(data !== undefined ? { data } : {}),
    perProject: o.perProject === true,
    owner,
    updatedAt: 0,
  })
}

/** Stored blocks this version can use: invalid or duplicate entries dropped, at most 24. Never throws. */
export function loadBlocks(raw: unknown): Block[] {
  if (!Array.isArray(raw)) return []
  const out: Block[] = []
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue
    const { owner, updatedAt } = item as { owner?: unknown; updatedAt?: unknown }
    if (typeof owner !== 'string' || owner.length === 0) continue
    const checked = validateBlock(item, owner)
    if (!checked.ok || out.some(b => b.id === checked.value.id)) continue
    out.push({ ...checked.value, updatedAt: typeof updatedAt === 'number' && Number.isFinite(updatedAt) ? updatedAt : 0 })
    if (out.length === MAX_BLOCKS) break
  }
  return out
}

async function now($: EngineInterface): Promise<number> {
  return $.clock.now().catch(() => 0)
}

/** The folder whose per-project data shows: the repository root, or the working folder outside one. */
export async function projectRoot($: EngineInterface): Promise<string> {
  const cwd = await $.session.cwd()
  const repo = await $.vcs.detect({ path: cwd }).catch(() => null)
  return repo?.root ?? cwd
}
export const projectKey = (root: string): string => `project:${root}`

const asData = (raw: unknown): Record<string, BlockData> => {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  const out: Record<string, BlockData> = {}
  for (const [id, data] of Object.entries(raw)) {
    const checked = validateData('text', data)
    if (checked.ok) out[id] = checked.value
  }
  return out
}

/** This project's data for each per-project block. */
export async function readProjectData($: EngineInterface): Promise<Record<string, BlockData>> {
  return asData(await $.store.get(projectKey(await projectRoot($))))
}

async function writeProjectData($: EngineInterface, id: string, data: BlockData): Promise<void> {
  const root = await projectRoot($)
  const current = { ...asData(await $.store.get(projectKey(root))), [id]: data }
  await $.store.set(projectKey(root), current)
  const known = await $.store.get('projects')
  const roots = [root, ...(Array.isArray(known) ? known.filter((r): r is string => typeof r === 'string' && r !== root) : [])]
  for (const dropped of roots.slice(MAX_PROJECTS)) await $.store.delete(projectKey(dropped))
  await $.store.set('projects', roots.slice(0, MAX_PROJECTS))
  await update($, projectDataAtom, () => current)
  await refreshStatus($)
}

async function saveBlocks($: EngineInterface, list: Block[]): Promise<void> {
  await $.store.set('blocks', list)
  await update($, blocksAtom, () => list)
  await syncClock($)
  await refreshStatus($)
}

async function saveLayout($: EngineInterface, layout: Layout): Promise<void> {
  await $.store.set('layout', layout)
  await update($, layoutAtom, () => layout)
  await refreshStatus($)
}

/**
 * Applies one layout edit (a press or a drag) and saves it. The dashboard shows it at once from this session's
 * copy: each store call takes up to a second, so waiting for the save made every drop and press lag. The save
 * then applies the edit to the stored layout (another session may have changed it) and shows that.
 */
export async function changeLayout($: EngineInterface, action: unknown): Promise<Result<Layout>> {
  const shown = applyLayoutAction(await read($, layoutAtom), action, await read($, blocksAtom))
  if (shown.ok) await update($, layoutAtom, () => shown.value)
  const blocks = loadBlocks(await $.store.get('blocks'))
  const stored = validateLayout(await $.store.get('layout'), blocks)
  const changed = applyLayoutAction(stored, action, blocks)
  if (changed.ok) await saveLayout($, changed.value)
  else if (shown.ok) await update($, layoutAtom, () => stored)
  return changed
}

/** Puts a block in a place. */
export async function setPlace($: EngineInterface, id: string, place: Place): Promise<void> {
  const layout = validateLayout(await $.store.get('layout'), loadBlocks(await $.store.get('blocks')))
  layout.place[id] = place
  await saveLayout($, layout)
}

export async function upsertBlock($: EngineInterface, input: unknown, caller: string, place?: Place): Promise<Result<Block>> {
  const checked = validateBlock(input, caller)
  if (!checked.ok) return checked
  const list = loadBlocks(await $.store.get('blocks'))
  const existing = list.find(b => b.id === checked.value.id)
  const block: Block = { ...checked.value, updatedAt: await now($) }
  if (existing !== undefined) {
    if (!canEdit(caller, existing.owner)) return err(`block ${existing.id} belongs to ${existing.owner}`)
    block.owner = existing.owner
    list[list.indexOf(existing)] = block
  } else {
    if (list.length >= MAX_BLOCKS) return err(`at most ${MAX_BLOCKS} blocks; remove one first`)
    if (!hasFullRights(caller) && list.filter(b => b.owner === caller).length >= MAX_PER_MOD) {
      return err(`a code block may own at most ${MAX_PER_MOD} blocks`)
    }
    list.push(block)
  }
  if (block.perProject && block.data !== undefined) {
    await writeProjectData($, block.id, block.data)
    delete block.data
  }
  await saveBlocks($, list)
  if (place !== undefined || existing === undefined) await setPlace($, block.id, place ?? 'dashboard')
  return ok(block)
}

export async function removeBlock($: EngineInterface, id: string, caller: string): Promise<Result<true>> {
  const list = loadBlocks(await $.store.get('blocks'))
  const block = list.find(b => b.id === id)
  if (block === undefined) return err(`id: no block ${id}`)
  if (!canEdit(caller, block.owner)) return err(`block ${id} belongs to ${block.owner}`)
  await saveBlocks($, list.filter(b => b.id !== id))
  return ok(true)
}

export async function setBlockData($: EngineInterface, id: string, data: unknown, caller: string): Promise<Result<Block>> {
  const list = loadBlocks(await $.store.get('blocks'))
  const block = list.find(b => b.id === id)
  if (block === undefined) return err(`id: no block ${id}`)
  if (!canEdit(caller, block.owner)) return err(`block ${id} belongs to ${block.owner}`)
  if (block.source !== 'manual') return err('data: only for source manual')
  const checked = validateData(block.layout, data)
  if (!checked.ok) return checked
  if (block.perProject) {
    await writeProjectData($, id, checked.value)
    return ok(block)
  }
  const updated: Block = { ...block, data: checked.value, updatedAt: await now($) }
  list[list.indexOf(block)] = updated
  await saveBlocks($, list)
  return ok(updated)
}

/** Session start step: blocks, layout and this project's data into the atoms drawings read. */
export async function startBlocks($: EngineInterface): Promise<void> {
  const list = loadBlocks(await $.store.get('blocks'))
  await update($, blocksAtom, () => list)
  const layout = validateLayout(await $.store.get('layout'), list)
  await update($, layoutAtom, () => layout)
  const data = await readProjectData($).catch(() => ({}))
  await update($, projectDataAtom, () => data)
}
