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
