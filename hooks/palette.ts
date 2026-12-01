import type { LookColors, RoleName } from '../types'

// The one colour generator: every library theme and every "from a colour" theme comes from here,
// so they share one lightness ladder and look like a family. makeColors (in buildTheme) then
// derives the app's ~100 colours from these anchors and checks contrast.

/** The 148 CSS colour names, so "teal" or "RebeccaPurple" work as well as "#008080". */
const NAMED = Object.fromEntries(
  (
    'aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 black:000000 ' +
    'blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 ' +
    'chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c cyan:00ffff darkblue:00008b ' +
    'darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9 darkkhaki:bdb76b ' +
    'darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 darksalmon:e9967a ' +
    'darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 ' +
    'darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969 dodgerblue:1e90ff ' +
    'firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700 ' +
    'goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f grey:808080 honeydew:f0fff0 hotpink:ff69b4 ' +
    'indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 ' +
    'lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff lightgoldenrodyellow:fafad2 lightgray:d3d3d3 ' +
    'lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa ' +
    'lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 ' +
    'linen:faf0e6 magenta:ff00ff maroon:800000 mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 ' +
    'mediumpurple:9370db mediumseagreen:3cb371 mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc ' +
    'mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead ' +
    'navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 ' +
    'palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 ' +
    'peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080 rebeccapurple:663399 red:ff0000 ' +
    'rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee ' +
    'sienna:a0522d silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa ' +
    'springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 ' +
    'violet:ee82ee wheat:f5deb3 white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32'
  )
    .split(' ')
    .map(pair => pair.split(':')),
) as Record<string, string>

/** Any colour spelling (#rgb, #rrggbb, rrggbb, a CSS name) as lowercase #rrggbb, or null when it is not one. */
export function parseColor(input: string): string | null {
  const text = input.trim().toLowerCase()
  if (Object.hasOwn(NAMED, text)) return `#${NAMED[text]}`
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text)?.[1]
  if (hex === undefined) return null
  return `#${hex.length === 3 ? [...hex].map(c => c + c).join('') : hex}`
}

/** #rrggbb as hue (0–360), saturation and lightness (0–1). */
export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const channel = (at: number) => parseInt(hex.slice(at, at + 2), 16) / 255
  const r = channel(1)
  const g = channel(3)
  const b = channel(5)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return { h: 0, s: 0, l }
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: (h * 60 + 360) % 360, s, l }
}

export function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v + m)) * 255).toString(16).padStart(2, '0')
  return `#${byte(r)}${byte(g)}${byte(b)}`
}

export type Tuning = {
  label?: string
  only?: 'light' | 'dark'
  /** Saturation of the greys, 0–1. Default: a little of the colour's own. */
  greySat?: number
  /** How light the dark-mode page is, 0.06–0.22. Default 0.085: near black. */
  depth?: number
  /** How light the light-mode page is, 0.86–0.96. Default 0.925. */
  paper?: number
  anchors?: { light?: Record<string, string>; dark?: Record<string, string> }
  roles?: Partial<Record<RoleName, string>>
  /** Stronger borders and focus rings, as a high-contrast theme needs. */
  contrast?: 'more'
}

// Lightness ladders shared by every theme. Surfaces step up from the page by 0.025; text keeps a wide gap.
// A theme picks how dark its page is (depth) and how light its light page is (paper).
const darkSurfaces = (depth: number) => ({
  'surface-0': depth,
  'surface-1': depth + 0.025,
  'surface-2': depth + 0.05,
  'surface-3': depth + 0.075,
})
const DARK_TEXT = { 'text-primary': 0.93, 'text-secondary': 0.78, 'text-muted': 0.66 }
// Light mode: surface-2 and surface-3 must match, so surface-3 is left for makeColors to fill.
const lightSurfaces = (paper: number) => ({
  'surface-0': paper,
  'surface-1': Math.min(0.99, paper + 0.025),
  'surface-2': Math.min(0.99, paper + 0.05),
})
const LIGHT_TEXT = { 'text-primary': 0.14, 'text-secondary': 0.3, 'text-muted': 0.4 }

/** The shortest turn from one hue to another, in degrees (−180 to 180). */
const turn = (from: number, to: number) => ((to - from + 540) % 360) - 180

/** A semantic hue nudged a little toward the theme's hue, never far enough to stop reading as itself. */
const nudged = (base: number, toward: number, s: number) => (base + Math.max(-8, Math.min(8, turn(base, toward) * 0.15 * Math.min(1, s * 3))) + 360) % 360

/** A whole theme, both modes, from one colour (#rrggbb). Tuning wins over anything generated. */
export function themeFromColor(seed: string, tuning: Tuning = {}): LookColors {
  const { h, s } = hexToHsl(seed)
  const greySat = tuning.greySat ?? Math.min(0.22, s * 0.35)
  const ladder = (steps: Record<string, number>, sat: number) =>
    Object.fromEntries(Object.entries(steps).map(([name, l]) => [name, hslToHex(h, sat, l)]))
  const roles: Record<RoleName, string> = {
    accent: seed,
    danger: hslToHex(nudged(355, h, s), 0.62, 0.52),
    success: hslToHex(nudged(140, h, s), 0.45, 0.42),
    warning: hslToHex(nudged(38, h, s), 0.75, 0.48),
    pro: hslToHex((h + 40) % 360, 0.45, 0.55),
    ...tuning.roles,
  }
  const depth = Math.min(0.22, Math.max(0.06, tuning.depth ?? 0.085))
  const paper = Math.min(0.96, Math.max(0.86, tuning.paper ?? 0.925))
  const dark = { ...ladder(darkSurfaces(depth), greySat), ...ladder(DARK_TEXT, greySat * 0.6), ...tuning.anchors?.dark }
  const light = {
    ...ladder(lightSurfaces(paper), Math.min(0.3, greySat * 1.15)),
    ...ladder(LIGHT_TEXT, greySat * 0.6),
    ...tuning.anchors?.light,
  }
  return {
    label: tuning.label ?? `From ${seed}`,
    roles,
    ...(tuning.only !== 'light' ? { dark: { anchors: dark } } : {}),
    ...(tuning.only !== 'dark' ? { light: { anchors: light } } : {}),
    ...(tuning.only !== undefined ? { only: tuning.only } : {}),
    ...(tuning.contrast !== undefined ? { contrast: tuning.contrast } : {}),
  }
}
