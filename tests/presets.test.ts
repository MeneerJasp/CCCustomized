import { expect, test } from 'claude-code/testing'

import { buildTheme } from '../hooks/look'
import { PRESETS } from '../hooks/presets'

test('there are six presets', () => {
  expect(Object.keys(PRESETS).sort()).toEqual(['contrast', 'forest', 'midnight', 'ocean', 'paper', 'sunset'])
})

test('every preset builds and Desktop paints it', () => {
  for (const [name, look] of Object.entries(PRESETS)) {
    const built = buildTheme(look)
    if (!built.ok) throw new Error(`${name}: ${built.error}`)
    expect(built.value.args.colors?.inputs).toBeDefined()
  }
})

test('a dark surface-3 too light is refused with the makeColors line', () => {
  const built = buildTheme({
    v: 1,
    colors: { dark: { anchors: { 'surface-0': '#101010', 'surface-3': '#f0f0f0', 'text-primary': '#ffffff' } } },
  })
  expect(built).toMatchObject({ ok: false, error: expect.stringContaining("Desktop won't paint") })
})

test('a preset plus an override keeps the override', () => {
  expect(buildTheme({ v: 1, preset: 'paper', style: { Text: { fontFamily: ['serif'] } } })).toMatchObject({
    ok: true,
    value: { args: { style: { Text: { fontFamily: ['serif'] } } } },
  })
})

test('an override colour on a preset reaches the palette label', () => {
  const built = buildTheme({ v: 1, preset: 'ocean', colors: { label: 'My ocean' } })
  expect(built).toMatchObject({ ok: true, value: { args: { colors: { label: 'My ocean' } } } })
})

test('an unknown preset is refused by name', () => {
  expect(buildTheme({ v: 1, preset: 'neon' })).toMatchObject({ ok: false, error: expect.stringContaining('preset') })
})

test('a scene backdrop maps to scene and glass, without the svg', () => {
  const built = buildTheme({ v: 1, backdrop: { scene: 'ccc-custom', svg: '<svg/>', glass: { blur: 4 } } })
  expect(built).toMatchObject({ ok: true, value: { args: { backdrop: { scene: 'ccc-custom', glass: { blur: 4 } } } } })
  if (built.ok) expect(JSON.stringify(built.value.args)).not.toContain('<svg')
})

test('an empty look builds to no attributes', () => {
  expect(buildTheme({ v: 1 })).toEqual({ ok: true, value: { args: {}, warnings: [] } })
})
