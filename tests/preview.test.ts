import { expect, test } from 'claude-code/testing'

import { THEMES, themeById, themeColors } from '../hooks/library'
import { themeFromColor } from '../hooks/palette'
import { previewSvg, swatches } from '../hooks/preview'
import { checkSceneSvg } from '../hooks/scenes'

test('every preview passes the drawing safety check and stays small', () => {
  for (const theme of THEMES) {
    const svg = previewSvg(themeColors(theme))
    expect({ id: theme.id, problem: checkSceneSvg(svg) }).toEqual({ id: theme.id, problem: null })
    expect(svg.length).toBeLessThan(2500)
  }
})

test("a preview paints the theme's own colours", () => {
  const c = themeColors(themeById('fjord')!)
  const svg = previewSvg(c)
  for (const hex of [c.dark!.anchors!['surface-0'], c.dark!.anchors!['surface-1'], c.dark!.anchors!['text-primary'], c.roles!.accent!]) {
    expect({ hex, used: svg.includes(hex!) }).toEqual({ hex, used: true })
  }
})

test('a preview follows light mode where the app is light', () => {
  const c = themeColors(themeById('fjord')!)
  const svg = previewSvg(c)
  expect(svg).toContain('prefers-color-scheme: light')
  expect(svg).toContain(c.light!.anchors!['surface-0']!)
})

test('a dark-only theme has no light block', () => {
  expect(previewSvg(themeColors(themeById('phosphor')!))).not.toContain('prefers-color-scheme')
})

test('swatches are four colours: page, panel, accent, text', () => {
  const c = themeFromColor('#d6336c')
  expect(swatches(c)).toEqual([c.dark!.anchors!['surface-0'], c.dark!.anchors!['surface-2'], '#d6336c', c.dark!.anchors!['text-primary']])
})

// Previews drawn in one page (the phone app's web view) must not restyle each other.
test('two previews never share style rules', () => {
  const classes = (svg: string) => new Set([...svg.matchAll(/class="([^"]+)"/g)].map(m => m[1]))
  const a = classes(previewSvg(themeColors(themeById('fjord')!)))
  const b = classes(previewSvg(themeColors(themeById('midnight')!)))
  for (const name of a) expect({ name, shared: b.has(name) }).toEqual({ name, shared: false })
})

test('dark colours are painted on the shapes themselves, not only through style rules', () => {
  const c = themeColors(themeById('fjord')!)
  expect(previewSvg(c)).toContain(`fill="${c.dark!.anchors!['surface-0']}"`)
})
