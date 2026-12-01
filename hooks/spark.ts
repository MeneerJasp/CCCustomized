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

export const SKY = 44
export type Sky = 'clear' | 'partly' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'thunder'

/** A cloud of three puffs on a flat base, `w` wide with its base's top at y. */
const cloud = (x: number, y: number, w: number, cls: string) =>
  `<g class="${cls}"><circle cx="${x + w * 0.3}" cy="${y}" r="${w * 0.2}"/><circle cx="${x + w * 0.55}" cy="${y - w * 0.1}" r="${w * 0.27}"/>` +
  `<circle cx="${x + w * 0.78}" cy="${y + w * 0.02}" r="${w * 0.17}"/><rect x="${x + w * 0.1}" y="${y}" width="${w * 0.8}" height="${w * 0.2}" rx="${w * 0.1}"/></g>`

/** The sun, its rays turning slowly. */
const sunAt = (x: number, y: number, r: number) =>
  `<g class="cc-m cc-rays" style="transform-origin:${x}px ${y}px">` +
  Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4
    return `<line x1="${(x + (r + 2.5) * Math.cos(a)).toFixed(1)}" y1="${(y + (r + 2.5) * Math.sin(a)).toFixed(1)}" x2="${(x + (r + 5.5) * Math.cos(a)).toFixed(1)}" y2="${(y + (r + 5.5) * Math.sin(a)).toFixed(1)}"/>`
  }).join('') +
  `</g><circle cx="${x}" cy="${y}" r="${r}" fill="#F5B83D"/>`

/** A crescent moon, lit on its left. */
const moonAt = (x: number, y: number, r: number) =>
  `<path class="cc-moon" d="M${x} ${y - r}A${r} ${r} 0 0 0 ${x} ${y + r}A${(r * 0.55).toFixed(1)} ${r} 0 0 1 ${x} ${y - r}Z"/>`

/** Things falling from under a cloud: rain as short slanted lines, snow as dots; each starts at its own time. */
const falling = (snow: boolean) =>
  [10, 19, 28]
    .map((x, i) =>
      snow
        ? `<circle class="cc-m cc-flake" cx="${x + 4}" cy="31" r="1.6" style="animation-delay:-${(i * 0.8).toFixed(1)}s"/>`
        : `<line class="cc-m cc-drop" x1="${x + 4}" y1="30" x2="${x + 2.5}" y2="34" style="animation-delay:-${(i * 0.33).toFixed(2)}s"/>`,
    )
    .join('')

/**
 * The weather as a small picture: sun or moon, clouds, rain, snow, fog or a storm, each moving a little (rays turning,
 * clouds drifting, rain and snow falling, a flash of lightning) and still where less motion is asked for.
 */
export function skySvg(sky: Sky, day: boolean): string {
  const body =
    sky === 'clear'
      ? day
        ? sunAt(22, 22, 8)
        : moonAt(24, 22, 10) + '<circle class="cc-m cc-star" cx="10" cy="12" r="1.2"/><circle class="cc-m cc-star" cx="35" cy="32" r="1" style="animation-delay:-1.3s"/>'
      : sky === 'partly'
        ? (day ? sunAt(16, 15, 6.5) : moonAt(17, 15, 7.5)) + `<g class="cc-m cc-float">${cloud(10, 25, 30, 'cc-cl')}</g>`
        : sky === 'fog'
          ? `<g class="cc-m cc-float">${cloud(8, 17, 28, 'cc-cl2')}</g>` +
            [27, 32, 37].map((y, i) => `<line class="cc-m cc-fog" x1="${8 + i * 2}" y1="${y}" x2="${34 + i * 2}" y2="${y}" style="animation-delay:-${i * 2}s"/>`).join('')
          : sky === 'cloudy'
            ? `<g class="cc-m cc-float">${cloud(4, 18, 24, 'cc-cl2')}</g><g class="cc-m cc-float" style="animation-delay:-3s">${cloud(12, 25, 28, 'cc-cl')}</g>`
            : (sky === 'thunder' ? '<polygon class="cc-m cc-bolt" points="23,24 17,33 21,33 18,41 27,30 23,30 26,24" fill="#F5B83D"/>' : falling(sky === 'snow')) +
              `<g class="cc-m cc-float">${cloud(6, 17, 32, sky === 'thunder' ? 'cc-cl2' : 'cc-cl')}</g>`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SKY}" height="${SKY}" viewBox="0 0 ${SKY} ${SKY}">` +
    `<style>.cc-cl{fill:#d6d4cd}.cc-cl2{fill:#8f8d87}.cc-moon{fill:#e8e4d8}.cc-star{fill:#e8e4d8}.cc-fog{stroke:#a19f99}` +
    `@media (prefers-color-scheme: light){.cc-cl{fill:#b9b7b0}.cc-cl2{fill:#8a8882}.cc-moon{fill:#a7a18e}.cc-star{fill:#a7a18e}.cc-fog{stroke:#8a8882}}` +
    `.cc-rays line{stroke:#F5B83D;stroke-width:2;stroke-linecap:round}.cc-rays{animation:cc-turn 40s linear infinite}` +
    `@keyframes cc-turn{to{transform:rotate(360deg)}}.cc-float{animation:cc-drift 7s ease-in-out infinite}` +
    `@keyframes cc-drift{50%{transform:translateX(2.5px)}}.cc-fog{stroke-width:2.2;stroke-linecap:round;animation:cc-drift 6s ease-in-out infinite}` +
    `.cc-drop{stroke:#5aa9e6;stroke-width:1.8;stroke-linecap:round;animation:cc-fall 1s linear infinite}` +
    `@keyframes cc-fall{from{transform:translate(1px,-4px);opacity:0}30%{opacity:1}to{transform:translate(-2px,7px);opacity:0}}` +
    `.cc-flake{fill:#9cc8ef;animation:cc-snow 2.4s linear infinite}` +
    `@keyframes cc-snow{from{transform:translate(0,-4px);opacity:0}25%{opacity:1}50%{transform:translate(1.5px,2px)}to{transform:translate(-1px,9px);opacity:0}}` +
    `.cc-bolt{animation:cc-flash 3.2s linear infinite}@keyframes cc-flash{0%,84%,100%{opacity:.3}86%,91%{opacity:1}}` +
    `.cc-star{animation:cc-twinkle 2.6s ease-in-out infinite}@keyframes cc-twinkle{50%{opacity:.25}}${MOTION}</style>` +
    `${body}</svg>`
  )
}
