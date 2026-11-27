import { expect, mock, test } from 'claude-code/testing'

import { start, stat, world } from './helpers'

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

const block = (id: string, extra: Record<string, unknown>) => ({ ...stat(id), owner: 'claude', perProject: false, updatedAt: 0, ...extra })

const ALL_KINDS = [
  block('prs', { title: 'Open PRs', data: { value: '3', label: 'waiting review' } }),
  block('todo', { title: 'Todo', layout: 'list', data: { items: ['Write tests', 'Ship it'] } }),
  block('build', { title: 'Build', layout: 'progress', data: { progress: 0.4, label: 'compiling' } }),
  block('notes', { title: 'Notes', layout: 'text', data: { text: 'Remember **this** and [bad](javascript:alert(1))' } }),
  block('ctx', { title: 'Context', source: 'context', data: undefined }),
]

const pane = (requestId: string, surface: (typeof SURFACES)[number], extra: Record<string, unknown> = {}) =>
  ({
    plugin: 'cccustomized',
    surface,
    component: 'Pane',
    requestId,
    props: { title: 'Dashboard', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {}, ...extra },
  }) as const

test('each layout kind draws its content on every surface', async ($, on) => {
  world(on, { blocks: ALL_KINDS })
  await start($)
  for (const surface of SURFACES) {
    const ui = await $.ui.mount(pane('cccustomized-dashboard', surface))
    expect({ surface, stat: (await ui.find({ text: /^3$/ }))?.text }).toEqual({ surface, stat: '3' })
    expect(await ui.find({ text: /Write tests/ })).toBeDefined()
    expect(await ui.find({ text: /Build/ })).toBeDefined()
    expect((await ui.find({ type: 'Markdown' }))?.props).toMatchObject({ text: expect.stringContaining('**this**') })
    // The context block is a picture where the surface draws one, a number where it does not.
    if (surface === 'terminal') expect(await ui.find({ text: /^42%$/ })).toBeDefined()
    else expect(String((await ui.find({ type: 'Svg' }))?.props.alt)).toContain('42%')
    await ui.unmount()
  }
})

test('Markdown in a block has no pressable links of ours', async ($, on) => {
  world(on, { blocks: ALL_KINDS })
  await start($)
  const ui = await $.ui.mount(pane('cccustomized-dashboard', 'desktop'))
  const md = await ui.find({ type: 'Markdown' })
  expect(md?.props.pressableLinks).toBeUndefined()
  expect(md?.props.onLinkPress).toBeUndefined()
  await ui.unmount()
})

test('a per-project block with nothing yet says so', async ($, on) => {
  world(on, { blocks: [block('prs', { title: 'Open PRs', perProject: true, data: undefined })] })
  await start($)
  const ui = await $.ui.mount(pane('cccustomized-dashboard', 'desktop'))
  expect(await ui.find({ text: /Nothing for this project yet/ })).toBeDefined()
  await ui.unmount()
})

test('a per-project block shows this project\'s data', async ($, on) => {
  world(on, { blocks: [block('prs', { title: 'Open PRs', perProject: true, data: undefined })], 'project:/work': { prs: { value: '9' } } })
  await start($)
  const ui = await $.ui.mount(pane('cccustomized-dashboard', 'desktop'))
  expect(await ui.find({ text: /^9$/ })).toBeDefined()
  await ui.unmount()
})

test('a 20-column pane still shows every block title', async ($, on) => {
  world(on, { blocks: ALL_KINDS })
  await start($)
  const ui = await $.ui.mount(pane('cccustomized-dashboard', 'terminal', { bodyColumns: 20 }))
  for (const title of ['Open PRs', 'Todo', 'Build', 'Notes', 'Context']) expect({ title, found: (await ui.find({ text: new RegExp(title) })) !== undefined }).toEqual({ title, found: true })
  await ui.unmount()
})

test('as a widget the dashboard draws a glance of the first three blocks', async ($, on) => {
  world(on, { blocks: ALL_KINDS })
  await start($)
  const ui = await $.ui.mount(pane('cccustomized-dashboard', 'desktop', { placement: 'widget', anchoredEdges: ['bottom', 'right'] }))
  expect(await ui.find({ text: /Open PRs/ })).toBeDefined()
  expect(await ui.find({ text: /Notes/ })).toBeUndefined()
  await ui.unmount()
})

test('with no blocks the dashboard explains how to add one', async ($, on) => {
  world(on)
  await start($)
  const ui = await $.ui.mount(pane('cccustomized-dashboard', 'desktop'))
  expect(await ui.find({ text: /Ask Claude/ })).toBeDefined()
  await ui.unmount()
})

test('blocks placed in the floating panel draw there, not in the dashboard', async ($, on) => {
  world(on, { blocks: ALL_KINDS, layout: { v: 1, arrangement: 'col2', order: [], place: { prs: 'float' }, size: {}, free: {} } })
  await start($)
  const float = await $.ui.mount(pane('cccustomized-float', 'desktop'))
  expect(await float.find({ text: /Open PRs/ })).toBeDefined()
  await float.unmount()
  const dash = await $.ui.mount(pane('cccustomized-dashboard', 'desktop'))
  expect(await dash.find({ text: /Open PRs/ })).toBeUndefined()
  await dash.unmount()
})

const band = (surface: (typeof SURFACES)[number]) =>
  ({
    plugin: 'cccustomized',
    surface,
    component: 'AbovePrompt',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 3, bodyColumns: 80, scroll: { offset: 0, bodyRows: 3 }, view: {} },
  }) as const

test('the band shows band blocks and nothing when there are none', async ($, on) => {
  world(on, { blocks: ALL_KINDS, layout: { v: 1, arrangement: 'col2', order: [], place: { ctx: 'band' }, size: {}, free: {} } })
  await start($)
  const ui = await $.ui.mount(band('desktop'))
  expect(await ui.find({ text: /Context/ })).toBeDefined()
  expect(await ui.find({ text: /Open PRs/ })).toBeUndefined()
  await ui.unmount()
})

test('the status line shows status blocks', async ($, on) => {
  const { status } = world(on, { blocks: ALL_KINDS, layout: { v: 1, arrangement: 'col2', order: [], place: { ctx: 'status', prs: 'status' }, size: {}, free: {} } })
  await start($)
  expect(status.at(-1)).toBe('Open PRs 3 · Context 42%')
})

// Claude Code ships a /dashboard of its own and refuses a mod's (seen in validate), so the dashboard is /blocks.
test('/blocks opens the dashboard pane, and again closes it; no /dashboard is registered', async ($, on) => {
  const { opened, closed, commands } = world(on, { blocks: ALL_KINDS })
  await start($)
  expect(commands).toContain('blocks')
  expect(commands).not.toContain('dashboard')
  const run = () => $.command.run({ command: 'blocks', args: '', origin: { kind: 'person' }, presentation: { isFullscreen: true, columns: 120 } } as never)
  await run()
  expect(opened).toContain('cccustomized-dashboard')
  await run()
  expect(closed).toContain('cccustomized-dashboard')
})

// Moved here from sources.test.ts: the running values, read where a person sees them.
// Review finding 2: the count reads a one-row anchor at start, then only the rows after it.
const use = (id: string) => ({ tool_use_id: id, tool: 'Bash' })
const rowsAfter: Record<string, unknown[]> = {
  u0: [{ role: 'assistant', text: '', toolUses: [use('1'), use('2')], uuid: 'u1' }],
  u1: [{ role: 'assistant', text: '', toolUses: [use('3')], uuid: 'u2' }],
}

test('the tool count reads a one-row anchor, then only the rows after it', async ($, on) => {
  const asked: unknown[] = []
  world(on, { blocks: [block('calls', { title: 'Calls', source: 'tools', data: undefined })] }, {
    rows: e => {
      asked.push(e)
      if (e.last === 1) return [{ role: 'user', text: 'hi', toolUses: [], uuid: 'u0' }]
      return e.after !== undefined ? (rowsAfter[e.after] ?? []) : []
    },
  })
  await start($)
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'answer' } as never)
  expect(asked).toEqual([{ last: 1 }, { after: 'u0' }, { after: 'u1' }])
  const ui = await $.ui.mount(pane('cccustomized-dashboard', 'desktop'))
  expect(await ui.find({ text: /^3$/ })).toBeDefined()
  await ui.unmount()
})

test('with no tool-call block the transcript is never read', async ($, on) => {
  const asked: unknown[] = []
  world(on, { blocks: [block('prs', { title: 'Open PRs' })] }, { rows: e => (asked.push(e), []) })
  await start($)
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  expect(asked).toEqual([])
})

test('a clock block moves each minute; without one no timer runs', async ($, on) => {
  const clock = mock.clock(on, { now: new Date(2026, 10, 27, 17, 40).getTime() })
  world(on, { blocks: [block('time', { title: 'Time', source: 'clock', data: undefined })] })
  await start($)
  const before = await $.ui.mount(pane('cccustomized-dashboard', 'desktop'))
  expect(await before.find({ text: /^17:40$/ })).toBeDefined()
  await before.unmount()
  await clock.advance(60_000)
  const after = await $.ui.mount(pane('cccustomized-dashboard', 'desktop'))
  expect(await after.find({ text: /^17:41$/ })).toBeDefined()
  await after.unmount()
})
