import { expect, test } from 'claude-code/testing'

import { parseWeather, weatherOf, weatherSpec, withBirds, withWeather } from '../hooks/backdrop'
import { BACKGROUNDS } from '../hooks/scene-library'
import { SCENES } from '../hooks/scenes'
import type { Look } from '../types'
import { openStudio, start, world } from './helpers'

const CUSTOM = '<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" fill="#123456"/></svg>'
const OTHER = '<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" fill="#654321"/></svg>'

const backdropOf = (stored: Record<string, unknown>) => (stored.look as Look | undefined)?.backdrop

type Ui = Awaited<ReturnType<typeof openStudio>>
const cardKeys = async (ui: Ui) => (await ui.findAll({ type: 'Button' })).map(b => b.key ?? '').filter(k => k.startsWith('bg:') || k === 'bg-add')

async function openBackgrounds($: Parameters<typeof openStudio>[0], opts: Parameters<typeof openStudio>[1] = {}) {
  const ui = await openStudio($, opts)
  await ui.press({ key: 'view:backgrounds' })
  return ui
}

test('Backgrounds shows No background, Add your own, then the library as moving pictures', async ($, on) => {
  world(on)
  await start($)
  const ui = await openBackgrounds($, { columns: 130 })
  expect((await cardKeys(ui)).slice(0, 4)).toEqual(['bg:none', 'bg-add', `bg:${BACKGROUNDS[0]!.id}`, `bg:${BACKGROUNDS[1]!.id}`])
  // Three rows of four until Show all.
  expect(await cardKeys(ui)).toHaveLength(12)
  const pictures = await ui.findAll({ type: 'Svg' })
  expect(pictures.some(p => p.props.source === SCENES[`ccc-${BACKGROUNDS[0]!.id}`])).toBe(true)
  await ui.press({ key: 'show-all' })
  expect((await cardKeys(ui)).length).toBe(BACKGROUNDS.length + 2)
  await ui.unmount()
})

test('pressing a card applies its background and keeps the theme; Undo brings back the one before', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'fjord' } })
  await start($)
  const ui = await openBackgrounds($)
  await ui.press({ key: 'over-apply:bg-live-tide' })
  expect(stored.look).toEqual({ v: 1, preset: 'fjord', backdrop: { scene: 'ccc-live-tide' } })
  expect((await ui.find({ key: 'bg:live-tide' }))?.text).toContain('✓')
  expect(await ui.find({ text: /Applied Rippling tide/ })).toBeDefined()
  await ui.press({ key: 'undo' })
  expect(stored.look).toEqual({ v: 1, preset: 'fjord' })
  await ui.unmount()
})

test('No background takes only the background off', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'fjord', backdrop: { scene: 'ccc-live-tide' } } })
  await start($)
  const ui = await openBackgrounds($)
  expect((await ui.find({ key: 'bg:live-tide' }))?.text).toContain('✓')
  await ui.press({ key: 'bg:none' })
  expect(stored.look).toEqual({ v: 1, preset: 'fjord' })
  expect((await ui.find({ key: 'bg:none' }))?.text).toContain('✓')
  await ui.unmount()
})

test('a still background is a ground the app draws in the theme colours', async ($, on) => {
  const { stored } = world(on)
  await start($)
  const ui = await openBackgrounds($)
  await ui.press({ key: 'bg-group:still' })
  await ui.press({ key: 'bg:wash' })
  expect(backdropOf(stored)).toEqual({ gradient: { stops: ['surface-0', 'surface-2'], angle: 180 } })
  expect((await ui.find({ key: 'bg:wash' }))?.text).toContain('✓')
  await ui.unmount()
})

test('a group chip narrows the library to that group', async ($, on) => {
  world(on)
  await start($)
  const ui = await openBackgrounds($)
  await ui.press({ key: 'bg-group:space' })
  const space = BACKGROUNDS.filter(b => b.group === 'space').map(b => `bg:${b.id}`)
  expect(await cardKeys(ui)).toEqual(space)
  await ui.press({ key: 'bg-group:space' })
  expect((await cardKeys(ui))[0]).toBe('bg:none')
  await ui.unmount()
})

test('Add your own puts a starter sentence for Claude in an empty message box', async ($, on) => {
  const filled: string[] = []
  on('prompt.fill', (_, e) => {
    filled.push((e as { text: string }).text)
    return { isFilled: true } as never
  })
  world(on)
  await start($)
  const ui = await openBackgrounds($)
  await ui.press({ key: 'bg-add' })
  expect(filled).toEqual(['Make me an animated background of '])
  await ui.unmount()
})

test('a background Claude makes is kept in My backgrounds, applies again from its card, and can be removed', async ($, on) => {
  const { stored } = world(on)
  await start($)
  const set = await $.tool.call({ tool: 'mcp__cccustomized__look', action: 'set', look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Rain on glass', svg: CUSTOM } } } as never)
  expect((set as { isError?: true }).isError).toBeUndefined()
  expect(stored.myScenes).toEqual([{ id: 'my-1', name: 'Rain on glass', svg: CUSTOM }])
  const ui = await openBackgrounds($)
  await ui.press({ key: 'bg-group:mine' })
  expect(await cardKeys(ui)).toEqual(['bg:my-1'])
  expect((await ui.find({ key: 'bg:my-1' }))?.text).toContain('✓')
  await ui.press({ key: 'bg-group:mine' })
  await ui.press({ key: 'bg:live-tide' })
  await ui.press({ key: 'bg-group:mine' })
  await ui.press({ key: 'bg:my-1' })
  expect(backdropOf(stored)).toEqual({ scene: 'ccc-custom', name: 'Rain on glass', svg: CUSTOM })
  await ui.press({ key: 'bg-rm:my-1' })
  expect(stored.myScenes).toEqual([])
  await ui.unmount()
})

test('My backgrounds keeps the same drawing once, and at most 12, dropping the oldest', async ($, on) => {
  const { stored } = world(on)
  await start($)
  const make = (name: string, svg: string) =>
    $.tool.call({ tool: 'mcp__cccustomized__look', action: 'set', look: { v: 1, backdrop: { scene: 'ccc-custom', name, svg } } } as never)
  await make('One', CUSTOM)
  await make('Again', CUSTOM)
  expect((stored.myScenes as unknown[]).length).toBe(1)
  for (let i = 0; i < 12; i++) await make(`N${i}`, OTHER.replace('654321', `65${String(i).padStart(4, '0')}`))
  const kept = stored.myScenes as { name: string }[]
  expect(kept).toHaveLength(12)
  expect(kept.map(m => m.name)).not.toContain('One')
})

test("a converted photo's card shows the photo alone, without the strip only its shader reads; pressing it applies the whole drawing", async ($, on) => {
  const cells = '<rect width="320" height="200" fill="#336699"/>'
  const photo = `<svg xmlns="http://www.w3.org/2000/svg"><svg id="ccc-photo" width="100%" height="94%" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">${cells}</svg><svg id="ccc-data" y="94%" width="100%" height="6%" viewBox="0 0 255 10" preserveAspectRatio="none"><rect width="255" height="10"/></svg></svg>`
  const { stored } = world(on, { myScenes: [{ id: 'my-1', name: 'Landscape', svg: photo }] })
  await start($)
  const ui = await openBackgrounds($)
  await ui.press({ key: 'bg-group:mine' })
  const sources = (await ui.findAll({ type: 'Svg' })).map(p => p.props.source)
  expect(sources).toContain(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">${cells}</svg>`)
  expect(sources).not.toContain(photo)
  await ui.press({ key: 'bg:my-1' })
  expect(backdropOf(stored)).toMatchObject({ scene: 'ccc-custom', svg: photo })
  await ui.unmount()
})

test('a photo in use shows a Birds row: a choice gives it gulls, kept in My backgrounds, and Undo still finds its card', async ($, on) => {
  const photo = `<svg xmlns="http://www.w3.org/2000/svg"><svg id="ccc-photo" viewBox="0 0 320 200"><rect width="320" height="200" fill="#336699"/></svg><svg id="ccc-data" viewBox="0 0 255 10"><rect width="255" height="10"/></svg></svg>`
  const { stored } = world(on, { myScenes: [{ id: 'my-1', name: 'Harbour', svg: photo }], look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Harbour', svg: photo } } })
  await start($)
  const ui = await openBackgrounds($)
  expect((await ui.find({ key: 'bg-birds:0' }))?.props).toMatchObject({ variant: 'secondary' })
  await ui.press({ key: 'bg-birds:12' })
  const flocked = photo.replace('<svg xmlns', '<svg data-flock="12 0.22 0.050 0.044 #1c1e24" xmlns')
  expect(backdropOf(stored)).toMatchObject({ scene: 'ccc-custom', svg: flocked })
  expect(stored.myScenes).toEqual([{ id: 'my-1', name: 'Harbour', svg: flocked }])
  expect((await ui.find({ key: 'bg-birds:12' }))?.props).toMatchObject({ variant: 'secondary' })
  expect(await ui.find({ text: /veer away from your mouse/ })).toBeDefined()
  await ui.press({ key: 'undo' })
  expect(backdropOf(stored)).toMatchObject({ svg: photo })
  expect((await ui.find({ key: 'bg:my-1' }))?.text).toContain('✓')
  await ui.unmount()
})

test('a photo in use shows a Weather row: a choice is kept with it in My backgrounds, Off takes it away, and Undo finds its card', async ($, on) => {
  const photo = `<svg xmlns="http://www.w3.org/2000/svg"><svg id="ccc-photo" viewBox="0 0 320 200"><rect width="320" height="200" fill="#336699"/></svg><svg id="ccc-data" viewBox="0 0 255 10"><rect width="255" height="10"/></svg></svg>`
  const { stored } = world(on, { myScenes: [{ id: 'my-1', name: 'Harbour', svg: photo }], look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Harbour', svg: photo } } })
  await start($)
  const ui = await openBackgrounds($)
  expect((await ui.find({ key: 'bg-weather:off' }))?.props).toMatchObject({ variant: 'secondary' })
  await ui.press({ key: 'bg-weather:snow' })
  const snowy = photo.replace('<svg xmlns', '<svg data-weather="snow" xmlns')
  expect(backdropOf(stored)).toMatchObject({ scene: 'ccc-custom', svg: snowy })
  expect(stored.myScenes).toEqual([{ id: 'my-1', name: 'Harbour', svg: snowy }])
  expect((await ui.find({ key: 'bg-weather:snow' }))?.props).toMatchObject({ variant: 'secondary' })
  expect(await ui.find({ text: /Snow drifts down.*parts around your mouse/ })).toBeDefined()
  // Another kind replaces it; gulls and weather go together.
  await ui.press({ key: 'bg-weather:rain' })
  await ui.press({ key: 'bg-birds:6' })
  expect(weatherOf(String((backdropOf(stored) as { svg: string }).svg))).toBe(1)
  await ui.press({ key: 'bg-weather:off' })
  expect(backdropOf(stored)).toMatchObject({ svg: withBirds(photo, 6) })
  await ui.press({ key: 'undo' })
  expect((await ui.find({ key: 'bg:my-1' }))?.text).toContain('✓')
  await ui.unmount()
})

test('weather is read off and written into a drawing\'s root, and anything else there is kept', () => {
  const root = '<svg data-flock="6 0.2 0.05 0.04 #000000" xmlns="http://www.w3.org/2000/svg"><g data-weather="rain"/></svg>'
  expect(weatherOf(root)).toBe(0)
  expect(weatherOf(withWeather(root, 'mist'))).toBe(6)
  expect(withWeather(withWeather(root, 'mist'), 'petals')).toBe(root.replace('<svg ', '<svg data-weather="petals" '))
  expect(withWeather(withWeather(root, 'embers'), undefined)).toBe(root)
  expect(weatherOf('<svg data-weather="hail"/>')).toBe(0)
})

test('with weather on, How much sets light or heavy and Only while Claude works makes it come and go with a turn; another kind keeps both', async ($, on) => {
  const photo = `<svg xmlns="http://www.w3.org/2000/svg"><svg id="ccc-photo" viewBox="0 0 320 200"><rect width="320" height="200" fill="#336699"/></svg><svg id="ccc-data" viewBox="0 0 255 10"><rect width="255" height="10"/></svg></svg>`
  const snow = withWeather(photo, 'snow')
  const { stored } = world(on, { myScenes: [{ id: 'my-1', name: 'Harbour', svg: snow }], look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Harbour', svg: snow } } })
  await start($)
  const ui = await openBackgrounds($)
  expect((await ui.find({ key: 'bg-weather-amount:normal' }))?.props).toMatchObject({ variant: 'secondary' })
  await ui.press({ key: 'bg-weather-amount:heavy' })
  await ui.press({ key: 'bg-weather-working' })
  const svg = () => String((backdropOf(stored) as { svg: string }).svg)
  expect(weatherSpec(svg())).toEqual({ kind: 'snow', amount: 'heavy', working: true })
  expect(await ui.find({ text: /clears when it's done/ })).toBeDefined()
  await ui.press({ key: 'bg-weather:petals' })
  expect(svg()).toBe(withWeather(photo, { kind: 'petals', amount: 'heavy', working: true }))
  await ui.press({ key: 'bg-weather-amount:normal' })
  await ui.press({ key: 'bg-weather-working' })
  expect(svg()).toBe(withWeather(photo, 'petals'))
  await ui.press({ key: 'bg-weather:off' })
  expect(await ui.find({ key: 'bg-weather-amount:normal' })).toBeUndefined()
  await ui.unmount()
})

test('the photo shader is told the weather as one number: its kind, plus 6 light or 12 heavy, plus 18 while working', () => {
  expect(weatherOf('<svg data-weather="rain"/>')).toBe(1)
  expect(weatherOf('<svg data-weather="rain light"/>')).toBe(7)
  expect(weatherOf('<svg data-weather="mist heavy working"/>')).toBe(36)
  expect(parseWeather('Heavy snow working')).toEqual({ kind: 'snow', amount: 'heavy', working: true })
  expect(parseWeather('heavy')).toBeUndefined()
})

test("Birds keeps a photo's own band and colour, and shows only for photos", async ($, on) => {
  const own = `<svg data-flock="15 0.31 0.045 0.044 #050525" xmlns="http://www.w3.org/2000/svg">`
  expect(withBirds(`${own}</svg>`, 6)).toBe(`${own.replace('"15 ', '"6 ')}</svg>`)
  expect(withBirds(`${own}</svg>`, 40)).toBe(`${own.replace('"15 ', '"16 ')}</svg>`)
  world(on, { myScenes: [{ id: 'my-1', name: 'Mine', svg: CUSTOM }], look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Mine', svg: CUSTOM } } })
  await start($)
  const ui = await openBackgrounds($)
  expect(await ui.find({ key: 'bg:my-1' })).toBeDefined()
  expect(await ui.find({ key: 'bg-birds:0' })).toBeUndefined()
  expect(await ui.find({ key: 'bg-weather:off' })).toBeUndefined()
  await ui.unmount()
})

test('a broken My backgrounds entry in the store is skipped', async ($, on) => {
  world(on, { myScenes: [{ id: 'my-1', name: 'Good', svg: CUSTOM }, { id: 'my-2', name: 'Bad', svg: '<svg><script/></svg>' }, 'junk'] })
  await start($)
  const ui = await openBackgrounds($)
  await ui.press({ key: 'bg-group:mine' })
  expect(await cardKeys(ui)).toEqual(['bg:my-1'])
  await ui.unmount()
})

test('the terminal draws no backgrounds: the view says so and cards carry names only', async ($, on) => {
  world(on)
  await start($)
  const ui = await openBackgrounds($, { surface: 'terminal' })
  expect(await ui.find({ text: /desktop and phone apps/ })).toBeDefined()
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  expect(await ui.find({ key: 'bg:live-tide' })).toBeDefined()
  await ui.unmount()
})

test('the Themes switch goes back to the theme gallery', async ($, on) => {
  world(on)
  await start($)
  const ui = await openBackgrounds($)
  expect(await ui.find({ key: 'apply:fjord' })).toBeUndefined()
  await ui.press({ key: 'view:themes' })
  expect(await ui.find({ key: 'apply:fjord' })).toBeDefined()
  await ui.unmount()
})

test('a Live background in use shows a quality row, High by default; the choice is kept for that background', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, backdrop: { scene: 'ccc-live-tide' } } })
  await start($)
  const ui = await openBackgrounds($)
  expect((await ui.find({ key: 'bg-quality:3' }))?.props).toMatchObject({ variant: 'secondary' })
  await ui.press({ key: 'bg-quality:1' })
  expect(stored.bgQuality).toEqual({ 'live-tide': 1 })
  expect((await ui.find({ key: 'bg-quality:1' }))?.props).toMatchObject({ variant: 'secondary' })
  expect(await ui.find({ text: /only the drawing moves/i })).toBeDefined()
  await ui.press({ key: 'bg-group:nature' })
  await ui.press({ key: 'bg:aurora' })
  expect(await ui.find({ key: 'bg-quality:3' })).toBeUndefined()
  await ui.unmount()
})

test('your own backgrounds come right after No background and Add your own, never past Show all', async ($, on) => {
  world(on, { myScenes: [{ id: 'my-1', name: 'Mine', svg: CUSTOM }] })
  await start($)
  const ui = await openBackgrounds($, { columns: 130 })
  expect((await cardKeys(ui)).slice(0, 4)).toEqual(['bg:none', 'bg-add', 'bg:my-1', `bg:${BACKGROUNDS[0]!.id}`])
  await ui.unmount()
})
