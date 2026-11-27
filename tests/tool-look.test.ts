import { expect, mock, test } from 'claude-code/testing'
import type { On, Register } from 'claude-code'

const LOOK_TOOL = 'mcp__cccustomized__look'

// A second visual mod, driven through pretend tools; it reports what it gets back through $.ui.log.
const other: Register = on => {
  on('tool.call', { tool: 'OtherSet' as never }, async ($, e) => {
    await $.theme.set((e as unknown as { args: never }).args)
    return { result: 'set' }
  })
  on('tool.call', { tool: 'OtherUsesLook' as never }, async $ => {
    const ran = await $.tool.call({ tool: 'mcp__cccustomized__look', action: 'reset' } as never)
    $.ui.log(`other got ${JSON.stringify(ran)}`)
    return { result: 'done' }
  })
}
const WITH_OTHER = { plugins: [{ name: 'other-mod', register: other }] }

type Seen = { op: 'set' | 'clear'; by: string; args?: Record<string, unknown> }

const engine = (on: On, store: Record<string, unknown> = {}) => {
  const seen: Seen[] = []
  const registered: { name: string; description: string }[] = []
  const logs: string[] = []
  const stored = { ...store }
  on('store.get', (_, e) => ({ value: stored[(e as { key: string }).key] }) as never)
  on('store.set', (_, e) => {
    const { key, value } = e as unknown as { key: string; value: unknown }
    stored[key] = value
    return { value: undefined } as never
  })
  on('store.delete', (_, e) => {
    delete stored[(e as { key: string }).key]
    return { value: undefined } as never
  })
  on('store.keys', () => ({ value: Object.keys(stored) }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.register', (_, e) => {
    registered.push(e as never)
    return { value: { tool: `mcp__cccustomized__${(e as { name: string }).name}` } } as never
  })
  on('ui.log', (_, e) => {
    logs.push(String((e as { text?: string }).text))
    return { value: undefined } as never
  })
  on('theme.set', (_, e, next) => {
    seen.push({ op: 'set', by: next.origin.plugin, args: e as unknown as Record<string, unknown> })
    return { value: { isDrawn: true, requestId: 't' } }
  })
  on('theme.clear', (_, e, next) => {
    seen.push({ op: 'clear', by: next.origin.plugin })
    return { value: { isDrawn: false, reason: 'cleared' } }
  })
  return { seen, registered, logs, stored }
}

type $T = { session: { start: (e: never) => Promise<unknown> }; tool: { call: (e: never) => Promise<unknown> } }
const start = ($: $T) => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as never)
const look = async ($: $T, input: Record<string, unknown>) =>
  (await $.tool.call({ tool: LOOK_TOOL, ...input } as never)) as { result?: string; isError?: true }

test('get on first run answers defaults, presets and scenes', async ($, on) => {
  engine(on)
  await start($)
  const ran = await look($, { action: 'get' })
  const answer = JSON.parse(String(ran.result))
  expect(answer).toMatchObject({ look: null, controlledBy: [], pending: false })
  expect(answer.presets).toHaveLength(34)
  expect(answer.scenes).toEqual(['ccc-aurora', 'ccc-tide', 'ccc-drift', 'ccc-custom'])
})

test('set applies and stores; merge keeps what was there', async ($, on) => {
  const { seen, stored } = engine(on)
  await start($)
  expect((await look($, { action: 'set', look: { v: 1, preset: 'ocean' } })).isError).toBeUndefined()
  expect(seen.at(-1)).toMatchObject({ op: 'set', by: 'cccustomized', args: { colors: { label: 'Ocean' } } })
  await look($, { action: 'set', look: { v: 1, style: { Text: { fontSize: 15 } } }, merge: true })
  expect(stored.look).toEqual({ v: 1, preset: 'ocean', style: { Text: { fontSize: 15 } } })
})

test('set without merge replaces the stored look', async ($, on) => {
  const { stored } = engine(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  await look($, { action: 'set', look: { v: 1, preset: 'forest' }, merge: false })
  expect(stored.look).toEqual({ v: 1, preset: 'forest' })
})

test('a bad look is refused with its field, and the old one stays', async ($, on) => {
  const { stored } = engine(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  const ran = await look($, { action: 'set', look: { v: 1, style: { Text: { fontSize: 99 } } } })
  expect(ran).toMatchObject({ isError: true, result: expect.stringContaining('11–28') })
  expect(stored.look).toEqual({ v: 1, preset: 'ocean' })
})

test('a palette Desktop would not paint is refused and nothing is stored', async ($, on) => {
  const { stored } = engine(on)
  await start($)
  const ran = await look($, {
    action: 'set',
    look: { v: 1, colors: { dark: { anchors: { 'surface-0': '#101010', 'surface-3': '#f0f0f0', 'text-primary': '#ffffff' } } } },
  })
  expect(ran).toMatchObject({ isError: true, result: expect.stringContaining("Desktop won't paint") })
  expect(stored.look).toBeUndefined()
})

test('a mod caller cannot use the look tool', WITH_OTHER, async ($, on) => {
  const { logs } = engine(on)
  await start($)
  await $.tool.call({ tool: 'OtherUsesLook' } as never)
  expect(logs.join('\n')).toContain('only Claude')
  expect(logs.join('\n')).toContain('"isError":true')
})

test('both tool descriptions stay under 4096 characters, all the model reads', async ($, on) => {
  const { registered } = engine(on)
  await start($)
  for (const name of ['look', 'blocks']) {
    const tool = registered.find(t => t.name === name)
    expect({ name, short: (tool?.description.length ?? 99999) < 4096 }).toEqual({ name, short: true })
  }
})

test('under their scene, set is saved as pending and nothing is sent', WITH_OTHER, async ($, on) => {
  const { seen, stored } = engine(on)
  await start($)
  await $.tool.call({ tool: 'OtherSet', args: { backdrop: { scene: 'lagoon' }, colors: { v: 1, label: 'Theirs', inputs: {} } } } as never)
  const before = seen.length
  const ran = await look($, { action: 'set', look: { v: 1, preset: 'ocean' } })
  expect(ran.result).toContain('other-mod')
  expect(seen).toHaveLength(before)
  expect(stored.look).toEqual({ v: 1, preset: 'ocean' })
  expect(JSON.parse(String((await look($, { action: 'get' })).result))).toMatchObject({ pending: true })
})

test('apply_now replaces their background and keeps their other attributes', WITH_OTHER, async ($, on) => {
  const { seen } = engine(on, { look: { v: 1, preset: 'ocean', style: { Text: { fontSize: 15 } } } })
  await start($)
  await $.tool.call({ tool: 'OtherSet', args: { backdrop: { scene: 'lagoon' }, overrideColorScheme: 'dark' } } as never)
  await look($, { action: 'apply_now' })
  const last = seen.at(-1)
  expect(last).toMatchObject({ op: 'set', by: 'cccustomized', args: { style: { Text: { fontSize: 15 } }, overrideColorScheme: 'dark' } })
  expect(last?.args?.backdrop).toBeUndefined()
})

test('reset with no other mod clears the theme and forgets the look', async ($, on) => {
  const { seen, stored } = engine(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  await look($, { action: 'reset' })
  expect(seen.at(-1)).toMatchObject({ op: 'clear', by: 'cccustomized' })
  expect(stored.look).toBeUndefined()
})

test('reset with another mod keeps exactly theirs', WITH_OTHER, async ($, on) => {
  const { seen } = engine(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  const theirs = { colors: { v: 1, label: 'Theirs', inputs: {} } }
  await $.tool.call({ tool: 'OtherSet', args: theirs } as never)
  await look($, { action: 'reset' })
  expect(seen.at(-1)).toEqual({ op: 'set', by: 'cccustomized', args: theirs })
})

test('an unknown action is refused', async ($, on) => {
  engine(on)
  await start($)
  expect(await look($, { action: 'paint' })).toMatchObject({ isError: true })
})

// Review finding 3: once Apply now replaced their background, later changes apply at once.
test('after apply now, a later set applies straight away', WITH_OTHER, async ($, on) => {
  const { seen } = engine(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  await $.tool.call({ tool: 'OtherSet', args: { backdrop: { scene: 'lagoon' } } } as never)
  await look($, { action: 'apply_now' })
  const before = seen.length
  const ran = await look($, { action: 'set', look: { v: 1, preset: 'forest' }, merge: false })
  expect(ran.result).toContain('Applied')
  expect(seen.length).toBe(before + 1)
})
