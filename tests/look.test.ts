import { expect, test } from 'claude-code/testing'

import { buildTheme, loadLook, mergeLook, validateLook } from '../hooks/look'

const SAMPLE_LOOK = {
  v: 1,
  preset: 'paper',
  colors: {
    label: 'Sample',
    roles: { accent: '#2f5d8c', danger: '#b3392f' },
    light: { anchors: { 'surface-0': '#efe6d3', 'text-primary': '#2a241d' }, git: { added: '#2d8a4e' } },
    dark: { anchors: { 'surface-0': '#1f1a15', 'text-primary': '#f0e7d7' } },
    codeTheme: { dark: 'nord' },
    contrast: 'more',
  },
  backdrop: { scene: 'ccc-aurora', glass: { blur: 14, opacity: 0.55, tint: '#101018' } },
  style: {
    Text: { fontFamily: ['serif'], fontSize: 16, lineHeight: 24, letterSpacing: 0.5, fontWeight: 'medium', italic: false },
    Heading: { color: 'text-primary' },
    UserMessage: [
      { backgroundColor: '#fde68a', rotate: -1.5, radius: 2, padding: 16, shadow: { y: 3, blur: 8, color: '#00000055' } },
      { backgroundColor: 'bg-user-message', rotate: 1, radius: [2, 2, 8, 8] },
    ],
    AssistantMessage: { backgroundColor: 'surface-1', borderColor: 'border', borderWidth: 1, paddingX: 12 },
    ToolUse: { color: '#2b2416', backgroundColor: '#ffffff88', radius: 6 },
  },
  sound: { ambience: { layers: [] } },
  overrideColorScheme: 'dark',
}

test('a full valid look passes', () => {
  expect(validateLook(SAMPLE_LOOK)).toMatchObject({ ok: true })
})

test('an unknown key is refused by name', () => {
  expect(validateLook({ v: 1, wallpaper: 1 })).toEqual({ ok: false, error: expect.stringContaining('wallpaper') })
})

test('a bad colour is refused with its path', () => {
  expect(validateLook({ v: 1, colors: { roles: { accent: 'red' } } })).toMatchObject({
    ok: false,
    error: expect.stringContaining('colors.roles.accent'),
  })
})

test('fontSize 40 is refused with its range', () => {
  expect(validateLook({ v: 1, style: { Text: { fontSize: 40 } } })).toMatchObject({
    ok: false,
    error: expect.stringContaining('11–28'),
  })
})

test('a lineHeight below fontSize is refused', () => {
  expect(validateLook({ v: 1, style: { Text: { fontSize: 20, lineHeight: 18 } } }).ok).toBe(false)
})

test('five UserMessage rules are refused', () => {
  expect(validateLook({ v: 1, style: { UserMessage: [{}, {}, {}, {}, {}] } }).ok).toBe(false)
})

test('rotate is refused on Text, where the app has no tilt', () => {
  expect(validateLook({ v: 1, style: { Text: { rotate: 1 } } }).ok).toBe(false)
})

test('a font family outside the five is refused', () => {
  expect(validateLook({ v: 1, style: { Text: { fontFamily: ['Comic Sans'] } } }).ok).toBe(false)
})

test('a scene that is not ours is refused', () => {
  expect(validateLook({ v: 1, backdrop: { scene: 'lagoon' } }).ok).toBe(false)
})

test('a glass tint must be a raw colour', () => {
  expect(validateLook({ v: 1, backdrop: { scene: 'ccc-aurora', glass: { tint: 'surface-0' } } }).ok).toBe(false)
})

test('a backdrop with two kinds at once is refused', () => {
  expect(validateLook({ v: 1, backdrop: { color: '#000000', scene: 'ccc-aurora' } }).ok).toBe(false)
})

test('v must be 1', () => {
  expect(validateLook({ v: 2 }).ok).toBe(false)
})

test('merge keeps untouched roles and replaces the ones given', () => {
  const merged = mergeLook(
    { v: 1, colors: { roles: { accent: '#111111', danger: '#222222' } } },
    { v: 1, colors: { roles: { accent: '#333333' } } },
  )
  expect(merged.colors?.roles).toEqual({ accent: '#333333', danger: '#222222' })
})

test('merge replaces a style part whole and keeps other parts', () => {
  const merged = mergeLook(
    { v: 1, style: { Text: { fontSize: 15 }, Heading: { italic: true } } },
    { v: 1, style: { Text: { fontFamily: ['serif'] } } },
  )
  expect(merged.style).toEqual({ Text: { fontFamily: ['serif'] }, Heading: { italic: true } })
})

test('merge replaces the backdrop whole', () => {
  const merged = mergeLook({ v: 1, backdrop: { scene: 'ccc-aurora' } }, { v: 1, backdrop: { color: '#000000' } })
  expect(merged.backdrop).toEqual({ color: '#000000' })
})

test('loadLook of anything invalid is null, without throwing', () => {
  for (const raw of [null, undefined, 3, 'x', [], { v: 2 }, { v: 1, colors: 5 }, { v: 1, style: { Text: { fontSize: 99 } } }]) {
    expect(loadLook(raw)).toBeNull()
  }
})

test('loadLook of a valid look returns it', () => {
  expect(loadLook({ v: 1, preset: 'paper' })).toEqual({ v: 1, preset: 'paper' })
})

// Review finding 4: names every object inherits are not fields.
test('inherited names are not fields', () => {
  for (const key of ['constructor', 'toString', 'hasOwnProperty', 'valueOf']) {
    expect({ key, ok: validateLook({ v: 1, style: { Text: { [key]: 1 } } }).ok }).toEqual({ key, ok: false })
    expect({ key, ok: validateLook({ v: 1, [key]: 1 }).ok }).toEqual({ key, ok: false })
  }
})

test('shadows use the app ranges: x and y -16 to 16, blur 0 to 32', () => {
  expect(validateLook({ v: 1, style: { UserMessage: { shadow: { x: 20, color: '#000000' } } } }).ok).toBe(false)
  expect(validateLook({ v: 1, style: { UserMessage: { shadow: { blur: 40, color: '#000000' } } } }).ok).toBe(false)
  expect(validateLook({ v: 1, style: { UserMessage: { shadow: { x: 16, y: -16, blur: 32, color: '#000000' } } } }).ok).toBe(true)
})

test('a style over 65536 characters is refused, naming style', () => {
  const heavy = { backgroundColor: '#ffffff', fill: { vector: { note: 'x'.repeat(19_900) } } }
  expect(validateLook({ v: 1, style: { UserMessage: [heavy, heavy, heavy, heavy] } })).toMatchObject({ ok: false, error: expect.stringContaining('style') })
})

// A converted photo: its cells and the strip of detail tools/photo-to-background.html draws.
const PHOTO_SVG = '<svg xmlns="http://www.w3.org/2000/svg"><svg id="ccc-photo" width="100%" height="89%" viewBox="0 0 128 80"><rect width="128" height="80" fill="#336699"/></svg><svg id="ccc-data" y="89%" width="100%" height="11%" viewBox="0 0 255 24"><rect width="255" height="24"/></svg></svg>'

test('a converted photo is frosted in a neutral dark, not the theme colour, unless the look names a glass', () => {
  const photo = buildTheme({ v: 1, preset: 'plum', backdrop: { scene: 'ccc-custom', svg: PHOTO_SVG } })
  expect(photo).toMatchObject({ ok: true, value: { args: { backdrop: { scene: 'ccc-custom', glass: { blur: 8, tint: '#101113', opacity: 0.6 } } } } })
  const named = buildTheme({ v: 1, backdrop: { scene: 'ccc-custom', svg: PHOTO_SVG, glass: { blur: 20 } } })
  expect(named).toMatchObject({ ok: true, value: { args: { backdrop: { glass: { blur: 20 } } } } })
  const drawn = buildTheme({ v: 1, backdrop: { scene: 'ccc-custom', svg: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="9" height="9"/></svg>' } })
  expect(drawn.ok && drawn.value.args.backdrop).toEqual({ scene: 'ccc-custom' })
})
