import { expect, mock, test } from 'claude-code/testing'

import { validateLook } from '../hooks/look'
import { checkSceneSvg, SCENES } from '../hooks/scenes'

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

const LIVE: [string, string][] = [
  ['ccc-live-tide', 'hooks/shaders/tide.ts'],
  ['ccc-live-light', 'hooks/shaders/light.ts'],
  ['ccc-live-aurora', 'hooks/shaders/aurora.ts'],
]

test('a live background plays its shader on the desktop, over a finished picture', async $ => {
  for (const [scene, file] of LIVE) {
    const ui = await $.ui.mount(backdrop(scene, 'cccustomized'))
    expect({ scene, shader: (await ui.find({ type: 'Shader' }))?.props.module }).toEqual({ scene, shader: file })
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
