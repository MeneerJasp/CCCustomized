import { expect, test } from 'claude-code/testing'

import type { Look } from '../types'
import { openStudio, start, stat, world } from './helpers'

const band = (bodyColumns = 140, hasSurvey = false) =>
  ({
    plugin: 'cccustomized',
    surface: 'desktop',
    component: 'AbovePrompt',
    props: { hasSurvey, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns, scroll: { offset: 0, bodyRows: 4 }, view: {} },
  }) as const

const chips = async (ui: { findAll: (q: { type: string }) => Promise<{ key: string | undefined }[]> }) =>
  (await ui.findAll({ type: 'Button' })).map(b => b.key ?? '').filter(k => k.startsWith('strip:'))

test('the strip shows the applied theme first, then favourites and recent', async ($, on) => {
  world(on, { look: { v: 1, preset: 'ember' }, favourites: ['fjord'], recent: ['library:ocean', 'library:ember'] })
  await start($)
  const ui = await $.ui.mount(band())
  expect((await chips(ui)).slice(0, 3)).toEqual(['strip:ember', 'strip:fjord', 'strip:ocean'])
  expect((await ui.find({ key: 'strip:ember' }))?.text).toContain('✓')
  await ui.unmount()
})

test('a chip applies its theme, and the studio can undo it', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  const ui = await $.ui.mount(band())
  await ui.press({ key: 'strip:midnight' })
  expect((stored.look as Look).preset).toBe('midnight')
  await ui.unmount()
  const studio = await openStudio($)
  await studio.press({ key: 'undo' })
  expect((stored.look as Look).preset).toBe('ocean')
  await studio.unmount()
})

test('the chips fit the width, and the arrows page through the rest', async ($, on) => {
  world(on)
  await start($)
  const ui = await $.ui.mount(band(70))
  const first = await chips(ui)
  expect(first.length).toBeGreaterThan(0)
  expect(first.length).toBeLessThan(34)
  expect(await ui.find({ key: 'strip-prev' })).toBeUndefined()
  await ui.press({ key: 'strip-next' })
  const second = await chips(ui)
  expect(second[0]).not.toBe(first[0])
  expect(second.some(k => first.includes(k))).toBe(false)
  await ui.press({ key: 'strip-prev' })
  expect(await chips(ui)).toEqual(first)
  await ui.unmount()
})

// A mod's own $.command.run skips its own command hook, so the strip cannot open the studio itself:
// it hands the person /customize in the message box, and never over a draft they typed.
test('All themes puts /customize in an empty message box', async ($, on) => {
  const filled: string[] = []
  on('prompt.fill', (_, e) => {
    filled.push((e as { text: string }).text)
    return { isFilled: true } as never
  })
  world(on)
  await start($)
  const ui = await $.ui.mount(band())
  await ui.press({ key: 'strip-all' })
  expect(filled).toEqual(['/customize'])
  await ui.unmount()
})

test('All themes never writes over a draft: it says to type /customize', async ($, on) => {
  const filled: string[] = []
  const toasts: string[] = []
  on('prompt.fill', (_, e) => {
    filled.push((e as { text: string }).text)
    return { isFilled: true } as never
  })
  on('ui.toast', (_, e) => {
    toasts.push(String((e as { text?: string }).text))
    return { value: undefined } as never
  })
  world(on, {}, { draft: 'half a message' })
  await start($)
  const ui = await $.ui.mount(band())
  await ui.press({ key: 'strip-all' })
  expect({ filled, toasts }).toEqual({ filled: [], toasts: ['Type /customize to see every theme'] })
  await ui.unmount()
})

test('✕ hides the strip and remembers it; More in the studio brings it back', async ($, on) => {
  const { stored } = world(on)
  await start($)
  const ui = await $.ui.mount(band())
  await ui.press({ key: 'strip-hide' })
  expect(stored.strip).toBe('off')
  expect(await ui.find({ key: 'strip-all' })).toBeUndefined()
  const studio = await openStudio($, { full: true })
  expect((await studio.find({ key: 'strip-toggle' }))?.text).toContain('off')
  await studio.press({ key: 'strip-toggle' })
  expect(stored.strip).toBe('on')
  await studio.unmount()
  expect(await ui.find({ key: 'strip-all' })).toBeDefined()
  await ui.unmount()
})

test('a strip left off in an earlier session stays off', async ($, on) => {
  world(on, { strip: 'off' })
  await start($)
  const ui = await $.ui.mount(band())
  expect(await ui.find({ key: 'strip-all' })).toBeUndefined()
  await ui.unmount()
})

test('dashboard blocks placed in the band still draw under the strip', async ($, on) => {
  world(on, {
    blocks: [{ ...stat('prs'), title: 'Open PRs', owner: 'claude', perProject: false, updatedAt: 0 }],
    layout: { v: 1, arrangement: 'col2', order: [], place: { prs: 'band' }, size: {}, free: {} },
  })
  await start($)
  const ui = await $.ui.mount(band())
  expect(await ui.find({ key: 'strip-all' })).toBeDefined()
  expect(await ui.find({ text: /Open PRs/ })).toBeDefined()
  await ui.unmount()
})

test('the strip yields to a survey', async ($, on) => {
  world(on)
  await start($)
  const ui = await $.ui.mount(band(140, true))
  expect(await ui.find({ key: 'strip-all' })).toBeUndefined()
  await ui.unmount()
})
