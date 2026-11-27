import { expect, test } from 'claude-code/testing'
import type { Register } from 'claude-code'

import type { Block, Look } from '../types'
import { openStudio, start, stat, world } from './helpers'

const other: Register = on => {
  on('tool.call', { tool: 'OtherSet' as never }, async ($, e) => {
    await $.theme.set((e as unknown as { args: never }).args)
    return { result: 'set' }
  })
}
const WITH_OTHER = { plugins: [{ name: 'other-mod', register: other }] }

test('/customize answers with the studio row', async ($, on) => {
  world(on)
  await start($)
  const ran = await $.command.run({ command: 'customize', args: '', origin: { kind: 'person' }, presentation: { isFullscreen: true, columns: 120 } } as never)
  expect(ran).toMatchObject({ text: 'Theme studio 1' })
})

test('on first run the panel draws with nothing stored', async ($, on) => {
  world(on)
  await start($)
  for (const [n, surface] of (['desktop', 'terminal'] as const).entries()) {
    const ui = await openStudio($, { surface, full: true, id: `studio-${n + 1}` })
    expect((await ui.find({ key: 'background' }))?.props).toMatchObject({ value: 'none' })
    expect(await ui.find({ key: 'apply-now' })).toBeUndefined()
    await ui.unmount()
  }
})

test('picking a preset applies and stores it', async ($, on) => {
  const { stored, seen } = world(on)
  await start($)
  const ui = await openStudio($, { full: true })
  await ui.press({ key: 'apply:ocean' })
  expect((stored.look as Look).preset).toBe('ocean')
  expect(seen.at(-1)).toMatchObject({ op: 'set', by: 'cccustomized', args: { colors: { label: 'Ocean' } } })
  await ui.unmount()
})

test('picking a font sets it on the text, headings and both kinds of message', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, style: { Text: { fontSize: 17, lineHeight: 26 } } } })
  await start($)
  const ui = await openStudio($, { full: true })
  await ui.select({ key: 'font', value: 'serif' })
  const style = (stored.look as Look).style as Record<string, { fontFamily?: string[]; fontSize?: number }>
  for (const part of ['Text', 'Heading', 'UserMessage', 'AssistantMessage']) expect({ part, font: style[part]?.fontFamily }).toEqual({ part, font: ['serif'] })
  expect(style.Text?.fontSize).toBe(17)
  await ui.unmount()
})

test('picking a size sets the text size and a fitting line height', async ($, on) => {
  const { stored } = world(on)
  await start($)
  const ui = await openStudio($, { full: true })
  await ui.select({ key: 'size', value: '20' })
  expect(((stored.look as Look).style as Record<string, unknown>).Text).toEqual({ fontSize: 20, lineHeight: 30 })
  await ui.unmount()
})

test('picking a scene sets the animated background', async ($, on) => {
  const { stored } = world(on)
  await start($)
  const ui = await openStudio($, { full: true })
  await ui.select({ key: 'background', value: 'ccc-tide' })
  expect((stored.look as Look).backdrop).toEqual({ scene: 'ccc-tide' })
  await ui.select({ key: 'background', value: 'none' })
  expect((stored.look as Look | undefined)?.backdrop).toBeUndefined()
  await ui.unmount()
})

test("with another mod's scene standing, a pick waits for the next session and offers apply now", WITH_OTHER, async ($, on) => {
  const { seen } = world(on)
  await start($)
  await $.tool.call({ tool: 'OtherSet', args: { backdrop: { scene: 'lagoon' } } } as never)
  const ui = await openStudio($, { full: true })
  expect(await ui.find({ text: /Background set by other-mod/ })).toBeDefined()
  const before = seen.length
  await ui.press({ key: 'apply:forest' })
  expect(seen).toHaveLength(before)
  expect(await ui.find({ text: /next session/ })).toBeDefined()
  await ui.press({ key: 'apply-now' })
  expect(seen.at(-1)).toMatchObject({ by: 'cccustomized', args: { colors: { label: 'Forest' } } })
  expect(seen.at(-1)?.args?.backdrop).toBeUndefined()
  await ui.unmount()
})

test('reset removes ours and keeps theirs', WITH_OTHER, async ($, on) => {
  const { seen, stored } = world(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  const theirs = { colors: { v: 1, label: 'Theirs', inputs: {} } }
  await $.tool.call({ tool: 'OtherSet', args: theirs } as never)
  const ui = await openStudio($, { full: true })
  await ui.press({ key: 'reset' })
  expect(seen.at(-1)).toEqual({ op: 'set', by: 'cccustomized', args: theirs })
  expect(stored.look).toBeUndefined()
  await ui.unmount()
})

test("the person can remove any block, even a code block's", async ($, on) => {
  const { stored } = world(on, { blocks: [{ ...stat('weather'), owner: 'code-mod', perProject: false, updatedAt: 0 }] })
  await start($)
  const ui = await openStudio($, { full: true })
  await ui.press({ key: 'rm:weather' })
  expect(stored.blocks as Block[]).toEqual([])
  await ui.unmount()
})

test('edit layout opens the dashboard in edit mode', async ($, on) => {
  const { opened } = world(on, { blocks: [{ ...stat('prs'), owner: 'claude', perProject: false, updatedAt: 0 }] })
  await start($)
  const ui = await openStudio($, { full: true })
  await ui.press({ key: 'edit-layout' })
  expect(opened).toContain('cccustomized-dashboard')
  await ui.unmount()
  const dash = await $.ui.mount({
    plugin: 'cccustomized',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'cccustomized-dashboard',
    props: { title: 'Dashboard', isFocused: true, bodyColumns: 70, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  })
  expect(await dash.find({ key: 'done' })).toBeDefined()
  await dash.unmount()
})
