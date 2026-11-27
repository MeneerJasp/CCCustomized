import { expect, mock, test } from 'claude-code/testing'

import { validateBlock } from '../hooks/blocks'
import { EXAMPLE_BLOCKS, EXAMPLE_LOOKS } from '../hooks/examples'
import { buildTheme, validateLook } from '../hooks/look'
import { register as codeBlock } from '../templates/code-block/hooks/register'
import { blocks, start, world } from './helpers'

test('every example look validates and builds a palette Desktop paints', () => {
  for (const [name, look] of Object.entries(EXAMPLE_LOOKS)) {
    const checked = validateLook(look)
    if (!checked.ok) throw new Error(`${name}: ${checked.error}`)
    const built = buildTheme(checked.value)
    if (!built.ok) throw new Error(`${name}: ${built.error}`)
  }
})

test('every example block validates', () => {
  for (const [name, { block }] of Object.entries(EXAMPLE_BLOCKS)) {
    expect({ name, ok: validateBlock(block, 'claude').ok }).toEqual({ name, ok: true })
  }
})

test('the tools hand the examples to Claude', async ($, on) => {
  world(on)
  await start($)
  const look = JSON.parse(String(((await $.tool.call({ tool: 'mcp__cccustomized__look', action: 'get' } as never)) as { result: string }).result))
  expect(Object.keys(look.examples)).toEqual(Object.keys(EXAMPLE_LOOKS))
  const got = JSON.parse(String((await blocks($, { action: 'get' })).result))
  expect(Object.keys(got.examples)).toEqual(Object.keys(EXAMPLE_BLOCKS))
})

test('the code-block template feeds its block through the blocks tool', { plugins: [{ name: 'my-block', register: codeBlock }] }, async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const { stored } = world(on)
  await start($)
  await clock.advance(1000)
  const ui = await $.ui.mount({
    plugin: 'cccustomized',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'cccustomized-dashboard',
    props: { title: 'Dashboard', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
  })
  expect(await ui.find({ text: /My block/ })).toBeDefined()
  expect(await ui.find({ text: /^1$/ })).toBeDefined()
  expect((stored.blocks as { owner: string }[])[0]?.owner).toBe('my-block')
  await ui.unmount()
})
