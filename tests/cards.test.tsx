import { expect, mock, test } from 'claude-code/testing'

import { contextCardSvg } from '../hooks/context-card'
import { resetsIn } from '../hooks/draw'
import { skyOf } from '../hooks/format'
import { checkSceneSvg } from '../hooks/scenes'
import { accentOf, APP_ACCENT, barsSvg, clockSvg, pushReading, skySvg, steps } from '../hooks/spark'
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

/** A pretend Open-Meteo: Oslo for any place search, and the forecast's answer as the real service gives it. */
const forecastService = (on: Parameters<typeof world>[0]) => {
  const asked: string[] = []
  on('http.fetch', (_, e) => {
    const url = String((e as { url: string }).url)
    asked.push(url)
    const body = url.includes('geocoding')
      ? { results: [{ name: 'Oslo', latitude: 59.91, longitude: 10.75, country: 'Norway' }] }
      : {
          current: { time: '2026-12-01T12:15', temperature_2m: 8.0, weather_code: 3, is_day: 1 },
          daily: { time: ['2026-12-01'], temperature_2m_max: [8.0], temperature_2m_min: [6.6], precipitation_probability_max: [100] },
        }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } } as never
  })
  return asked
}

test('the weather block shows the weather now and today in its town, with a picture where pictures draw', async ($, on) => {
  const clock = mock.clock(on, { now: Date.UTC(2026, 11, 1, 12) })
  const asked = forecastService(on)
  world(on, { blocks: [block('wx', { title: 'Weather', source: 'weather', data: undefined })], auto: { home: { name: 'Oslo, Norway', lat: 59.91, lon: 10.75 } } })
  await start($)
  // Checked soon after the start, not during it.
  expect(asked).toEqual([])
  await clock.advance(3_000)
  expect(asked[0]).toContain('latitude=59.91&longitude=10.75')
  const desktop = await $.ui.mount(pane('desktop'))
  expect(await desktop.find({ text: /^8°$/ })).toBeDefined()
  expect(await desktop.find({ text: /^Overcast · Oslo$/ })).toBeDefined()
  expect(await desktop.find({ text: /^H 8° · L 7° · 100% rain$/ })).toBeDefined()
  expect((await desktop.find({ type: 'Svg' }))?.props.alt).toBe('Overcast.')
  await desktop.unmount()
  const terminal = await $.ui.mount(pane('terminal'))
  expect(await terminal.find({ text: /^8°$/ })).toBeDefined()
  expect(await terminal.find({ type: 'Svg' })).toBeUndefined()
  await terminal.unmount()
  // Then every 20 minutes.
  await clock.advance(20 * 60_000)
  expect(asked.length).toBe(2)
})

test('with no town the weather block asks for one, and /weather town sets it at once', async ($, on) => {
  const clock = mock.clock(on, { now: Date.UTC(2026, 11, 1, 12) })
  forecastService(on)
  const { stored } = world(on, { blocks: [block('wx', { title: 'Weather', source: 'weather', data: undefined })] })
  await start($)
  await clock.advance(3_000)
  const ui = await $.ui.mount(pane('desktop'))
  expect(await ui.find({ text: /Which town\? \/weather town Oslo/ })).toBeDefined()
  const said = await $.command.run({ command: 'weather', args: 'town Oslo', origin: { kind: 'person' }, presentation: { isFullscreen: true, columns: 120 } } as never)
  expect((said as { text?: string }).text).toContain('The weather block shows Oslo, Norway')
  expect(stored.auto).toEqual({ home: { name: 'Oslo, Norway', lat: 59.91, lon: 10.75 } })
  expect(await ui.find({ text: /^8°$/ })).toBeDefined()
  await ui.unmount()
})

test('weather codes read as words and a kind of sky, each sky a pure vector picture by day and by night', () => {
  expect([0, 2, 3, 45, 63, 75, 95, 1234].map(code => skyOf(code).words)).toEqual(['Clear', 'Partly cloudy', 'Overcast', 'Fog', 'Rain', 'Heavy snow', 'Thunderstorm', 'Cloudy'])
  for (const sky of ['clear', 'partly', 'cloudy', 'fog', 'rain', 'snow', 'thunder'] as const) {
    for (const day of [true, false]) expect({ sky, day, problem: checkSceneSvg(skySvg(sky, day)) }).toEqual({ sky, day, problem: null })
  }
})

test('the branch card shows files changed and commits to push, green when clean and red on a conflict', async ($, on) => {
  let changes = [
    { path: 'a.ts', state: 'modified' },
    { path: 'b.ts', state: 'untracked' },
  ]
  let unpublished = 2
  on('vcs.status', () => ({ changes, unpublished }) as never)
  world(on, { blocks: [block('git', { title: 'Git', source: 'branch', data: undefined })] })
  await start($)
  const desktop = await $.ui.mount(pane('desktop'))
  expect(await desktop.find({ text: /^main$/ })).toBeDefined()
  expect(await desktop.find({ text: /^1 changed · 1 new · 2 to push$/ })).toBeDefined()
  // Read again after each turn: committed and pushed, then a merge that stopped on a conflict.
  changes = []
  unpublished = 0
  await $.turn.complete(turn('t1'))
  expect((await desktop.find({ text: /^clean, all pushed$/ }))?.props.color).toBe('success')
  changes = [{ path: 'a.ts', state: 'conflict' }]
  await $.turn.complete(turn('t2'))
  expect((await desktop.find({ text: /^1 conflict$/ }))?.props.color).toBe('error')
  await desktop.unmount()
})
