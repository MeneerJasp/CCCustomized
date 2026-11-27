import { atom, read } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Block, BlockData, SourceValues } from '../types'
import { blockSummary, dataFor } from './format'
import { DEFAULT_LAYOUT } from './layout'

const blocksAtom = atom({ plugin: 'cccustomized', key: 'blocks' } as const, [] as Block[], { shape: 'blocks-1' })
const layoutAtom = atom({ plugin: 'cccustomized', key: 'layout' } as const, DEFAULT_LAYOUT, { shape: 'layout-1' })
const valuesAtom = atom({ plugin: 'cccustomized', key: 'values' } as const, { tools: 0, clock: 0 } as SourceValues)
const projectDataAtom = atom({ plugin: 'cccustomized', key: 'projectData' } as const, {} as Record<string, BlockData>)

/** The status line shows the blocks placed there, as "Title value · Title value", or nothing. */
export async function refreshStatus($: EngineInterface): Promise<void> {
  const blocks = await read($, blocksAtom)
  const layout = await read($, layoutAtom)
  const values = await read($, valuesAtom)
  const projectData = await read($, projectDataAtom)
  const order = [...layout.order, ...blocks.map(b => b.id).filter(id => !layout.order.includes(id))]
  const parts = order
    .map(id => blocks.find(b => b.id === id))
    .filter((b): b is Block => b !== undefined && layout.place[b.id] === 'status')
    .map(b => `${b.title} ${blockSummary(b, values, dataFor(b, projectData)).value}`)
  $.ui.status(parts.length > 0 ? parts.join(' · ') : undefined)
}
