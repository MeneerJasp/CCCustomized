import { expect, mock, test } from 'claude-code/testing'

import { contextCardSvg } from '../hooks/context-card'
import { resetsIn } from '../hooks/draw'
import { checkSceneSvg } from '../hooks/scenes'
import { accentOf, APP_ACCENT, barsSvg, clockSvg, pushReading, steps } from '../hooks/spark'
import { start, stat, world } from './helpers'

// The dashboard's cards: large numbers, the pictures beside them, and how they move when a value changes.

const block = (id: string, extra: Record<string, unknown>) => ({ ...stat(id), owner: 'claude', perProject: false, updatedAt: 0, ...extra })

const pane = (surface: 'terminal' | 'desktop') =>
  ({
    plugin: 'cccustomized',
    surface,
    component: 'Pane',
    requestId: 'cccustomized-dashboard',
    props: { title: 'Dashboard', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
  }) as const

const turn = (id: string) => ({ answer: '', durationMs: 1, isAborted: false, turnId: id, reason: 'answer' }) as never

test('the tool card draws what each turn added, as bars where pictures draw and in words everywhere', async ($, on) => {
  const use = (id: string) => ({ tool_use_id: id, tool: 'Bash' })
  const after: Record<string, unknown[]> = {
    u0: [{ role: 'assistant', text: '', toolUses: [use('1'), use('2')], uuid: 'u1' }],
    u1: [{ role: 'assistant', text: '', toolUses: [use('3')], uuid: 'u2' }],
  }
  world(on, { blocks: [block('calls', { title: 'Calls', source: 'tools', data: undefined })] }, {
    rows: e => (e.last === 1 ? [{ role: 'user', text: 'hi', toolUses: [], uuid: 'u0' }] : e.after !== undefined ? (after[e.after] ?? []) : []),
  })
  await start($)
  await $.turn.complete(turn('t1'))
  await $.turn.complete(turn('t2'))
  const desktop = await $.ui.mount(pane('desktop'))
  expect(await desktop.find({ text: /^3$/ })).toBeDefined()
  expect(await desktop.find({ text: /\+1 last turn/ })).toBeDefined()
  expect((await desktop.find({ type: 'Svg' }))?.props.alt).toBe('Last 2 turns: 2, 1.')
  await desktop.unmount()
  const terminal = await $.ui.mount(pane('terminal'))
  expect(await terminal.find({ text: /\+1 last turn/ })).toBeDefined()
  expect(await terminal.find({ type: 'Svg' })).toBeUndefined()
  await terminal.unmount()
})

test('the usage-limit card shows a bar for each limit with when it resets', async ($, on) => {
  const now = new Date(2026, 11, 1, 12, 0).getTime()
  mock.clock(on, { now })
  const limits = [
    { kind: 'five_hour', percentUsed: 62, resetsAt: new Date(now + 130 * 60_000).toISOString() },
    { kind: 'seven_day', percentUsed: 85 },
  ]
  world(on, { blocks: [block('lim', { title: 'Limits', source: 'limits', data: undefined })] }, { usage: { startedAt: 0, context: { window: 200000, percent: 42 }, rateLimits: limits } })
  await start($)
  const ui = await $.ui.mount(pane('desktop'))
  // The test drawing lowers each Progress to its Box and Text: its label and figure.
  expect((await ui.find({ type: 'Text', text: /^5-hour/ }))?.text).toBe('5-hour 62% · resets in 2h 10m')
  expect((await ui.find({ type: 'Text', text: /^Weekly/ }))?.text).toBe('Weekly 85%')
  await ui.unmount()
})

test('the context ring sweeps on from the percent it showed before, and holds still without one', () => {
  const now = { percent: 62, tokens: 124_000, window: 200_000 }
  const swept = contextCardSvg(0, now, [50, 62], 40)
  expect(swept).toMatch(/@keyframes cc-ring-54-135_7-210_4\{from\{stroke-dasharray:135\.7 339\.3\}\}/)
  expect(swept).toContain('prefers-reduced-motion')
  expect(checkSceneSvg(swept)).toBeNull()
  expect(contextCardSvg(0, now, [50, 62])).not.toContain('@keyframes cc-ring')
  expect(contextCardSvg(0, now, [50, 62], 62)).not.toContain('@keyframes cc-ring')
  // Style 2: the three segments lit since 30% fade in one after another.
  expect(contextCardSvg(1, now, [30, 62], 30).match(/cc-lit"/g)?.length).toBe(3)
})

test('per-turn bars: steps of a running total, newest in the accent, kept to the last 12', () => {
  expect(steps([0, 2, 2, 7, 1])).toEqual([2, 0, 5, 0])
  let readings: number[] = []
  for (let i = 0; i < 20; i++) readings = pushReading(readings, i)
  expect(readings).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19])
  const svg = barsSvg(steps(readings), '#1f7fa6')
  expect(svg.match(/<rect /g)?.length).toBe(12)
  expect(svg).toContain('class="cc-m cc-grow"')
  expect(checkSceneSvg(svg)).toBeNull()
})

test('the clock face points its hands at the time', () => {
  const svg = clockSvg(new Date(2026, 11, 1, 3, 0).getTime(), '#1f7fa6')
  expect(svg).toContain('rotate(90.00 22 22)')
  expect(svg).toContain('rotate(0.00 22 22)')
  expect(checkSceneSvg(svg)).toBeNull()
})

test('the pictures take the look accent, and the app clay without a usable one', () => {
  expect(accentOf(null)).toBe(APP_ACCENT)
  expect(accentOf({ v: 1, colors: { roles: { accent: '#123456' } } })).toBe('#123456')
  expect(accentOf({ v: 1, colors: { roles: { accent: '"/><script>' } } })).toBe(APP_ACCENT)
  expect(accentOf({ v: 1, seed: '#2a9d8f' })).toMatch(/^#[0-9a-f]{6}$/i)
})

test('a reset time in words', () => {
  const now = Date.UTC(2026, 11, 1, 12)
  expect(resetsIn(new Date(now + 45 * 60_000).toISOString(), now)).toBe('resets in 45m')
  expect(resetsIn(new Date(now + 4 * 86_400_000).toISOString(), now)).toBe('resets in 4d')
  expect(resetsIn(undefined, now)).toBeUndefined()
  expect(resetsIn('soon', now)).toBeUndefined()
})
