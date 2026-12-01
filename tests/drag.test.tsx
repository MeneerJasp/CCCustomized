import { expect, test } from 'claude-code/testing'

import type { Block, Layout } from '../types'
import { start, stat, world } from './helpers'

const block = (id: string, title: string) => ({ ...stat(id), title, owner: 'claude', perProject: false, updatedAt: 0 })
const BLOCKS = [block('prs', 'Open PRs'), block('todo', 'Todo'), block('notes', 'Notes')]

const pane = <S extends 'terminal' | 'desktop' | 'mobile' | 'vscode'>(surface: S) =>
  ({
    plugin: 'cccustomized',
    surface,
    component: 'Pane',
    requestId: 'cccustomized-dashboard',
    props: { title: 'Dashboard', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  }) as const

// The drag area's geometry in a 60-column pane: four place cards of 15 columns on rows 0–2
// (Sidebar, Floating, Above box, Status), then tiles from row 4, 30 columns wide in two columns.

test('dragging a block onto the Status card moves it to the status line', async ($, on) => {
  const { stored } = world(on, { blocks: BLOCKS })
  await start($)
  const ui = await $.ui.mount(pane('desktop'))
  await ui.press({ key: 'edit' })
  await ui.pointer({ in: 'layout', type: 'down', x: 2, y: 5 })
  await ui.pointer({ in: 'layout', type: 'move', x: 30, y: 3 })
  await ui.pointer({ in: 'layout', type: 'up', x: 50, y: 1 })
  expect((stored.layout as Layout).place.prs).toBe('status')
  await ui.unmount()
})

test('dragging a block onto another tile reorders it', async ($, on) => {
  const { stored } = world(on, { blocks: BLOCKS })
  await start($)
  const ui = await $.ui.mount(pane('terminal'))
  await ui.press({ key: 'edit' })
  await ui.pointer({ in: 'layout', type: 'down', x: 2, y: 8 })
  await ui.pointer({ in: 'layout', type: 'up', x: 2, y: 5 })
  expect((stored.layout as Layout).order).toEqual(['notes', 'prs', 'todo'])
  await ui.unmount()
})

test('in Free a drag sets the dropped position, kept inside the pane', async ($, on) => {
  const { stored } = world(on, { blocks: BLOCKS, layout: { v: 1, arrangement: 'free', order: [], place: {}, size: {}, free: {} } })
  await start($)
  const ui = await $.ui.mount(pane('desktop'))
  await ui.press({ key: 'edit' })
  await ui.pointer({ in: 'layout', type: 'down', x: 1, y: 5 })
  await ui.pointer({ in: 'layout', type: 'up', x: 11, y: 9 })
  expect((stored.layout as Layout).free.prs).toMatchObject({ x: 10, y: 4 })
  await ui.unmount()
})

test('a forged post with an unknown id, or one asking to remove, changes nothing', async ($, on) => {
  const { stored } = world(on, { blocks: BLOCKS })
  await start($)
  const ui = await $.ui.mount(pane('desktop'))
  await ui.press({ key: 'edit' })
  await ui.post({ kind: 'place', id: 'ghost', place: 'band' }, { in: 'layout' })
  await ui.post({ kind: 'remove', id: 'prs' }, { in: 'layout' })
  await ui.post('not even an object', { in: 'layout' })
  expect((stored.blocks as Block[]).map(b => b.id)).toEqual(['prs', 'todo', 'notes'])
  expect((stored.layout as Layout | undefined)?.place.ghost).toBeUndefined()
  await ui.unmount()
})

test('the phone app and VS Code get the buttons and no drag area', async ($, on) => {
  world(on, { blocks: BLOCKS })
  await start($)
  for (const surface of ['mobile', 'vscode'] as const) {
    const ui = await $.ui.mount(pane(surface))
    await ui.press({ key: 'edit' })
    expect({ surface, client: await ui.find({ type: 'Client' }) }).toEqual({ surface, client: undefined })
    expect(await ui.find({ key: 'place:band' })).toBeDefined()
    await ui.press({ key: 'done' })
    await ui.unmount()
  }
  const desktop = await $.ui.mount(pane('desktop'))
  await desktop.press({ key: 'edit' })
  expect(await desktop.find({ type: 'Client' })).toBeDefined()
  await desktop.unmount()
})

test('while dragging, the other tiles make room and the place card under the pointer lights', async ($, on) => {
  const { stored } = world(on, { blocks: BLOCKS })
  await start($)
  const ui = await $.ui.mount(pane('desktop'))
  await ui.press({ key: 'edit' })
  const tile = async (title: RegExp) => (await ui.findAll({ in: 'layout', type: 'Box', text: title })).at(-1)?.props
  await ui.pointer({ in: 'layout', type: 'down', x: 2, y: 5 })
  await ui.pointer({ in: 'layout', type: 'move', x: 35, y: 5 })
  // Open PRs would land in Todo's slot, so Todo moves to the first one.
  expect(await tile(/^Todo/)).toMatchObject({ left: 0, top: 4 })
  await ui.pointer({ in: 'layout', type: 'move', x: 50, y: 1 })
  expect(await tile(/^Status/)).toMatchObject({ borderStyle: 'bold', borderColor: 'claude' })
  expect(await ui.find({ in: 'layout', text: /Open PRs → Status/ })).toBeDefined()
  expect(await tile(/^Todo/)).toMatchObject({ left: 30, top: 4 })
  await ui.pointer({ in: 'layout', type: 'up', x: 50, y: 1 })
  expect((stored.layout as Layout).place.prs).toBe('status')
  await ui.unmount()
})

test('a click selects a tile, and the arrow keys then move it', async ($, on) => {
  const { stored } = world(on, { blocks: BLOCKS })
  await start($)
  const ui = await $.ui.mount(pane('desktop'))
  await ui.press({ key: 'edit' })
  await ui.pointer({ in: 'layout', type: 'down', x: 32, y: 5 })
  await ui.pointer({ in: 'layout', type: 'up', x: 32, y: 5 })
  expect(await ui.find({ text: /Move "Todo" to:/ })).toBeDefined()
  await ui.key({ in: 'layout', key: 'left' })
  expect((stored.layout as Layout).order).toEqual(['todo', 'prs', 'notes'])
  await ui.key({ in: 'layout', key: 'down' })
  await ui.key({ in: 'layout', key: 'down' })
  expect((stored.layout as Layout).order).toEqual(['prs', 'notes', 'todo'])
  await ui.unmount()
})
