import { atom, read, update } from 'claude-code'
import type { EngineInterface, Timer } from 'claude-code'

import type { Look, LookBackdrop } from '../types'
import { fxOf, WEATHERS } from './backdrop'
import type { WeatherSpec } from './backdrop'
import { readMyScenes, sceneOf } from './mine'
import { loadLook } from './look'
import { BACKGROUNDS } from './scene-library'
import { changeLook } from './studio-state'
import { followSun, sunElevation } from './sun'
import type { Place } from './sun'

// Looks that change by themselves: a background shuffled each day or each chat, a look kept for a folder, and the
// weather outside drawn over a photo, and a photo following the sun (sun.ts). Their settings share one store entry, `auto`, so a session's start reads the
// store once for all of them (each read of a big store costs the start time).

const lookFromAtom = atom({ plugin: 'cccustomized', key: 'lookFrom' } as const, null as string | null)
const outsideAtom = atom({ plugin: 'cccustomized', key: 'outside' } as const, null as number | null)
const glowOffAtom = atom({ plugin: 'cccustomized', key: 'glowOff' } as const, null as boolean | null)
const cheerOffAtom = atom({ plugin: 'cccustomized', key: 'cheerOff' } as const, null as boolean | null)
const shuffledAtom = atom({ plugin: 'cccustomized', key: 'shuffledNow' } as const, false)
const waitAtom = atom({ plugin: 'cccustomized', key: 'waiting' } as const, false)

export type Shuffle = 'day' | 'chat'
/** A town whose weather a photo shows: its name for people, where it is, and the weather there last time (fx). */
export type Town = { name: string; lat: number; lon: number; fx: number }
export type Auto = {
  shuffle?: Shuffle
  /** The background shuffle put on last, and the day it did. */
  shuffled?: { day: string; id: string }
  /** Looks kept for folders, by folderKey; null keeps the app's own look there. */
  folders?: Record<string, Look | null>
  /** The folder whose look is the stored look now, and the look to go back to outside it. */
  from?: string
  usual?: Look | null
  town?: Town
  /** False: no glow while Claude waits for the person. */
  glow?: false
  /** False: no celebration when Claude's tests pass or it commits or pushes (cheer.ts). */
  cheer?: false
  /** Where the sun is that a photo follows (day and night); absent, it is off. */
  sun?: Place
  /** The weather block's own town (forecast.ts); absent, it shows real weather's or day and night's. */
  home?: Place
}

/** At most this many folders keep a look; the oldest gives way. */
export const MAX_FOLDERS = 8
/** How often the weather outside is checked. */
const TOWN_EVERY = 20 * 60_000

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const json = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** The auto settings in the store: what is well formed, the rest left out. Never throws. */
export async function readAuto($: EngineInterface): Promise<Auto> {
  const raw = await $.store.get('auto')
  if (!isObj(raw)) return {}
  const auto: Auto = {}
  if (raw.shuffle === 'day' || raw.shuffle === 'chat') auto.shuffle = raw.shuffle
  const s = raw.shuffled
  if (isObj(s) && typeof s.day === 'string' && typeof s.id === 'string') auto.shuffled = { day: s.day, id: s.id }
  if (isObj(raw.folders)) {
    auto.folders = Object.fromEntries(
      Object.entries(raw.folders).flatMap(([key, look]) => (look === null ? [[key, null]] : loadLook(look) !== null ? [[key, loadLook(look)]] : [])),
    )
  }
  if (typeof raw.from === 'string') auto.from = raw.from
  if ('usual' in raw) auto.usual = loadLook(raw.usual)
  const t = raw.town
  if (isObj(t) && typeof t.name === 'string' && [t.lat, t.lon, t.fx].every(n => typeof n === 'number' && Number.isFinite(n))) {
    auto.town = { name: t.name, lat: t.lat as number, lon: t.lon as number, fx: t.fx as number }
  }
  if (raw.glow === false) auto.glow = false
  if (raw.cheer === false) auto.cheer = false
  const p = raw.sun
  if (isObj(p) && typeof p.name === 'string' && [p.lat, p.lon].every(n => typeof n === 'number' && Number.isFinite(n))) {
    auto.sun = { name: p.name, lat: p.lat as number, lon: p.lon as number }
  }
  const h = raw.home
  if (isObj(h) && typeof h.name === 'string' && [h.lat, h.lon].every(n => typeof n === 'number' && Number.isFinite(n))) {
    auto.home = { name: h.name, lat: h.lat as number, lon: h.lon as number }
  }
  return auto
}

export async function changeAuto($: EngineInterface, change: (auto: Auto) => Auto): Promise<Auto> {
  const next = change(await readAuto($))
  await $.store.set('auto', next)
  return next
}

/** A folder as the key its look is kept under: no slash at the end, a Windows path in lower case. */
export const folderKey = (cwd: string): string => {
  const path = cwd.replace(/[\\/]+$/, '')
  return /^[a-z]:/i.test(path) ? path.toLowerCase().replace(/\//g, '\\') : path
}
/** A folder's name for people: its last part. */
export const folderName = (cwd: string): string => cwd.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || cwd

/** The backgrounds shuffle picks from: My backgrounds, or the Live ones until there are two of your own. */
async function shufflePool($: EngineInterface): Promise<{ id: string; backdrop: LookBackdrop }[]> {
  const mine = await readMyScenes($)
  if (mine.length >= 2) return mine.map(m => ({ id: m.id, backdrop: sceneOf(m) }))
  return BACKGROUNDS.filter(b => b.group === 'live').map(b => ({ id: b.id, backdrop: b.backdrop }))
}

/** The look with another background from the pool when shuffle is on and it is time: once a session, or once a day. */
async function shuffled($: EngineInterface, auto: Auto, look: Look | null): Promise<{ auto: Auto; look: Look | null }> {
  if (auto.shuffle === undefined || (await read($, shuffledAtom))) return { auto, look }
  const day = new Date(await $.clock.now()).toDateString()
  if (auto.shuffle === 'day' && auto.shuffled?.day === day) return { auto, look }
  const now = JSON.stringify(look?.backdrop)
  const choices = (await shufflePool($)).filter(p => p.id !== auto.shuffled?.id && JSON.stringify(p.backdrop) !== now)
  const pick = choices[Math.floor(Math.random() * choices.length)]
  if (pick === undefined) return { auto, look }
  await update($, shuffledAtom, () => true)
  return { auto: { ...auto, shuffled: { day, id: pick.id } }, look: { ...(look ?? { v: 1 as const }), v: 1, backdrop: pick.backdrop } }
}

/**
 * Session start step, just before the theme's: the look this session opens with, stored for startTheme to apply.
 * A folder with a look of its own gets it (the look in use is kept as the usual one meanwhile); anywhere else the
 * usual look comes back, its background shuffled when shuffle is on and it is time.
 * shortcut: chats open at once in different folders share the one stored look, so a change in an older chat can become
 * the usual look; per-chat stored looks would fix it if that ever bites.
 */
export async function startAuto($: EngineInterface): Promise<Look | null> {
  const auto = await readAuto($)
  await update($, glowOffAtom, () => auto.glow === false)
  await update($, cheerOffAtom, () => auto.cheer === false)
  await update($, outsideAtom, () => auto.town?.fx ?? null)
  if (auto.town !== undefined) startTown($)
  await followSun($, auto.sun)
  const stored = loadLook(await $.store.get('look'))
  const cwd = await $.session.cwd().catch(() => undefined)
  const key = cwd === undefined ? undefined : folderKey(cwd)
  const own = key !== undefined && auto.folders !== undefined && Object.hasOwn(auto.folders, key) ? auto.folders[key] : undefined
  let next: Auto = auto
  let look = stored
  if (own !== undefined && key !== undefined) {
    next = { ...auto, from: key, usual: auto.from === undefined ? stored : (auto.usual ?? null) }
    look = own
  } else {
    if (auto.from !== undefined) {
      const { from: _from, usual, ...rest } = auto
      next = rest
      look = usual ?? null
    }
    ;({ auto: next, look } = await shuffled($, next, look))
  }
  await update($, lookFromAtom, () => next.from ?? null)
  if (JSON.stringify(next) !== JSON.stringify(auto)) await $.store.set('auto', next)
  if (JSON.stringify(look) !== JSON.stringify(stored)) {
    if (look === null) await $.store.delete('look')
    else await $.store.set('look', look)
  }
  return look
}

/** Turns shuffle on (each day or each new chat) or off. What to tell the person. */
export async function setShuffle($: EngineInterface, how: Shuffle | null): Promise<string> {
  await changeAuto($, ({ shuffle: _shuffle, shuffled: _last, ...rest }) => (how === null ? rest : { ...rest, shuffle: how }))
  if (how === null) return 'Shuffle is off: your background stays as it is.'
  const pool = (await readMyScenes($)).length >= 2 ? 'My backgrounds' : 'the Live backgrounds (My backgrounds once you have two)'
  return `Shuffle is on: a different background from ${pool} ${how === 'day' ? 'each day' : 'in each new chat'}.`
}

/** Keeps the look in use for the session's folder (true) or forgets that folder's look (false). What to tell the person. */
export async function keepForFolder($: EngineInterface, keep: boolean): Promise<string> {
  const cwd = await $.session.cwd()
  const key = folderKey(cwd)
  const name = folderName(cwd)
  const auto = await readAuto($)
  if (keep) {
    const look = loadLook(await $.store.get('look'))
    const folders: Record<string, Look | null> = { ...auto.folders }
    delete folders[key]
    folders[key] = look
    for (const old of Object.keys(folders).slice(0, -MAX_FOLDERS)) delete folders[old]
    await $.store.set('auto', { ...auto, folders, from: key, usual: auto.from === undefined ? look : (auto.usual ?? null) })
    await update($, lookFromAtom, () => key)
    return `This look now comes back whenever a chat opens in ${name}, and changes you make there stay with ${name}. /look here off forgets it.`
  }
  if (auto.folders === undefined || !Object.hasOwn(auto.folders, key)) return `${name} has no look of its own. /look here keeps the look in use for it.`
  const { [key]: _gone, ...folders } = auto.folders
  const { from, usual, ...rest } = auto
  await $.store.set('auto', { ...rest, folders })
  await update($, lookFromAtom, () => null)
  if (from !== key) return `${name} no longer has a look of its own.`
  await changeLook($, usual ?? null)
  return `${name} no longer has a look of its own, so your usual look is back.`
}

/** The folder's name when this session's folder has a look of its own, for the studio and /look. */
export async function folderLookName($: EngineInterface): Promise<string | null> {
  return (await read($, lookFromAtom)) === null ? null : folderName(await $.session.cwd())
}

/** The weather a WMO code (Open-Meteo's weather_code) shows on a photo; none when it is dry (or only cloudy). */
export function weatherOfCode(code: number): WeatherSpec | undefined {
  if (code === 45 || code === 48) return { kind: 'mist' }
  if ((code >= 51 && code <= 57) || code === 61 || code === 66 || code === 80) return { kind: 'rain', amount: 'light' }
  if (code === 63 || code === 81) return { kind: 'rain' }
  if (code === 65 || code === 67 || code === 82 || code >= 95) return { kind: 'rain', amount: 'heavy' }
  if (code === 71 || code === 77 || code === 85) return { kind: 'snow', amount: 'light' }
  if (code === 73) return { kind: 'snow' }
  if (code === 75 || code === 86) return { kind: 'snow', amount: 'heavy' }
  return undefined
}

/** The weather a shader number stands for, in words: "light rain", "snow", "dry". */
export const weatherWords = (fx: number): string => {
  if (fx <= 0) return 'dry'
  const kind = WEATHERS[(fx - 1) % 6] ?? 'rain'
  const amount = Math.floor((fx - 1) / 6) % 3
  return `${amount === 1 ? 'light ' : amount === 2 ? 'heavy ' : ''}${kind}`
}

/** The weather at a place now, as the photo shader numbers it; none when the weather service doesn't answer. */
async function weatherAt($: EngineInterface, lat: number, lon: number): Promise<number | undefined> {
  const got = await $.http.fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code`).catch(() => undefined)
  const body = got?.ok ? json(got.text) : undefined
  const code = isObj(body) && isObj(body.current) ? body.current.weather_code : undefined
  return typeof code === 'number' ? fxOf(weatherOfCode(code)) : undefined
}

/** A town looked up by name (Open-Meteo's place search, no account), or what to tell the person when it isn't found. */
export async function findPlace($: EngineInterface, town: string): Promise<Place | string> {
  const found = await $.http.fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(town)}&count=1&language=en&format=json`).catch(() => undefined)
  if (found === undefined || !found.ok) return `Couldn't reach the weather service to look up ${town}. Try again in a minute.`
  const body = json(found.text)
  const place = isObj(body) && Array.isArray(body.results) && isObj(body.results[0]) ? body.results[0] : undefined
  if (place === undefined || typeof place.latitude !== 'number' || typeof place.longitude !== 'number') return `Couldn't find a town called ${town}.`
  const name = typeof place.country === 'string' ? `${String(place.name)}, ${place.country}` : String(place.name)
  return { name, lat: place.latitude, lon: place.longitude }
}

/**
 * Shows the weather in a town on the person's photos (null: stops). Only the town's name goes to the weather service
 * (Open-Meteo, no account), then its coordinates. What to tell the person.
 */
export async function setTown($: EngineInterface, town: string | null): Promise<string> {
  if (town === null) {
    await changeAuto($, ({ town: _town, ...rest }) => rest)
    await update($, outsideAtom, () => null)
    stopTown()
    return 'Real weather is off: your photo shows its own weather again.'
  }
  const place = await findPlace($, town)
  if (typeof place === 'string') return place
  const fx = await weatherAt($, place.lat, place.lon)
  if (fx === undefined) return `Found ${place.name}, but couldn't read its weather. Try again in a minute.`
  await changeAuto($, auto => ({ ...auto, town: { ...place, fx } }))
  await update($, outsideAtom, () => fx)
  startTown($)
  return `Your photos now show the weather in ${place.name}: ${weatherWords(fx)} right now. It's checked every 20 minutes; /weather real off stops it.`
}

/** Checks the weather outside again, and shows it when it changed. */
export async function refreshTown($: EngineInterface): Promise<void> {
  const auto = await readAuto($)
  if (auto.town === undefined) return stopTown()
  const fx = await weatherAt($, auto.town.lat, auto.town.lon)
  if (fx === undefined || fx === auto.town.fx) return
  await $.store.set('auto', { ...auto, town: { ...auto.town, fx } })
  await update($, outsideAtom, () => fx)
}

// shortcut: module-level timers; a reload stops them and startAuto starts them again, which is all this needs.
let townTimer: Timer | undefined
let firstCheck: Timer | undefined

/** Checks the weather outside soon after the start (the photo is busy being drawn until then), and then every 20 minutes. */
function startTown($: EngineInterface): void {
  firstCheck ??= $.clock.after(15_000, () => void refreshTown($).catch(() => undefined))
  townTimer ??= $.clock.every(TOWN_EVERY, () => void refreshTown($).catch(() => undefined))
}

function stopTown(): void {
  firstCheck?.cancel()
  townTimer?.cancel()
  firstCheck = undefined
  townTimer = undefined
}

/** Turns the glow while Claude waits for the person on (the default) or off. What to tell the person. */
export async function setGlow($: EngineInterface, on: boolean): Promise<string> {
  await changeAuto($, ({ glow: _glow, ...rest }) => (on ? rest : { ...rest, glow: false }))
  await update($, glowOffAtom, () => !on)
  if (!on) await update($, waitAtom, () => false)
  return on
    ? 'Your Live background and photos glow softly along the bottom while Claude waits for you to answer.'
    : 'No glow while Claude waits for you.'
}

/** Turns celebrations on (the default) or off. What to tell the person. */
export async function setCheer($: EngineInterface, on: boolean): Promise<string> {
  await changeAuto($, ({ cheer: _cheer, ...rest }) => (on ? rest : { ...rest, cheer: false }))
  await update($, cheerOffAtom, () => !on)
  return on
    ? 'When tests Claude runs pass, or it commits or pushes, rings of light roll out over your Live background or photo.'
    : 'No celebrations.'
}

/** Whether the background glows while Claude waits for the person. */
export async function isGlowOn($: EngineInterface): Promise<boolean> {
  const off = await read($, glowOffAtom)
  return off === null ? (await readAuto($)).glow !== false : !off
}

/**
 * Turns day and night on at a town (looked up once), on at the town the real weather uses (undefined), or off (null).
 * What to tell the person.
 */
export async function setSun($: EngineInterface, town: string | null | undefined): Promise<string> {
  if (town === null) {
    await changeAuto($, ({ sun: _sun, ...rest }) => rest)
    await followSun($, undefined)
    return 'Day and night is off: your photo looks the same all day.'
  }
  const weather = town === undefined ? (await readAuto($)).town : undefined
  if (town === undefined && weather === undefined) return 'Which town? /bg sun Oslo, for example: your photo then follows the sun there.'
  const place = weather !== undefined ? { name: weather.name, lat: weather.lat, lon: weather.lon } : await findPlace($, town ?? '')
  if (typeof place === 'string') return place
  await changeAuto($, auto => ({ ...auto, sun: place }))
  await followSun($, place)
  const up = sunElevation(await $.clock.now(), place.lat, place.lon)
  const now = up > 6 ? 'the sun is up there now' : up > -6 ? 'the sun is low there now' : "it's night there now"
  return `Your photo now follows the sun in ${place.name}: ${now}. /bg sun off stops it.`
}
