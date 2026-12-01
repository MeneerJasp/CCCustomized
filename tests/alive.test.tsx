import { expect, test } from 'claude-code/testing'

import { flockOf } from '../hooks/backdrop'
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

const MINE = '<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" fill="#331122"/></svg>'

test('your own background is live on desktop: it reacts to the pointer and livens while Claude works', async ($, on) => {
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Mine', svg: MINE } } })
  on('turn.start', () => ({ turnId: 't4' }) as never)
  await start($)
  const ui = await $.ui.mount(backdrop('ccc-custom'))
  const shaderProps = async () => (await ui.find({ type: 'Shader' }))?.props as { module?: string; values?: { q?: number; busy?: number } } | undefined
  expect(await shaderProps()).toMatchObject({ module: 'hooks/shaders/custom.ts', values: { q: 3, busy: 0 } })
  expect((await ui.find({ type: 'Svg' }))?.props.source).toBe(MINE)
  await $.turn.start({ text: 'go', turnId: 't4' } as never)
  expect((await shaderProps())?.values?.busy).toBe(1)
  await ui.unmount()
})

// The shape tools/photo-to-background.html makes: the photo's cells, and its packed detail drawn as Braille, which an
// HTML parse hides (the style's rule matches the lower-cased name).
const CELLS = (blur: string) =>
  `<filter id="soft"><feGaussianBlur stdDeviation="${blur}"/></filter><rect width="128" height="72" fill="#336699" filter="url(#soft)"/>`
const PHOTO =
  '<svg xmlns="http://www.w3.org/2000/svg"><style>[Whole]:not([whole]) g{filter:none}[shaderonly]{display:none}[whole]{transform-origin:100% 0;transform:scale(3.3333)}</style>' +
  '<g Whole="1"><svg id="ccc-photo" x="70%" width="30%" height="30%" viewBox="0 0 128 72" preserveAspectRatio="none">' +
  CELLS('0.3') +
  '</svg></g><svg id="ccc-data" ShaderOnly="1" width="100%" height="100%" viewBox="0 0 1920 1080" preserveAspectRatio="none"><text y="0">\u28ff\u2801\u2803</text></svg></svg>'
// Softer than the shader's read, so the cells look like a blurred photo rather than squares.
const PLAIN = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 72" preserveAspectRatio="xMidYMid slice">${CELLS('0.6')}</svg>`
// A photo converted before the detail was drawn as Braille: its detail in a strip along the bottom.
const OLD_PHOTO =
  '<svg xmlns="http://www.w3.org/2000/svg"><svg id="ccc-photo" width="100%" height="91%" viewBox="0 0 128 72" preserveAspectRatio="xMidYMid meet">' +
  CELLS('0.3') +
  '</svg><svg id="ccc-data" y="91%" width="100%" height="9%" viewBox="0 0 255 20" preserveAspectRatio="none"><rect width="255" height="20"/></svg></svg>'

test('a photo converted by tools/photo-to-background.html is read back into a photo on desktop, its packed detail kept for the shader', async ($, on) => {
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Landscape', svg: PHOTO } } })
  await start($)
  const ui = await $.ui.mount(backdrop('ccc-custom'))
  expect((await ui.find({ type: 'Shader' }))?.props).toMatchObject({ module: 'hooks/shaders/photo.ts', values: { q: 3, busy: 0 } })
  expect((await ui.find({ type: 'Svg' }))?.props.source).toBe(PHOTO)
  await ui.unmount()
})

test('a photo with a flock gets the photo shader that draws its gulls; a photo without keeps the plain one', async ($, on) => {
  const FLOCK = PHOTO.replace('<svg xmlns', '<svg data-flock="12 0.31 0.04 0.044 #050525" xmlns')
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Landscape', svg: FLOCK } } })
  await start($)
  const ui = await $.ui.mount(backdrop('ccc-custom'))
  expect((await ui.find({ type: 'Shader' }))?.props).toMatchObject({
    module: 'hooks/shaders/photo-flock.ts',
    values: { q: 3, busy: 0, birds: 12, flockY: 0.31, flockH: 0.04, flockW: 0.044, ink: 1 },
  })
  expect((await ui.find({ type: 'Svg' }))?.props.source).toBe(FLOCK)
  await ui.unmount()
  expect(flockOf(PHOTO)).toEqual({ birds: 0 })
  // More than 16 is 16; the colour in 10 bits, red 3, green 4, blue 3.
  expect(flockOf('<svg data-flock="40 0.5 0.1 0.05 #ffffff"/>')).toMatchObject({ birds: 16, ink: 1023 })
  expect(flockOf('<svg data-flock="3 0.5 0.1 0.05 #ff8800"/>').ink).toBe((7 << 7) | (8 << 3))
})

test('a photo with weather gets the shader that draws it', async ($, on) => {
  const SNOW = PHOTO.replace('<svg xmlns', '<svg data-weather="snow" xmlns')
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Landscape', svg: SNOW } } })
  await start($)
  const ui = await $.ui.mount(backdrop('ccc-custom'))
  expect((await ui.find({ type: 'Shader' }))?.props).toMatchObject({ module: 'hooks/shaders/photo-weather.ts', values: { q: 3, busy: 0, fx: 2 } })
  await ui.unmount()
})

test('a photo with weather and a flock gets the shader that draws both', async ($, on) => {
  const BOTH = PHOTO.replace('<svg xmlns', '<svg data-flock="6 0.31 0.04 0.044 #050525" data-weather="snow" xmlns')
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Landscape', svg: BOTH } } })
  await start($)
  const both = await $.ui.mount(backdrop('ccc-custom'))
  expect((await both.find({ type: 'Shader' }))?.props).toMatchObject({ module: 'hooks/shaders/photo-sky.ts', values: { birds: 6, fx: 2 } })
  await both.unmount()
})

test('a photo converted before its detail was drawn as Braille shows as the plain photo on desktop, which the photo shader could not read', async ($, on) => {
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Landscape', svg: OLD_PHOTO } } })
  await start($)
  const ui = await $.ui.mount(backdrop('ccc-custom'))
  expect((await ui.find({ type: 'Shader' }))?.props.module).toBe('hooks/shaders/custom.ts')
  expect((await ui.find({ type: 'Svg' }))?.props.source).toBe(PLAIN)
  await ui.unmount()
})

test('on the phone, where its shader does not play, a converted photo shows alone, without its packed detail', async ($, on) => {
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Landscape', svg: PHOTO } } })
  await start($)
  const phone = await $.ui.mount({ ...backdrop('ccc-custom'), surface: 'mobile' } as never)
  expect(await phone.find({ type: 'Shader' })).toBeUndefined()
  expect((await phone.find({ type: 'Svg' }))?.props.source).toBe(PLAIN)
  await phone.unmount()
})

test('on the phone your own background is the drawing alone', async ($, on) => {
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Mine', svg: MINE } } })
  await start($)
  const ui = await $.ui.mount({ ...backdrop('ccc-custom'), surface: 'mobile' } as never)
  expect(await ui.find({ type: 'Shader' })).toBeUndefined()
  expect((await ui.find({ type: 'Svg' }))?.props.source).toBe(MINE)
  await ui.unmount()
})
