import { MOTION } from './spark'

// The context block as a card, in three styles the person shuffles through: a ring (0), a segmented bar with a
// trend line (1), and a small ring with the trend and an estimate of replies left (2). Each is one pure-vector
// picture with a light version; its alt text carries every number for a reader that cannot see it.

export type ContextNow = { percent?: number; tokens?: number; window: number }

export const STYLES = 3
const KEEP = 12

/** The readings so far, the newest last, the last 12 kept. */
export const pushHistory = (history: number[], percent: number): number[] => [...history, percent].slice(-KEEP)

type Tone = 'green' | 'amber' | 'red' | 'grey'

/** A word for how full the context is, and its colour. */
export function contextStatus(percent: number | undefined): { word: string; tone: Tone } {
  if (percent === undefined) return { word: 'Waiting for the first reply', tone: 'grey' }
  if (percent >= 80) return { word: 'Almost full', tone: 'red' }
  if (percent >= 50) return { word: 'Getting full', tone: 'amber' }
  return { word: 'Plenty of room', tone: 'green' }
}

/** Replies left before it is full, from how much it grew a reply lately; null while it is not growing. */
export function repliesLeft(history: number[]): number | null {
  const recent = history.slice(-7)
  const steps = recent.slice(1).map((p, i) => p - recent[i]!).filter(step => step > 0)
  if (steps.length === 0) return null
  const perReply = steps.reduce((a, b) => a + b, 0) / steps.length
  return perReply < 0.2 ? null : Math.max(0, Math.ceil((100 - recent.at(-1)!) / perReply))
}

const short = (n: number): string => (n >= 1_000_000 ? `${Math.round(n / 100_000) / 10}M` : `${Math.round(n / 1000)}k`)
const used = (c: ContextNow): number => c.tokens ?? Math.round(((c.percent ?? 0) / 100) * c.window)
const tokens = (c: ContextNow): string =>
  `${c.percent === undefined && c.tokens === undefined ? '–' : short(used(c))} of ${short(c.window)}`

function estimate(history: number[]): string {
  const left = repliesLeft(history)
  if (left === null) return history.length < 2 ? 'The estimate shows after a few replies' : 'Not growing lately'
  if (left === 0) return 'Full: compact or start a new chat'
  if (left > 50) return 'Room for 50+ replies'
  return `About ${left} ${left === 1 ? 'reply' : 'replies'} until full`
}

/** The card's words, for a reader that cannot see the picture. */
export function contextAlt(c: ContextNow, history: number[]): string {
  if (c.percent === undefined) return 'Context: waiting for the first reply.'
  const left = repliesLeft(history)
  const more = left !== null && left > 0 && left <= 50 ? `, about ${left} ${left === 1 ? 'reply' : 'replies'} until full` : ''
  return `Context ${Math.round(c.percent)}% used, ${tokens(c)} tokens. ${contextStatus(c.percent).word}${more}.`
}

// Colours by role, dark first, with the light version: text, softer text, the empty track, and each tone.
// A tone colours a fill (f-) or a line (k-), never both, so a ring is never filled and a word never outlined.
const TONES: Record<Tone, [string, string]> = { green: ['#5DCAA5', '#0F6E56'], amber: ['#EF9F27', '#BA7517'], red: ['#F09595', '#A32D2D'], grey: ['#a19f99', '#6b6a66'] }
const tones = (mode: 0 | 1) => Object.entries(TONES).map(([t, c]) => `.ctx-f-${t}{fill:${c[mode]}}.ctx-k-${t}{stroke:${c[mode]}}`).join('')
const CSS =
  `.ctx-t{fill:#ecebe8}.ctx-s{fill:#a19f99}.ctx-track{stroke:#3b3a37}.ctx-seg{fill:#3b3a37}${tones(0)}` +
  `@media (prefers-color-scheme: light){.ctx-t{fill:#1f1e1d}.ctx-s{fill:#6b6a66}.ctx-track{stroke:#e2e0da}.ctx-seg{fill:#e2e0da}${tones(1)}}` +
  // The newest trend point pops in, and newly lit segments fade in one after another.
  `.cc-pop{transform-box:fill-box;transform-origin:center;animation:cc-pop .6s cubic-bezier(.3,1.6,.5,1) both}` +
  `@keyframes cc-pop{from{transform:scale(0)}}.cc-lit{animation:cc-lit .5s ease-out both}@keyframes cc-lit{from{opacity:0}}${MOTION}`

const svg = (height: number, body: string, motion = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 ${height}" font-family="system-ui, sans-serif"><style>${CSS}${motion}</style>${body}</svg>`

const clamp = (percent: number | undefined) => Math.max(0, Math.min(100, percent ?? 0))

const text = (x: number, y: number, size: number, cls: string, words: string, extra = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" class="${cls}"${extra}>${words}</text>`

/**
 * A ring filled to the percent, starting at the top; it sweeps there from `from` when that differs. The keyframes
 * are named by their own numbers, so two pictures in one page never share a name for different sweeps.
 */
function ring(cx: number, cy: number, r: number, width: number, c: ContextNow, tone: Tone, from?: number): { body: string; motion: string } {
  const around = (2 * Math.PI * r).toFixed(1)
  const filled = ((clamp(c.percent) / 100) * 2 * Math.PI * r).toFixed(1)
  const start = from === undefined ? filled : ((clamp(from) / 100) * 2 * Math.PI * r).toFixed(1)
  const name = `cc-ring-${r}-${start.replace('.', '_')}-${filled.replace('.', '_')}`
  const sweeps = start !== filled && Number(filled) > 0
  return {
    body:
      `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" class="ctx-track" stroke-width="${width}"/>` +
      (Number(filled) > 0
        ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" class="ctx-k-${tone}${sweeps ? ` cc-m ${name}` : ''}" stroke-width="${width}" stroke-linecap="round" ` +
          `stroke-dasharray="${filled} ${around}" transform="rotate(-90 ${cx} ${cy})"/>`
        : ''),
    motion: sweeps ? `.${name}{animation:${name} .9s cubic-bezier(.2,.8,.2,1) both}@keyframes ${name}{from{stroke-dasharray:${start} ${around}}}` : '',
  }
}

/** The trend of the last readings in a box, scaled to their own range; a dashed line until there are two. */
function trend(x0: number, y0: number, x1: number, y1: number, history: number[], tone: Tone): string {
  if (history.length < 2) return `<line x1="${x0}" y1="${(y0 + y1) / 2}" x2="${x1}" y2="${(y0 + y1) / 2}" class="ctx-track" stroke-width="2" stroke-dasharray="4 5"/>`
  const low = Math.min(...history)
  const span = Math.max(5, Math.max(...history) - low)
  const points = history.map((p, i) => [x0 + ((x1 - x0) * i) / (history.length - 1), y1 - ((p - low) / span) * (y1 - y0)] as const)
  const line = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const [lastX, lastY] = points.at(-1)!
  return (
    `<polygon points="${x0},${y1} ${line} ${x1},${y1}" class="ctx-f-${tone}" fill-opacity="0.15"/>` +
    `<polyline points="${line}" fill="none" class="ctx-k-${tone}" stroke-width="2" stroke-linejoin="round"/>` +
    `<circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="3.5" class="ctx-f-${tone} cc-m cc-pop"/>`
  )
}

const percentWords = (c: ContextNow) => (c.percent === undefined ? '–' : `${Math.round(c.percent)}%`)

/**
 * The card for one style: 0 ring, 1 bar and trend, 2 ring, trend and estimate. `from` is the percent it showed
 * before: the ring sweeps on from there and the segments lit since fade in. Absent, it is drawn still.
 */
export function contextCardSvg(style: number, c: ContextNow, history: number[], from?: number): string {
  const { word, tone } = contextStatus(c.percent)
  if (style === 1) {
    const lit = Math.round(clamp(c.percent) / 10)
    const litBefore = from === undefined ? lit : Math.round(clamp(from) / 10)
    const segments = Array.from({ length: 10 }, (_, i) => {
      const cls = i >= lit ? 'ctx-seg' : i < 5 ? 'ctx-f-green' : i < 8 ? 'ctx-f-amber' : 'ctx-f-red'
      const fades = i < lit && i >= litBefore
      return `<rect x="${12 + i * 22}" y="58" width="18" height="12" rx="3" class="${cls}${fades ? ' cc-m cc-lit' : ''}"${fades ? ` style="animation-delay:${(i - litBefore) * 70}ms"` : ''}/>`
    }).join('')
    return svg(
      150,
      text(12, 44, 34, 'ctx-t', percentWords(c), ' font-weight="600"') +
        text(228, 44, 13, 'ctx-s', tokens(c), ' text-anchor="end"') +
        segments +
        trend(12, 84, 228, 122, history, tone) +
        text(12, 142, 11, 'ctx-s', history.length < 2 ? 'The trend shows after a few replies' : `Last ${history.length} replies`),
    )
  }
  if (style === 2) {
    const small = ring(44, 48, 32, 9, c, tone, from)
    return svg(
      156,
      small.body +
        text(44, 54, 17, 'ctx-t', percentWords(c), ' text-anchor="middle" font-weight="600"') +
        text(92, 42, 15, 'ctx-t', tokens(c), ' font-weight="600"') +
        text(92, 62, 12, `ctx-f-${tone}`, word) +
        trend(12, 88, 228, 120, history, tone) +
        text(12, 146, 12, 'ctx-s', estimate(history)),
      small.motion,
    )
  }
  const pill = word.length * 6.4 + 20
  const big = ring(120, 74, 54, 14, c, tone, from)
  return svg(
    180,
    big.body +
      text(120, 84, 30, 'ctx-t', percentWords(c), ' text-anchor="middle" font-weight="600"') +
      text(120, 102, 11, 'ctx-s', 'used', ' text-anchor="middle"') +
      text(120, 148, 13, 'ctx-s', `${tokens(c)} tokens`, ' text-anchor="middle"') +
      `<rect x="${(120 - pill / 2).toFixed(1)}" y="156" width="${pill.toFixed(1)}" height="20" rx="10" class="ctx-f-${tone}" fill-opacity="0.18"/>` +
      text(120, 170, 12, `ctx-f-${tone}`, word, ' text-anchor="middle"'),
    big.motion,
  )
}
