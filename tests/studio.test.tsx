import { expect, test } from 'claude-code/testing'

import { readStudio } from '../hooks/studio-state'
import type { Look, MineEntry } from '../types'
import { start, world } from './helpers'

const studio = (surface: 'desktop' | 'terminal' = 'desktop', bodyColumns = 70) =>
  ({
    plugin: 'cccustomized',
    surface,
    component: 'Pane',
    requestId: 'cccustomized-customize',
    props: { title: 'Themes', isFocused: true, bodyColumns, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} },
  }) as const

const presetOf = (stored: Record<string, unknown>) => (stored.look as Look | undefined)?.preset

test('applying a theme then undo restores the look before it', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  const ui = await $.ui.mount(studio())
  await ui.press({ key: 'apply:fjord' })
  expect(presetOf(stored)).toBe('fjord')
  expect(await ui.find({ text: /Applied Fjord/ })).toBeDefined()
  await ui.press({ key: 'undo' })
  expect(presetOf(stored)).toBe('ocean')
  await ui.unmount()
})

test('applying a theme keeps the background and message style', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'ocean', backdrop: { scene: 'ccc-tide' }, style: { Text: { fontSize: 16 } } } })
  await start($)
  const ui = await $.ui.mount(studio())
  await ui.press({ key: 'apply:ember' })
  expect(stored.look).toEqual({ v: 1, preset: 'ember', backdrop: { scene: 'ccc-tide' }, style: { Text: { fontSize: 16 } } })
  await ui.unmount()
})

test('undo with nothing to undo says so and changes nothing', async ($, on) => {
  const { seen } = world(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  const before = seen.length
  const ui = await $.ui.mount(studio())
  await ui.press({ key: 'undo' })
  expect(await ui.find({ text: /Nothing to undo/ })).toBeDefined()
  expect(seen).toHaveLength(before)
  await ui.unmount()
})

test('a refused apply changes nothing and leaves nothing to undo', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'ocean' } }, {
    refuse: args => ((args.colors as { label?: string } | undefined)?.label === 'Fjord' ? 'colors: refused' : undefined),
  })
  await start($)
  const ui = await $.ui.mount(studio())
  await ui.press({ key: 'apply:fjord' })
  expect(presetOf(stored)).toBe('ocean')
  expect(await ui.find({ text: /Couldn't apply Fjord/ })).toBeDefined()
  await ui.press({ key: 'undo' })
  expect(await ui.find({ text: /Nothing to undo/ })).toBeDefined()
  await ui.unmount()
})

test('recent keeps the last 12, newest first, with no repeats', async ($, on) => {
  const { stored } = world(on)
  await start($)
  const ui = await $.ui.mount(studio())
  const ids = ['fjord', 'midnight', 'ember', 'petal', 'moss', 'ocean', 'sunset', 'paper', 'forest', 'lavender', 'citrus', 'rosewood', 'sakura']
  for (const id of ids) await ui.press({ key: `apply:${id}` })
  await ui.press({ key: 'apply:citrus' })
  const recent = stored.recent as string[]
  expect(recent).toHaveLength(12)
  expect(recent[0]).toBe('library:citrus')
  expect(recent[1]).toBe('library:sakura')
  expect(new Set(recent).size).toBe(12)
  await ui.unmount()
})

test('favourites toggle on and off, and are kept in the store', async ($, on) => {
  const { stored } = world(on)
  await start($)
  const ui = await $.ui.mount(studio())
  await ui.press({ key: 'fav:fjord' })
  await ui.press({ key: 'fav:ember' })
  expect(stored.favourites).toEqual(['fjord', 'ember'])
  await ui.press({ key: 'fav:fjord' })
  expect(stored.favourites).toEqual(['ember'])
  await ui.unmount()
})

test('a colour typed any way makes a theme; saved to Mine it applies as a seed look', async ($, on) => {
  const { stored } = world(on)
  await start($)
  const ui = await $.ui.mount(studio())
  await ui.input({ key: 'draft', text: ' Teal ' })
  expect((stored.look as Look).seed).toBe('#008080')
  await ui.input({ key: 'draft', text: '#D6336C', kind: 'change' })
  await ui.press({ key: 'draft-save' })
  expect((stored.mine as MineEntry[])[0]).toEqual({ id: 'mine-d6336c', name: 'From #d6336c', seed: '#d6336c' })
  await ui.press({ key: 'apply:mine-d6336c' })
  expect((stored.look as Look).seed).toBe('#d6336c')
  await ui.press({ key: 'mine-rm:mine-d6336c' })
  expect(stored.mine).toEqual([])
  await ui.unmount()
})

test('a typed word that is not a colour says so and changes nothing', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  const ui = await $.ui.mount(studio())
  await ui.input({ key: 'draft', text: 'nope' })
  expect(await ui.find({ text: /is not a colour/ })).toBeDefined()
  expect(presetOf(stored)).toBe('ocean')
  await ui.unmount()
})

test('surprise never repeats the current theme or the last three', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'fjord' }, recent: ['library:ocean', 'library:ember', 'library:moss'] })
  await start($)
  const ui = await $.ui.mount(studio())
  for (let i = 0; i < 10; i++) {
    const avoid = [presetOf(stored), ...(stored.recent as string[]).slice(0, 3).map(r => r.replace('library:', ''))]
    await ui.press({ key: 'surprise' })
    expect({ i, picked: avoid.includes(presetOf(stored)) }).toEqual({ i, picked: false })
  }
  await ui.unmount()
})

test('stale favourites, recent and Mine entries are skipped', async () => {
  const data: Record<string, unknown> = {
    favourites: ['ghost', 'fjord', 3],
    recent: ['library:ghost', 'seed:#zz', 'library:fjord', 'seed:#d6336c', 'junk'],
    mine: [{ id: 'x', name: 'Bad', seed: 'red' }, { id: 'mine-d6336c', name: 'Mine', seed: '#d6336c' }, 'junk'],
  }
  const fake = { store: { get: async (key: string) => data[key] } } as never
  expect(await readStudio(fake)).toEqual({
    favourites: ['fjord'],
    recent: [{ kind: 'library', id: 'fjord' }, { kind: 'seed', seed: '#d6336c' }],
    mine: [{ id: 'mine-d6336c', name: 'Mine', seed: '#d6336c' }],
  })
})

test('/customize opens the studio', async ($, on) => {
  const { opened } = world(on)
  await start($)
  await $.command.run({ command: 'customize', args: '', origin: { kind: 'person' }, presentation: { isFullscreen: true, columns: 120 } } as never)
  expect(opened).toContain('cccustomized-customize')
})

// ── The gallery (Task 7) ─────────────────────────────────────────────────────────────────────────

import { filterThemes } from '../hooks/studio'
import { THEMES, themeById, themeColors } from '../hooks/library'

const applyKeys = async (ui: { findAll: (q: { type: string }) => Promise<{ key: string | undefined }[]> }) =>
  (await ui.findAll({ type: 'Button' })).map(b => b.key ?? '').filter(k => k.startsWith('apply:'))

test('the gallery shows all 34 themes with pictures on desktop and colour blocks on the terminal', async ($, on) => {
  world(on)
  await start($)
  const desk = await $.ui.mount(studio('desktop'))
  expect(await applyKeys(desk)).toHaveLength(34)
  expect(await desk.findAll({ type: 'Svg' })).toHaveLength(34)
  await desk.unmount()
  const term = await $.ui.mount(studio('terminal'))
  expect(await applyKeys(term)).toHaveLength(34)
  expect(await term.find({ type: 'Svg' })).toBeUndefined()
  expect(await term.find({ text: /██/ })).toBeDefined()
  await term.unmount()
})

test('pressing a card marks it applied with its own accent frame', async ($, on) => {
  world(on)
  await start($)
  const ui = await $.ui.mount(studio())
  await ui.press({ key: 'apply:fjord' })
  const accent = themeColors(themeById('fjord')!).roles?.accent
  expect((await ui.find({ key: 'card:fjord' }))?.props).toMatchObject({ borderColor: accent })
  expect((await ui.find({ key: 'apply:fjord' }))?.text).toContain('✓')
  expect((await ui.find({ key: 'card:ember' }))?.props.borderColor).toBeUndefined()
  await ui.unmount()
})

test('search filters as you type, by name or family', async ($, on) => {
  world(on)
  await start($)
  const ui = await $.ui.mount(studio())
  await ui.input({ key: 'search', text: 'cool', kind: 'change' })
  const cool = THEMES.filter(t => t.family === 'cool').map(t => `apply:${t.id}`)
  expect((await applyKeys(ui)).sort()).toEqual(cool.sort())
  await ui.input({ key: 'search', text: 'FJO', kind: 'change' })
  expect(await applyKeys(ui)).toEqual(['apply:fjord'])
  await ui.input({ key: 'search', text: 'zzz', kind: 'change' })
  expect(await ui.find({ text: /No theme matches "zzz"/ })).toBeDefined()
  await ui.unmount()
})

test('family chips and tabs combine, and pressing the active chip clears it', async ($, on) => {
  world(on, { favourites: ['ember', 'fjord'] })
  await start($)
  const ui = await $.ui.mount(studio())
  await ui.press({ key: 'fam:warm' })
  expect((await applyKeys(ui)).sort()).toEqual(THEMES.filter(t => t.family === 'warm').map(t => `apply:${t.id}`).sort())
  await ui.press({ key: 'tab:fav' })
  expect(await applyKeys(ui)).toEqual(['apply:ember'])
  await ui.press({ key: 'fam:warm' })
  expect(await applyKeys(ui)).toEqual(['apply:ember', 'apply:fjord'])
  await ui.unmount()
})

test('two cards a row in a wide pane, one in a narrow one', async ($, on) => {
  world(on)
  await start($)
  const wide = await $.ui.mount(studio('desktop', 70))
  expect((await wide.find({ key: 'card:fjord' }))?.props.width).toBe('50%')
  await wide.unmount()
  const narrow = await $.ui.mount(studio('desktop', 30))
  expect((await narrow.find({ key: 'card:fjord' }))?.props.width).toBe('100%')
  await narrow.unmount()
})

test('a typed colour shows a live preview before you apply it', async ($, on) => {
  world(on)
  await start($)
  const ui = await $.ui.mount(studio())
  expect(await ui.find({ key: 'draft-preview' })).toBeUndefined()
  await ui.input({ key: 'draft', text: 'teal', kind: 'change' })
  expect(await ui.find({ key: 'draft-preview' })).toBeDefined()
  await ui.unmount()
})

test('every empty state says what to do', async ($, on) => {
  world(on)
  await start($)
  const ui = await $.ui.mount(studio())
  await ui.press({ key: 'tab:fav' })
  expect(await ui.find({ text: /No favourites yet/ })).toBeDefined()
  await ui.press({ key: 'tab:recent' })
  expect(await ui.find({ text: /Nothing applied yet/ })).toBeDefined()
  await ui.press({ key: 'tab:mine' })
  expect(await ui.find({ text: /Nothing here yet/ })).toBeDefined()
  await ui.unmount()
})

test('Mine shows saved colours, and Recent shows what was applied, newest first', async ($, on) => {
  world(on, { mine: [{ id: 'mine-d6336c', name: 'Raspberry', seed: '#d6336c' }] })
  await start($)
  const ui = await $.ui.mount(studio())
  await ui.press({ key: 'tab:mine' })
  expect(await applyKeys(ui)).toEqual(['apply:mine-d6336c'])
  await ui.press({ key: 'apply:mine-d6336c' })
  await ui.press({ key: 'tab:all' })
  await ui.press({ key: 'apply:fjord' })
  await ui.press({ key: 'tab:recent' })
  expect(await applyKeys(ui)).toEqual(['apply:fjord', 'apply:mine-d6336c'])
  await ui.unmount()
})

test('filterThemes is pure: query, tab and family together', () => {
  const opts = { query: '', tab: 'all' as const, family: null, favourites: [], recent: [], mine: [] }
  expect(filterThemes(opts)).toHaveLength(34)
  expect(filterThemes({ ...opts, query: 'pastel', family: 'pastel' }).every(i => i.family === 'pastel')).toBe(true)
  expect(filterThemes({ ...opts, tab: 'recent', recent: [{ kind: 'seed', seed: '#123456' }] })).toEqual([
    expect.objectContaining({ key: 'seed-123456', name: 'From #123456' }),
  ])
})
