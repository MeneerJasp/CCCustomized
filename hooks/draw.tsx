import { atom, read } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import type { Block, BlockData, Layout, Place, SourceValues } from '../types'
import { editView, setEditing } from './edit'
import { blockSummary, dataFor } from './format'
import { clampFree, DASHBOARD, DEFAULT_LAYOUT, defaultFree, FLOAT, stackFree } from './layout'
import { stripView } from './strip'

const blocksAtom = atom({ plugin: 'cccustomized', key: 'blocks' } as const, [] as Block[], { shape: 'blocks-1' })
const layoutAtom = atom({ plugin: 'cccustomized', key: 'layout' } as const, DEFAULT_LAYOUT, { shape: 'layout-1' })
const valuesAtom = atom({ plugin: 'cccustomized', key: 'values' } as const, { tools: 0, clock: 0 } as SourceValues)
const projectDataAtom = atom({ plugin: 'cccustomized', key: 'projectData' } as const, {} as Record<string, BlockData>)
const editingAtom = atom({ plugin: 'cccustomized', key: 'editing' } as const, false)
const selectedAtom = atom({ plugin: 'cccustomized', key: 'selected' } as const, null as string | null)

// The surface's element table, as $.ui.resolve hands it out.
type El = Record<string, (props: Record<string, unknown>, ...children: unknown[]) => unknown>
type View = { blocks: Block[]; layout: Layout; values: SourceValues; projectData: Record<string, BlockData> }

/** The blocks in one place, in the layout's order. */
export const placed = (view: View, place: Place): Block[] => {
  const order = [...view.layout.order, ...view.blocks.map(b => b.id).filter(id => !view.layout.order.includes(id))]
  return order
    .map(id => view.blocks.find(b => b.id === id))
    .filter((b): b is Block => b !== undefined && (view.layout.place[b.id] ?? 'dashboard') === place)
}

const COLUMNS = { col1: 1, col2: 2, col3: 3, list: 1, free: 1 } as const

/** One block, full size. The same tree on every surface: Box, Text, Progress and Markdown. */
export function BlockView({ el, block, view, width }: { el: El; block: Block; view: View; width: string }) {
  const { Box, Text, Progress, Markdown } = el as Record<string, any>
  const data = dataFor(block, view.projectData)
  const s = blockSummary(block, view.values, data)
  const body = (() => {
    if (s.isEmpty && block.perProject) return <Text dimColor>Nothing for this project yet</Text>
    if (block.layout === 'list' && data?.items) return data.items.map(item => <Text wrap="truncate-end">• {item}</Text>)
    if (block.layout === 'progress') {
      return <Progress label={s.label || block.title} value={Math.max(0, Math.min(1, s.progress ?? 0))} valueText={s.value} />
    }
    // No onLinkPress: links stay the surface's, which draws anything but https/http/file as plain text.
    if (block.layout === 'text' && data?.text) return <Markdown text={data.text} />
    return [<Text bold>{s.value}</Text>, s.label ? <Text dimColor>{s.label}</Text> : null]
  })()
  return (
    <Box key={`block-${block.id}`} flexDirection="column" borderStyle="round" paddingX={1} width={width}>
      <Text dimColor wrap="truncate-end">
        {block.title}
      </Text>
      {body}
    </Box>
  )
}

/** One block on one line: the band, the glance and the list arrangement. */
export function BlockLine({ el, block, view }: { el: El; block: Block; view: View }) {
  const { Text } = el as Record<string, any>
  const s = blockSummary(block, view.values, dataFor(block, view.projectData))
  return (
    <Text wrap="truncate-end">
      {block.title} <Text bold>{s.value}</Text>
    </Text>
  )
}

/** The blocks of a place, arranged as the layout says and fitted to the columns there are. */
export function Arranged({ el, blocks, view, columns }: { el: El; blocks: Block[]; view: View; columns: number }) {
  const { Box } = el as Record<string, any>
  const arrangement = view.layout.arrangement
  if (arrangement === 'free') {
    // Free: each block at its own cell offset, kept inside the pane's width so none lands off-screen.
    const spots = stackFree(blocks.map((block, i) => clampFree(view.layout.free[block.id] ?? defaultFree(i), columns, 500)))
    const height = Math.max(4, ...spots.map(p => p.y + 5))
    return (
      <Box position="relative" height={height}>
        {blocks.map((block, i) => (
          <Box key={`free-${block.id}`} position="absolute" top={spots[i]?.y ?? 0} left={spots[i]?.x ?? 0} width={spots[i]?.w ?? columns}>
            <BlockView el={el} block={block} view={view} width="100%" />
          </Box>
        ))}
      </Box>
    )
  }
  if (arrangement === 'list') {
    return <Box flexDirection="column">{blocks.map(block => <BlockLine el={el} block={block} view={view} />)}</Box>
  }
  // Never narrower than about 22 columns a block: a narrow pane stacks them.
  const fit = Math.max(1, Math.min(COLUMNS[arrangement], Math.floor(columns / 22)))
  const share = `${Math.floor(100 / fit)}%`
  return (
    <Box flexDirection="row" flexWrap="wrap">
      {blocks.map(block => (
        <BlockView el={el} block={block} view={view} width={view.layout.size[block.id] === 'Wide' || fit === 1 ? '100%' : share} />
      ))}
    </Box>
  )
}

async function readView($: EngineInterface): Promise<View> {
  return {
    blocks: await read($, blocksAtom),
    layout: await read($, layoutAtom),
    values: await read($, valuesAtom),
    projectData: await read($, projectDataAtom),
  }
}

const EMPTY_HINT = 'No blocks yet. Ask Claude to add one, for example "add a block with my context usage".'

/** Session start step: the /blocks command (Claude Code ships a /dashboard of its own), and the panes left open. */
export async function startDraw($: EngineInterface): Promise<void> {
  await $.command.register({ name: 'blocks', description: 'Show or hide the CCCustomized blocks dashboard' })
  if ((await $.store.get('dashboardOpen')) === true) await $.ui.open({ id: DASHBOARD, title: 'Dashboard' })
  if (placed(await readView($), 'float').length > 0) await $.ui.open({ id: FLOAT, title: 'Blocks', placement: 'widget' })
}

export function registerDraw(on: On): void {
  on('ui.render', { component: 'Pane', requestId: DASHBOARD }, async ($, e) => {
    const el = $.ui.resolve(e) as unknown as El
    const { Box, Text, Button } = el as Record<string, any>
    const view = await readView($)
    const blocks = placed(view, 'dashboard')
    if (e.props.placement === 'widget') {
      return <Box flexDirection="column">{blocks.slice(0, 3).map(block => <BlockLine el={el} block={block} view={view} />)}</Box>
    }
    if (await read($, editingAtom)) {
      return editView($, el, view.blocks, view.layout, await read($, selectedAtom), e.surface, e.props.bodyColumns)
    }
    return (
      <Box flexDirection="column">
        {view.blocks.length > 0 && <Button key="edit" label="Edit layout" plain onPress={() => setEditing($, true)} />}
        {blocks.length === 0 ? (
          <Text dimColor>{view.blocks.length === 0 ? EMPTY_HINT : 'Every block is placed somewhere else. Edit layout brings one here.'}</Text>
        ) : (
          <Arranged el={el} blocks={blocks} view={view} columns={e.props.bodyColumns} />
        )}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: FLOAT }, async ($, e) => {
    const el = $.ui.resolve(e) as unknown as El
    const { Box, Text } = el as Record<string, any>
    const view = await readView($)
    const blocks = placed(view, 'float')
    if (e.props.placement === 'widget') {
      return <Box flexDirection="column">{blocks.map(block => <BlockLine el={el} block={block} view={view} />)}</Box>
    }
    return (
      <Box flexDirection="column">
        {blocks.length === 0 ? <Text dimColor>No blocks here yet.</Text> : <Arranged el={el} blocks={blocks} view={view} columns={e.props.bodyColumns} />}
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const view = await readView($)
    const blocks = placed(view, 'band')
    const el = $.ui.resolve(e) as unknown as El
    const strip = await stripView($, el as Record<string, any>, e.props.bodyColumns)
    if (strip === null && blocks.length === 0) return next(e)
    const { Box } = el as Record<string, any>
    return (
      <Box flexDirection="column">
        {strip}
        {blocks.length > 0 && <Box flexDirection="row" gap={3}>{blocks.map(block => <BlockLine el={el} block={block} view={view} />)}</Box>}
      </Box>
    )
  })

  on('command.run', { command: 'blocks' }, async $ => {
    if ((await $.store.get('dashboardOpen')) === true) {
      await $.ui.close({ id: DASHBOARD })
      await $.store.set('dashboardOpen', false)
      return { text: 'Dashboard hidden. /blocks shows it again.' }
    }
    await $.ui.open({ id: DASHBOARD, title: 'Dashboard' })
    await $.store.set('dashboardOpen', true)
    return { text: 'Dashboard shown. Ask Claude to add blocks.' }
  }).catch(() => ({ text: 'cccustomized: the dashboard could not be toggled.' }))

  // The person closed it themselves: /blocks should open it next time, not "close" it again.
  on('ui.close', async ($, e, next) => {
    const closed = await next(e)
    if ((e as { id?: string }).id === DASHBOARD) await $.store.set('dashboardOpen', false)
    return closed
  }).catch(($, e, next) => next(e))
}
