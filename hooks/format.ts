import type { Block, BlockData, GitNow, Source, SourceValues } from '../types'

import type { Sky } from './spark'

const LIMIT_NAMES: Record<string, string> = { five_hour: '5h', seven_day: '7d', spend_limit: 'spend' }
const pad = (n: number) => String(n).padStart(2, '0')

// The weather codes Open-Meteo gives (WMO), in words and as the kind of sky the weather block draws.
const SKIES: [number[], string, Sky][] = [
  [[0], 'Clear', 'clear'],
  [[1], 'Mainly clear', 'clear'],
  [[2], 'Partly cloudy', 'partly'],
  [[3], 'Overcast', 'cloudy'],
  [[45, 48], 'Fog', 'fog'],
  [[51], 'Light drizzle', 'rain'],
  [[53], 'Drizzle', 'rain'],
  [[55], 'Heavy drizzle', 'rain'],
  [[56, 57], 'Freezing drizzle', 'rain'],
  [[61], 'Light rain', 'rain'],
  [[63], 'Rain', 'rain'],
  [[65], 'Heavy rain', 'rain'],
  [[66, 67], 'Freezing rain', 'rain'],
  [[71], 'Light snow', 'snow'],
  [[73], 'Snow', 'snow'],
  [[75], 'Heavy snow', 'snow'],
  [[77], 'Snow grains', 'snow'],
  [[80], 'Light showers', 'rain'],
  [[81], 'Showers', 'rain'],
  [[82], 'Heavy showers', 'rain'],
  [[85], 'Light snow showers', 'snow'],
  [[86], 'Snow showers', 'snow'],
  [[95], 'Thunderstorm', 'thunder'],
  [[96, 99], 'Thunderstorm with hail', 'thunder'],
]

/** A weather code in words, and its kind of sky; an unknown code reads as cloudy. */
export function skyOf(code: number): { words: string; sky: Sky } {
  const found = SKIES.find(([codes]) => codes.includes(code))
  return found ? { words: found[1], sky: found[2] } : { words: 'Cloudy', sky: 'cloudy' }
}

/** A git copy's state in a few words: "1 conflict · 3 changed · 2 new · 1 to push", or "clean, all pushed". */
export function gitWords(g: GitNow): string {
  const parts = [
    g.conflicts > 0 && `${g.conflicts} ${g.conflicts === 1 ? 'conflict' : 'conflicts'}`,
    g.changed > 0 && `${g.changed} changed`,
    g.untracked > 0 && `${g.untracked} new`,
    g.unpushed > 0 && `${g.unpushed} to push`,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : 'clean, all pushed'
}

/** The town's name without its country: "Oslo". */
export const townName = (place: string): string => place.split(',')[0] ?? place

/** A built-in source as the words a block shows: its value, its label, and a 0–1 fill where it has one. */
export function formatSource(source: Source, v: SourceValues): { value: string; label: string; progress?: number } {
  switch (source) {
    case 'context':
      return v.context?.percent === undefined
        ? { value: '—', label: 'context' }
        : { value: `${Math.round(v.context.percent)}%`, label: 'context', progress: v.context.percent / 100 }
    case 'limits': {
      if (!v.limits?.length) return { value: '—', label: 'usage limits' }
      const value = v.limits.map(l => `${LIMIT_NAMES[l.kind] ?? l.kind} ${Math.round(l.percentUsed)}%`).join(' · ')
      return { value, label: 'usage limits', progress: Math.min(1, Math.max(...v.limits.map(l => l.percentUsed)) / 100) }
    }
    case 'cost':
      return { value: v.cost === undefined ? '—' : `$${v.cost.toFixed(2)}`, label: 'session cost' }
    case 'model':
      return { value: v.model ?? '—', label: 'model' }
    case 'branch':
      return { value: v.branch === null ? 'no repo' : (v.branch ?? '—'), label: v.git ? gitWords(v.git) : 'branch' }
    case 'turns':
      return { value: v.turns === undefined ? '—' : String(v.turns), label: 'turns' }
    case 'tools':
      return { value: String(v.tools), label: 'tool calls' }
    case 'weather': {
      const w = v.weather
      if (w === null) return { value: '—', label: 'weather: /weather town <name>' }
      if (w === undefined) return { value: '—', label: 'weather' }
      return { value: `${Math.round(w.temp)}°`, label: `${skyOf(w.code).words.toLowerCase()} in ${townName(w.place)}` }
    }
    case 'clock': {
      const d = new Date(v.clock)
      return { value: `${pad(d.getHours())}:${pad(d.getMinutes())}`, label: 'time' }
    }
    default:
      return { value: '', label: '' }
  }
}

/** The data a manual block shows here: this project's for a per-project block, else its own. */
export const dataFor = (block: Block, projectData: Record<string, BlockData>): BlockData | undefined =>
  block.perProject ? projectData[block.id] : block.data

export type Summary = { value: string; label: string; progress?: number; isEmpty: boolean }

/** One block as a value and label, for the dashboard, the band, the status line and the glance. */
export function blockSummary(block: Block, values: SourceValues, data: BlockData | undefined): Summary {
  if (block.source !== 'manual') return { ...formatSource(block.source, values), isEmpty: false }
  if (data === undefined) return { value: '—', label: '', isEmpty: true }
  const firstLine = data.text?.split('\n')[0]?.slice(0, 40)
  const value =
    data.value ??
    (data.progress !== undefined ? `${Math.round(data.progress * 100)}%` : undefined) ??
    (data.items !== undefined ? `${data.items.length}` : undefined) ??
    firstLine ??
    '—'
  return { value, label: data.label ?? '', progress: data.progress, isEmpty: false }
}
