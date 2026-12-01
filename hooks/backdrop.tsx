import { atom, read } from 'claude-code'
import type { On } from 'claude-code'

import type { Look } from '../types'
import { isBraillePhoto, isPhoto, plainPhoto, SCENE_ALT, SCENES } from './scenes'
import { withSun } from './sun'

// The engine reads atoms from a const in the file that uses them, so each file declares its own (same ref and shape).
const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })
const qualityAtom = atom({ plugin: 'cccustomized', key: 'bgQuality' } as const, {} as Record<string, number>)
const busyAtom = atom({ plugin: 'cccustomized', key: 'busy' } as const, 0)
const waitAtom = atom({ plugin: 'cccustomized', key: 'waiting' } as const, false)
// True while a celebration plays (cheer.ts).
const cheerAtom = atom({ plugin: 'cccustomized', key: 'cheer' } as const, false)
// The weather outside (auto.ts setTown) as fx, shown on photos in place of their own; null while that is off.
const outsideAtom = atom({ plugin: 'cccustomized', key: 'outside' } as const, null as number | null)
// How high the sun is where the person lives (sun.ts), -1 night to 1 day; null while day and night is off.
const sunAtom = atom({ plugin: 'cccustomized', key: 'sun' } as const, null as number | null)

/** A Live background's quality when none is chosen: High. */
export const DEFAULT_QUALITY = 3

/**
 * The gulls a converted photo's shader draws flying across it (shaders/photo-flock.ts), from its root's data-flock: how
 * many (16 at most), the middle and half height of their band (fractions of the photo's height from the top), the
 * largest wingspan (a fraction of its width) and their colour, as in data-flock="15 0.31 0.045 0.044 #050525". None
 * without.
 * The colour goes as 10 bits, red 3, green 4, blue 3: the app rounds a shader's value to about 1024 steps of its range.
 */
export function flockOf(svg: string): { birds: number; flockY?: number; flockH?: number; flockW?: number; ink?: number } {
  const m = /^\s*<svg\b[^>]*?\sdata-flock="(\d+) ([\d.]+) ([\d.]+) ([\d.]+) #([0-9a-f]{6})"/i.exec(svg)
  if (!m) return { birds: 0 }
  const rgb = parseInt(m[5] ?? '0', 16)
  const ink = (Math.round(((rgb >> 16) / 255) * 7) << 7) | (Math.round((((rgb >> 8) & 255) / 255) * 15) << 3) | Math.round(((rgb & 255) / 255) * 7)
  return { birds: Math.min(16, Number(m[1])), flockY: Number(m[2]), flockH: Number(m[3]), flockW: Number(m[4]), ink }
}

/** Where gulls fly over a photo whose drawing doesn't say (converted before the converter suggested a band): high, dark. */
const SKY = '0.22 0.050 0.044 #1c1e24'

/** The drawing with `birds` gulls (0 to 16) in its data-flock, keeping its band and colour, or SKY's when it has none. */
export function withBirds(svg: string, birds: number): string {
  const n = Math.max(0, Math.min(16, Math.round(birds)))
  const own = /^(\s*<svg\b[^>]*?\sdata-flock=")\d+(?= )/i
  return own.test(svg) ? svg.replace(own, `$1${n}`) : svg.replace(/^(\s*<svg\b)/i, `$1 data-flock="${n} ${SKY}"`)
}

/** The weather a converted photo's shader can draw over it (shaders/photo-weather.ts), in the order fx numbers them. */
export const WEATHERS = ['rain', 'snow', 'petals', 'fireflies', 'embers', 'mist'] as const
export type Weather = (typeof WEATHERS)[number]

/** A photo's weather: what falls, how much (absent: as usual), and whether it comes only while Claude works. */
export type WeatherSpec = { kind: Weather; amount?: 'light' | 'heavy'; working?: boolean }

/** Weather from words such as "heavy snow" or "rain working", in any order; none unless one of them is a kind. */
export function parseWeather(text: string): WeatherSpec | undefined {
  const words = text.toLowerCase().split(/\s+/)
  const kind = WEATHERS.find(w => words.includes(w))
  if (kind === undefined) return undefined
  const amount = words.includes('light') ? 'light' : words.includes('heavy') ? 'heavy' : undefined
  return { kind, ...(amount ? { amount } : {}), ...(words.includes('working') ? { working: true } : {}) }
}

/** A converted photo's weather, from its root's data-weather ("snow", "rain heavy working"); none without. */
export function weatherSpec(svg: string): WeatherSpec | undefined {
  const m = /^\s*<svg\b[^>]*?\sdata-weather="([a-z ]+)"/i.exec(svg)
  return m ? parseWeather(m[1] ?? '') : undefined
}

/**
 * The weather as the photo shader numbers it (see sort in shaders/photo.ts): its kind, 1 rain to 6 mist, plus 6 when
 * light or 12 when heavy, plus 18 when it comes only while Claude works; 0 none.
 */
export function weatherOf(svg: string): number {
  return fxOf(weatherSpec(svg))
}

/** Weather as the photo shader numbers it (see weatherOf). */
export function fxOf(w: WeatherSpec | undefined): number {
  return w ? WEATHERS.indexOf(w.kind) + 1 + (w.amount === 'light' ? 6 : w.amount === 'heavy' ? 12 : 0) + (w.working ? 18 : 0) : 0
}

/** The drawing with `weather` (a kind, or a kind with its amount and when) in its data-weather, or with none. */
export function withWeather(svg: string, weather: WeatherSpec | Weather | undefined): string {
  const bare = svg.replace(/^(\s*<svg\b[^>]*?)\sdata-weather="[^"]*"/i, '$1')
  const w = typeof weather === 'string' ? { kind: weather } : weather
  if (w === undefined) return bare
  const words = [w.kind, w.amount, w.working ? 'working' : undefined].filter(Boolean).join(' ')
  return bare.replace(/^(\s*<svg\b)/i, `$1 data-weather="${words}"`)
}

/** The drawing with its motion taken out: Ultra low's still picture. */
const still = (svg: string): string => svg.replace('<style>', '<style>*{animation:none!important}')

/**
 * Draws our scenes. A scene named ccc-* is ours even when another mod's theme call carries it
 * (our look filled their gap), so e.props.plugin is not checked; every other scene is left to its owner.
 */
export function registerBackdrop(on: On): void {
  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    const scene = e.props.scene
    if (!scene.startsWith('ccc-')) return next(e)
    let svg: string | undefined = (SCENES as Record<string, string>)[scene]
    let phone: string | undefined
    if (scene === 'ccc-custom') {
      const backdrop = (await read($, lookAtom))?.backdrop
      svg = backdrop && 'scene' in backdrop ? backdrop.svg : undefined
      phone = backdrop && 'scene' in backdrop ? backdrop.phone : undefined
    }
    // Backdrops are drawn by the desktop and phone apps alone; narrowing the surface narrows the element table.
    if (svg === undefined || (e.surface !== 'desktop' && e.surface !== 'mobile')) return next(e)
    // A Live background's quality: 0 Ultra low (a still picture), 1 Low (the moving drawing alone), 2 Medium to
    // 4 Ultra high (the shader, told the level as `q`).
    // Your own background is live too: a layer that reacts to the pointer and to Claude working (shaders/custom.ts).
    const isLive = scene.startsWith('ccc-live-') || scene === 'ccc-custom'
    const q = isLive ? ((await read($, qualityAtom))[scene.slice(4)] ?? DEFAULT_QUALITY) : DEFAULT_QUALITY
    const { Svg } = $.ui.resolve(e)
    // A converted photo's packed detail is for its shader alone: anywhere it doesn't play, the photo alone. A photo
    // converted before the detail was drawn as Braille shows that way too: the shader can't read it. On a phone, a
    // photo converted with a phone drawing (its middle, in finer cells) shows that instead.
    const converted = scene === 'ccc-custom' && isPhoto(svg)
    const photo = converted && e.surface === 'desktop' && q >= 2 && isBraillePhoto(svg)
    if (converted && !photo) svg = e.surface === 'mobile' && phone !== undefined ? phone : plainPhoto(svg)
    const picture = <Svg source={isLive && q === 0 ? still(svg) : svg} alt={SCENE_ALT[scene] ?? 'A background'} />
    // A live background plays its shader on the desktop. The engine reads each file off the element itself, so
    // every one is written out here; anywhere else, the picture shows alone.
    if (e.surface === 'desktop' && isLive && q >= 2) {
      const { Shader } = $.ui.resolve(e)
      // `busy` is 1 while Claude works on a turn, 2 while it waits for the person to answer and 3 while a celebration
      // plays: the app eases the shader to it, so the scene livens and settles, glows along the bottom while Claude
      // waits, and rolls rings of light out from the bottom when tests pass or Claude commits or pushes.
      const values = { q, busy: (await read($, cheerAtom)) ? 3 : (await read($, waitAtom)) ? 2 : await read($, busyAtom) }
      if (scene === 'ccc-live-tide') return <Shader module="./shaders/tide.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-light') return <Shader module="./shaders/light.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-aurora') return <Shader module="./shaders/aurora.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-liquid') return <Shader module="./shaders/liquid.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-hyperspace') return <Shader module="./shaders/hyperspace.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-rainglass') return <Shader module="./shaders/rainglass.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-swarm') return <Shader module="./shaders/swarm.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-caustics') return <Shader module="./shaders/caustics.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-metaballs') return <Shader module="./shaders/metaballs.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-blizzard') return <Shader module="./shaders/blizzard.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-embers') return <Shader module="./shaders/embers.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-smoke') return <Shader module="./shaders/smoke.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-dots') return <Shader module="./shaders/dots.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-lilies') return <Shader module="./shaders/lilies.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-horizon') return <Shader module="./shaders/horizon.ts" values={values}>{picture}</Shader>
      // A photo the converter (tools/photo-to-background.html) redrew is read back into a sharp photo; one with a flock
      // by the shader that draws it too, and one with weather by one that draws that (and the flock, if it has one):
      // each costs every pixel more, so a photo pays only for what it shows. The weather outside, when shown, takes
      // the place of the photo's own and keeps the weather shader on while it is dry, so a change of weather is only a
      // change of value (a change of shader starts the photo's decoding again).
      const flock = photo ? flockOf(svg) : { birds: 0 }
      const outside = photo ? await read($, outsideAtom) : null
      const fx = photo ? (outside ?? weatherOf(svg)) : 0
      // Day and night: the sun rides in q's fraction (sun.ts withSun), as the photo shaders take no ninth value.
      const lit = { ...values, q: withSun(q, photo ? await read($, sunAtom) : null) }
      const weathered = fx > 0 || outside !== null
      if (weathered && flock.birds > 0) return <Shader module="./shaders/photo-sky.ts" values={{ ...lit, ...flock, fx }}>{picture}</Shader>
      if (weathered) return <Shader module="./shaders/photo-weather.ts" values={{ ...lit, fx }}>{picture}</Shader>
      if (flock.birds > 0) return <Shader module="./shaders/photo-flock.ts" values={{ ...lit, ...flock }}>{picture}</Shader>
      if (photo) return <Shader module="./shaders/photo.ts" values={lit}>{picture}</Shader>
      if (scene === 'ccc-custom') return <Shader module="./shaders/custom.ts" values={values}>{picture}</Shader>
    }
    return picture
  })
}
