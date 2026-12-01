import { expect, mock, test } from 'claude-code/testing'
import { withBirds, withWeather } from '../hooks/backdrop'
import { BACKGROUNDS } from '../hooks/scene-library'
import type { Look } from '../types'
import type { On, Register } from 'claude-code'

import { openStudio, start as begin, world } from './helpers'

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
  expect(answer.themes).toHaveLength(34)
  expect(answer.themes[0]).toEqual({ id: 'fjord', name: 'Fjord', family: 'cool' })
  expect(answer.mine).toEqual([])
  expect(answer.backgrounds).toHaveLength(BACKGROUNDS.length)
  expect(answer.backgrounds[0]).toEqual({ name: 'Rippling tide', group: 'live', backdrop: { scene: 'ccc-live-tide' } })
  expect(answer.myBackgrounds).toEqual([])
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

// A pretend disk for $.fs: what was read is listed, so a test can say a file was never opened. The engine hands
// the hooks the platform's spelling of a path (backslashes on Windows), so paths are compared with forward slashes.
const disk = (on: On, files: Record<string, string>) => {
  const opened: string[] = []
  const at = (e: unknown) => (e as { path: string }).path.replace(/\\/g, '/')
  on('fs.stat', (_, e) => {
    const text = files[at(e)]
    if (text === undefined) throw new Error('ENOENT')
    return { value: { kind: 'file', size: text.length, mtimeMs: 0, isLink: false } } as never
  })
  on('fs.read', (_, e) => {
    opened.push(at(e))
    return { value: files[at(e)] } as never
  })
  return opened
}
const PHOTO = '<svg viewBox="0 0 320 200" xmlns="http://www.w3.org/2000/svg"><g id="ccc-photo"><rect width="320" height="200" fill="#336699"/></g></svg>'

test('a converted photo is given as a file: the tool reads it, applies it and keeps it in My backgrounds', async ($, on) => {
  const { stored } = engine(on)
  const opened = disk(on, { 'C:/photos/background.svg': PHOTO })
  await start($)
  const ran = await look($, { action: 'set', look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Landscape', svgFile: 'C:/photos/background.svg' } } })
  expect(ran.isError).toBeUndefined()
  expect(opened).toEqual(['C:/photos/background.svg'])
  expect(stored.look).toMatchObject({ backdrop: { scene: 'ccc-custom', name: 'Landscape', svg: PHOTO } })
  expect(stored.myScenes).toEqual([{ id: 'my-1', name: 'Landscape', svg: PHOTO }])
})

test('only .svg files are read, a missing one is named, and a drawing that is not pure vector is refused', async ($, on) => {
  const { stored } = engine(on, { look: { v: 1, preset: 'ocean' } })
  const opened = disk(on, { 'C:/keys/id_rsa': 'secret', 'C:/photos/bad.svg': '<svg viewBox="0 0 1 1"><image width="1" height="1"/></svg>' })
  await start($)
  const set = (backdrop: Record<string, unknown>) => look($, { action: 'set', look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'X', ...backdrop } } })
  expect(await set({ svgFile: 'C:/keys/id_rsa' })).toMatchObject({ isError: true, result: expect.stringContaining('.svg file') })
  expect(await set({ svgFile: 'C:/photos/gone.svg' })).toMatchObject({ isError: true, result: expect.stringContaining('no file at C:/photos/gone.svg') })
  expect(await set({ svgFile: 'C:/photos/bad.svg', svg: PHOTO })).toMatchObject({ isError: true, result: expect.stringContaining('not both') })
  expect(await set({ svgFile: 'C:/photos/bad.svg' })).toMatchObject({ isError: true, result: expect.stringContaining('<image>') })
  expect(opened).toEqual(['C:/photos/bad.svg'])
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

test('Claude can put weather and gulls on the photo in use: its My backgrounds entry changes, no copy is added', async ($, on) => {
  const photo = '<svg xmlns="http://www.w3.org/2000/svg"><svg id="ccc-photo" viewBox="0 0 320 200"><rect width="320" height="200" fill="#336699"/></svg><svg id="ccc-data" viewBox="0 0 255 10"><rect width="255" height="10"/></svg></svg>'
  const { stored } = engine(on, { look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Harbour', svg: photo } }, myScenes: [{ id: 'my-1', name: 'Harbour', svg: photo }] })
  await start($)
  const set = (backdrop: Record<string, unknown>) => $.tool.call({ tool: 'mcp__cccustomized__look', action: 'set', merge: true, look: { v: 1, backdrop } } as never)
  await set({ weather: 'rain', birds: 6 })
  const both = withBirds(withWeather(photo, 'rain'), 6)
  expect((stored.look as Look).backdrop).toMatchObject({ scene: 'ccc-custom', name: 'Harbour', svg: both })
  expect(stored.myScenes).toEqual([{ id: 'my-1', name: 'Harbour', svg: both }])
  await set({ weather: 'none' })
  expect((stored.look as Look).backdrop).toMatchObject({ svg: withBirds(photo, 6) })
  expect((stored.myScenes as unknown[]).length).toBe(1)
  const before = stored.look
  await set({ weather: 'hail' })
  await set({ birds: 17 })
  expect(stored.look).toEqual(before)
})

test('Claude can put a background of My backgrounds back by id or name, with weather if it is a photo', async ($, on) => {
  const photo = '<svg xmlns="http://www.w3.org/2000/svg"><svg id="ccc-photo" viewBox="0 0 320 200"><rect width="320" height="200" fill="#336699"/></svg><svg id="ccc-data" viewBox="0 0 255 10"><rect width="255" height="10"/></svg></svg>'
  const drawn = '<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" fill="#123456"/></svg>'
  const { stored } = engine(on, { myScenes: [{ id: 'my-1', name: 'Harbour', svg: photo }, { id: 'my-2', name: 'Waves', svg: drawn }] })
  await start($)
  const set = (backdrop: Record<string, unknown>) => $.tool.call({ tool: 'mcp__cccustomized__look', action: 'set', merge: true, look: { v: 1, backdrop } } as never)
  await set({ mine: 'my-2' })
  expect((stored.look as Look).backdrop).toEqual({ scene: 'ccc-custom', name: 'Waves', svg: drawn })
  await set({ mine: 'harbour', weather: 'mist' })
  expect((stored.look as Look).backdrop).toMatchObject({ scene: 'ccc-custom', name: 'Harbour', svg: withWeather(photo, 'mist') })
  expect(stored.myScenes).toHaveLength(2)
  expect(stored.myScenes).toContainEqual({ id: 'my-1', name: 'Harbour', svg: withWeather(photo, 'mist') })
  const before = stored.look
  await set({ mine: 'my-9' })
  await set({ mine: 'my-2', weather: 'snow' })
  expect(stored.look).toEqual(before)
})

test('Claude can ask for heavy or light weather, and weather only while it works', async ($, on) => {
  const photo = '<svg xmlns="http://www.w3.org/2000/svg"><svg id="ccc-photo" viewBox="0 0 320 200"><rect width="320" height="200" fill="#336699"/></svg><svg id="ccc-data" viewBox="0 0 255 10"><rect width="255" height="10"/></svg></svg>'
  const { stored } = engine(on, { look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Harbour', svg: photo } }, myScenes: [{ id: 'my-1', name: 'Harbour', svg: photo }] })
  await start($)
  await $.tool.call({ tool: 'mcp__cccustomized__look', action: 'set', merge: true, look: { v: 1, backdrop: { weather: 'heavy rain working' } } } as never)
  expect((stored.look as Look).backdrop).toMatchObject({ svg: withWeather(photo, { kind: 'rain', amount: 'heavy', working: true }) })
})

test('weather needs a converted photo', async ($, on) => {
  const { stored } = engine(on, { look: { v: 1, backdrop: { scene: 'ccc-live-tide' } } })
  await start($)
  await $.tool.call({ tool: 'mcp__cccustomized__look', action: 'set', look: { v: 1, backdrop: { weather: 'snow' } } } as never)
  expect((stored.look as Look).backdrop).toEqual({ scene: 'ccc-live-tide' })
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

// ── The theme library and colour themes through the tool (Task 8) ───────────────────────────────

test('a seed must be #rrggbb through the tool; a valid one applies a whole theme', async ($, on) => {
  const { seen, stored } = engine(on)
  await start($)
  expect(await look($, { action: 'set', look: { v: 1, seed: 'teal' } })).toMatchObject({ isError: true, result: expect.stringContaining('a colour like #2f5d8c') })
  const ran = await look($, { action: 'set', look: { v: 1, seed: '#008080' } })
  expect(ran.result).toContain('Applied')
  expect(seen.at(-1)).toMatchObject({ by: 'cccustomized', args: { colors: { label: 'From #008080' } } })
  expect((stored.look as { seed?: string }).seed).toBe('#008080')
})

test('switching from a colour theme to a library theme replaces it cleanly', async ($, on) => {
  const { stored } = engine(on, { look: { v: 1, seed: '#008080', style: { Text: { fontSize: 15 } } } })
  await start($)
  expect((await look($, { action: 'set', look: { v: 1, preset: 'fjord' } })).isError).toBeUndefined()
  expect(stored.look).toEqual({ v: 1, preset: 'fjord', style: { Text: { fontSize: 15 } } })
})

test('a theme change made through the tool can be undone in the studio', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'ocean' } })
  await begin($)
  await look($, { action: 'set', look: { v: 1, preset: 'fjord' } })
  const ui = await openStudio($)
  await ui.press({ key: 'undo' })
  expect((stored.look as { preset?: string }).preset).toBe('ocean')
  await ui.unmount()
})

test('the tool description names the themes by family and explains seed', async ($, on) => {
  const { registered } = engine(on)
  await start($)
  const text = registered.find(t => t.name === 'look')?.description ?? ''
  expect(text).toContain('Cool: fjord')
  expect(text).toContain('seed')
  expect(text.length).toBeLessThan(4096)
})
