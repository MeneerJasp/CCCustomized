import { expect, test } from 'claude-code/testing'

import { buildTheme } from '../hooks/look'
import { hexToHsl, hslToHex, parseColor, themeFromColor } from '../hooks/palette'

test('colours parse in every spelling', () => {
  expect(['#ABC', 'abc', ' Teal ', '#D6336C', 'd6336c', 'RebeccaPurple'].map(parseColor)).toEqual([
    '#aabbcc',
    '#aabbcc',
    '#008080',
    '#d6336c',
    '#d6336c',
    '#663399',
  ])
})

test('anything that is not a colour is null', () => {
  for (const input of ['', '   ', 'rgb(1,2,3)', '#12345', 'notacolour', '#gggggg', '##abc', 'toString']) {
    expect({ input, parsed: parseColor(input) }).toEqual({ input, parsed: null })
  }
})

test('hsl round-trips', () => {
  for (const hex of ['#d6336c', '#88c0d0', '#000000', '#ffffff', '#808080', '#3fb950']) {
    const { h, s, l } = hexToHsl(hex)
    expect({ hex, back: hslToHex(h, s, l) }).toEqual({ hex, back: hex })
  }
})

const paints = (seed: string) => {
  const built = buildTheme({ v: 1, colors: themeFromColor(seed) })
  if (!built.ok) throw new Error(`${seed}: ${built.error}`)
  return built.value
}

test('any colour makes a theme Desktop paints, in both modes', { timeoutMs: 60_000 }, () => {
  for (let i = 0; i < 200; i++) {
    const seed = `#${(((i * 2654435761) >>> 8) & 0xffffff).toString(16).padStart(6, '0')}`
    paints(seed)
  }
})

test('black, white and greys make themes too', () => {
  for (const seed of ['#000000', '#ffffff', '#808080', '#1a1a1a', '#f0f0f0']) paints(seed)
})

test('both modes come out, with every surface and text colour', () => {
  const c = themeFromColor('#88c0d0')
  expect(Object.keys(c.dark?.anchors ?? {}).sort()).toEqual(
    ['surface-0', 'surface-1', 'surface-2', 'surface-3', 'text-muted', 'text-primary', 'text-secondary'].sort(),
  )
  expect(Object.keys(c.light?.anchors ?? {}).sort()).toEqual(['surface-0', 'surface-1', 'surface-2', 'text-muted', 'text-primary', 'text-secondary'].sort())
  expect(c.roles?.accent).toBe('#88c0d0')
})

test('the greys lean toward the colour', () => {
  const warm = hexToHsl(themeFromColor('#e0784a').dark?.anchors?.['surface-1'] ?? '')
  const cool = hexToHsl(themeFromColor('#2f6fed').dark?.anchors?.['surface-1'] ?? '')
  expect(Math.abs(warm.h - hexToHsl('#e0784a').h)).toBeLessThan(6)
  expect(Math.abs(cool.h - hexToHsl('#2f6fed').h)).toBeLessThan(6)
})

test('danger stays red, success green and warning amber whatever the colour', () => {
  for (const seed of ['#2f6fed', '#e0784a', '#3fb950', '#e7a3c5']) {
    const roles = themeFromColor(seed).roles!
    const hue = (hex: string) => hexToHsl(hex).h
    expect({ seed, danger: Math.min(hue(roles.danger!), 360 - hue(roles.danger!)) < 20 }).toEqual({ seed, danger: true })
    expect({ seed, success: Math.abs(hue(roles.success!) - 140) <= 10 }).toEqual({ seed, success: true })
    expect({ seed, warning: Math.abs(hue(roles.warning!) - 38) <= 10 }).toEqual({ seed, warning: true })
  }
})

test('a tuning anchor and label win over the generator', () => {
  const c = themeFromColor('#88c0d0', { label: 'Fjord', anchors: { dark: { 'surface-0': '#101317' } } })
  expect(c.label).toBe('Fjord')
  expect(c.dark?.anchors?.['surface-0']).toBe('#101317')
  expect(c.dark?.anchors?.['surface-1']).toBeDefined()
})

test('a dark-only tuning has no light mode', () => {
  const c = themeFromColor('#3fb950', { only: 'dark' })
  expect(c.only).toBe('dark')
  expect(c.light).toBeUndefined()
  paints('#3fb950')
})
