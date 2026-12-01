import { atom, read, update } from 'claude-code'
import type { EngineInterface, Timer } from 'claude-code'

import type { Block, SourceValues, WeatherNow } from '../types'
import { changeAuto, findPlace, readAuto } from './auto'
import type { Place } from './sun'

// The weather block: the weather now and today in the person's town, from Open-Meteo's forecast (no account), checked
// every 20 minutes and only while some block shows it. The town is the one set for it (/weather town), else the one
// the real weather or day and night uses.

const valuesAtom = atom({ plugin: 'cccustomized', key: 'values' } as const, { tools: 0, clock: 0 } as SourceValues)
const blocksAtom = atom({ plugin: 'cccustomized', key: 'blocks' } as const, [] as Block[], { shape: 'blocks-1' })

const EVERY = 20 * 60_000

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const showsWeather = (blocks: unknown): boolean => Array.isArray(blocks) && blocks.some(b => isObj(b) && b.source === 'weather')

/** The town the weather block shows: its own, else real weather's, else day and night's; null when none is set. */
async function townOf($: EngineInterface): Promise<Place | null> {
  const auto = await readAuto($)
  const town = auto.town && { name: auto.town.name, lat: auto.town.lat, lon: auto.town.lon }
  return auto.home ?? town ?? auto.sun ?? null
}

/** The weather now and today at a place; undefined when the service doesn't answer. */
export async function weatherNow($: EngineInterface, place: Place): Promise<WeatherNow | undefined> {
  const got = await $.http
    .fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`)
    .catch(() => undefined)
  let body: unknown
  try {
    body = got?.ok ? JSON.parse(got.text) : undefined
  } catch {
    body = undefined
  }
  const current = isObj(body) && isObj(body.current) ? body.current : undefined
  const daily = isObj(body) && isObj(body.daily) ? body.daily : undefined
  const temp = num(current?.temperature_2m)
  const code = num(current?.weather_code)
  if (temp === undefined || code === undefined) return undefined
  const first = (key: string) => (daily && Array.isArray(daily[key]) ? num(daily[key][0]) : undefined)
  const high = first('temperature_2m_max')
  const low = first('temperature_2m_min')
  const rain = first('precipitation_probability_max')
  return { place: place.name, temp, code, day: current?.is_day !== 0, ...(high !== undefined ? { high } : {}), ...(low !== undefined ? { low } : {}), ...(rain !== undefined ? { rain } : {}) }
}

/** Checks the weather again while some block shows it; null when no town is set, the last reading kept on a failure. */
export async function refreshWeather($: EngineInterface): Promise<void> {
  if (!showsWeather(await read($, blocksAtom))) return
  const place = await townOf($)
  const now = place === null ? null : await weatherNow($, place)
  if (now !== undefined) await update($, valuesAtom, v => ({ ...v, weather: now }))
}

// shortcut: module-level timers, as the clock's; a reload stops them and startSources starts them again.
let timer: Timer | undefined
let first: Timer | undefined

/** Runs the 20-minute weather check only while some block shows the weather. Call after blocks change. */
export function syncWeather($: EngineInterface, blocks: unknown): void {
  const wanted = showsWeather(blocks)
  if (wanted && timer === undefined) {
    // Soon after it is wanted, not at once: a session's start has the photo to draw first.
    first = $.clock.after(3_000, () => void refreshWeather($).catch(() => undefined))
    timer = $.clock.every(EVERY, () => void refreshWeather($).catch(() => undefined))
  }
  if (!wanted && timer !== undefined) {
    first?.cancel()
    timer.cancel()
    first = undefined
    timer = undefined
  }
}

/** Sets the weather block's own town (null: forgets it, so the real weather's or day and night's shows). What to tell the person. */
export async function setHome($: EngineInterface, town: string | null): Promise<string> {
  if (town === null) {
    await changeAuto($, ({ home: _home, ...rest }) => rest)
    await refreshWeather($)
    return 'The weather block forgets its own town; it shows the one real weather or day and night uses, if any.'
  }
  const place = await findPlace($, town)
  if (typeof place === 'string') return place
  await changeAuto($, auto => ({ ...auto, home: place }))
  await refreshWeather($)
  return `The weather block shows ${place.name}. Ask Claude for a weather block if you have none yet.`
}
