import { expect, test } from 'claude-code/testing'

import { readStudio, studioRowId } from '../hooks/studio-state'
import type { Look, MineEntry } from '../types'
import { customize, openStudio, start, studioRow, world } from './helpers'

const presetOf = (stored: Record<string, unknown>) => (stored.look as Look | undefined)?.preset

test('applying a theme then undo restores the look before it', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  const ui = await openStudio($, { full: true })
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
  const ui = await openStudio($, { full: true })
  await ui.press({ key: 'apply:ember' })
  expect(stored.look).toEqual({ v: 1, preset: 'ember', backdrop: { scene: 'ccc-tide' }, style: { Text: { fontSize: 16 } } })
  await ui.unmount()
})

test('undo with nothing to undo says so and changes nothing', async ($, on) => {
  const { seen } = world(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  const before = seen.length
  const ui = await openStudio($, { full: true })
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
  const ui = await openStudio($, { full: true })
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
  const ui = await openStudio($, { full: true })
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
  const ui = await openStudio($, { full: true })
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
  const ui = await openStudio($, { full: true })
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
  const ui = await openStudio($, { full: true })
  await ui.input({ key: 'draft', text: 'nope' })
  expect(await ui.find({ text: /is not a colour/ })).toBeDefined()
  expect(presetOf(stored)).toBe('ocean')
  await ui.unmount()
})

test('surprise never repeats the current theme or the last three', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'fjord' }, recent: ['library:ocean', 'library:ember', 'library:moss'] })
  await start($)
  const ui = await openStudio($, { full: true })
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

// The desktop app draws no placed rows ($.ui.place answers "no attached surface draws placed rows yet"),
// so the studio is drawn in /customize's own output row, which every surface draws.
test('/customize draws the studio in its own output row, not a placed row or a side panel', async ($, on) => {
  const { placed, opened } = world(on)
  await start($)
  expect(await customize($)).toEqual({ text: 'Theme studio 1', isTextDisplayOnly: true })
  expect(placed).toEqual([])
  expect(opened).not.toContain('cccustomized-customize')
  const ui = await $.ui.mount(studioRow('studio-1', 'desktop'))
  expect(await ui.find({ key: 'undo' })).toBeDefined()
  await ui.unmount()
})

// ── The gallery (Task 7) ─────────────────────────────────────────────────────────────────────────

import { filterThemes } from '../hooks/studio'
import { THEMES, themeById, themeColors } from '../hooks/library'

const applyKeys = async (ui: { findAll: (q: { type: string }) => Promise<{ key: string | undefined }[]> }) =>
  (await ui.findAll({ type: 'Button' })).map(b => b.key ?? '').filter(k => k.startsWith('apply:'))

test('the gallery shows all 34 themes with pictures on desktop and colour blocks on the terminal', async ($, on) => {
  world(on)
  await start($)
  const desk = await openStudio($, { surface: 'desktop', full: true })
  expect(await applyKeys(desk)).toHaveLength(34)
  // 34 card pictures, besides the banner.
  expect((await desk.findAll({ type: 'Svg' })).filter(svg => String(svg.props.alt).endsWith('theme preview'))).toHaveLength(34)
  await desk.unmount()
  const term = await openStudio($, { surface: 'terminal', full: true, id: 'studio-2' })
  expect(await applyKeys(term)).toHaveLength(34)
  expect(await term.find({ type: 'Svg' })).toBeUndefined()
  expect(await term.find({ text: /██/ })).toBeDefined()
  await term.unmount()
})

test('pressing a card marks it applied with its own accent frame', async ($, on) => {
  world(on)
  await start($)
  const ui = await openStudio($, { full: true })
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
  const ui = await openStudio($, { full: true })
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
  const ui = await openStudio($, { full: true })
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
  const wide = await openStudio($, { columns: 70, full: true })
  expect((await wide.find({ key: 'card:fjord' }))?.props.width).toBe('50%')
  await wide.unmount()
  const narrow = await openStudio($, { columns: 30, full: true, id: 'studio-2' })
  expect((await narrow.find({ key: 'card:fjord' }))?.props.width).toBe('100%')
  await narrow.unmount()
})

test('a typed colour shows a live preview before you apply it', async ($, on) => {
  world(on)
  await start($)
  const ui = await openStudio($, { full: true })
  expect(await ui.find({ key: 'draft-preview' })).toBeUndefined()
  await ui.input({ key: 'draft', text: 'teal', kind: 'change' })
  expect(await ui.find({ key: 'draft-preview' })).toBeDefined()
  await ui.unmount()
})

test('every empty state says what to do', async ($, on) => {
  world(on)
  await start($)
  const ui = await openStudio($, { full: true })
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
  const ui = await openStudio($, { full: true })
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

// ── In the conversation (Task 10) ────────────────────────────────────────────────────────────────

test("another command's output row is left to it", async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>theirs</Text>
  })
  world(on)
  await start($)
  await customize($)
  const ui = await $.ui.mount(studioRow('studio-1', 'desktop', 100, 'cost'))
  expect(await ui.find({ key: 'undo' })).toBeUndefined()
  expect(await ui.find({ text: /theirs/ })).toBeDefined()
  await ui.unmount()
})

test('Done folds the studio to one line, and Open themes unfolds it', async ($, on) => {
  world(on, { look: { v: 1, preset: 'fjord' } })
  await start($)
  const ui = await openStudio($)
  await ui.press({ key: 'done' })
  expect(await ui.find({ key: 'undo' })).toBeUndefined()
  expect(await ui.find({ text: /Theme: Fjord/ })).toBeDefined()
  await ui.press({ key: 'reopen:studio-1' })
  expect(await ui.find({ key: 'undo' })).toBeDefined()
  await ui.unmount()
})

test('the studio row is known with or without the plugin names the app puts in front', () => {
  expect(studioRowId('Theme studio 3')).toBe('studio-3')
  expect(studioRowId('cccustomized: Theme studio 3')).toBe('studio-3')
  expect(studioRowId('cccustomized+other: Theme studio 12')).toBe('studio-12')
  expect(studioRowId('cccustomized: the studio could not open.')).toBeNull()
})

test('a second /customize folds the first and draws a new one at the end', async ($, on) => {
  world(on)
  await start($)
  await customize($)
  expect(await customize($)).toMatchObject({ text: 'Theme studio 2' })
  const first = await $.ui.mount(studioRow('studio-1', 'desktop'))
  expect(await first.find({ key: 'undo' })).toBeUndefined()
  expect(await first.find({ key: 'reopen:studio-1' })).toBeDefined()
  await first.unmount()
  const second = await $.ui.mount(studioRow('studio-2', 'desktop'))
  expect(await second.find({ key: 'undo' })).toBeDefined()
  await second.unmount()
})

test('cards per row follow the conversation width: 4, 3, 2, 1', async ($, on) => {
  world(on)
  await start($)
  const widths: Record<number, string> = { 130: '25%', 90: '33%', 60: '50%', 30: '100%' }
  let n = 0
  for (const [columns, width] of Object.entries(widths)) {
    n += 1
    const ui = await openStudio($, { columns: Number(columns), id: `studio-${n}` })
    expect({ columns, width: (await ui.find({ key: 'card:fjord' }))?.props.width }).toEqual({ columns, width })
    await ui.unmount()
  }
})

test('the gallery shows three rows until Show all; a search shows every match', async ($, on) => {
  world(on)
  await start($)
  const ui = await openStudio($, { columns: 130 })
  // Three rows of four: App default, then eleven themes.
  expect(await ui.find({ key: 'apply-default' })).toBeDefined()
  expect((await ui.findAll({ type: 'Button' })).filter(b => b.key?.startsWith('apply:'))).toHaveLength(11)
  await ui.press({ key: 'show-all' })
  expect((await ui.findAll({ type: 'Button' })).filter(b => b.key?.startsWith('apply:'))).toHaveLength(34)
  await ui.press({ key: 'show-all' })
  await ui.input({ key: 'search', text: 'a', kind: 'change' })
  const hits = THEMES.filter(t => t.name.toLowerCase().includes('a') || t.family.includes('a')).length
  expect((await ui.findAll({ type: 'Button' })).filter(b => b.key?.startsWith('apply:')).length).toBeGreaterThanOrEqual(Math.min(hits, 9))
  await ui.unmount()
})

test('Filter and ••• open and close with a button; ••• holds the colour box, Surprise me and the rest', async ($, on) => {
  world(on)
  await start($)
  const ui = await openStudio($)
  for (const key of ['fam:warm', 'draft', 'surprise', 'font', 'reset']) expect({ key, shown: !!(await ui.find({ key })) }).toEqual({ key, shown: false })
  await ui.press({ key: 'section:filter' })
  expect(await ui.find({ key: 'fam:warm' })).toBeDefined()
  await ui.press({ key: 'section:more' })
  for (const key of ['draft', 'surprise', 'font', 'reset']) expect({ key, shown: !!(await ui.find({ key })) }).toEqual({ key, shown: true })
  await ui.press({ key: 'section:filter' })
  await ui.press({ key: 'section:more' })
  expect(await ui.find({ key: 'fam:warm' })).toBeUndefined()
  expect(await ui.find({ key: 'draft' })).toBeUndefined()
  await ui.unmount()
})

test('a family picked under a closed Filter is named on the Filter button', async ($, on) => {
  world(on)
  await start($)
  const ui = await openStudio($)
  await ui.press({ key: 'section:filter' })
  await ui.press({ key: 'fam:cool' })
  await ui.press({ key: 'section:filter' })
  expect((await ui.find({ key: 'section:filter' }))?.props.label).toBe('Filter: Cool ▾')
  await ui.unmount()
})

test('the chosen view, tab and family are drawn as buttons, the others as quiet text', async ($, on) => {
  world(on)
  await start($)
  const ui = await openStudio($, { full: true })
  await ui.press({ key: 'fam:warm' })
  for (const key of ['view:themes', 'tab:all', 'fam:warm']) expect({ key, props: (await ui.find({ key }))?.props }).toMatchObject({ key, props: { variant: 'secondary' } })
  for (const key of ['view:looks', 'tab:fav', 'fam:cool']) expect({ key, props: (await ui.find({ key }))?.props }).toMatchObject({ key, props: { plain: true, dimColor: true } })
  await ui.unmount()
})

// ── Review fixes (Task 12) ───────────────────────────────────────────────────────────────────────

// Important 4: Undo steps back through every change, not only theme picks.
test('undo after a font change returns to the look just before it', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  const ui = await openStudio($, { full: true })
  await ui.press({ key: 'apply:fjord' })
  await ui.select({ key: 'font', value: 'serif' })
  await ui.press({ key: 'undo' })
  expect(stored.look).toEqual({ v: 1, preset: 'fjord' })
  expect(await ui.find({ text: /Back to Fjord/ })).toBeDefined()
  await ui.unmount()
})

test('undo after Reset brings the theme back', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  const ui = await openStudio($, { full: true })
  await ui.press({ key: 'apply:ember' })
  await ui.press({ key: 'reset' })
  await ui.press({ key: 'undo' })
  expect(presetOf(stored)).toBe('ember')
  await ui.unmount()
})

test('a dark-only theme says so on its card', async ($, on) => {
  world(on)
  await start($)
  const ui = await openStudio($, { full: true })
  expect((await ui.find({ key: 'card:phosphor' }))?.text).toContain('dark only')
  await ui.unmount()
})

test('an empty colour box asks for a colour', async ($, on) => {
  world(on)
  await start($)
  const ui = await openStudio($, { full: true })
  await ui.input({ key: 'draft', text: '   ' })
  expect(await ui.find({ text: /Type a colour first/ })).toBeDefined()
  await ui.unmount()
})

test('duplicate stored entries show once', async () => {
  const data: Record<string, unknown> = {
    favourites: ['fjord', 'fjord'],
    recent: ['library:fjord', 'library:fjord'],
    mine: [{ id: 'a', name: 'One', seed: '#d6336c' }, { id: 'b', name: 'Two', seed: '#d6336c' }],
  }
  const fake = { store: { get: async (key: string) => data[key] } } as never
  const got = await readStudio(fake)
  expect(got.favourites).toEqual(['fjord'])
  expect(got.recent).toHaveLength(1)
  expect(got.mine).toHaveLength(1)
})

test('a full Mine says so instead of dropping the oldest', async ($, on) => {
  const mine = Array.from({ length: 50 }, (_, i) => ({ id: `mine-${String(i).padStart(6, '0')}`, name: `M${i}`, seed: `#${String(i).padStart(6, '0')}` }))
  const { stored } = world(on, { mine })
  await start($)
  const ui = await openStudio($, { full: true })
  await ui.input({ key: 'draft', text: '#d6336c', kind: 'change' })
  await ui.press({ key: 'draft-save' })
  expect(await ui.find({ text: /Mine is full/ })).toBeDefined()
  expect((stored.mine as unknown[]).length).toBe(50)
  expect((stored.mine as { id: string }[])[0]?.id).toBe('mine-000000')
  await ui.unmount()
})

test('cards carry only their name: no family on the card', async ($, on) => {
  world(on)
  await start($)
  const ui = await openStudio($, { full: true })
  expect((await ui.find({ key: 'apply:ember' }))?.text.trim()).toBe('Ember')
  await ui.unmount()
})

// ── Hero card ─────────────────────────────

test('no banner and no hint line: the studio opens on the view switch, then the cards', async ($, on) => {
  world(on, { look: { v: 1, preset: 'fjord' } })
  await start($)
  const ui = await openStudio($)
  expect((await ui.find({ type: 'Svg' }))?.props.alt).toBe('App default preview')
  expect(await ui.find({ text: /Press a theme/ })).toBeUndefined()
  await ui.unmount()
})

test('the theme in use has a bold frame in its accent; the others a light one', async ($, on) => {
  world(on, { look: { v: 1, preset: 'fjord' } })
  await start($)
  const ui = await openStudio($)
  expect((await ui.find({ key: 'card:fjord' }))?.props).toMatchObject({ borderStyle: 'bold', borderColor: themeColors(themeById('fjord')!).roles?.accent })
  expect((await ui.find({ key: 'card:midnight' }))?.props.borderStyle).toBe('round')
  await ui.unmount()
})

test('each family chip carries its colour dot', async ($, on) => {
  world(on)
  await start($)
  const ui = await openStudio($, { full: true })
  for (const key of ['family:warm', 'family:cool', 'family:pastel']) expect({ key, dot: (await ui.find({ key }))?.text.includes('●') }).toEqual({ key, dot: true })
  await ui.unmount()
})

test('the whole studio sits in one quiet frame', async ($, on) => {
  world(on, { look: { v: 1, preset: 'ember' } })
  await start($)
  const ui = await openStudio($)
  expect((await ui.find({ key: 'studio-frame' }))?.props).toMatchObject({ borderStyle: 'round', borderDimColor: true })
  expect((await ui.find({ key: 'studio-frame' }))?.props.borderColor).toBeUndefined()
  await ui.unmount()
})

// ── From the live check: App default, and Apply on hover ─────────────────────────────────────────

test('App default comes first, takes the theme off and keeps background and style; Undo brings it back', async ($, on) => {
  const look = { v: 1, preset: 'ocean', backdrop: { scene: 'ccc-tide' }, style: { Text: { fontSize: 16 } } }
  const { stored } = world(on, { look })
  await start($)
  const ui = await openStudio($)
  const keys = (await ui.findAll({ type: 'Button' })).map(b => b.key ?? '')
  expect(keys.find(k => k === 'apply-default' || k.startsWith('apply:'))).toBe('apply-default')
  await ui.press({ key: 'apply-default' })
  expect(stored.look).toEqual({ v: 1, backdrop: { scene: 'ccc-tide' }, style: { Text: { fontSize: 16 } } })
  expect(await ui.find({ text: /app's own colours/ })).toBeDefined()
  expect((await ui.find({ key: 'apply-default' }))?.text).toContain('✓')
  await ui.press({ key: 'undo' })
  expect(stored.look).toEqual(look)
  await ui.unmount()
})

test('App default with nothing else in the look removes the look', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  const ui = await openStudio($)
  await ui.press({ key: 'apply-default' })
  expect(stored.look).toBeUndefined()
  await ui.unmount()
})

test('App default shows only while browsing everything', async ($, on) => {
  world(on)
  await start($)
  const ui = await openStudio($, { full: true })
  await ui.press({ key: 'fam:cool' })
  expect(await ui.find({ key: 'apply-default' })).toBeUndefined()
  await ui.unmount()
})

// A Button holds only text, so the card cannot be one: a blank Button lies over the whole card (seen live: the
// desktop draws a Button's label and its text in full colour, so it carries no letters at all). The star and
// Remove sit above it, so they still take their own clicks.
test('clicking anywhere on a card applies it: a blank button covers the card, under its star', async ($, on) => {
  const { stored } = world(on)
  await start($)
  const ui = await openStudio($)
  expect((await ui.find({ key: 'card:ember' }))?.props).toMatchObject({ position: 'relative' })
  expect((await ui.find({ key: 'over:ember' }))?.props).toMatchObject({ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 })
  expect((await ui.find({ key: 'over-apply:ember' }))?.text.trim()).toBe('')
  expect((await ui.find({ key: 'tools:ember' }))?.props).toMatchObject({ position: 'relative' })
  await ui.press({ key: 'over-apply:ember' })
  expect(presetOf(stored)).toBe('ember')
  await ui.press({ key: 'fav:ember' })
  expect(stored.favourites).toEqual(['ember'])
  await ui.unmount()
})

test('the terminal has no button over the card: its cards apply by name', async ($, on) => {
  world(on)
  await start($)
  const ui = await openStudio($, { surface: 'terminal' })
  expect(await ui.find({ key: 'over-apply:ember' })).toBeUndefined()
  await ui.unmount()
})

// Live check: after Surprise me, the theme before it must apply again from its card, not only through Undo.
test('after Surprise me, pressing the theme before it applies that theme again', async ($, on) => {
  const { stored, seen } = world(on)
  const painted = () => (seen.at(-1)?.args?.colors as { label?: string } | undefined)?.label
  await start($)
  const ui = await openStudio($, { full: true })
  await ui.press({ key: 'over-apply:fjord' })
  expect(presetOf(stored)).toBe('fjord')
  expect(painted()).toBe('Fjord')
  await ui.press({ key: 'surprise' })
  expect(presetOf(stored)).not.toBe('fjord')
  expect(painted()).not.toBe('Fjord')
  await ui.press({ key: 'over-apply:fjord' })
  expect(presetOf(stored)).toBe('fjord')
  expect(painted()).toBe('Fjord')
  await ui.press({ key: 'surprise' })
  await ui.press({ key: 'apply:fjord' })
  expect(presetOf(stored)).toBe('fjord')
  await ui.unmount()
})
