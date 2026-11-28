import { expect, test } from 'claude-code/testing'

import { start, world } from './helpers'

// The app is alive: a Live background is told how busy Claude is, so it livens while a turn runs and settles after.

const backdrop = (scene: string) =>
  ({ plugin: 'cccustomized', surface: 'desktop', component: 'Backdrop', requestId: 'backdrop', props: { scene, plugin: 'cccustomized', glass: false } }) as const
const done = { answer: '', durationMs: 1, isAborted: false, reason: 'answer' }

test('a Live background livens while Claude works on a turn and settles when it ends', async ($, on) => {
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-live-aurora' } } })
  on('turn.start', () => ({ turnId: 't1' }) as never)
  await start($)
  const ui = await $.ui.mount(backdrop('ccc-live-aurora'))
  const busy = async () => ((await ui.find({ type: 'Shader' }))?.props.values as { busy?: number } | undefined)?.busy
  expect(await busy()).toBe(0)
  await $.turn.start({ text: 'hello', turnId: 't1' } as never)
  expect(await busy()).toBe(1)
  await $.turn.complete({ ...done, turnId: 't1' } as never)
  expect(await busy()).toBe(0)
  await ui.unmount()
})

test("a subagent's turn leaves the background as it is", async ($, on) => {
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-live-embers' } } })
  on('turn.start', () => ({ turnId: 't2' }) as never)
  await start($)
  const ui = await $.ui.mount(backdrop('ccc-live-embers'))
  await $.turn.start({ text: 'look around', turnId: 't2', agentId: 'helper' } as never)
  expect(((await ui.find({ type: 'Shader' }))?.props.values as { busy?: number }).busy).toBe(0)
  await ui.unmount()
})

test('a turn that ends in an error settles the background too', async ($, on) => {
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-live-tide' } } })
  on('turn.start', () => ({ turnId: 't3' }) as never)
  await start($)
  const ui = await $.ui.mount(backdrop('ccc-live-tide'))
  await $.turn.start({ text: 'go', turnId: 't3' } as never)
  await $.turn.complete({ ...done, turnId: 't3', reason: 'error' } as never)
  expect(((await ui.find({ type: 'Shader' }))?.props.values as { busy?: number }).busy).toBe(0)
  await ui.unmount()
})
