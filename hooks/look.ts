import type { ThemeSetArgs } from 'claude-code'

import type { Look, LookColors, LookMode } from '../types'
import { makeColors } from './make-colors.js'
import { themeById, themeColors, THEMES } from './library'
import { themeFromColor } from './palette'
import { checkSceneSvg, isPhoto, MAX_SVG, SCENES } from './scenes'
import { err, ok, type Result } from './result'

/**
 * How the app frosts its panels over a converted photo, unless the look names a glass: a neutral dark, so the photo
 * keeps its own colours behind the conversation (the default, the theme's panel colour, laid a plum or teal fog over
 * it), and no blur: the photo's detail is a texel or two across, and even a blur of 8 smeared the middle of it (where
 * the conversation sits) into a soft glow. The tint alone keeps light text readable over it.
 */
const PHOTO_GLASS = { blur: 0, tint: '#101113', opacity: 0.6 }

// Hand-written walker over the look shape: every value from outside (Claude, a mod, the store) passes here
// before it can reach $.theme. Each error names the dotted path and what is allowed there.

type Raw = Record<string, unknown>
type Check = (value: unknown, path: string) => void

class Bad extends Error {}
const fail = (path: string, what: string): never => {
  throw new Bad(`${path}: ${what}`)
}

const HEX = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/
const RAW_HEX_6 = /^#[0-9a-fA-F]{6}$/
const THEME_COLOR_NAMES = [
  'surface-0', 'surface-1', 'surface-2', 'surface-3', 'text-primary', 'text-secondary', 'text-muted', 'text-disabled',
  'fill-primary', 'on-primary', 'border', 'border-strong', 'border-stronger',
  ...['accent', 'danger', 'success', 'warning', 'pro'].flatMap(r => [`fill-${r}`, `text-${r}`, `bg-${r}`, `on-${r}`, `border-${r}`]),
]
const STYLE_COLOR_NAMES = new Set([
  ...THEME_COLOR_NAMES, 'transparent',
  'bg-user-message', 'text-user-message', 'bg-assistant-message', 'text-assistant-message',
])
const FONTS = ['sans', 'serif', 'mono', 'code', 'cursive']
const WEIGHTS = ['regular', 'medium', 'semibold', 'bold']
const ANCHORS = ['surface-0', 'surface-1', 'surface-2', 'surface-3', 'text-primary', 'text-secondary', 'text-muted']
const GIT = ['added', 'removed', 'modified', 'merged', 'closed', 'conflicting', 'draft']
const ROLES = ['accent', 'danger', 'success', 'warning', 'pro']
// gradient, vector, fill and sound pass through to the engine, which checks their insides; we cap their size.
const MAX_BLOB = 20_000

const obj = (value: unknown, path: string): Raw => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(path, 'an object')
  return value as Raw
}
const fields = (value: unknown, path: string, checks: Record<string, Check>): Raw => {
  const o = obj(value, path)
  for (const [key, field] of Object.entries(o)) {
    const at = path ? `${path}.${key}` : key
    // hasOwn, so names every object inherits (constructor, toString, ...) are not fields.
    const check = Object.hasOwn(checks, key) ? checks[key] : undefined
    if (check === undefined) return fail(at, 'not a known field here')
    check(field, at)
  }
  return o
}
const num = (min: number, max: number): Check => (value, path) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) fail(path, `a number ${min}–${max}`)
}
const oneOf = (list: readonly string[]): Check => (value, path) => {
  if (typeof value !== 'string' || !list.includes(value)) fail(path, `one of ${list.join(', ')}`)
}
const text = (max: number, pattern?: RegExp): Check => (value, path) => {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || (pattern && !pattern.test(value))) {
    fail(path, `text of 1–${max} characters${pattern ? ` matching ${pattern}` : ''}`)
  }
}
const bool: Check = (value, path) => {
  if (typeof value !== 'boolean') fail(path, 'true or false')
}
const hex: Check = (value, path) => {
  if (typeof value !== 'string' || !HEX.test(value)) fail(path, 'a colour like #2f5d8c (or #2f5d8c80)')
}
const styleColor: Check = (value, path) => {
  if (typeof value !== 'string' || !(HEX.test(value) || STYLE_COLOR_NAMES.has(value))) {
    fail(path, 'a colour like #2f5d8c, or a theme colour name such as surface-1 or text-primary')
  }
}
const blob: Check = (value, path) => {
  obj(value, path)
  if (JSON.stringify(value).length > MAX_BLOB) fail(path, `at most ${MAX_BLOB} characters of data`)
}
const keyedHex = (allowed: readonly string[]): Check => (value, path) =>
  void fields(value, path, Object.fromEntries(allowed.map(k => [k, hex])))

const mode: Check = (value, path) => void fields(value, path, { anchors: keyedHex(ANCHORS), git: keyedHex(GIT) })

const colors: Check = (value, path) =>
  void fields(value, path, {
    label: text(64),
    roles: keyedHex(ROLES),
    light: mode,
    dark: mode,
    only: oneOf(['light', 'dark']),
    codeTheme: (v, p) => void fields(v, p, { light: text(64), dark: text(64) }),
    contrast: oneOf(['more']),
  })

const glass: Check = (value, path) => {
  if (value === false) return
  fields(value, path, {
    blur: num(0, 64),
    opacity: num(0, 1),
    tint: (v, p) => {
      if (typeof v !== 'string' || !RAW_HEX_6.test(v)) fail(p, 'a raw colour like #101018 (theme colour names are refused here)')
    },
  })
}

const sceneSvg: Check = (value, path) => {
  if (typeof value !== 'string' || value.length > MAX_SVG) fail(path, `svg text of at most ${MAX_SVG} characters`)
  const problem = checkSceneSvg(value as string)
  if (problem !== null) fail(path, problem)
}

const backdrop: Check = (value, path) => {
  const o = obj(value, path)
  const kinds = ['color', 'gradient', 'vector', 'scene'].filter(k => k in o)
  if (kinds.length !== 1) fail(path, 'exactly one of color, gradient, vector or scene')
  const kind = kinds[0]
  if (kind === 'color') fields(o, path, { color: styleColor })
  else if (kind === 'gradient') fields(o, path, { gradient: blob })
  else if (kind === 'vector') fields(o, path, { vector: blob })
  else {
    fields(o, path, { scene: text(36, /^ccc-[a-z0-9-]{1,32}$/), svg: sceneSvg, name: text(40), glass, phone: sceneSvg })
    if (o.scene === 'ccc-custom') {
      if (typeof o.svg !== 'string') fail(`${path}.svg`, 'required for ccc-custom')
    } else {
      if (!Object.hasOwn(SCENES, o.scene as string)) fail(`${path}.scene`, `one of ${[...Object.keys(SCENES), 'ccc-custom'].join(', ')}`)
      if ('svg' in o) fail(`${path}.svg`, 'only for ccc-custom')
      if ('name' in o) fail(`${path}.name`, 'only for ccc-custom')
      if ('phone' in o) fail(`${path}.phone`, 'only for ccc-custom')
    }
  }
}

const fontFamily: Check = (value, path) => {
  if (!Array.isArray(value) || value.length !== 1 || !FONTS.includes(value[0])) {
    fail(path, `a one-item list of ${FONTS.join(', ')}`)
  }
}
const radius: Check = (value, path) => {
  if (Array.isArray(value)) {
    if (value.length !== 4) fail(path, 'one number or a list of four')
    value.forEach((v, i) => num(0, 64)(v, `${path}[${i}]`))
  } else num(0, 64)(value, path)
}
const shadow: Check = (value, path) => {
  if (value === 'none') return
  // The app's own ranges (ThemeBoxRule.shadow): a value outside them makes it refuse the whole theme.
  fields(value, path, { x: num(-16, 16), y: num(-16, 16), blur: num(0, 32), color: styleColor })
  if (!('color' in obj(value, path))) fail(`${path}.color`, 'required')
}

const TYPE: Record<string, Check> = {
  color: styleColor,
  fontFamily,
  fontSize: num(11, 28),
  fontWeight: oneOf(WEIGHTS),
  italic: bool,
  letterSpacing: num(-1, 4),
  lineHeight: num(12, 48),
}
const pad = num(0, 48)
const BOX: Record<string, Check> = {
  backgroundColor: styleColor,
  fill: blob,
  radius,
  borderColor: styleColor,
  borderWidth: num(0, 8),
  shadow,
  padding: pad, paddingX: pad, paddingY: pad, paddingTop: pad, paddingRight: pad, paddingBottom: pad, paddingLeft: pad,
}
const MESSAGE: Record<string, Check> = { ...TYPE, ...BOX, rotate: num(-3, 3) }
const TOOL: Record<string, Check> = { ...BOX, color: styleColor, fontFamily }

const rule = (checks: Record<string, Check>): Check => (value, path) => {
  const o = fields(value, path, checks)
  if (typeof o.lineHeight === 'number' && typeof o.fontSize === 'number' && o.lineHeight < o.fontSize) {
    fail(`${path}.lineHeight`, 'no less than fontSize')
  }
}
const rules = (checks: Record<string, Check>): Check => (value, path) => {
  if (!Array.isArray(value)) return rule(checks)(value, path)
  if (value.length < 1 || value.length > 4) fail(path, 'one rule or a list of 1 to 4')
  value.forEach((r, i) => rule(checks)(r, `${path}[${i}]`))
}

const leaves = (v: unknown): number =>
  Array.isArray(v)
    ? v.reduce((n: number, x) => n + leaves(x), 0)
    : typeof v === 'object' && v !== null
      ? Object.values(v).reduce((n: number, x) => n + leaves(x), 0)
      : 1

// The app refuses a style past these sizes, and with it the whole theme.
const MAX_STYLE_VALUES = 1500
const MAX_STYLE_CHARS = 65_536

const style: Check = (value, path) => {
  fields(value, path, {
    Text: rule(TYPE),
    Heading: rule(TYPE),
    UserMessage: rules(MESSAGE),
    AssistantMessage: rules(MESSAGE),
    ToolUse: rule(TOOL),
  })
  if (leaves(value) > MAX_STYLE_VALUES || JSON.stringify(value).length > MAX_STYLE_CHARS) {
    fail(path, `at most ${MAX_STYLE_VALUES} values and ${MAX_STYLE_CHARS} characters in all`)
  }
}

const LOOK: Record<string, Check> = {
  v: (value, path) => {
    if (value !== 1) fail(path, 'must be 1')
  },
  preset: text(32, /^[a-z0-9-]+$/),
  seed: (value, path) => {
    if (typeof value !== 'string' || !RAW_HEX_6.test(value)) fail(path, 'a colour like #2f5d8c')
  },
  colors,
  backdrop,
  style,
  sound: blob,
  overrideColorScheme: oneOf(['light', 'dark']),
}

export function validateLook(input: unknown): Result<Look> {
  try {
    const o = fields(input, '', LOOK)
    if (o.v !== 1) fail('v', 'must be 1')
    if (o.preset !== undefined && o.seed !== undefined) fail('seed', 'a look takes a preset or a seed, not both')
    // A plain copy: no prototypes or getters from the caller survive.
    return ok(JSON.parse(JSON.stringify(o)) as Look)
  } catch (error) {
    if (error instanceof Bad) return err(error.message)
    return err(`look: not readable (${String(error)})`)
  }
}

const mergeMode = (a?: LookMode, b?: LookMode): LookMode | undefined =>
  a && b
    ? {
        ...a,
        ...b,
        ...(a.anchors || b.anchors ? { anchors: { ...a.anchors, ...b.anchors } } : {}),
        ...(a.git || b.git ? { git: { ...a.git, ...b.git } } : {}),
      }
    : (b ?? a)

const mergeColors = (a?: LookColors, b?: LookColors): LookColors | undefined =>
  a && b
    ? {
        ...a,
        ...b,
        ...(a.roles || b.roles ? { roles: { ...a.roles, ...b.roles } } : {}),
        ...(a.light || b.light ? { light: mergeMode(a.light, b.light) } : {}),
        ...(a.dark || b.dark ? { dark: mergeMode(a.dark, b.dark) } : {}),
      }
    : (b ?? a)

/** Top-level attributes replace; colors merge per role and mode, style per part. */
export function mergeLook(base: Look, patch: Look): Look {
  const out: Look = { ...base, ...patch, v: 1 }
  if (base.colors || patch.colors) out.colors = mergeColors(base.colors, patch.colors)
  if (base.style && patch.style) out.style = { ...base.style, ...patch.style }
  return JSON.parse(JSON.stringify(out)) as Look
}

/** A stored look, or null for anything this version can't use. Never throws. */
export function loadLook(raw: unknown): Look | null {
  const checked = validateLook(raw)
  return checked.ok ? checked.value : null
}

const makeMode = (m?: LookMode) =>
  m && { ...(m.anchors ? { gray: { anchors: m.anchors } } : {}), ...(m.git ? { git: m.git } : {}) }

/**
 * A validated look as the theme to set: its preset first, the look's own fields over it, colours through
 * makeColors. Refused when Desktop would not paint the palette; makeColors' other lines come back as warnings.
 * A scene's svg stays out of the args: the Backdrop hook reads it from the stored look.
 */
export function buildTheme(look: Look): Result<{ args: ThemeSetArgs; warnings: string[] }> {
  let base: LookColors | undefined
  if (look.preset !== undefined) {
    const entry = themeById(look.preset)
    if (entry === undefined) return err(`preset: one of ${THEMES.map(t => t.id).join(', ')}`)
    base = themeColors(entry)
  } else if (look.seed !== undefined) {
    base = themeFromColor(look.seed)
  }
  const full: Look = { ...look, ...(base !== undefined || look.colors !== undefined ? { colors: mergeColors(base, look.colors) } : {}) }
  const args: Record<string, unknown> = {}
  const warnings: string[] = []
  if (full.colors) {
    const c = full.colors
    const definition = JSON.parse(JSON.stringify({
      label: c.label ?? 'CCCustomized', roles: c.roles, light: makeMode(c.light), dark: makeMode(c.dark),
      codeTheme: c.codeTheme, contrast: c.contrast, only: c.only,
    }))
    let made: ReturnType<typeof makeColors>
    try {
      made = makeColors(definition)
    } catch (error) {
      return err(`colors: ${error instanceof Error ? error.message : String(error)}`)
    }
    const unpainted = made.problems.find(line => line.startsWith("Desktop won't paint"))
    if (unpainted !== undefined) return err(`colors: ${unpainted}`)
    warnings.push(...made.problems)
    args.colors = made.theme
  }
  if (full.backdrop) {
    const b = full.backdrop
    const glass = 'scene' in b ? (b.glass ?? (b.svg !== undefined && isPhoto(b.svg) ? PHOTO_GLASS : undefined)) : undefined
    args.backdrop = 'scene' in b ? { scene: b.scene, ...(glass !== undefined ? { glass } : {}) } : b
  }
  if (full.style) args.style = full.style
  if (full.sound) args.sound = full.sound
  if (full.overrideColorScheme) args.overrideColorScheme = full.overrideColorScheme
  return ok({ args: args as ThemeSetArgs, warnings })
}
