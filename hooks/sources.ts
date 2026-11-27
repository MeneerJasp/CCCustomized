import { atom, read, update } from 'claude-code'
import type { EngineInterface, On, SessionMessage, Timer } from 'claude-code'

import type { Source, SourceValues } from '../types'

// The built-in block sources. Nothing here polls: values refresh at session start and at the end of
// each main turn, and the clock ticks once a minute only while a clock block exists.
const valuesAtom = atom({ plugin: 'cccustomized', key: 'values' } as const, { tools: 0, clock: 0 } as SourceValues)
// Where the tool count last read the transcript up to (a row's uuid), so each turn reads only its new rows.
const seenUpToAtom = atom({ plugin: 'cccustomized', key: 'seenUpTo' } as const, null as string | null)

const attempt = async <T>(get: () => Promise<T>): Promise<T | undefined> => {
  try {
    return await get()
  } catch {
    return undefined
  }
}

/** Reads every built-in source; one failing read leaves the others filled. */
export async function readSources($: EngineInterface, tools: number): Promise<SourceValues> {
  const values: SourceValues = { tools, clock: (await attempt(() => $.clock.now())) ?? 0 }
  const usage = await attempt(() => $.session.usage())
  if (usage !== undefined) {
    values.context = { percent: usage.context.percent, tokens: usage.context.tokens, window: usage.context.window }
    values.limits = usage.rateLimits.map(r => ({ kind: r.kind, percentUsed: r.percentUsed, resetsAt: r.resetsAt }))
    values.cost = usage.cost?.usd
  }
  values.model = await attempt(() => $.session.model())
  values.turns = await attempt(() => $.session.turns())
  const cwd = await attempt(() => $.session.cwd())
  if (cwd !== undefined) {
    const repo = await attempt(() => $.vcs.detect({ path: cwd }))
    if (repo !== undefined) values.branch = repo?.branch ?? null
  }
  return JSON.parse(JSON.stringify(values)) as SourceValues
}

const LIMIT_NAMES: Record<string, string> = { five_hour: '5h', seven_day: '7d', spend_limit: 'spend' }
const pad = (n: number) => String(n).padStart(2, '0')

/** A source as the words a block shows: its value, its label, and a 0–1 fill where it has one. */
export function formatSource(source: Source, v: SourceValues): { value: string; label: string; progress?: number } {
  switch (source) {
    case 'context':
      return v.context?.percent === undefined
        ? { value: '—', label: 'context' }
        : { value: `${Math.round(v.context.percent)}%`, label: 'context', progress: v.context.percent / 100 }
    case 'limits': {
      if (!v.limits?.length) return { value: '—', label: 'usage limits' }
      const value = v.limits.map(l => `${LIMIT_NAMES[l.kind] ?? l.kind} ${Math.round(l.percentUsed)}%`).join(' · ')
      return { value, label: 'usage limits', progress: Math.min(1, Math.max(...v.limits.map(l => l.percentUsed)) / 100) }
    }
    case 'cost':
      return { value: v.cost === undefined ? '—' : `$${v.cost.toFixed(2)}`, label: 'session cost' }
    case 'model':
      return { value: v.model ?? '—', label: 'model' }
    case 'branch':
      return { value: v.branch === null ? 'no repo' : (v.branch ?? '—'), label: 'branch' }
    case 'turns':
      return { value: v.turns === undefined ? '—' : String(v.turns), label: 'turns' }
    case 'tools':
      return { value: String(v.tools), label: 'tool calls' }
    case 'clock': {
      const d = new Date(v.clock)
      return { value: `${pad(d.getHours())}:${pad(d.getMinutes())}`, label: 'time' }
    }
    default:
      return { value: '', label: '' }
  }
}

/** Tool uses in the rows after `after` (all rows the first time), and the newest row's uuid. */
async function countToolUses($: EngineInterface, after: string | null): Promise<{ count: number; upTo: string | null }> {
  const rows = (after === null ? await $.session.messages() : await $.session.messages({ after })) as unknown
  if (!Array.isArray(rows)) {
    // The anchor fell out of reach (a compaction): start again from the newest row without counting.
    const tail = (await $.session.messages({ last: 1 })) as SessionMessage[]
    return { count: 0, upTo: tail.at(-1)?.uuid ?? null }
  }
  const list = rows as SessionMessage[]
  return { count: list.reduce((n, row) => n + row.toolUses.length, 0), upTo: list.at(-1)?.uuid ?? after }
}

/** Re-reads every source, keeping the running tool count. */
export async function refreshSources($: EngineInterface): Promise<void> {
  const prev = await read($, valuesAtom)
  const fresh = await readSources($, prev.tools)
  await update($, valuesAtom, () => fresh)
}

// shortcut: one module-level timer; a reload stops `every` timers and startSources re-checks, which is all this needs.
let clockTimer: Timer | undefined

async function tick($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  await update($, valuesAtom, v => ({ ...v, clock: now }))
}

/** Runs the one-minute clock only while some block shows the clock. Call after blocks change. */
export async function syncClock($: EngineInterface): Promise<void> {
  const blocks = await $.store.get('blocks')
  const wanted = Array.isArray(blocks) && blocks.some(b => typeof b === 'object' && b !== null && (b as { source?: unknown }).source === 'clock')
  if (wanted && clockTimer === undefined) clockTimer = $.clock.every(60_000, () => void tick($))
  if (!wanted && clockTimer !== undefined) {
    clockTimer.cancel()
    clockTimer = undefined
  }
}

/** Session start step. */
export async function startSources($: EngineInterface): Promise<void> {
  await refreshSources($)
  await syncClock($)
}

export function registerSources(on: On): void {
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined) return done
    const counted = await countToolUses($, await read($, seenUpToAtom))
    await update($, seenUpToAtom, () => counted.upTo)
    await update($, valuesAtom, v => ({ ...v, tools: v.tools + counted.count }))
    await refreshSources($)
    return done
  })
}
