import { BACKGROUNDS } from './scene-library'

export const MAX_SVG = 131_072

/** Every moving background of the library, by its scene name (ccc-<id>). */
export const SCENES: Record<string, string> = Object.fromEntries(BACKGROUNDS.flatMap(b => ('scene' in b.backdrop ? [[b.backdrop.scene, b.svg]] : [])))

export const SCENE_ALT: Record<string, string> = {
  ...Object.fromEntries(BACKGROUNDS.map(b => [`ccc-${b.id}`, b.alt])),
  'ccc-custom': 'A custom background',
}

// Our pre-check, so a caller gets a clear message. The engine's own Backdrop check is the real gate.
const REFUSED: [RegExp, string][] = [
  [/<image\b/i, '<image>'],
  [/<script\b/i, '<script>'],
  [/foreignObject/i, 'foreignObject'],
  [/feImage/i, 'feImage'],
  [/href/i, 'href (links of any kind)'],
  [/url\(\s*(?!#)/i, 'url() other than url(#id)'],
  [/@import/i, '@import'],
  [/@font-face/i, '@font-face'],
  [/image-set\(|cross-fade\(|src\(/i, 'image-set(), cross-fade() or src()'],
  [/data:/i, 'data: URLs'],
  [/<!\[CDATA\[/i, 'CDATA'],
  [/<!DOCTYPE|<!ENTITY/i, 'DOCTYPE or ENTITY'],
  [/<\?/, '<? processing instructions'],
  [/\\/, 'backslashes'],
  [/&(?!(amp|lt|gt|quot|apos);)/, 'character references other than &amp; &lt; &gt; &quot; &apos;'],
  [/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/, 'control characters'],
]

/**
 * Whether a drawing is a photo tools/photo-to-background.html made: its cells over the window, and along the bottom
 * a strip of packed detail that only the desktop's shader (shaders/photo.ts) reads.
 */
export const isPhoto = (svg: string): boolean => svg.includes('<svg id="ccc-photo"') && svg.includes('<svg id="ccc-data"')

/** Whether a converted photo is one the shader reads: its detail drawn as Braille (an older one packed it otherwise). */
export const isBraillePhoto = (svg: string): boolean => isPhoto(svg) && svg.includes('<svg id="ccc-data" ShaderOnly="1"')

/**
 * A converted photo as a plain drawing, for where its shader doesn't play: the photo alone, without the strip, blurred
 * a little more so its cells read as a soft photo rather than squares. Any other drawing as it is.
 */
export function plainPhoto(svg: string): string {
  const m = /<svg id="ccc-photo"[^>]*? viewBox="([^"]*)"[^>]*>([\s\S]*?)<\/svg>(?:<\/g>)?<svg id="ccc-data"/.exec(svg)
  if (!m) return svg
  const cells = (m[2] ?? '').replace('stdDeviation="0.3"', 'stdDeviation="0.6"')
  // Its moving layer, if any, held still: moving over the cells, it would have them redrawn every frame (a card in
  // /customize took most of a core).
  const over = OVER.exec(svg)?.[0].replace(/^<svg[^>]*>/, tag => `${tag}<style>*{animation:none!important}</style>`) ?? ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${m[1]}" preserveAspectRatio="xMidYMid slice">${cells}${over}</svg>`
}

// A converted photo's moving layer (birds crossing it, say): its last child, one <svg id="ccc-over"> with no svg inside.
const OVER = /<svg id="ccc-over"([^>]*)>([\s\S]*?)<\/svg>(?=<\/svg>\s*$)/

/**
 * A converted photo without its moving layer, for its shader, and the layer as a drawing of its own ('' when it has
 * none), drawn over the shader. In the shader's drawing a moving layer would cover the packed detail and, changing
 * every frame, restart the photo's reading.
 */
export function splitOver(svg: string): { photo: string; over: string } {
  const m = OVER.exec(svg)
  if (!m) return { photo: svg, over: '' }
  return { photo: svg.slice(0, m.index) + svg.slice(m.index + m[0].length), over: `<svg xmlns="http://www.w3.org/2000/svg"${m[1]}>${m[2]}</svg>` }
}

/** Null when the svg may be a scene, else what to take out. */
export function checkSceneSvg(svg: string): string | null {
  if (svg.length > MAX_SVG) return `at most ${MAX_SVG} characters`
  if (!/^\s*<svg[\s>/]/i.test(svg)) return 'must be one <svg> element'
  for (const [pattern, what] of REFUSED) if (pattern.test(svg)) return `pure vector only: remove ${what}`
  return null
}
