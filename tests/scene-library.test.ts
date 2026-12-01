import { expect, test } from 'claude-code/testing'

import { validateLook } from '../hooks/look'
import { BACKGROUNDS, BG_GROUPS } from '../hooks/scene-library'
import { checkSceneSvg, SCENES } from '../hooks/scenes'

const moving = BACKGROUNDS.filter(b => 'scene' in b.backdrop)

test('the library has at least 24 backgrounds across its groups, each with its own id, name and words', () => {
  expect(BACKGROUNDS.length).toBeGreaterThanOrEqual(24)
  expect(new Set(BACKGROUNDS.map(b => b.id)).size).toBe(BACKGROUNDS.length)
  for (const [group] of BG_GROUPS) expect({ group, count: BACKGROUNDS.filter(b => b.group === group).length > 0 }).toEqual({ group, count: true })
  for (const b of BACKGROUNDS) {
    expect({ id: b.id, ok: /^[a-z][a-z0-9-]{1,24}$/.test(b.id) && b.name.length > 0 && b.alt.length > 10 }).toEqual({ id: b.id, ok: true })
  }
})

test('every moving scene passes our check, stays under 32 KB and has a light version', () => {
  for (const b of moving) {
    expect({ id: b.id, problem: checkSceneSvg(b.svg) }).toEqual({ id: b.id, problem: null })
    expect({ id: b.id, small: b.svg.length < 32_000 }).toEqual({ id: b.id, small: true })
    expect({ id: b.id, light: b.svg.includes('@media (prefers-color-scheme: light)') }).toEqual({ id: b.id, light: true })
  }
})

/** Whether a tag holds an attribute with no value (`<rect hidden/>`). */
const hasBareAttribute = (svg: string): boolean =>
  [...svg.replace(/="[^"]*"/g, '=""').matchAll(/<[a-zA-Z][\w-]*([^>]*)>/g)].some(m =>
    m[1]!.replace(/\/$/, '').trim().split(/\s+/).filter(Boolean).some(token => !token.includes('=')),
  )

// The engine's own Backdrop check refuses these too; ours does not look for them.
test('no scene holds a comment, an attribute value with < or >, or a valueless attribute', () => {
  for (const b of moving) {
    expect({ id: b.id, comment: b.svg.includes('<!--'), angle: /="[^"]*[<>]/.test(b.svg), bare: hasBareAttribute(b.svg) }).toEqual({
      id: b.id,
      comment: false,
      angle: false,
      bare: false,
    })
  }
})

test('every animation is slow: 10 seconds or more', () => {
  for (const b of moving) {
    const seconds = [...b.svg.matchAll(/animation:[^;}]*?([\d.]+)s/g)].map(m => Number(m[1]))
    expect({ id: b.id, animated: seconds.length > 0 }).toEqual({ id: b.id, animated: true })
    expect({ id: b.id, fastest: Math.min(...seconds) >= 10 }).toEqual({ id: b.id, fastest: true })
  }
})

// The phone app draws previews in one web view, where one scene's .sky would restyle another's.
test("every class name and id carries the scene's own prefix", () => {
  for (const b of moving) {
    const names = [...b.svg.matchAll(/\b(?:class|id)="([^"]+)"/g)].flatMap(m => m[1]!.split(/\s+/))
    const stray = names.filter(name => !name.startsWith(`${b.id}-`))
    expect({ id: b.id, stray }).toEqual({ id: b.id, stray: [] })
  }
})

test('SCENES holds every moving background as ccc-<id>, the first three included', () => {
  expect(Object.keys(SCENES).sort()).toEqual(moving.map(b => `ccc-${b.id}`).sort())
  for (const old of ['ccc-aurora', 'ccc-tide', 'ccc-drift']) expect(Object.hasOwn(SCENES, old)).toBe(true)
})

test('still backgrounds are grounds the app draws itself, in the theme colours', () => {
  const still = BACKGROUNDS.filter(b => b.group === 'still')
  expect(still.length).toBeGreaterThanOrEqual(2)
  for (const b of still) expect({ id: b.id, ground: 'gradient' in b.backdrop || 'color' in b.backdrop }).toEqual({ id: b.id, ground: true })
})

test('a look with any library background validates', () => {
  for (const b of BACKGROUNDS) expect({ id: b.id, ok: validateLook({ v: 1, backdrop: b.backdrop }).ok }).toEqual({ id: b.id, ok: true })
})

test('the Live group holds the backgrounds that play on the graphics card, the first three first', () => {
  const live = BACKGROUNDS.filter(b => b.group === 'live')
  expect(live.slice(0, 3).map(b => b.id)).toEqual(['live-tide', 'live-light', 'live-aurora'])
  expect(live.length).toBeGreaterThanOrEqual(13)
  for (const b of live) expect({ id: b.id, shader: typeof b.shader === 'string' && /^[a-z]+$/.test(b.shader) }).toEqual({ id: b.id, shader: true })
})
