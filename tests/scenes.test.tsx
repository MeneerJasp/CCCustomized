import { expect, mock, test } from 'claude-code/testing'

import { validateLook } from '../hooks/look'
import { BACKGROUNDS } from '../hooks/scene-library'
import { checkSceneSvg, SCENES } from '../hooks/scenes'
import { start, world } from './helpers'

const CUSTOM = '<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" fill="#123456"/></svg>'

const backdrop = (scene: string, plugin: string) =>
  ({
    plugin: 'cccustomized',
    surface: 'desktop',
    component: 'Backdrop',
    requestId: 'backdrop',
    props: { scene, plugin, glass: false },
  }) as const

test('hostile svgs are refused', () => {
  const bad = [
    '<svg><image/></svg>',
    '<svg><script>x</script></svg>',
    '<svg><foreignObject/></svg>',
    '<svg><a href="x"/></svg>',
    '<svg style="fill:url(http://x)"/>',
    '<svg><style>@import "x";</style></svg>',
    '<svg><style>@font-face{}</style></svg>',
    '<svg><rect fill="data:x"/></svg>',
    '<!DOCTYPE svg><svg/>',
    '<svg><![CDATA[x]]></svg>',
    '<?xml-stylesheet x?><svg/>',
    '<svg>\\</svg>',
    '<svg>&#60;</svg>',
    'not svg at all',
    `<svg>${'x'.repeat(131_073)}</svg>`,
  ]
  for (const svg of bad) expect({ svg: svg.slice(0, 40), refused: checkSceneSvg(svg) !== null }).toEqual({ svg: svg.slice(0, 40), refused: true })
})

test('url(#local) and plain entities are allowed', () => {
  expect(checkSceneSvg('<svg viewBox="0 0 1 1"><rect fill="url(#g)"/><text>a &amp; b</text></svg>')).toBeNull()
})

test('a look with a hostile custom svg is refused', () => {
  expect(validateLook({ v: 1, backdrop: { scene: 'ccc-custom', svg: '<svg><script/></svg>' } })).toMatchObject({
    ok: false,
    error: expect.stringContaining('backdrop.svg'),
  })
})

test('ccc-custom needs an svg, and built-in scenes take none', () => {
  expect(validateLook({ v: 1, backdrop: { scene: 'ccc-custom' } }).ok).toBe(false)
  expect(validateLook({ v: 1, backdrop: { scene: 'ccc-aurora', svg: CUSTOM } }).ok).toBe(false)
  expect(validateLook({ v: 1, backdrop: { scene: 'ccc-nope' } }).ok).toBe(false)
  expect(validateLook({ v: 1, backdrop: { scene: 'ccc-custom', svg: CUSTOM } }).ok).toBe(true)
})

test('our scene draws even when another mod owns the theme call', async $ => {
  const ui = await $.ui.mount(backdrop('ccc-aurora', 'other-mod'))
  expect((await ui.find({ type: 'Svg' }))?.props).toMatchObject({ source: SCENES['ccc-aurora'] })
  await ui.unmount()
})

test('every library scene draws as its own picture', async $ => {
  const ui = await $.ui.mount(backdrop('ccc-snow', 'cccustomized'))
  expect((await ui.find({ type: 'Svg' }))?.props).toMatchObject({ source: SCENES['ccc-snow'], alt: expect.stringContaining('Snowflakes') })
  await ui.unmount()
})

test('a scene that is not ours is left to its owner', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  const ui = await $.ui.mount(backdrop('lagoon', 'other-mod'))
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  await ui.unmount()
})

test('ccc-custom draws the stored look\'s svg', async ($, on) => {
  mock.store(on, { look: { v: 1, backdrop: { scene: 'ccc-custom', svg: CUSTOM } } })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 't' } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(backdrop('ccc-custom', 'cccustomized'))
  expect((await ui.find({ type: 'Svg' }))?.props).toMatchObject({ source: CUSTOM })
  await ui.unmount()
})

const LIVE: [string, string][] = BACKGROUNDS.filter(b => b.group === 'live').map(b => [(b.backdrop as { scene: string }).scene, `hooks/shaders/${b.shader}.ts`])

test('there are at least 13 live backgrounds, each with a shader of its own', () => {
  expect(LIVE.length).toBeGreaterThanOrEqual(13)
  expect(new Set(LIVE.map(([, file]) => file)).size).toBe(LIVE.length)
})

test('a live background plays its shader on the desktop over a finished picture, at High by default', async $ => {
  for (const [scene, file] of LIVE) {
    const ui = await $.ui.mount(backdrop(scene, 'cccustomized'))
    expect({ scene, shader: (await ui.find({ type: 'Shader' }))?.props }).toMatchObject({ scene, shader: { module: file, values: { q: 3 } } })
    expect((await ui.find({ type: 'Svg' }))?.props.source).toBe(SCENES[scene])
    await ui.unmount()
  }
})

test('the phone app gets the live background as its picture alone', async $ => {
  for (const [scene] of LIVE) {
    const ui = await $.ui.mount({ ...backdrop(scene, 'cccustomized'), surface: 'mobile' })
    expect(await ui.find({ type: 'Shader' })).toBeUndefined()
    expect((await ui.find({ type: 'Svg' }))?.props.source).toBe(SCENES[scene])
    await ui.unmount()
  }
})

test('quality: Ultra low is a still picture, Low the moving drawing alone, Medium to Ultra high the shader', async ($, on) => {
  const levels = { 'live-tide': 0, 'live-light': 1, 'live-aurora': 2, 'live-embers': 4 }
  world(on, { bgQuality: levels })
  await start($)
  const draw = async (scene: string) => {
    const ui = await $.ui.mount(backdrop(scene, 'cccustomized'))
    const found = { shader: (await ui.find({ type: 'Shader' }))?.props, svg: String((await ui.find({ type: 'Svg' }))?.props.source) }
    await ui.unmount()
    return found
  }
  const still = await draw('ccc-live-tide')
  expect(still.shader).toBeUndefined()
  expect(still.svg).toContain('animation:none')
  expect(checkSceneSvg(still.svg)).toBeNull()
  const low = await draw('ccc-live-light')
  expect(low.shader).toBeUndefined()
  expect(low.svg).toBe(SCENES['ccc-live-light'])
  expect((await draw('ccc-live-aurora')).shader).toMatchObject({ values: { q: 2 } })
  expect((await draw('ccc-live-embers')).shader).toMatchObject({ values: { q: 4 } })
})

test('a broken quality in the store is ignored: High', async ($, on) => {
  world(on, { bgQuality: { 'live-tide': 9, 'live-light': 'x', junk: 1 } })
  await start($)
  for (const scene of ['ccc-live-tide', 'ccc-live-light']) {
    const ui = await $.ui.mount(backdrop(scene, 'cccustomized'))
    expect((await ui.find({ type: 'Shader' }))?.props).toMatchObject({ values: { q: 3 } })
    await ui.unmount()
  }
})
