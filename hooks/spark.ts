import type { Look } from '../types'
import { themeById, themeColors } from './library'
import { themeFromColor } from './palette'

// The small pictures inside the dashboard's cards, at a fixed size in CSS pixels: bars of what a running total
// added each turn, and a clock face. Each moves once when it changes (the new bar grows while the others slide one
// place left) or by itself (the hands turn), and holds still where the person asked for less motion. Class and
// keyframe names are the same text in every picture, so pictures sharing one page (the phone app's web view)
// cannot restyle each other.

export const APP_ACCENT = '#d97757'
const HEX = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i
const accents = new Map<string, string>()

/** The accent of the look in use, for the pictures; the app's own clay without a look or a usable colour. */
export function accentOf(look: Look | null): string {
  const own = look?.colors?.roles?.accent
  if (own !== undefined) return HEX.test(own) ? own : APP_ACCENT
  const key = look?.preset !== undefined ? `p:${look.preset}` : look?.seed !== undefined ? `s:${look.seed}` : null
  if (key === null) return APP_ACCENT
  let accent = accents.get(key)
  if (accent === undefined) {
    // A seed's palette takes ~50 ms to make, so each look's accent is made once.
    const entry = look?.preset !== undefined ? themeById(look.preset) : undefined
    const made = entry !== undefined ? themeColors(entry).roles?.accent : look?.seed !== undefined ? themeFromColor(look.seed).roles?.accent : undefined
    accent = made !== undefined && HEX.test(made) ? made : APP_ACCENT
    accents.set(key, accent)
  }
  return accent
}

/** What a running total added at each reading after the first; never below 0 (a new session starts over). */
export const steps = (readings: number[]): number[] => readings.slice(1).map((r, i) => Math.max(0, r - readings[i]!))

/** Readings kept for the bars: 12 steps need 13. */
export const pushReading = (readings: number[], value: number): number[] => [...readings, value].slice(-13)

export const MOTION = '@media (prefers-reduced-motion: reduce){.cc-m{animation:none!important}}'
const EASE = 'cubic-bezier(.2,.8,.2,1)'

const BAR = 6
const GAP = 3
const SLOTS = 12
export const BARS_W = SLOTS * (BAR + GAP) - GAP
export const BARS_H = 30

/** The last 12 steps as bars, the newest at the right in the accent, scaled to the tallest; a faint baseline under them. */
export function barsSvg(values: number[], accent: string): string {
  const shown = values.slice(-SLOTS)
  const top = Math.max(0, ...shown)
  const bar = (v: number, i: number) => {
    // A turn that added nothing keeps a flat stub, so the gap still reads as a turn.
    const h = top > 0 ? Math.max(1.5, (v / top) * (BARS_H - 3)) : 1.5
    const x = BARS_W - (shown.length - i) * (BAR + GAP) + GAP
    return `x="${x}" y="${(BARS_H - 1 - h).toFixed(1)}" width="${BAR}" height="${h.toFixed(1)}" rx="${Math.min(2, h / 2)}" fill="${accent}"`
  }
  const older = shown.slice(0, -1).map((v, i) => `<rect ${bar(v, i)} fill-opacity="0.55"/>`).join('')
  const newest = shown.length > 0 ? `<rect ${bar(shown.at(-1)!, shown.length - 1)} class="cc-m cc-grow"/>` : ''
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${BARS_W}" height="${BARS_H}" viewBox="0 0 ${BARS_W} ${BARS_H}">` +
    `<style>.cc-grow{transform-box:fill-box;transform-origin:50% 100%;animation:cc-grow .7s ${EASE} both}` +
    `.cc-slide{animation:cc-slide .6s ${EASE} both}@keyframes cc-grow{from{transform:scaleY(0)}}` +
    `@keyframes cc-slide{from{transform:translateX(${BAR + GAP}px)}}${MOTION}</style>` +
    `<line x1="0" y1="${BARS_H - 0.5}" x2="${BARS_W}" y2="${BARS_H - 0.5}" stroke="${accent}" stroke-opacity="0.25"/>` +
    `<g class="cc-m cc-slide">${older}</g>${newest}</svg>`
  )
}

export const CLOCK = 44

/** A clock face at the time `ms`: the hands turn on by themselves between the minute ticks that redraw it. */
export function clockSvg(ms: number, accent: string): string {
  const d = new Date(ms)
  const minutes = d.getMinutes() + d.getSeconds() / 60
  const hours = (d.getHours() % 12) + minutes / 60
  const c = CLOCK / 2
  const ticks = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6
    const major = i % 3 === 0
    const inner = major ? 14.5 : 16.5
    const x = (r: number) => (c + r * Math.sin(a)).toFixed(2)
    const y = (r: number) => (c - r * Math.cos(a)).toFixed(2)
    return `<line x1="${x(inner)}" y1="${y(inner)}" x2="${x(18.5)}" y2="${y(18.5)}" class="${major ? 'cc-ink' : 'cc-soft'}" stroke-width="${major ? 1.6 : 1}" stroke-linecap="round"/>`
  }).join('')
  const hand = (angle: number, length: number, width: number, paint: string, turn: string) =>
    `<g transform="rotate(${angle.toFixed(2)} ${c} ${c})"><g class="cc-m ${turn}">` +
    `<line x1="${c}" y1="${c + 3}" x2="${c}" y2="${c - length}" ${paint} stroke-width="${width}" stroke-linecap="round"/></g></g>`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CLOCK}" height="${CLOCK}" viewBox="0 0 ${CLOCK} ${CLOCK}">` +
    `<style>.cc-ink{stroke:#ecebe8}.cc-soft{stroke:#5f5e5a}.cc-rim{stroke:#3b3a37}` +
    `@media (prefers-color-scheme: light){.cc-ink{stroke:#1f1e1d}.cc-soft{stroke:#b4b2a9}.cc-rim{stroke:#e2e0da}}` +
    `.cc-hour,.cc-min{transform-origin:${c}px ${c}px}.cc-hour{animation:cc-turn 43200s linear infinite}` +
    `.cc-min{animation:cc-turn 3600s linear infinite}@keyframes cc-turn{to{transform:rotate(360deg)}}${MOTION}</style>` +
    `<circle cx="${c}" cy="${c}" r="${c - 1.5}" fill="none" class="cc-rim" stroke-width="1.5"/>${ticks}` +
    hand(hours * 30, 9.5, 2.6, 'class="cc-ink"', 'cc-hour') +
    hand(minutes * 6, 15, 1.8, `stroke="${accent}"`, 'cc-min') +
    `<circle cx="${c}" cy="${c}" r="2.4" fill="${accent}"/></svg>`
  )
}
