import { atom, read, update } from 'claude-code'
import type { EngineInterface, On, SessionMessage, Timer } from 'claude-code'

import type { GitNow, Source, SourceValues, Trends } from '../types'
import { cheer, worthCheering } from './cheer'
import { pushHistory } from './context-card'
import { syncWeather } from './forecast'
import { pushReading } from './spark'
import { refreshStatus } from './status'

// The built-in block sources. Nothing here polls: values refresh at session start and at the end of
// each main turn, and the clock ticks once a minute only while a clock block exists.
const valuesAtom = atom({ plugin: 'cccustomized', key: 'values' } as const, { tools: 0, clock: 0 } as SourceValues)
// Where the tool count last read the transcript up to (a row's uuid), so each turn reads only its new rows.
const seenUpToAtom = atom({ plugin: 'cccustomized', key: 'seenUpTo' } as const, null as string | null)
// The context percent after each refresh, for the context card's trend and estimate.
const historyAtom = atom({ plugin: 'cccustomized', key: 'contextHistory' } as const, [] as number[])
// The session cost and tool count after each refresh, for the cost and tool cards' per-turn bars.
const trendsAtom = atom({ plugin: 'cccustomized', key: 'trends' } as const, { cost: [], tools: [] } as Trends)
const busyAtom = atom({ plugin: 'cccustomized', key: 'busy' } as const, 0)
// While Claude waits for the person (a question, or a permission prompt), Live backgrounds glow along the bottom.
const waitAtom = atom({ plugin: 'cccustomized', key: 'waiting' } as const, false)
// Whether the person turned that glow off (auto.ts setGlow), known from the session's start.
const glowOffAtom = atom({ plugin: 'cccustomized', key: 'glowOff' } as const, null as boolean | null)

/** The notifications that mean Claude is waiting for the person to answer something. */
const WAITS = ['permission_prompt', 'elicitation_dialog']

/** Whether the background should glow while Claude waits for the person. */
async function glows($: EngineInterface): Promise<boolean> {
  let off = await read($, glowOffAtom)
  if (off === null) {
    const auto = await $.store.get('auto')
    off = typeof auto === 'object' && auto !== null && (auto as { glow?: unknown }).glow === false
    const known = off
    await update($, glowOffAtom, () => known)
  }
  return !off
}

/** Claude waits for the person now (true), or the person answered (false). */
async function waiting($: EngineInterface, now: boolean): Promise<void> {
  if (now && !(await glows($))) return
  if ((await read($, waitAtom)) !== now) await update($, waitAtom, () => now)
}

const attempt = async <T>(get: () => Promise<T>): Promise<T | undefined> => {
  try {
    return await get()
  } catch {
    return undefined
  }
}

/** The git copy at `root`: files changed and commits not pushed yet, as the app's own git status gives them. */
async function gitNow($: EngineInterface, root: string): Promise<GitNow | undefined> {
  const got = await $.vcs.status({ path: root })
  if (got.unknown !== undefined) return undefined
  const count = (...states: string[]) => got.changes.filter(c => states.includes(c.state)).length
  return { changed: count('modified', 'added', 'deleted'), untracked: count('untracked'), conflicts: count('conflict'), unpushed: got.unpublished }
}

/** Reads every built-in source, the git copy's state only with `git`; one failing read leaves the others filled. */
export async function readSources($: EngineInterface, tools: number, git = false): Promise<SourceValues> {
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
    if (git && repo?.vcs === 'git') values.git = await attempt(() => gitNow($, repo.root))
  }
  return JSON.parse(JSON.stringify(values)) as SourceValues
}

/**
 * Tool uses in the rows after `after`, and the newest row's uuid. Rows carry a uuid only on a read that names
 * `last` or `after`, so with no anchor yet (a session that started empty) it reads by `last`, once.
 */
async function countToolUses($: EngineInterface, after: string | null): Promise<{ count: number; upTo: string | null }> {
  const rows = (after === null ? await $.session.messages({ last: 4096 }) : await $.session.messages({ after })) as unknown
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
  // git status reads the whole copy: only while a branch block shows it.
  const fresh = await readSources($, prev.tools, await hasBlock($, 'branch'))
  // The weather is checked on its own timer (forecast.ts): kept as it was.
  if (prev.weather !== undefined) fresh.weather = prev.weather
  await update($, valuesAtom, () => fresh)
  const percent = fresh.context?.percent
  if (percent !== undefined) await update($, historyAtom, history => pushHistory(history, percent))
  await update($, trendsAtom, t => ({ cost: fresh.cost === undefined ? t.cost : pushReading(t.cost, fresh.cost), tools: pushReading(t.tools, fresh.tools) }))
  await refreshStatus($)
}

// shortcut: one module-level timer; a reload stops `every` timers and startSources re-checks, which is all this needs.
let clockTimer: Timer | undefined

async function tick($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  await update($, valuesAtom, v => ({ ...v, clock: now }))
  await refreshStatus($)
}

/** Runs the one-minute clock only while some block shows the clock, and the weather's checks only while one shows that. Call after blocks change. */
export async function syncClock($: EngineInterface): Promise<void> {
  const blocks = await $.store.get('blocks')
  syncWeather($, blocks)
  const wanted = Array.isArray(blocks) && blocks.some(b => typeof b === 'object' && b !== null && (b as { source?: unknown }).source === 'clock')
  if (wanted && clockTimer === undefined) clockTimer = $.clock.every(60_000, () => void tick($))
  if (!wanted && clockTimer !== undefined) {
    clockTimer.cancel()
    clockTimer = undefined
  }
}

async function hasBlock($: EngineInterface, source: Source): Promise<boolean> {
  const blocks = await $.store.get('blocks')
  return Array.isArray(blocks) && blocks.some(b => typeof b === 'object' && b !== null && (b as { source?: unknown }).source === source)
}

/** Anchors the tool count at the newest row, so each turn reads only what came after it. */
async function seedAnchor($: EngineInterface): Promise<void> {
  const tail = (await $.session.messages({ last: 1 })) as SessionMessage[]
  await update($, seenUpToAtom, () => tail.at(-1)?.uuid ?? null)
}

/** Session start step. */
export async function startSources($: EngineInterface): Promise<void> {
  await refreshSources($)
  await syncClock($)
  if (await hasBlock($, 'tools')) await seedAnchor($)
}

export function registerSources(on: On): void {
  // While Claude works on one of this session's turns (not a subagent's), Live backgrounds liven.
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await update($, busyAtom, () => 1)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined) return done
    await update($, busyAtom, () => 0)
    await waiting($, false)
    // The transcript is read only while some block shows tool calls, and then only the new rows.
    if (await hasBlock($, 'tools')) {
      const counted = await countToolUses($, await read($, seenUpToAtom))
      await update($, seenUpToAtom, () => counted.upTo)
      await update($, valuesAtom, v => ({ ...v, tools: v.tools + counted.count }))
    }
    await refreshSources($)
    return done
  }).catch(($, e, next) => next(e))

  // A permission prompt or a question from an MCP server: Claude waits for the person. Their answer lets the call run
  // or end (PostToolUse, PostToolUseFailure), answers the server (ElicitationResult), or ends the turn.
  on('classic.Notification', async ($, e, next) => {
    const done = await next(e)
    if (WAITS.includes(e.notification_type)) await waiting($, true)
    return done
  }).catch(($, e, next) => next(e))
  on('classic.PostToolUse', async ($, e, next) => {
    await waiting($, false)
    // Tests that passed, a commit or a push: the background celebrates.
    if (e.tool_name === 'Bash' && worthCheering(e.tool_input, e.tool_response)) await cheer($)
    return next(e)
  }).catch(($, e, next) => next(e))
  on('classic.PostToolUseFailure', async ($, e, next) => {
    await waiting($, false)
    return next(e)
  }).catch(($, e, next) => next(e))
  on('classic.ElicitationResult', async ($, e, next) => {
    await waiting($, false)
    return next(e)
  }).catch(($, e, next) => next(e))
  on('prompt.submit', async ($, e, next) => {
    await waiting($, false)
    return next(e)
  }).catch(($, e, next) => next(e))
  // Claude's own questions wait for the person until they are answered.
  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    await waiting($, true)
    try {
      return await next(e)
    } finally {
      await waiting($, false).catch(() => undefined)
    }
  }).catch(($, e, next) => (next.called ? { deny: 'cccustomized: the question could not be shown.' } : next(e)))
}
