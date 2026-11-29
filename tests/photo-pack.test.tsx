import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { packId, parsePack } from '../hooks/photo-pack'
import { start, world } from './helpers'

// A converted photo as the converter saves it: its own drawing (cells and strip), then its full-quality drawings.
const photo = (colour: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg"><svg id="ccc-photo" width="100%" height="87%" viewBox="0 0 128 72" preserveAspectRatio="xMidYMid meet"><rect width="128" height="72" fill="#${colour}"/></svg><svg id="ccc-data" y="87%" width="100%" height="13%"><rect width="1" height="1"/></svg></svg>`
const tile = (i: number, pad = 0) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="19200" height="10" viewBox="0 0 1920 1"><rect width="1920" height="1" fill="#${String(i).padStart(6, '0')}"/>${'<g></g>'.repeat(pad)}</svg>`
const pack = (svg: string, tiles: string[], count = tiles.length) => [`ccc-photo 2 ${count} #102030`, svg, ...tiles].join('\n')

const DATA = 'C:\\Users\\me\\.claude\\plugins\\data\\cccustomized'

/** A disk in memory under the fs calls, and the plugin's data folder. */
const disk = (on: On, files: Record<string, string>) => {
  const path = (e: unknown) => (e as { path: string }).path.replace(/\\/g, '/')
  const written: string[] = []
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: DATA } }) as never)
  on('fs.stat', (_, e) => {
    const text = files[path(e)]
    if (text === undefined) throw new Error('ENOENT')
    return { value: { kind: 'file', size: text.length, mtimeMs: 0, isLink: false } } as never
  })
  on('fs.exists', (_, e) => ({ value: files[path(e)] !== undefined }) as never)
  on('fs.read', (_, e) => {
    const { offset = 0, length } = e as { offset?: number; length?: number }
    const text = files[path(e)]
    if (text === undefined) throw new Error('ENOENT')
    return { value: text.slice(offset, length === undefined ? undefined : offset + length) } as never
  })
  on('fs.write', (_, e) => {
    const { text } = e as { text: string }
    if (text.length > 4 * 1024 * 1024) throw new Error('over 4 MiB')
    files[path(e)] = text
    written.push(path(e))
    return { value: undefined } as never
  })
  return written
}

const backdrop = (surface: 'desktop' | 'mobile') =>
  ({ plugin: 'cccustomized', surface, component: 'Backdrop', requestId: 'b', props: { scene: 'ccc-custom', plugin: 'cccustomized', glass: false } }) as const
const lookTool = ($: { tool: { call: (e: never) => Promise<unknown> } }, svgFile: string) =>
  $.tool.call({ tool: 'mcp__cccustomized__look', action: 'set', look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Landscape', svgFile } } } as never) as Promise<{
    result?: string
    isError?: true
  }>

test('a pack is read back whole, and a damaged one is named', () => {
  const svg = photo('336699'), tiles = [tile(1), tile(2)]
  expect(parsePack(pack(svg, tiles))).toEqual({ svg, ground: '#102030', tiles })
  expect(parsePack(pack(svg, tiles).replace(/\n/g, '\r\n'))).toMatchObject({ svg, tiles })
  expect(parsePack(pack(svg, tiles, 3))).toMatchObject({ error: expect.stringContaining('cut short') })
  expect(parsePack(pack(svg, [tile(1), '<svg><image/></svg>']))).toMatchObject({ error: expect.stringContaining('<image>') })
  expect(parsePack(pack('<svg/>', tiles))).toMatchObject({ error: expect.stringContaining('photo drawing') })
  expect(parsePack(svg)).toMatchObject({ error: expect.stringContaining('.ccc-photo') })
  expect(parsePack(pack(svg, tiles).replace('ccc-photo 2', 'ccc-photo 1'))).toMatchObject({ error: expect.stringContaining('older converter') })
  // The app writes every <x/> out as <x></x> before drawing, and leaves out a drawing that grows past 131,072.
  const swells = tile(3).replace('</svg>', `${'<g/>'.repeat(30_000)}</svg>`)
  expect(swells.length).toBeLessThan(131_072)
  expect(parsePack(pack(svg, [tile(1), swells]))).toMatchObject({ error: expect.stringContaining('too large') })
})

// Five million characters through the tool and the backdrop: longer than the usual 5 s under a loaded machine.
test('a .ccc-photo given to the look tool: the photo is applied and its drawings kept in the data folder, in pieces under 4 MiB', { timeoutMs: 30_000 }, async ($, on) => {
  const { stored } = world(on)
  const svg = photo('445566'), tiles = Array.from({ length: 40 }, (_, i) => tile(i, 18_000))
  const written = disk(on, { 'C:/photos/landscape.ccc-photo': pack(svg, tiles) })
  await start($)
  const ran = await lookTool($, 'C:/photos/landscape.ccc-photo')
  expect(ran.isError).toBeUndefined()
  expect(stored.look).toMatchObject({ backdrop: { scene: 'ccc-custom', name: 'Landscape', svg } })
  expect(stored.myScenes).toEqual([{ id: 'my-1', name: 'Landscape', svg }])
  const dir = `${DATA.replace(/\\/g, '/')}/photos/${packId(svg)}`
  expect(written).toEqual([`${dir}-0.txt`, `${dir}-1.txt`])
  // The desktop draws the photo's own drawings, top to bottom; the phone gets the lighter version.
  const desk = await $.ui.mount(backdrop('desktop'))
  expect((await desk.findAll({ type: 'Svg' })).map(s => s.props.source)).toEqual(tiles)
  expect(await desk.find({ type: 'Shader' })).toBeUndefined()
  await desk.unmount()
  const phone = await $.ui.mount(backdrop('mobile'))
  expect((await phone.findAll({ type: 'Svg' })).map(s => String(s.props.source).includes('ccc-data'))).toEqual([false])
  await phone.unmount()
})

test('a damaged .ccc-photo is refused and nothing changes', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'ocean' } })
  const written = disk(on, {
    'C:/photos/cut.ccc-photo': pack(photo('556677'), [tile(1)], 2),
    'C:/photos/bad.ccc-photo': pack(photo('556677'), [tile(1), '<svg><script>x</script></svg>']),
  })
  await start($)
  expect(await lookTool($, 'C:/photos/cut.ccc-photo')).toMatchObject({ isError: true, result: expect.stringContaining('cut short') })
  expect(await lookTool($, 'C:/photos/bad.ccc-photo')).toMatchObject({ isError: true, result: expect.stringContaining('<script>') })
  expect(written).toEqual([])
  expect(stored.look).toEqual({ v: 1, preset: 'ocean' })
})

test('full-quality drawings kept from an earlier session are read from the data folder; without them the photo plays as before', async ($, on) => {
  const svg = photo('667788'), tiles = [tile(7), tile(8), tile(9)]
  const dir = `${DATA.replace(/\\/g, '/')}/photos/${packId(svg)}`
  // A third file, left by an earlier and longer save of the same photo, is not read.
  disk(on, { [`${dir}-0.txt`]: [`ccc-photo 2 3 #405060`, tiles[0], tiles[1]].join('\n'), [`${dir}-1.txt`]: tiles[2] ?? '', [`${dir}-2.txt`]: tile(5) })
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Old', svg } } })
  await start($)
  const desk = await $.ui.mount(backdrop('desktop'))
  expect((await desk.find({ type: 'Box' }))?.props).toMatchObject({ backgroundColor: '#405060' })
  expect((await desk.findAll({ type: 'Svg' })).map(s => s.props.source)).toEqual(tiles)
  await desk.unmount()
})

test('a photo with no full-quality drawings keeps its shader on the desktop', async ($, on) => {
  const svg = photo('778899')
  disk(on, {})
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Older', svg } } })
  await start($)
  const desk = await $.ui.mount(backdrop('desktop'))
  expect((await desk.find({ type: 'Shader' }))?.props).toMatchObject({ module: expect.stringContaining('shaders/photo.ts') })
  await desk.unmount()
})
