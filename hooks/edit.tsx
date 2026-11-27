import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Arrangement, Block, Layout, LayoutAction, Place, Size } from '../types'
import { changeLayout, removeBlock, upsertBlock } from './blocks'
import { ARRANGEMENTS, defaultFree, FLOAT, PLACES, SIZES } from './layout'

// Edit mode on the dashboard: the Places strip, the arrangement, and a bar for the selected block.
// Every surface gets these Buttons; desktop and terminal also drag (layout-client.tsx).

const editingAtom = atom({ plugin: 'cccustomized', key: 'editing' } as const, false)
const selectedAtom = atom({ plugin: 'cccustomized', key: 'selected' } as const, null as string | null)

export const PLACE_NAMES: Record<Place, string> = {
  dashboard: 'Sidebar',
  float: 'Floating',
  band: 'Above message box',
  status: 'Status line',
}
const ARRANGEMENT_NAMES: Record<Arrangement, string> = { col1: '1 col', col2: '2 col', col3: '3 col', list: 'List', free: 'Free' }

export async function setEditing($: EngineInterface, isOn: boolean): Promise<void> {
  await update($, editingAtom, () => isOn)
  if (!isOn) await update($, selectedAtom, () => null)
}

async function select($: EngineInterface, id: string): Promise<void> {
  await update($, selectedAtom, current => (current === id ? null : id))
}

/** One edit by the person: a layout change, or removing a block. */
export async function editLayout($: EngineInterface, action: LayoutAction): Promise<void> {
  if (action.kind === 'remove') {
    await removeBlock($, action.id, 'person')
    await update($, selectedAtom, () => null)
    return
  }
  const changed = await changeLayout($, action)
  if (changed.ok && action.kind === 'place' && action.place === 'float') {
    await $.ui.open({ id: FLOAT, title: 'Blocks', placement: 'widget' })
  }
}

/** Arrow keys: reorder in the grids, move one cell in Free. */
async function nudge($: EngineInterface, layout: Layout, id: string, dir: 'up' | 'down' | 'left' | 'right'): Promise<void> {
  const back = dir === 'up' || dir === 'left'
  if (layout.arrangement === 'free') {
    const at = layout.free[id] ?? defaultFree(Math.max(0, layout.order.indexOf(id)))
    const x = at.x + (dir === 'left' ? -1 : dir === 'right' ? 1 : 0)
    const y = at.y + (dir === 'up' ? -1 : dir === 'down' ? 1 : 0)
    await editLayout($, { kind: 'move', id, x: Math.max(0, x), y: Math.max(0, y) })
    return
  }
  const index = layout.order.indexOf(id) + (back ? -1 : 1)
  if (index >= 0 && index < layout.order.length) await editLayout($, { kind: 'reorder', id, index })
}

async function togglePerProject($: EngineInterface, block: Block): Promise<void> {
  await upsertBlock($, { ...block, perProject: !block.perProject }, 'person')
}

type El = Record<string, any>

/** The edit view, drawn in the dashboard pane while editing. A plain call: the engine keeps $ out of props. */
export function editView($: EngineInterface, el: El, blocks: Block[], layout: Layout, selected: string | null) {
  const { Box, Text, Button } = el
  const chosen = blocks.find(b => b.id === selected)
  const titlesIn = (place: Place) =>
    layout.order.filter(id => layout.place[id] === place).map(id => blocks.find(b => b.id === id)?.title).filter(Boolean).join(', ')
  return (
    <Box flexDirection="column" gap={1}>
      <Box flexDirection="row" justifyContent="space-between">
        <Text bold>Editing layout</Text>
        <Button key="done" label="Done" variant="primary" onPress={() => setEditing($, false)} />
      </Box>
      <Text dimColor>{chosen ? `Move "${chosen.title}" to:` : 'Places: select a block below, then press where it should go.'}</Text>
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {PLACES.map(place => (
          <Button key={`place:${place}`} onPress={() => (chosen ? editLayout($, { kind: 'place', id: chosen.id, place }) : undefined)}>
            {PLACE_NAMES[place]} <Text dimColor>{titlesIn(place) || 'empty'}</Text>
          </Button>
        ))}
      </Box>
      <Text dimColor>Arrangement</Text>
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {ARRANGEMENTS.map(arrangement => (
          <Button
            key={`arr:${arrangement}`}
            label={ARRANGEMENT_NAMES[arrangement]}
            variant={layout.arrangement === arrangement ? 'primary' : 'secondary'}
            onPress={() => editLayout($, { kind: 'arrange', arrangement })}
          />
        ))}
      </Box>
      <Text dimColor>Blocks</Text>
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {layout.order
          .map(id => blocks.find(b => b.id === id))
          .filter((b): b is Block => b !== undefined)
          .map(b => (
            <Button key={`sel:${b.id}`} label={b.title} variant={b.id === selected ? 'primary' : 'secondary'} onPress={() => select($, b.id)} />
          ))}
      </Box>
      {chosen && (
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {SIZES.map((size: Size) => (
            <Button
              key={`size:${size}`}
              label={size === 'Wide' ? 'Wide' : size}
              variant={layout.size[chosen.id] === size ? 'primary' : 'secondary'}
              onPress={() => editLayout($, { kind: 'size', id: chosen.id, size })}
            />
          ))}
          <Button key="pp" label={`Per project: ${chosen.perProject ? 'on' : 'off'}`} onPress={() => togglePerProject($, chosen)} />
          <Button key="up" label="↑" onPress={() => nudge($, layout, chosen.id, 'up')} />
          <Button key="down" label="↓" onPress={() => nudge($, layout, chosen.id, 'down')} />
          <Button key="left" label="←" onPress={() => nudge($, layout, chosen.id, 'left')} />
          <Button key="right" label="→" onPress={() => nudge($, layout, chosen.id, 'right')} />
          <Button key="rm" label="Remove" onPress={() => editLayout($, { kind: 'remove', id: chosen.id })} />
        </Box>
      )}
    </Box>
  )
}
