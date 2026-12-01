import { mock } from 'claude-code/testing'
import type { On, Register } from 'claude-code'

// Shared test plumbing: the world beneath the plugins, answered from memory the test can read back.

export type Seen = { op: 'set' | 'clear'; by: string; args?: Record<string, unknown> }

export const world = (
  on: On,
  store: Record<string, unknown> = {},
  opts: {
    root?: () => string | null
    rows?: (e: { after?: string; last?: number }) => unknown[]
    /** What the person has typed in the message box; empty when left out. */
    draft?: string
    /** Makes the fake app refuse a theme: return the refusal's message, or undefined to accept. */
    refuse?: (args: Record<string, unknown>) => string | undefined
    /** What the session's usage reads as; context 42% and no usage limits when left out. */
    usage?: Record<string, unknown>
  } = {},
) => {
  const seen: Seen[] = []
  const registered: { name: string; description: string }[] = []
  const logs: string[] = []
  const stored: Record<string, unknown> = JSON.parse(JSON.stringify(store))
  const opened: string[] = []
  const closed: string[] = []
  const status: (string | undefined)[] = []
  const placed: string[] = []
  const commands: string[] = []
  on('store.get', (_, e) => ({ value: stored[(e as { key: string }).key] }) as never)
  on('store.set', (_, e) => {
    const { key, value } = e as unknown as { key: string; value: unknown }
    stored[key] = JSON.parse(JSON.stringify(value))
    return { value: undefined } as never
  })
  on('store.delete', (_, e) => {
    delete stored[(e as { key: string }).key]
    return { value: undefined } as never
  })
  on('store.keys', () => ({ value: Object.keys(stored) }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: opts.root?.() ?? '/work' }) as never)
  on('vcs.detect', () => {
    const root = opts.root?.() ?? '/work'
    return { vcs: 'git', root, mainRoot: null, revision: null, branch: 'main', defaultBranch: 'main', remote: null } as never
  })
  on('session.usage', () => ({ value: opts.usage ?? { startedAt: 0, context: { window: 200000, percent: 42 }, rateLimits: [] } }) as never)
  on('session.model', () => ({ value: 'claude-test' }) as never)
  on('session.turns', () => ({ value: 1 }) as never)
  // As the app does: rows carry a uuid only on a read that names `last` or `after`.
  on('session.messages', (_, e) => {
    const ask = (e ?? {}) as { after?: string; last?: number }
    const rows = (opts.rows?.(ask) ?? []) as Record<string, unknown>[]
    const ranged = ask.after !== undefined || ask.last !== undefined
    return { value: ranged ? rows : rows.map(({ uuid: _uuid, ...row }) => row) } as never
  })
  on('turn.complete', () => ({ text: '' }) as never)
  on('tool.register', (_, e) => {
    registered.push(e as never)
    return { value: { tool: `mcp__cccustomized__${(e as { name: string }).name}` } } as never
  })
  on('command.register', (_, e) => {
    commands.push((e as { name: string }).name)
    return { value: { command: (e as { name: string }).name } } as never
  })
  on('ui.open', (_, e) => {
    opened.push((e as { id: string }).id)
    return { value: { isPlaced: true } } as never
  })
  on('ui.close', (_, e) => {
    closed.push((e as { id: string }).id)
    return { value: undefined } as never
  })
  // As the desktop app does: it draws no placed rows. `placed` records every ask.
  on('ui.place', (_, e) => {
    placed.push((e as { id: string }).id)
    return { value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } } as never
  })
  on('prompt.read', () => ({ value: { text: opts.draft ?? '', cursor: (opts.draft ?? '').length } }) as never)
  on('ui.status', (_, e) => {
    status.push((e as { text?: string }).text)
    return { value: undefined } as never
  })
  on('ui.log', (_, e) => {
    logs.push(String((e as { text?: string }).text))
    return { value: undefined } as never
  })
  on('theme.set', (_, e, next) => {
    const refusal = opts.refuse?.(e as unknown as Record<string, unknown>)
    if (refusal !== undefined) throw new Error(refusal)
    seen.push({ op: 'set', by: next.origin.plugin, args: e as unknown as Record<string, unknown> })
    return { value: { isDrawn: true, requestId: 't' } }
  })
  on('theme.clear', (_, e, next) => {
    seen.push({ op: 'clear', by: next.origin.plugin })
    return { value: { isDrawn: false, reason: 'cleared' } }
  })
  return { seen, registered, logs, stored, opened, closed, status, placed, commands }
}

type Engine$ = { session: { start: (e: never) => Promise<unknown> }; tool: { call: (e: never) => Promise<unknown> } }

export const start = ($: Engine$) => $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true } as never)

export type ToolAnswer = { result?: string; isError?: true }

export const blocks = async ($: Engine$, input: Record<string, unknown>) =>
  (await $.tool.call({ tool: 'mcp__cccustomized__blocks', ...input } as never)) as ToolAnswer

/** A code-block mod named `code-mod`: the test drives it with `$.tool.call({ tool: 'Mod', args })`; it logs what it got. */
export const codeMod: Register = on => {
  on('tool.call', { tool: 'Mod' as never }, async ($, e) => {
    const ran = await $.tool.call({ tool: 'mcp__cccustomized__blocks', ...(e as unknown as { args: object }).args } as never)
    $.ui.log(`mod got ${JSON.stringify(ran)}`)
    return { result: 'done' }
  })
}
export const WITH_MOD = { plugins: [{ name: 'code-mod', register: codeMod }] }
export const asMod = ($: Engine$, args: Record<string, unknown>) => $.tool.call({ tool: 'Mod', args } as never)

export const stat = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Block ${id}`,
  layout: 'stat',
  source: 'manual',
  data: { value: '1' },
  ...extra,
})

type Surface = 'terminal' | 'desktop' | 'vscode' | 'mobile'

/**
 * /customize's output row in the conversation (studio-<n> is the nth run), as a surface asks to draw it: the
 * app hands the text with the names of the plugins hooking the command in front (seen live on desktop).
 */
export const studioRow = <S extends Surface>(id: string, surface: S, columns = 100, command = 'customize') =>
  ({
    plugin: 'cccustomized',
    surface,
    component: 'CommandOutput',
    requestId: `row-${id}`,
    props: { command, args: '', text: `cccustomized+other: Theme studio ${id.replace('studio-', '')}`, isErrored: false },
    viewport: { columns, rows: 60 },
  }) as const

export const customize = ($: { command: { run: (e: never) => Promise<unknown> } }) =>
  $.command.run({ command: 'customize', args: '', origin: { kind: 'person' }, presentation: { isFullscreen: true, columns: 120 } } as never)

/**
 * Opens the studio the way a person does (/customize, drawn in its output row) and mounts that row.
 * `full` also opens Show all, Filter and •••, so every key is on screen.
 */
export async function openStudio<S extends Surface = 'desktop'>(
  $: { command: { run: (e: never) => Promise<unknown> }; ui: { mount: (t: never) => Promise<unknown> } },
  opts: { surface?: S; columns?: number; full?: boolean; id?: string } = {},
) {
  await customize($)
  const ui = (await $.ui.mount(studioRow(opts.id ?? 'studio-1', (opts.surface ?? 'desktop') as S, opts.columns ?? 100) as never)) as {
    press: (t: { key: string }) => Promise<unknown>
    input: (t: { key: string; text: string; kind?: 'change' | 'submit' }) => Promise<unknown>
    select: (t: { key: string; value: string }) => Promise<unknown>
    find: (q: Record<string, unknown>) => Promise<{ key: string | undefined; props: Record<string, unknown>; text: string } | undefined>
    findAll: (q: Record<string, unknown>) => Promise<{ key: string | undefined; props: Record<string, unknown>; text: string }[]>
    unmount: () => Promise<void>
  }
  if (opts.full) {
    await ui.press({ key: 'show-all' })
    await ui.press({ key: 'section:filter' })
    await ui.press({ key: 'section:more' })
  }
  return ui
}
