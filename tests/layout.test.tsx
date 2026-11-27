import { expect, test } from 'claude-code/testing'

import { applyLayoutAction, clampFree, DEFAULT_LAYOUT, stackFree, validateLayout } from '../hooks/layout'
import type { Block, Layout } from '../types'
import { start, stat, world } from './helpers'

const block = (id: string, title: string, extra: Record<string, unknown> = {}) =>
  ({ ...stat(id), title, owner: 'claude', perProject: false, updatedAt: 0, ...extra }) as unknown as Block

const BLOCKS = [block('prs', 'Open PRs'), block('todo', 'Todo'), block('ctx', 'Context', { source: 'context', data: undefined })]

const pane = (surface: 'terminal' | 'desktop' | 'vscode' | 'mobile', bodyColumns = 60) =>
  ({
    plugin: 'cccustomized',
    surface,
    component: 'Pane',
    requestId: 'cccustomized-dashboard',
    props: { title: 'Dashboard', isFocused: true, bodyColumns, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
  }) as const

const layout = (extra: Partial<Layout> = {}): Layout => ({ ...validateLayout(undefined, BLOCKS), ...extra })

for (const arrangement of ['col1', 'col2', 'col3', 'list', 'free'] as const) {
  test(`the ${arrangement} arrangement draws every block`, async ($, on) => {
    world(on, { blocks: BLOCKS, layout: layout({ arrangement }) })
    await start($)
    const ui = await $.ui.mount(pane('desktop'))
    for (const title of ['Open PRs', 'Todo', 'Context']) expect((await ui.find({ text: new RegExp(title) })) !== undefined).toBe(true)
    await ui.unmount()
  })
}

test('selecting a block and pressing a place moves it there, and the strip lists it', async ($, on) => {
  const { stored } = world(on, { blocks: BLOCKS })
  await start($)
  const ui = await $.ui.mount(pane('desktop'))
  await ui.press({ key: 'edit' })
  await ui.press({ key: 'sel:prs' })
  await ui.press({ key: 'place:band' })
  expect((stored.layout as Layout).place.prs).toBe('band')
  expect((await ui.find({ key: 'place:band' }))?.text).toContain('Open PRs')
  await ui.unmount()
})

test('reorder and size persist to the stored layout', async ($, on) => {
  const { stored } = world(on, { blocks: BLOCKS })
  await start($)
  const ui = await $.ui.mount(pane('desktop'))
  await ui.press({ key: 'edit' })
  await ui.press({ key: 'sel:todo' })
  await ui.press({ key: 'up' })
  expect((stored.layout as Layout).order.slice(0, 2)).toEqual(['todo', 'prs'])
  await ui.press({ key: 'size:Wide' })
  expect((stored.layout as Layout).size.todo).toBe('Wide')
  await ui.press({ key: 'arr:col3' })
  expect((stored.layout as Layout).arrangement).toBe('col3')
  await ui.unmount()
})

test('arrows nudge a block one cell in Free, on mobile too', async ($, on) => {
  const { stored } = world(on, { blocks: BLOCKS, layout: layout({ arrangement: 'free' }) })
  await start($)
  const ui = await $.ui.mount(pane('mobile'))
  await ui.press({ key: 'edit' })
  await ui.press({ key: 'sel:prs' })
  await ui.press({ key: 'right' })
  await ui.press({ key: 'down' })
  expect((stored.layout as Layout).free.prs).toMatchObject({ x: 1, y: 1 })
  await ui.unmount()
})

test('per project and remove act on the selected block', async ($, on) => {
  const { stored } = world(on, { blocks: BLOCKS })
  await start($)
  const ui = await $.ui.mount(pane('desktop'))
  await ui.press({ key: 'edit' })
  await ui.press({ key: 'sel:prs' })
  await ui.press({ key: 'pp' })
  expect((stored.blocks as Block[]).find(b => b.id === 'prs')?.perProject).toBe(true)
  await ui.press({ key: 'rm' })
  expect((stored.blocks as Block[]).map(b => b.id)).toEqual(['todo', 'ctx'])
  await ui.unmount()
})

test('done leaves edit mode', async ($, on) => {
  world(on, { blocks: BLOCKS })
  await start($)
  const ui = await $.ui.mount(pane('terminal'))
  await ui.press({ key: 'edit' })
  expect(await ui.find({ key: 'done' })).toBeDefined()
  await ui.press({ key: 'done' })
  expect(await ui.find({ key: 'done' })).toBeUndefined()
  expect(await ui.find({ key: 'edit' })).toBeDefined()
  await ui.unmount()
})

test('a Free offset is clamped into a narrow pane', () => {
  expect(clampFree({ x: 50, y: 3, w: 30 }, 20, 10)).toEqual({ x: 0, y: 3, w: 20 })
  expect(clampFree({ x: 5, y: 40, w: 10 }, 40, 12)).toEqual({ x: 5, y: 9, w: 10 })
})

test('a garbage stored layout loads as the default', () => {
  expect(validateLayout('nope', BLOCKS)).toMatchObject({ arrangement: DEFAULT_LAYOUT.arrangement, order: ['prs', 'todo', 'ctx'], place: { prs: 'dashboard' } })
  expect(validateLayout({ v: 1, arrangement: 'zigzag', order: ['ghost', 'todo'], place: { prs: 'moon' } }, BLOCKS)).toMatchObject({
    arrangement: 'col2',
    order: ['todo', 'prs', 'ctx'],
    place: { prs: 'dashboard' },
  })
})

test('layout actions are checked', () => {
  const base = layout()
  expect(applyLayoutAction(base, { kind: 'arrange', arrangement: 'zigzag' }, BLOCKS).ok).toBe(false)
  expect(applyLayoutAction(base, { kind: 'place', id: 'ghost', place: 'band' }, BLOCKS).ok).toBe(false)
  expect(applyLayoutAction(base, { kind: 'move', id: 'prs', x: -1, y: 0 }, BLOCKS).ok).toBe(false)
  expect(applyLayoutAction(base, { kind: 'reorder', id: 'ctx', index: 0 }, BLOCKS)).toMatchObject({ ok: true, value: { order: ['ctx', 'prs', 'todo'] } })
  expect(applyLayoutAction(base, { kind: 'move', id: 'prs', x: 4, y: 2 }, BLOCKS)).toMatchObject({ ok: true, value: { free: { prs: { x: 4, y: 2 } } } })
  expect(applyLayoutAction(base, 'hello', BLOCKS).ok).toBe(false)
})

// Review finding 5: Free blocks never cover each other, even when a narrow pane clamps them together.
test('Free blocks never overlap in a narrow pane', () => {
  const spots = stackFree([clampFree({ x: 0, y: 0, w: 24 }, 30, 500), clampFree({ x: 30, y: 0, w: 24 }, 30, 500)])
  expect(spots[1]?.y).toBeGreaterThanOrEqual((spots[0]?.y ?? 0) + 4)
  const apart = stackFree([{ x: 0, y: 0, w: 10 }, { x: 20, y: 0, w: 10 }])
  expect(apart[1]).toEqual({ x: 20, y: 0, w: 10 })
})
