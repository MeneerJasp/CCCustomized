import { atom, update } from 'claude-code'
import type { EngineInterface, Timer } from 'claude-code'

// Day and night: a converted photo follows the sun where the person lives, warmer while it is low, darker and cooler
// after it sets, with a few stars, and back at dawn. The sun's height is worked out here from the place and the clock;
// nothing goes over the network after the place is looked up once (auto.ts setSun).

// How high the sun is, -1 (night) to 1 (day), while day and night is on; null while it is off.
const sunAtom = atom({ plugin: 'cccustomized', key: 'sun' } as const, null as number | null)

/** A place whose sun a photo follows: its name for people, and where it is. */
export type Place = { name: string; lat: number; lon: number }

const RAD = Math.PI / 180

/**
 * The sun's height above the horizon in degrees, at a time (ms since 1970, UTC) and a place: the usual low-precision
 * formulas (mean anomaly, ecliptic longitude, sidereal time), within a degree or so, plenty for light and dark.
 */
export function sunElevation(ms: number, lat: number, lon: number): number {
  const d = ms / 86_400_000 - 10_957.5 // days since noon UTC on 1 January 2000
  const g = (357.529 + 0.98560028 * d) * RAD
  const ecliptic = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD
  const tilt = (23.439 - 0.00000036 * d) * RAD
  const declination = Math.asin(Math.sin(tilt) * Math.sin(ecliptic))
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic))
  const hour = (280.46061837 + 360.98564736629 * d + lon) * RAD - ascension
  return Math.asin(Math.sin(lat * RAD) * Math.sin(declination) + Math.cos(lat * RAD) * Math.cos(declination) * Math.cos(hour)) / RAD
}

/** The sun's height as the photo shader takes it: 1 from 12° up, -1 from 12° down, in between around sunset. */
export const sunLevel = (elevation: number): number => Math.max(-1, Math.min(1, elevation / 12))

/**
 * A photo shader's q with the sun in it: the photo shaders already take the most values a shader has, and q is only
 * ever a whole number, so the sun rides in its fraction (0 by day, 0.9 at night). The shader takes it apart again.
 */
export const withSun = (q: number, sun: number | null): number => (sun === null ? q : q + 0.45 * (1 - sun))

/** How often the sun's height is worked out again: the app eases the photo from one to the next. */
const EVERY = 2 * 60_000

// shortcut: one module-level timer; a reload stops it and startAuto starts it again, which is all this needs.
let timer: Timer | undefined

async function tick($: EngineInterface, place: Place): Promise<void> {
  const level = Math.round(sunLevel(sunElevation(await $.clock.now(), place.lat, place.lon)) * 1000) / 1000
  await update($, sunAtom, () => level)
}

/** Follows the sun at a place (every 2 minutes), or stops (undefined). */
export async function followSun($: EngineInterface, place: Place | undefined): Promise<void> {
  timer?.cancel()
  timer = undefined
  if (place === undefined) {
    await update($, sunAtom, () => null)
    return
  }
  await tick($, place)
  timer = $.clock.every(EVERY, () => void tick($, place).catch(() => undefined))
}
