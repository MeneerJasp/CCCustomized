import { expect, test } from 'claude-code/testing'

import { contextAlt, contextCardSvg, contextStatus, pushHistory, repliesLeft } from '../hooks/context-card'
import { checkSceneSvg } from '../hooks/scenes'
import { start, stat, world } from './helpers'

const ctx = { ...stat('ctx'), title: 'Context', layout: 'progress', source: 'context', data: undefined, owner: 'claude', perProject: false, updatedAt: 0 }

const pane = (surface: 'desktop' | 'terminal') =>
  ({
    plugin: 'cccustomized',
    surface,
    component: 'Pane',
    requestId: 'cccustomized-dashboard',
    props: { title: 'Dashboard', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
  }) as const

test('the status word and colour follow how full it is', () => {
  expect([30, 65, 85].map(p => contextStatus(p).word)).toEqual(['Plenty of room', 'Getting full', 'Almost full'])
  expect(contextStatus(undefined).word).toBe('Waiting for the first reply')
})

test('the estimate comes from how fast it grew over the last replies', () => {
  expect(repliesLeft([10, 14, 18, 22])).toBe(20)
  expect(repliesLeft([60, 40, 42])).toBe(29)
  expect(repliesLeft([50, 50])).toBeNull()
  expect(repliesLeft([50])).toBeNull()
})

test('the history keeps the last 12 readings', () => {
  let h: number[] = []
  for (let i = 1; i <= 15; i++) h = pushHistory(h, i)
  expect(h).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])
})

test('every style is a pure vector picture with the numbers in it and in its words', () => {
  const now = { percent: 62, tokens: 124_000, window: 200_000 }
  for (const style of [0, 1, 2] as const) {
    const svg = contextCardSvg(style, now, [40, 46, 50, 55, 58, 62])
    expect({ style, problem: checkSceneSvg(svg) }).toEqual({ style, problem: null })
    expect(svg).toContain('62%')
    expect(svg).toContain('@media (prefers-color-scheme: light)')
  }
  expect(contextAlt(now, [40, 46, 50, 55, 58, 62])).toBe('Context 62% used, 124k of 200k tokens. Getting full, about 9 replies until full.')
  expect(contextAlt({ window: 200_000 }, [])).toBe('Context: waiting for the first reply.')
  // Before the first reply there is no count yet: a dash, never a made-up 0k.
  for (const style of [0, 1, 2]) expect(contextCardSvg(style, { window: 200_000 }, [])).toContain('– of 200k')
})

test('the context block draws as a card, and its little button shuffles through the three styles', async ($, on) => {
  const { stored } = world(on, { blocks: [ctx] })
  await start($)
  const ui = await $.ui.mount(pane('desktop'))
  const picture = async () => String((await ui.find({ type: 'Svg' }))?.props.source)
  expect(String((await ui.find({ type: 'Svg' }))?.props.alt)).toContain('Context 42% used')
  const first = await picture()
  expect((await ui.find({ key: 'style:ctx' }))?.text).toContain('1/3')
  await ui.press({ key: 'style:ctx' })
  expect((await ui.find({ key: 'style:ctx' }))?.text).toContain('2/3')
  expect(await picture()).not.toBe(first)
  expect(stored.blockStyles).toEqual({ ctx: 1 })
  await ui.press({ key: 'style:ctx' })
  await ui.press({ key: 'style:ctx' })
  expect((await ui.find({ key: 'style:ctx' }))?.text).toContain('1/3')
  expect(await picture()).toBe(first)
  await ui.unmount()
})

test('the chosen style is remembered across sessions', async ($, on) => {
  world(on, { blocks: [ctx], blockStyles: { ctx: 2, junk: 'x' } })
  await start($)
  const ui = await $.ui.mount(pane('desktop'))
  expect((await ui.find({ key: 'style:ctx' }))?.text).toContain('3/3')
  await ui.unmount()
})

test('the terminal keeps the plain bar and has no style button', async ($, on) => {
  world(on, { blocks: [ctx] })
  await start($)
  const ui = await $.ui.mount(pane('terminal'))
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  expect(await ui.find({ key: 'style:ctx' })).toBeUndefined()
  expect(await ui.find({ text: /42%/ })).toBeDefined()
  await ui.unmount()
})
