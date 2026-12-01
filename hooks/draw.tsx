import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import type { Block, BlockData, Layout, Look, Place, SourceValues, Trends } from '../types'
import { contextAlt, contextCardSvg, contextStatus, STYLES } from './context-card'
import { editView, setEditing } from './edit'
import { blockSummary, dataFor, gitWords, skyOf, townName } from './format'
import { clampFree, DASHBOARD, DEFAULT_LAYOUT, defaultFree, FLOAT, stackFree } from './layout'
import { accentOf, barsSvg, BARS_H, BARS_W, CLOCK, clockSvg, SKY, skySvg, steps } from './spark'
import { stripView } from './strip'

const blocksAtom = atom({ plugin: 'cccustomized', key: 'blocks' } as const, [] as Block[], { shape: 'blocks-1' })
const layoutAtom = atom({ plugin: 'cccustomized', key: 'layout' } as const, DEFAULT_LAYOUT, { shape: 'layout-1' })
const valuesAtom = atom({ plugin: 'cccustomized', key: 'values' } as const, { tools: 0, clock: 0 } as SourceValues)
const projectDataAtom = atom({ plugin: 'cccustomized', key: 'projectData' } as const, {} as Record<string, BlockData>)
const editingAtom = atom({ plugin: 'cccustomized', key: 'editing' } as const, false)
const selectedAtom = atom({ plugin: 'cccustomized', key: 'selected' } as const, null as string | null)
const stylesAtom = atom({ plugin: 'cccustomized', key: 'blockStyles' } as const, {} as Record<string, number>)
const historyAtom = atom({ plugin: 'cccustomized', key: 'contextHistory' } as const, [] as number[])
const trendsAtom = atom({ plugin: 'cccustomized', key: 'trends' } as const, { cost: [], tools: [] } as Trends)
const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })

// The surface's element table, as $.ui.resolve hands it out.
type El = Record<string, (props: Record<string, unknown>, ...children: unknown[]) => unknown>
type View = {
  blocks: Block[]
  layout: Layout
  values: SourceValues
  projectData: Record<string, BlockData>
  styles: Record<string, number>
  history: number[]
  trends: Trends
  /** The look's accent, for the pictures. */
  accent: string
  /** The surface drawing: each remembers what its own pictures last showed. */
  surface: string
}
/** Moves a block to its next style: the hook hands this down, so the press can reach the session's state. */
type Cycle = (id: string) => unknown

/** The blocks in one place, in the layout's order. */
export const placed = (view: Pick<View, 'blocks' | 'layout'>, place: Place): Block[] => {
  const order = [...view.layout.order, ...view.blocks.map(b => b.id).filter(id => !view.layout.order.includes(id))]
  return order
    .map(id => view.blocks.find(b => b.id === id))
    .filter((b): b is Block => b !== undefined && (view.layout.place[b.id] ?? 'dashboard') === place)
}

const COLUMNS = { col1: 1, col2: 2, col3: 3, list: 1, free: 1 } as const

/** Moves a block to its next style and remembers it across sessions. */
async function cycleStyle($: EngineInterface, id: string): Promise<void> {
  await update($, stylesAtom, styles => ({ ...styles, [id]: ((styles[id] ?? 0) + 1) % STYLES }))
  await $.store.set('blockStyles', await read($, stylesAtom))
}

// What each picture last showed, by surface and block, so a change sweeps on from the old value; a block's first
// picture sweeps in from zero. Module memory: a reload starts over, which only replays that entrance.
const lastShown = new Map<string, { to: number; from: number }>()
function sweptFrom(key: string, to: number): number {
  const was = lastShown.get(key)
  if (was === undefined || was.to !== to) lastShown.set(key, { to, from: was?.to ?? 0 })
  return lastShown.get(key)!.from
}

/** The theme colour for how full something is: the context window, or a usage limit. */
const fullness = (percent: number) => (percent >= 80 ? 'error' : percent >= 50 ? 'warning' : 'success')
const TONE_KEYS = { green: 'success', amber: 'warning', red: 'error', grey: 'subtle' } as const

const LIMIT_LABELS: Record<string, string> = { five_hour: '5-hour', seven_day: 'Weekly', spend_limit: 'Spend' }

/** When a usage limit starts over, in words: "resets in 2h 10m". */
export function resetsIn(at: string | undefined, now: number): string | undefined {
  const when = at === undefined ? Number.NaN : Date.parse(at)
  if (!Number.isFinite(when) || now <= 0) return undefined
  const minutes = Math.max(0, Math.round((when - now) / 60_000))
  if (minutes < 60) return `resets in ${minutes}m`
  const hours = Math.floor(minutes / 60)
  return hours < 48 ? `resets in ${hours}h ${minutes % 60}m` : `resets in ${Math.round(hours / 24)}d`
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const dayWords = (ms: number) => {
  const d = new Date(ms)
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`
}

type Big = { value: string; label?: string; note?: string; noteColor?: string; mono?: boolean; picture?: unknown }

/** A number or word drawn large, its label and a note under it, and a picture beside it (under it when narrow). */
function Stat({ el, stat, narrow }: { el: El; stat: Big; narrow: boolean }) {
  const { Box, Text } = el as Record<string, any>
  const words = (
    <Box flexDirection="column" flexShrink={1}>
      <Text size={stat.value.length <= 9 ? 'title' : 'heading'} weight="semibold" tabular mono={stat.mono === true} wrap="truncate-end">
        {stat.value}
      </Text>
      {stat.label ? (
        <Text size="footnote" dimColor wrap="truncate-end">
          {stat.label}
        </Text>
      ) : null}
      {stat.note ? (
        <Text size="footnote" color={stat.noteColor ?? 'subtle'} wrap="truncate-end">
          {stat.note}
        </Text>
      ) : null}
    </Box>
  )
  if (!stat.picture) return words
  return (
    <Box flexDirection={narrow ? 'column' : 'row'} justifyContent="space-between" alignItems={narrow ? 'flex-start' : 'flex-end'} gap={1}>
      {words}
      {stat.picture}
    </Box>
  )
}

/** Per-turn bars of a running total, with the words for a reader that cannot see them. */
function Bars({ el, readings, accent, unit }: { el: El; readings: number[]; accent: string; unit: (n: number) => string }) {
  const { Svg } = el as Record<string, any>
  const each = steps(readings)
  if (each.length === 0) return null
  const alt = `Last ${each.length} ${each.length === 1 ? 'turn' : 'turns'}: ${each.map(unit).join(', ')}.`
  return <Svg source={barsSvg(each, accent)} alt={alt} width={BARS_W} height={BARS_H} />
}

const money = (n: number) => `$${n.toFixed(2)}`

/** A block's inside, by its source and layout, and what sits beside its title. */
function inside(el: El, block: Block, view: View, pictures: boolean, narrow: boolean, onCycle?: Cycle): { body: unknown; side?: unknown } {
  const { Box, Text, Progress, Markdown, Svg, Button } = el as Record<string, any>
  const v = view.values
  const data = dataFor(block, view.projectData)
  const s = blockSummary(block, v, data)
  const stat = (big: Big) => ({ body: <Stat el={el} stat={big} narrow={narrow} /> })
  switch (block.source) {
    case 'context': {
      const now = v.context ?? { window: 200_000 }
      if (!pictures) {
        const status = contextStatus(now.percent)
        return stat({ value: s.value, label: s.label, note: status.word, noteColor: TONE_KEYS[status.tone] })
      }
      const style = view.styles[block.id] ?? 0
      const from = sweptFrom(`${view.surface}:${block.id}`, now.percent ?? 0)
      return {
        body: <Svg source={contextCardSvg(style, now, view.history, from)} alt={contextAlt(now, view.history)} />,
        side: onCycle && <Button key={`style:${block.id}`} label={`Style ${style + 1}/${STYLES}`} plain dimColor onPress={() => onCycle(block.id)} />,
      }
    }
    case 'limits': {
      if (!v.limits?.length) return stat({ value: '—', label: 'usage limits' })
      return {
        body: (
          <Box flexDirection="column" gap={pictures ? 'xs' : 0}>
            {v.limits.map(l => {
              const reset = resetsIn(l.resetsAt, v.clock)
              return (
                <Progress
                  label={LIMIT_LABELS[l.kind] ?? l.kind}
                  value={Math.max(0, Math.min(1, l.percentUsed / 100))}
                  valueText={`${Math.round(l.percentUsed)}%${reset ? ` · ${reset}` : ''}`}
                  color={fullness(l.percentUsed)}
                />
              )
            })}
          </Box>
        ),
      }
    }
    case 'cost': {
      const last = steps(view.trends.cost).at(-1)
      return stat({
        value: s.value,
        label: 'this session',
        ...(last !== undefined && last >= 0.005 ? { note: `+${money(last)} last turn` } : {}),
        picture: pictures && <Bars el={el} readings={view.trends.cost} accent={view.accent} unit={money} />,
      })
    }
    case 'tools': {
      const last = steps(view.trends.tools).at(-1)
      return stat({
        value: s.value,
        label: s.label,
        ...(last ? { note: `+${last} last turn` } : {}),
        picture: pictures && <Bars el={el} readings={view.trends.tools} accent={view.accent} unit={String} />,
      })
    }
    case 'branch': {
      const g = v.git
      const clean = g !== undefined && g.changed + g.untracked + g.conflicts + g.unpushed === 0
      return stat({
        value: s.value,
        label: 'branch',
        mono: v.branch !== null && v.branch !== undefined,
        ...(g ? { note: gitWords(g), ...(g.conflicts > 0 ? { noteColor: 'error' } : clean ? { noteColor: 'success' } : {}) } : {}),
      })
    }
    case 'clock':
      return stat({
        value: s.value,
        label: v.clock > 0 ? dayWords(v.clock) : s.label,
        picture: pictures && v.clock > 0 && <Svg source={clockSvg(v.clock, view.accent)} alt={`A clock at ${s.value}.`} width={CLOCK} height={CLOCK} />,
      })
    case 'weather': {
      const w = v.weather
      if (!w) return stat({ value: '—', label: w === null ? 'Which town? /weather town Oslo' : 'Checking the weather…' })
      const { words, sky } = skyOf(w.code)
      const today = [w.high !== undefined && `H ${Math.round(w.high)}°`, w.low !== undefined && `L ${Math.round(w.low)}°`, w.rain !== undefined && `${Math.round(w.rain)}% rain`]
      return stat({
        value: `${Math.round(w.temp)}°`,
        label: `${words} · ${townName(w.place)}`,
        note: today.filter(Boolean).join(' · '),
        picture: pictures && <Svg source={skySvg(sky, w.day)} alt={`${words}.`} width={SKY} height={SKY} />,
      })
    }
    case 'manual':
      break
    default:
      return stat({ value: s.value, label: s.label })
  }
  if (s.isEmpty && block.perProject) return { body: <Text dimColor>Nothing for this project yet</Text> }
  if (block.layout === 'list' && data?.items) {
    return {
      body:
        data.items.length === 0 ? (
          <Text dimColor>Nothing here yet</Text>
        ) : (
          data.items.map(item => (
            <Text wrap="truncate-end">
              <Text color="claude">•</Text> {item}
            </Text>
          ))
        ),
      side: data.items.length > 0 && (
        <Text size="caption" dimColor tabular>
          {String(data.items.length)}
        </Text>
      ),
    }
  }
  if (block.layout === 'progress') {
    return { body: <Progress label={s.label || block.title} value={Math.max(0, Math.min(1, s.progress ?? 0))} valueText={s.value} /> }
  }
  // No onLinkPress: links stay the surface's, which draws anything but https/http/file as plain text.
  if (block.layout === 'text' && data?.text) return { body: <Markdown text={data.text} /> }
  return stat({ value: s.value, label: s.label })
}

/**
 * One block as a card: its title small above, its inside under it. The same tree on every surface; where the
 * surface draws pictures the numbers get theirs, and the border lights in the theme's accent under the pointer.
 */
export function BlockView({ el, block, view, width, onCycle, pictures, narrow }: { el: El; block: Block; view: View; width: string; onCycle?: Cycle; pictures?: boolean; narrow?: boolean }) {
  const { Box, Text } = el as Record<string, any>
  const { body, side } = inside(el, block, view, pictures === true, narrow === true, onCycle)
  return (
    <Box key={`block-${block.id}`} flexDirection="column" borderStyle="round" borderDimColor paddingX={1} width={width} hover={{ borderColor: 'claude', borderDimColor: false }}>
      <Box flexDirection="row" justifyContent="space-between" gap={1}>
        <Text size="caption" weight="medium" dimColor wrap="truncate-end">
          {block.title}
        </Text>
        {side || null}
      </Box>
      {body}
    </Box>
  )
}

/** The colour a block's value takes on one line: how full, for the context window and the usage limits. */
function lineColor(block: Block, v: SourceValues): string | undefined {
  if (block.source === 'context' && v.context?.percent !== undefined) return fullness(v.context.percent)
  if (block.source === 'limits' && v.limits?.length) return fullness(Math.max(...v.limits.map(l => l.percentUsed)))
  if (block.source === 'branch' && (v.git?.conflicts ?? 0) > 0) return 'error'
  return undefined
}

/** One block on one line: the band and the glance. */
export function BlockLine({ el, block, view }: { el: El; block: Block; view: View }) {
  const { Text } = el as Record<string, any>
  const s = blockSummary(block, view.values, dataFor(block, view.projectData))
  const color = lineColor(block, view.values)
  return (
    <Text wrap="truncate-end">
      <Text dimColor>{block.title}</Text>{' '}
      <Text bold tabular {...(color ? { color } : {})}>
        {s.value}
      </Text>
    </Text>
  )
}

/** The blocks of a place, arranged as the layout says and fitted to the columns there are. */
export function Arranged({ el, blocks, view, columns, onCycle, pictures }: { el: El; blocks: Block[]; view: View; columns: number; onCycle?: Cycle; pictures?: boolean }) {
  const { Box, Text } = el as Record<string, any>
  const arrangement = view.layout.arrangement
  if (arrangement === 'free') {
    // Free: each block at its own cell offset, kept inside the pane's width so none lands off-screen.
    const spots = stackFree(blocks.map((block, i) => clampFree(view.layout.free[block.id] ?? defaultFree(i), columns, 500)))
    const height = Math.max(4, ...spots.map(p => p.y + 5))
    return (
      <Box position="relative" height={height}>
        {blocks.map((block, i) => (
          <Box key={`free-${block.id}`} position="absolute" top={spots[i]?.y ?? 0} left={spots[i]?.x ?? 0} width={spots[i]?.w ?? columns}>
            <BlockView el={el} block={block} view={view} width="100%" onCycle={onCycle} pictures={pictures} narrow={(spots[i]?.w ?? columns) < 34} />
          </Box>
        ))}
      </Box>
    )
  }
  if (arrangement === 'list') {
    // A row a block: its title on the left, its value on the right.
    return (
      <Box flexDirection="column" gap={pictures ? 'xs' : 0}>
        {blocks.map(block => {
          const color = lineColor(block, view.values)
          return (
            <Box key={`row-${block.id}`} flexDirection="row" justifyContent="space-between" gap={1}>
              <Text dimColor wrap="truncate-end">
                {block.title}
              </Text>
              <Text weight="semibold" tabular {...(color ? { color } : {})}>
                {blockSummary(block, view.values, dataFor(block, view.projectData)).value}
              </Text>
            </Box>
          )
        })}
      </Box>
    )
  }
  // Never narrower than about 22 columns a block: a narrow pane stacks them.
  const fit = Math.max(1, Math.min(COLUMNS[arrangement], Math.floor(columns / 22)))
  const share = `${Math.floor(100 / fit)}%`
  // Where pictures draw, a gutter between the cards of a row and between rows; the terminal keeps every cell.
  let column = 0
  return (
    <Box flexDirection="row" flexWrap="wrap" rowGap={pictures ? 'sm' : 0}>
      {blocks.map(block => {
        const full = view.layout.size[block.id] === 'Wide' || fit === 1
        const lastInRow = full || column === fit - 1
        column = full ? 0 : (column + 1) % fit
        return (
          <Box key={`slot-${block.id}`} width={full ? '100%' : share} paddingRight={pictures && !lastInRow ? 'sm' : 0}>
            <BlockView el={el} block={block} view={view} width="100%" onCycle={onCycle} pictures={pictures} narrow={(full ? columns : columns / fit) < 34} />
          </Box>
        )
      })}
    </Box>
  )
}

async function readView($: EngineInterface, surface: string): Promise<View> {
  return {
    blocks: await read($, blocksAtom),
    layout: await read($, layoutAtom),
    values: await read($, valuesAtom),
    projectData: await read($, projectDataAtom),
    styles: await read($, stylesAtom),
    history: await read($, historyAtom),
    trends: await read($, trendsAtom),
    accent: accentOf(await read($, lookAtom)),
    surface,
  }
}

/** The dashboard with no blocks: what it is for, and what to ask. */
function Empty({ el }: { el: El }) {
  const { Box, Text } = el as Record<string, any>
  return (
    <Box key="empty" flexDirection="column" borderStyle="round" borderDimColor paddingX={1}>
      <Text weight="semibold">Your dashboard is empty</Text>
      <Text dimColor>Ask Claude to add a block, for example:</Text>
      <Text color="claude">“add a block with my context usage”</Text>
      <Text color="claude">“show my usage limits”</Text>
      <Text color="claude">“keep a todo list for this project”</Text>
    </Box>
  )
}

/** Session start step: the /blocks command (Claude Code ships a /dashboard of its own), and the panes left open. */
export async function startDraw($: EngineInterface): Promise<void> {
  await $.command.register({ name: 'blocks', description: 'Show or hide the CCCustomized blocks dashboard' })
  if ((await $.store.get('dashboardOpen')) === true) await $.ui.open({ id: DASHBOARD, title: 'Dashboard' })
  if (placed({ blocks: await read($, blocksAtom), layout: await read($, layoutAtom) }, 'float').length > 0) await $.ui.open({ id: FLOAT, title: 'Blocks', placement: 'widget' })
}

export function registerDraw(on: On): void {
  on('ui.render', { component: 'Pane', requestId: DASHBOARD }, async ($, e) => {
    const el = $.ui.resolve(e) as unknown as El
    const { Box, Text, Button } = el as Record<string, any>
    const view = await readView($, e.surface)
    const blocks = placed(view, 'dashboard')
    if (e.props.placement === 'widget') {
      return <Box flexDirection="column">{blocks.slice(0, 3).map(block => <BlockLine el={el} block={block} view={view} />)}</Box>
    }
    if (await read($, editingAtom)) {
      return editView($, el, view.blocks, view.layout, await read($, selectedAtom), e.surface, e.props.bodyColumns)
    }
    return (
      <Box flexDirection="column" gap={e.surface === 'terminal' ? 0 : 'xs'}>
        {view.blocks.length > 0 && (
          <Box flexDirection="row" justifyContent="flex-end">
            <Button key="edit" label="Edit layout" plain dimColor onPress={() => setEditing($, true)} />
          </Box>
        )}
        {blocks.length === 0 ? (
          view.blocks.length === 0 ? <Empty el={el} /> : <Text dimColor>Every block is placed somewhere else. Edit layout brings one here.</Text>
        ) : (
          <Arranged el={el} blocks={blocks} view={view} columns={e.props.bodyColumns} onCycle={(id: string) => cycleStyle($, id)} pictures={e.surface !== 'terminal'} />
        )}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: FLOAT }, async ($, e) => {
    const el = $.ui.resolve(e) as unknown as El
    const { Box, Text } = el as Record<string, any>
    const view = await readView($, e.surface)
    const blocks = placed(view, 'float')
    if (e.props.placement === 'widget') {
      return <Box flexDirection="column">{blocks.map(block => <BlockLine el={el} block={block} view={view} />)}</Box>
    }
    return (
      <Box flexDirection="column">
        {blocks.length === 0 ? <Text dimColor>No blocks here yet.</Text> : <Arranged el={el} blocks={blocks} view={view} columns={e.props.bodyColumns} onCycle={(id: string) => cycleStyle($, id)} pictures={e.surface !== 'terminal'} />}
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const view = await readView($, e.surface)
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
