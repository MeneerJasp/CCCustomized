import type { EngineInterface } from 'claude-code'

import { checkSceneSvg, isPhoto, MAX_SVG } from './scenes'

// A converted photo's full-quality version (tools/photo-to-background.html): the photo pixel for pixel in about 120
// drawings. The desktop app lays every drawing of a background over the whole window, one over another, so each is
// the whole photo with only its own band of rows drawn. The converter saves it with the photo's own drawing as one
// .ccc-photo file: a head line ("ccc-photo 2 <drawings> <#ground>"), the photo's drawing, then one drawing a line.
// The look keeps the photo's drawing; its full-quality drawings go to the data folder, named after it.

export const PACK_FILE = /\.ccc-photo$/i
const HEAD = /^ccc-photo 2 (\d{1,4}) (#[0-9a-f]{6})$/
/** Version 1 drew its bands as drawings of their own, which the app stretches over the whole window. */
const OLD_HEAD = /^ccc-photo 1 /
/** A background's drawings in all, in characters: the engine refuses one past 1,000,000 values of 16 characters. */
export const MAX_TILE_CHARS = 15_500_000
/** One read or write of `$.fs` holds at most 4 MiB. */
const PIECE = 4_000_000

export type FullPhoto = { ground: string; tiles: string[] }

/** Names a photo's full-quality drawings: FNV-1a of its own drawing. */
export function packId(svg: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < svg.length; i++) h = Math.imul(h ^ svg.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
}

/**
 * A drawing's length once the app has written it out again before drawing it (every `<x/>` becomes `<x></x>`): past
 * 131,072 the app leaves the drawing out, and its band shows as a gap.
 */
const drawnLength = (svg: string): number => svg.length + [...svg.matchAll(/<(\w+)[^<>]*\/>/g)].reduce((n, m) => n + (m[1]?.length ?? 0) + 2, 0)

/** The head line and the drawings after it, checked as the engine and the app will check them; null when anything is off. */
function checkTiles(head: string, tiles: string[]): FullPhoto | null {
  const m = HEAD.exec(head)
  if (!m || tiles.length !== Number(m[1]) || tiles.length === 0) return null
  if (tiles.reduce((sum, t) => sum + t.length, 0) > MAX_TILE_CHARS) return null
  if (tiles.some(t => checkSceneSvg(t) !== null || drawnLength(t) > MAX_SVG)) return null
  return { ground: m[2] ?? '#000000', tiles }
}

const linesOf = (text: string): string[] => text.split(/\r?\n/).filter(line => line !== '')

/** A .ccc-photo file's text: the photo's drawing and its full-quality drawings, or what is wrong with it. */
export function parsePack(text: string): ({ svg: string } & FullPhoto) | { error: string } {
  const [head = '', svg = '', ...tiles] = linesOf(text)
  if (OLD_HEAD.test(head)) return { error: 'it was made by an older converter; convert the photo again with tools/photo-to-background.html' }
  if (!HEAD.test(head)) return { error: 'not a .ccc-photo file from tools/photo-to-background.html' }
  if (!isPhoto(svg)) return { error: 'its photo drawing is missing or damaged' }
  const bad = checkSceneSvg(svg) ?? tiles.map(checkSceneSvg).find(e => e !== null)
  if (bad) return { error: bad }
  const full = checkTiles(head, tiles)
  return full ? { svg, ...full } : { error: 'its full-quality drawings are cut short or too large; convert the photo again' }
}

/** Reads a file of any size, in pieces of at most 4 MiB. */
export async function readWhole($: EngineInterface, path: string, size: number): Promise<string> {
  let text = ''
  for (let at = 0; at < size; at += PIECE) text += await $.fs.read(path, { offset: at, length: Math.min(PIECE, size - at) })
  return text
}

/** Where full-quality photos are kept: the plugin's data folder, which survives updates; null where there is none. */
async function photosDir($: EngineInterface): Promise<string | null> {
  const data = await $.process.hookEnv().then(env => env.CLAUDE_PLUGIN_DATA, () => undefined)
  return data ? `${data.replace(/\\/g, '/')}/photos` : null
}

const fileOf = (dir: string, id: string, k: number): string => `${dir}/${id}-${k}.txt`

// Read once a session: 15 million characters is too much to read again at every redraw.
const kept = new Map<string, FullPhoto>()

/** Keeps a photo's full-quality drawings in the data folder, in files of at most 4 MB; false where there is none. */
export async function savePack($: EngineInterface, svg: string, full: FullPhoto): Promise<boolean> {
  const dir = await photosDir($)
  if (dir === null) return false
  const id = packId(svg)
  let k = 0
  let piece = `ccc-photo 2 ${full.tiles.length} ${full.ground}`
  for (const tile of full.tiles) {
    if (piece.length + 1 + tile.length > PIECE) {
      await $.fs.write(fileOf(dir, id, k++), piece)
      piece = tile
    } else piece += `\n${tile}`
  }
  await $.fs.write(fileOf(dir, id, k), piece)
  kept.set(id, full)
  // The engine keeps the backdrop it drew; the same photo applied again is no change to it, so ask for a redraw.
  $.ui.invalidate('ui.render')
  return true
}

/** The full-quality drawings kept for a photo, or null: none were made, or the files are gone or damaged. */
export async function fullPhotoOf($: EngineInterface, svg: string): Promise<FullPhoto | null> {
  const id = packId(svg)
  const known = kept.get(id)
  if (known) return known
  const dir = await photosDir($)
  if (dir === null) return null
  const lines: string[] = []
  // A missing first file is the common case (a photo converted before full quality, or a drawn background). Stop
  // at the head line's count: an earlier save of the same photo may have left more files.
  for (let k = 0; await $.fs.exists(fileOf(dir, id, k)).catch(() => false); k++) {
    const text = await $.fs.read(fileOf(dir, id, k)).catch(() => null)
    if (text === null) return null
    lines.push(...linesOf(text))
    if (lines.length > Number(HEAD.exec(lines[0] ?? '')?.[1] ?? Infinity)) break
  }
  const [head = '', ...tiles] = lines
  const full = lines.length > 0 ? checkTiles(head, tiles) : null
  if (full) kept.set(id, full)
  return full
}
