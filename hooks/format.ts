import type { Block, BlockData, Source, SourceValues } from '../types'

const LIMIT_NAMES: Record<string, string> = { five_hour: '5h', seven_day: '7d', spend_limit: 'spend' }
const pad = (n: number) => String(n).padStart(2, '0')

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
      return { value: v.branch === null ? 'no repo' : (v.branch ?? '—'), label: 'branch' }
    case 'turns':
      return { value: v.turns === undefined ? '—' : String(v.turns), label: 'turns' }
    case 'tools':
      return { value: String(v.tools), label: 'tool calls' }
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
