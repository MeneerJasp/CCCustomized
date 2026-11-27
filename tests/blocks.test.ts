import { expect, test } from 'claude-code/testing'

import { loadBlocks, validateBlock } from '../hooks/blocks'
import { asMod, blocks, start, stat, WITH_MOD, world } from './helpers'

type StoredBlock = { id: string; owner: string; data?: Record<string, unknown>; perProject?: boolean }

const owned = (owner: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ ...stat(`b${i}`), owner, perProject: false, updatedAt: 0 }))

test('Claude upserts a manual stat block and owns it', async ($, on) => {
  const { stored } = world(on)
  await start($)
  expect((await blocks($, { action: 'upsert', block: stat('prs') })).isError).toBeUndefined()
  expect(stored.blocks).toEqual([expect.objectContaining({ id: 'prs', owner: 'claude', data: { value: '1' } })])
})

test('a mod upserts a block and owns it', WITH_MOD, async ($, on) => {
  const { stored } = world(on)
  await start($)
  await asMod($, { action: 'upsert', block: stat('weather') })
  expect((stored.blocks as StoredBlock[])[0]).toMatchObject({ id: 'weather', owner: 'code-mod' })
})

test('an owner given in the input is ignored', async ($, on) => {
  const { stored } = world(on)
  await start($)
  await blocks($, { action: 'upsert', block: stat('x', { owner: 'someone-else', updatedAt: 5 }) })
  expect((stored.blocks as StoredBlock[])[0]?.owner).toBe('claude')
})

test('the 25th block is refused', async ($, on) => {
  const { stored } = world(on, { blocks: owned('claude', 24) })
  await start($)
  expect(await blocks($, { action: 'upsert', block: stat('one-more') })).toMatchObject({ isError: true, result: expect.stringContaining('24') })
  expect(stored.blocks).toHaveLength(24)
})

test('a 9th block from one mod is refused', WITH_MOD, async ($, on) => {
  const { logs } = world(on, { blocks: owned('code-mod', 8) })
  await start($)
  await asMod($, { action: 'upsert', block: stat('ninth') })
  expect(logs.at(-1)).toContain('"isError":true')
  expect(logs.at(-1)).toContain('8')
})

test("a mod cannot change or remove another owner's block", WITH_MOD, async ($, on) => {
  const { logs, stored } = world(on, { blocks: [{ ...stat('prs'), owner: 'claude', perProject: false, updatedAt: 0 }] })
  await start($)
  await asMod($, { action: 'set_data', id: 'prs', data: { value: '99' } })
  expect(logs.at(-1)).toContain('belongs to claude')
  await asMod($, { action: 'remove', id: 'prs' })
  expect(logs.at(-1)).toContain('belongs to claude')
  await asMod($, { action: 'upsert', block: stat('prs', { data: { value: '7' } }) })
  expect(logs.at(-1)).toContain('belongs to claude')
  expect((stored.blocks as StoredBlock[])[0]?.data).toEqual({ value: '1' })
})

test("a mod's get lists only its own blocks", WITH_MOD, async ($, on) => {
  const { logs } = world(on, { blocks: [{ ...stat('secret'), owner: 'claude', perProject: false, updatedAt: 0 }, { ...stat('mine'), owner: 'code-mod', perProject: false, updatedAt: 0 }] })
  await start($)
  await asMod($, { action: 'get' })
  expect(logs.at(-1)).toContain('mine')
  expect(logs.at(-1)).not.toContain('secret')
})

test('oversized and malformed content is refused with the field named', () => {
  const cases: [unknown, string][] = [
    [stat('a', { layout: 'text', data: { text: 'x'.repeat(2001) } }), 'data.text'],
    [stat('a', { layout: 'list', data: { items: Array.from({ length: 21 }, () => 'i') } }), 'data.items'],
    [stat('a', { layout: 'list', data: { items: ['x'.repeat(201)] } }), 'data.items[0]'],
    [stat('a', { layout: 'progress', data: { progress: 1.5 } }), 'data.progress'],
    [stat('Bad ID!'), 'id'],
    [stat('a', { title: 'x'.repeat(65) }), 'title'],
    [stat('a', { layout: 'pie' }), 'layout'],
    [stat('a', { source: 'weather' }), 'source'],
    [stat('a', { source: 'context', data: { value: '1' } }), 'data'],
    [stat('a', { color: 'red' }), 'color'],
  ]
  for (const [input, field] of cases) {
    const checked = validateBlock(input, 'claude')
    expect({ field, ok: checked.ok }).toEqual({ field, ok: false })
    if (!checked.ok) expect(checked.error.startsWith(field)).toBe(true)
  }
})

test('control characters are stripped from text and items', () => {
  const checked = validateBlock(stat('a', { layout: 'list', title: 'T\u0007itle', data: { items: ['a\u0000b', 'line\nbreak\tok'] } }), 'claude')
  expect(checked).toMatchObject({ ok: true, value: { title: 'Title', data: { items: ['ab', 'line\nbreak\tok'] } } })
})

test('per-project data is kept apart per project and survives switching', async ($, on) => {
  let root = '/a'
  const { stored } = world(on, {}, { root: () => root })
  await start($)
  await blocks($, { action: 'upsert', block: stat('prs', { perProject: true, data: undefined }) })
  await blocks($, { action: 'set_data', id: 'prs', data: { value: '3' } })
  root = '/b'
  await blocks($, { action: 'set_data', id: 'prs', data: { value: '5' } })
  root = '/a'
  expect(stored['project:/a']).toEqual({ prs: { value: '3' } })
  expect(stored['project:/b']).toEqual({ prs: { value: '5' } })
  expect((stored.blocks as StoredBlock[])[0]?.data).toBeUndefined()
})

test('the 51st project drops the oldest project data', async ($, on) => {
  const roots = Array.from({ length: 50 }, (_, i) => `/p${i}`)
  const seed: Record<string, unknown> = { projects: roots, blocks: [{ ...stat('prs'), perProject: true, owner: 'claude', updatedAt: 0, data: undefined }] }
  for (const r of roots) seed[`project:${r}`] = { prs: { value: r } }
  const { stored } = world(on, seed, { root: () => '/new' })
  await start($)
  await blocks($, { action: 'set_data', id: 'prs', data: { value: 'n' } })
  expect(stored['project:/new']).toEqual({ prs: { value: 'n' } })
  expect(stored['project:/p49']).toBeUndefined()
  expect(stored['project:/p0']).toBeDefined()
  expect((stored.projects as string[])[0]).toBe('/new')
  expect(stored.projects).toHaveLength(50)
})

test('remove deletes the block', async ($, on) => {
  const { stored } = world(on, { blocks: owned('claude', 2) })
  await start($)
  await blocks($, { action: 'remove', id: 'b0' })
  expect((stored.blocks as StoredBlock[]).map(b => b.id)).toEqual(['b1'])
})

test('upsert with a place puts the block there', async ($, on) => {
  const { stored } = world(on)
  await start($)
  await blocks($, { action: 'upsert', block: stat('clock', { source: 'clock', data: undefined }), place: 'band' })
  expect((stored.layout as { place: Record<string, string> }).place.clock).toBe('band')
})

test('garbage stored blocks load as nothing, and bad entries are dropped', () => {
  expect(loadBlocks('nope')).toEqual([])
  expect(loadBlocks([{ id: 'ok', title: 'OK', layout: 'stat', source: 'turns', perProject: false, owner: 'claude', updatedAt: 0 }, { id: 'Bad!' }, 3]))
    .toEqual([{ id: 'ok', title: 'OK', layout: 'stat', source: 'turns', perProject: false, owner: 'claude', updatedAt: 0 }])
})

test('an unknown action is refused', async ($, on) => {
  world(on)
  await start($)
  expect(await blocks($, { action: 'paint' })).toMatchObject({ isError: true })
})
