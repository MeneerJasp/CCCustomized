import { expect, test } from 'claude-code/testing'

import { validateLook } from '../hooks/look'
import { LOOKS } from '../hooks/looks'
import { SCENES } from '../hooks/scenes'
import type { Look } from '../types'
import { openStudio, start, world } from './helpers'

// Looks: a whole mood in one press — theme, background, type and sound together.

type Ui = Awaited<ReturnType<typeof openStudio>>
const lookKeys = async (ui: Ui) => (await ui.findAll({ type: 'Button' })).map(b => b.key ?? '').filter(k => k.startsWith('look:'))

test('every look is a valid look with a real background, and the names are unique', () => {
  expect(LOOKS.length).toBeGreaterThanOrEqual(8)
  expect(new Set(LOOKS.map(l => l.id)).size).toBe(LOOKS.length)
  for (const l of LOOKS) {
    expect({ id: l.id, ok: validateLook(l.look).ok }).toEqual({ id: l.id, ok: true })
    const scene = l.look.backdrop && 'scene' in l.look.backdrop ? l.look.backdrop.scene : undefined
    expect({ id: l.id, scene: scene === undefined || scene in SCENES }).toEqual({ id: l.id, scene: true })
  }
})

test('the studio has a Looks view, and pressing a look sets theme, background, type and sound at once', async ($, on) => {
  const { stored, seen } = world(on, { look: { v: 1, preset: 'paper' } })
  await start($)
  const ui = await openStudio($, { columns: 130 })
  await ui.press({ key: 'view:looks' })
  // Two rows of four until Show all, as the other galleries.
  expect(await lookKeys(ui)).toEqual(LOOKS.slice(0, 8).map(l => `look:${l.id}`))
  await ui.press({ key: 'show-all' })
  expect(await lookKeys(ui)).toEqual(LOOKS.map(l => `look:${l.id}`))
  const rainy = LOOKS.find(l => l.id === 'rainy-evening')!
  await ui.press({ key: 'look:rainy-evening' })
  expect(stored.look).toEqual(rainy.look)
  const args = seen.at(-1)?.args as { backdrop?: { scene?: string }; sound?: { ambience?: unknown }; style?: unknown }
  expect(args.backdrop?.scene).toBe('ccc-live-rainglass')
  expect(args.sound?.ambience).toBeDefined()
  expect(args.style).toEqual(rainy.look.style)
  // The look in use is marked.
  expect((await ui.find({ key: 'look:rainy-evening' }))?.text).toContain('✓')
  await ui.unmount()
})

test('Undo after a look brings back the whole look before it', async ($, on) => {
  const before: Look = { v: 1, preset: 'paper', style: { Text: { fontFamily: ['mono'] } } }
  const { stored } = world(on, { look: before })
  await start($)
  const ui = await openStudio($, { columns: 130 })
  await ui.press({ key: 'view:looks' })
  await ui.press({ key: `look:${LOOKS[0]!.id}` })
  await ui.press({ key: 'undo' })
  expect(stored.look).toEqual(before)
  await ui.unmount()
})
