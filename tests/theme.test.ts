import { expect, mock, test } from 'claude-code/testing'
import type { On, Register } from 'claude-code'

import type { Look } from '../types'
import { world, start as begin } from './helpers'

// A second visual mod, driven by the test through two pretend tools.
const other: Register = on => {
  on('tool.call', { tool: 'OtherSet' as never }, async ($, e) => {
    await $.theme.set((e as unknown as { args: never }).args)
    return { result: 'set' }
  })
  on('tool.call', { tool: 'OtherClear' as never }, async $ => {
    await $.theme.clear()
    return { result: 'cleared' }
  })
}
const WITH_OTHER = { plugins: [{ name: 'other-mod', register: other }] }

type Seen = { op: 'set' | 'clear'; by: string; args?: Record<string, unknown> }

const engine = (on: On, store?: Record<string, unknown>) => {
  const seen: Seen[] = []
  mock.store(on, store ?? {})
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('theme.set', (_, e, next) => {
    seen.push({ op: 'set', by: next.origin.plugin, args: e as unknown as Record<string, unknown> })
    return { value: { isDrawn: true, requestId: 't' } }
  })
  on('theme.clear', (_, e, next) => {
    seen.push({ op: 'clear', by: next.origin.plugin })
    return { value: { isDrawn: false, reason: 'cleared' } }
  })
  return seen
}
const start = ($: { session: { start: (e: never) => Promise<unknown> } }) =>
  $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as never)
const otherSet = ($: { tool: { call: (e: never) => Promise<unknown> } }, args: Record<string, unknown>) =>
  $.tool.call({ tool: 'OtherSet', args } as never)
const otherClear = ($: { tool: { call: (e: never) => Promise<unknown> } }) => $.tool.call({ tool: 'OtherClear' } as never)

// A palette Desktop paints: the paper preset under our own label.
const OURS = { v: 1, preset: 'paper', colors: { label: 'Ours' }, style: { Text: { fontSize: 16 } } }
const THEIR_COLORS = { v: 1, label: 'Theirs', inputs: {} }

test('a stored look is applied at session start', async ($, on) => {
  const seen = engine(on, { look: OURS })
  await start($)
  expect(seen).toHaveLength(1)
  expect(seen[0]).toMatchObject({ op: 'set', by: 'cccustomized', args: { style: { Text: { fontSize: 16 } }, colors: { label: 'Ours' } } })
})

test('their set fills gaps with ours, and theirs wins', WITH_OTHER, async ($, on) => {
  const seen = engine(on, { look: OURS })
  await start($)
  await otherSet($, { backdrop: { color: '#000000' }, style: { Text: { fontSize: 20 } } })
  expect(seen.at(-1)).toMatchObject({
    op: 'set',
    by: 'other-mod',
    args: { backdrop: { color: '#000000' }, style: { Text: { fontSize: 20 } }, colors: { label: 'Ours' } },
  })
})

test('their set is merged even before our session start ran', WITH_OTHER, async ($, on) => {
  const seen = engine(on, { look: OURS })
  await otherSet($, { backdrop: { color: '#000000' } })
  expect(seen.at(-1)).toMatchObject({ by: 'other-mod', args: { backdrop: { color: '#000000' }, colors: { label: 'Ours' } } })
})

test('their scene is never re-sent by us: our session start then sets nothing', WITH_OTHER, async ($, on) => {
  const seen = engine(on, { look: OURS })
  await otherSet($, { backdrop: { scene: 'lagoon' } })
  await start($)
  expect(seen).toHaveLength(1)
  expect(seen[0]).toMatchObject({ by: 'other-mod', args: { backdrop: { scene: 'lagoon' }, colors: { label: 'Ours' } } })
})

test('our set includes their non-scene attributes', WITH_OTHER, async ($, on) => {
  const seen = engine(on, { look: OURS })
  await otherSet($, { colors: THEIR_COLORS })
  await start($)
  expect(seen.at(-1)).toMatchObject({ by: 'cccustomized', args: { colors: { label: 'Theirs' }, style: { Text: { fontSize: 16 } } } })
})

test('their clear goes through, then ours is set again alone', WITH_OTHER, async ($, on) => {
  const seen = engine(on, { look: OURS })
  await start($)
  await otherSet($, { backdrop: { color: '#000000' } })
  await otherClear($)
  expect(seen.at(-2)).toMatchObject({ op: 'clear', by: 'other-mod' })
  expect(seen.at(-1)).toMatchObject({ op: 'set', by: 'cccustomized', args: { colors: { label: 'Ours' } } })
  expect(seen.at(-1)?.args?.backdrop).toBeUndefined()
})

test('three sets from them make three merged sets and nothing else', WITH_OTHER, async ($, on) => {
  const seen = engine(on, { look: OURS })
  await start($)
  for (const color of ['#000000', '#111111', '#222222']) await otherSet($, { backdrop: { color } })
  expect(seen.map(s => s.by)).toEqual(['cccustomized', 'other-mod', 'other-mod', 'other-mod'])
})

test('nothing stored: session start sets no theme', async ($, on) => {
  const seen = engine(on)
  await start($)
  expect(seen).toEqual([])
})

test('nothing stored: their set passes through unchanged', WITH_OTHER, async ($, on) => {
  const seen = engine(on)
  await otherSet($, { backdrop: { color: '#000000' } })
  expect(seen).toEqual([{ op: 'set', by: 'other-mod', args: { backdrop: { color: '#000000' } } }])
})

test('garbage in the store: session start sets no theme and does not throw', async ($, on) => {
  const seen = engine(on, { look: { v: 9, colors: 'red' } })
  await start($)
  expect(seen).toEqual([])
})

test('a sound the build refuses is dropped and the rest still set', async ($, on) => {
  const seen: Seen[] = []
  mock.store(on, { look: { ...OURS, sound: { ambience: { layers: [] } } } })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('theme.set', (_, e, next) => {
    if ('sound' in (e as object)) throw new Error('sound: out of range')
    seen.push({ op: 'set', by: next.origin.plugin, args: e as unknown as Record<string, unknown> })
    return { value: { isDrawn: true, requestId: 't' } }
  })
  await start($)
  expect(seen).toHaveLength(1)
  expect(seen[0]?.args).toMatchObject({ style: { Text: { fontSize: 16 } } })
})

// Review finding 1: a look the app refused must never ride along in another mod's call.
test('a sound the app refuses is not stored, and their next set still succeeds', WITH_OTHER, async ($, on) => {
  const { seen, stored } = world(on, { look: { ...OURS, sound: { ambience: { layers: [{ drone: 1 }] } } } }, {
    refuse: args => ('sound' in args ? 'sound: out of range' : undefined),
  })
  await begin($)
  expect((stored.look as Look).sound).toBeUndefined()
  expect(Object.keys(stored.verified as object).sort()).toEqual(['colors', 'style'])
  await otherSet($, { backdrop: { color: '#000000' } })
  expect(seen.at(-1)).toMatchObject({ by: 'other-mod', args: { backdrop: { color: '#000000' }, colors: { label: 'Ours' } } })
  expect(seen.at(-1)?.args?.sound).toBeUndefined()
})

test('before the app ever accepted ours, their set gets our colours but not our style', WITH_OTHER, async ($, on) => {
  const seen = engine(on, { look: OURS })
  await otherSet($, { backdrop: { color: '#000000' } })
  expect(seen[0]).toMatchObject({ by: 'other-mod', args: { backdrop: { color: '#000000' }, colors: { label: 'Ours' } } })
  expect(seen[0]?.args?.style).toBeUndefined()
})

// ── Review fixes (Task 12) ───────────────────────────────────────────────────────────────────────

// Important 1: a pending style the app never accepted must not ride along in their call.
test('a pending style the app would refuse never rides along in their set', WITH_OTHER, async ($, on) => {
  const { seen } = world(on, { look: OURS }, {
    refuse: args => ((args.style as { Text?: { fontSize?: number } } | undefined)?.Text?.fontSize === 20 ? 'style: refused' : undefined),
  })
  await begin($)
  await otherSet($, { backdrop: { scene: 'lagoon' } })
  await $.tool.call({ tool: 'mcp__cccustomized__look', action: 'set', look: { v: 1, style: { Text: { fontSize: 20 } } } } as never)
  await otherSet($, { backdrop: { scene: 'lagoon' } })
  expect(seen.at(-1)).toMatchObject({ by: 'other-mod', args: { backdrop: { scene: 'lagoon' }, colors: { label: 'Ours' } } })
  expect((seen.at(-1)?.args?.style as { Text?: { fontSize?: number } } | undefined)?.Text?.fontSize).not.toBe(20)
})

// Important 2: with a scene mod first, our colours still show, and the change waits as pending.
test('their scene before our first start: our colours ride along and our look waits as pending', WITH_OTHER, async ($, on) => {
  const { seen } = world(on, { look: OURS })
  await otherSet($, { backdrop: { scene: 'lagoon' } })
  await begin($)
  expect(seen[0]).toMatchObject({ by: 'other-mod', args: { colors: { label: 'Ours' } } })
  const got = JSON.parse(String(((await $.tool.call({ tool: 'mcp__cccustomized__look', action: 'get' } as never)) as { result: string }).result))
  expect(got.pending).toBe(true)
})

test('apply now records what the app accepted, so their next set keeps our look', WITH_OTHER, async ($, on) => {
  const { seen } = world(on, { look: OURS })
  await otherSet($, { backdrop: { scene: 'lagoon' } })
  await begin($)
  await $.tool.call({ tool: 'mcp__cccustomized__look', action: 'apply_now' } as never)
  await otherSet($, { backdrop: { scene: 'lagoon' } })
  expect(seen.at(-1)).toMatchObject({ by: 'other-mod', args: { colors: { label: 'Ours' }, style: { Text: { fontSize: 16 } } } })
})

// Important 3: a refused style must not take a good sound with it.
test('a refused style is dropped alone: the sound stays', async ($, on) => {
  // A valid sound (the API's own example): the app checks sounds itself before anything else sees them.
  const sound = { ambience: { layers: [{ wave: 'pink', drone: true, gain: 0.3 }] } }
  const { stored } = world(on, { look: { ...OURS, sound } }, { refuse: args => ('style' in args ? 'style: refused' : undefined) })
  await begin($)
  expect((stored.look as Look).sound).toEqual(sound)
  expect((stored.look as Look).style).toBeUndefined()
})
