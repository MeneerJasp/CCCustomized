import { expect, test } from 'claude-code/testing'

import { FAMILIES, THEMES, themeById, themeColors } from '../hooks/library'
import { buildTheme, validateLook } from '../hooks/look'
import { hexToHsl } from '../hooks/palette'

test('34 themes with unique ids, and every family used', () => {
  expect(THEMES).toHaveLength(34)
  expect(new Set(THEMES.map(t => t.id)).size).toBe(34)
  for (const family of FAMILIES) expect({ family, used: THEMES.some(t => t.family === family) }).toEqual({ family, used: true })
})

test('every theme builds a palette Desktop paints', { timeoutMs: 60_000 }, () => {
  for (const theme of THEMES) {
    const built = buildTheme({ v: 1, preset: theme.id })
    if (!built.ok) throw new Error(`${theme.id}: ${built.error}`)
    expect(built.value.args.colors?.label).toBe(theme.name)
  }
})

test('the first version\'s theme ids still resolve', () => {
  for (const id of ['paper', 'midnight', 'forest', 'ocean', 'sunset', 'contrast']) expect({ id, found: themeById(id) !== undefined }).toEqual({ id, found: true })
  expect(buildTheme({ v: 1, preset: 'paper' })).toMatchObject({ ok: true })
})

test('Paper keeps its hand-tuned page colour and High contrast asks for stronger borders', () => {
  expect(themeColors(themeById('paper')!).light?.anchors?.['surface-0']).toBe('#efe6d3')
  expect(themeColors(themeById('contrast')!).contrast).toBe('more')
})

test('Phosphor is dark only', () => {
  const c = themeColors(themeById('phosphor')!)
  expect(c.only).toBe('dark')
  expect(c.light).toBeUndefined()
})

test('a seed look builds a whole theme from its colour', () => {
  const built = buildTheme({ v: 1, seed: '#d6336c' })
  expect(built).toMatchObject({ ok: true, value: { args: { colors: { label: 'From #d6336c' } } } })
})

test('a look takes a preset or a seed, not both, and a seed must be #rrggbb', () => {
  expect(validateLook({ v: 1, preset: 'fjord', seed: '#d6336c' })).toMatchObject({ ok: false, error: expect.stringContaining('seed') })
  expect(validateLook({ v: 1, seed: 'teal' }).ok).toBe(false)
  expect(validateLook({ v: 1, seed: '#d6336c' }).ok).toBe(true)
})

test('colours in the look still override the theme', () => {
  const built = buildTheme({ v: 1, preset: 'fjord', colors: { label: 'My fjord', roles: { accent: '#ff0000' } } })
  expect(built).toMatchObject({ ok: true, value: { args: { colors: { label: 'My fjord' } } } })
})

test('an unknown theme id is refused by name', () => {
  expect(buildTheme({ v: 1, preset: 'neon' })).toMatchObject({ ok: false, error: expect.stringContaining('preset') })
})

// Quality: themes must look different, not just change the accent on the same near-black page.
test('dark pages differ visibly across the library', () => {
  const pages = THEMES.filter(t => t.id !== 'contrast').map(t => themeColors(t).dark?.anchors?.['surface-0'] ?? '')
  expect(new Set(pages).size).toBeGreaterThanOrEqual(30)
  const lightness = pages.map(hex => hexToHsl(hex).l)
  expect(Math.max(...lightness) - Math.min(...lightness)).toBeGreaterThanOrEqual(0.08)
  const tinted = pages.filter(hex => hexToHsl(hex).s >= 0.2).length
  expect(tinted).toBeGreaterThanOrEqual(15)
})
