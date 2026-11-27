// cccustomized cccda2470622419
import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import type { Block, Family, Look, LookColors, MineEntry, Others, StudioTab, ThemeRef } from '../types'
import { ATTR_NAMES, moreRow } from './customize'
import { FAMILIES, FAMILY_NAMES, THEMES, themeById, themeColors } from './library'
import { parseColor, themeFromColor } from './palette'
import { previewSvg, swatches } from './preview'
import {
  applyDraft,
  applyRef,
  currentRef,
  readStudio,
  refKey,
  removeMine,
  saveDraft,
  setDraft,
  setFamily,
  setQuery,
  setTab,
  surprise,
  toggleFavourite,
  undoLook,
} from './studio-state'
import { controlledBy } from './theme'

// The Theme studio (/customize): a gallery of cards, each a picture of the app in that theme, placed in the
// conversation itself (not a side panel). Pressing a card applies it to the whole app at once; Undo steps back;
// Done folds the row to one line.

const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })
const othersAtom = atom({ plugin: 'cccustomized', key: 'others' } as const, null as Others)
const pendingAtom = atom({ plugin: 'cccustomized', key: 'pending' } as const, false)
const blocksAtom = atom({ plugin: 'cccustomized', key: 'blocks' } as const, [] as Block[], { shape: 'blocks-1' })
const noticeAtom = atom({ plugin: 'cccustomized', key: 'notice' } as const, null as string | null)
const queryAtom = atom({ plugin: 'cccustomized', key: 'query' } as const, '')
const tabAtom = atom({ plugin: 'cccustomized', key: 'tab' } as const, 'all' as StudioTab)
const familyAtom = atom({ plugin: 'cccustomized', key: 'family' } as const, null as Family | null)
const draftAtom = atom({ plugin: 'cccustomized', key: 'draft' } as const, '')
// Which placed studio row is open (the others show folded), and how many have been placed this session.
const rowsAtom = atom({ plugin: 'cccustomized', key: 'studioRows' } as const, { open: null as string | null, count: 0 })
// Per row: Show all, From a colour and More, each open or closed.
const sectionsAtom = atom({ plugin: 'cccustomized', key: 'sections' } as const, {} as Record<string, Sections>)

type Sections = { all: boolean; colour: boolean; more: boolean }
const CLOSED: Sections = { all: false, colour: false, more: false }

/** Cards per row for the conversation's width. */
export const perRow = (columns: number): number => (columns >= 120 ? 4 : columns >= 80 ? 3 : columns >= 44 ? 2 : 1)

/** Places a fresh studio row at the end of the conversation, folding any that was open. */
export async function openStudio($: EngineInterface): Promise<void> {
  const rows = await read($, rowsAtom)
  const id = `studio-${rows.count + 1}`
  await update($, rowsAtom, () => ({ open: id, count: rows.count + 1 }))
  await $.ui.place({ id })
}

async function foldStudio($: EngineInterface): Promise<void> {
  await update($, rowsAtom, rows => ({ ...rows, open: null }))
}

async function unfoldStudio($: EngineInterface, id: string): Promise<void> {
  await update($, rowsAtom, rows => ({ ...rows, open: id }))
}

async function toggleSection($: EngineInterface, id: string, which: keyof Sections): Promise<void> {
  await update($, sectionsAtom, all => {
    const now = all[id] ?? CLOSED
    return { ...all, [id]: { ...now, [which]: !now[which] } }
  })
}

/** One card: what it applies, its key in the drawing, its name, family and colours. */
export type Item = { ref: ThemeRef; key: string; name: string; family: Family | 'mine'; colors: LookColors; canFavourite: boolean }

const TABS: [StudioTab, string][] = [
  ['all', 'All'],
  ['fav', '★ Favourites'],
  ['recent', 'Recent'],
  ['mine', 'Mine'],
]

/** The cards to show: the tab picks the list, then the family chip and the search narrow it. Pure. */
export function filterThemes(opts: {
  query: string
  tab: StudioTab
  family: Family | null
  favourites: string[]
  recent: ThemeRef[]
  mine: MineEntry[]
}): Item[] {
  const library = (id: string): Item | undefined => {
    const entry = themeById(id)
    return entry && { ref: { kind: 'library', id }, key: id, name: entry.name, family: entry.family, colors: themeColors(entry), canFavourite: true }
  }
  const mined = (m: MineEntry): Item => ({
    ref: { kind: 'seed', seed: m.seed, name: m.name },
    key: m.id,
    name: m.name,
    family: 'mine',
    colors: themeFromColor(m.seed, { label: m.name }),
    canFavourite: true,
  })
  const seeded = (seed: string): Item => {
    const saved = opts.mine.find(m => m.seed === seed)
    return saved
      ? mined(saved)
      : { ref: { kind: 'seed', seed }, key: `seed-${seed.slice(1)}`, name: `From ${seed}`, family: 'mine', colors: themeFromColor(seed), canFavourite: false }
  }
  const source: (Item | undefined)[] =
    opts.tab === 'fav'
      ? opts.favourites.map(id => library(id) ?? opts.mine.map(mined).find(item => item.key === id))
      : opts.tab === 'recent'
        ? opts.recent.map(ref => (ref.kind === 'library' ? library(ref.id) : seeded(ref.seed)))
        : opts.tab === 'mine'
          ? opts.mine.map(mined)
          : [...THEMES.map(t => library(t.id)), ...opts.mine.map(mined)]
  const q = opts.query.trim().toLowerCase()
  return source
    .filter((item): item is Item => item !== undefined)
    .filter(item => opts.family === null || item.family === opts.family)
    .filter(item => {
      if (q === '') return true
      const family = item.family === 'mine' ? 'mine' : FAMILY_NAMES[item.family]
      const seed = item.ref.kind === 'seed' ? item.ref.seed : ''
      return [item.name, family, seed].some(word => word.toLowerCase().includes(q))
    })
}

const EMPTY: Record<StudioTab, string> = {
  all: 'No themes here.',
  fav: 'No favourites yet: press ☆ on a card.',
  recent: 'Nothing applied yet: press a card to try it.',
  mine: 'Nothing here yet: make a theme from a colour below, then Save to Mine.',
}

async function applyTypedDraft($: EngineInterface): Promise<void> {
  await applyDraft($, await read($, draftAtom))
}

type El = Record<string, any>

/** A card's picture: the mini app on surfaces that draw pictures, four colour blocks elsewhere. */
function picture(el: El, canDraw: boolean, colors: LookColors, alt: string) {
  const { Svg, Text } = el
  return canDraw ? (
    <Svg source={previewSvg(colors)} alt={alt} />
  ) : (
    <Text>
      {swatches(colors).map(color => (
        <Text color={color}>██</Text>
      ))}
    </Text>
  )
}

/** Session start step: the /customize command. */
export async function startStudio($: EngineInterface): Promise<void> {
  await $.command.register({ name: 'customize', description: 'Browse and apply themes, or make one from any colour' })
}

export function registerStudio(on: On): void {
  on('command.run', { command: 'customize' }, async $ => {
    await openStudio($)
    return { text: 'Themes, below. Press a theme to apply it; Undo takes it back; Done folds it away.' }
  }).catch(() => ({ text: 'cccustomized: the studio could not open.' }))

  on('ui.render', { component: 'Placed' }, async ($, e, next) => {
    if (e.props.plugin !== 'cccustomized' || !e.props.id.startsWith('studio-')) return next(e)
    const id = e.props.id
    const el = $.ui.resolve(e) as El
    const { Box, Text, Button, Input } = el
    const rows = await read($, rowsAtom)
    if (rows.open !== id) {
      const folded = currentRef(await read($, lookAtom))
      const { mine: saved } = await readStudio($)
      const name = folded === null ? "the app's own" : (filterThemes({ query: '', tab: 'all', family: null, favourites: [], recent: [], mine: saved }).find(i => refKey(i.ref) === refKey(folded))?.name ?? (folded.kind === 'seed' ? `From ${folded.seed}` : "the app's own"))
      return (
        <Box flexDirection="row" justifyContent="space-between" borderStyle="round" paddingX={1}>
          <Text dimColor>
            Theme: <Text bold>{name}</Text>
          </Text>
          <Button key={`reopen:${id}`} label="Open themes" plain onPress={() => unfoldStudio($, id)} />
        </Box>
      )
    }
    const open = (await read($, sectionsAtom))[id] ?? CLOSED
    const canDraw = el.Svg !== undefined && (e.surface === 'desktop' || e.surface === 'mobile')
    const look = await read($, lookAtom)
    const current = currentRef(look)
    const currentKey = current === null ? null : refKey(current)
    const notice = await read($, noticeAtom)
    const owners = controlledBy(await read($, othersAtom))
    const { favourites, recent, mine } = await readStudio($)
    const query = await read($, queryAtom)
    const tab = await read($, tabAtom)
    const family = await read($, familyAtom)
    const draft = await read($, draftAtom)
    const draftSeed = parseColor(draft)
    const found = filterThemes({ query, tab, family, favourites, recent, mine })
    const across = perRow(e.viewport?.columns ?? 100)
    const width = `${Math.floor(100 / across)}%`
    // Browsing everything shows two rows until Show all; a search, tab or family shows every match.
    const isBrowsing = query.trim() === '' && tab === 'all' && family === null
    const canFold = isBrowsing && found.length > across * 2
    const items = canFold && !open.all ? found.slice(0, across * 2) : found
    const grid: Item[][] = []
    for (let i = 0; i < items.length; i += across) grid.push(items.slice(i, i + across))

    const card = (item: Item) => {
      const isApplied = currentKey === refKey(item.ref)
      const accent = item.colors.roles?.accent
      const familyLabel = item.family === 'mine' ? 'mine' : FAMILY_NAMES[item.family].toLowerCase()
      return (
        <Box
          key={`card:${item.key}`}
          flexDirection="column"
          width={width}
          borderStyle="round"
          paddingX={1}
          {...(isApplied ? { borderColor: accent } : {})}
          hover={{ borderColor: accent }}
        >
          {picture(el, canDraw, item.colors, `${item.name} theme preview`)}
          <Box flexDirection="row" justifyContent="space-between">
            <Button key={`apply:${item.key}`} plain onPress={() => applyRef($, item.ref)}>
              {isApplied ? '✓ ' : ''}
              {item.name} <Text dimColor>{familyLabel}</Text>
            </Button>
            <Box flexDirection="row" gap={1}>
              {item.family === 'mine' && item.canFavourite && (
                <Button key={`mine-rm:${item.key}`} label="Remove" plain onPress={() => removeMine($, item.key)} />
              )}
              {item.canFavourite && (
                <Button key={`fav:${item.key}`} label={favourites.includes(item.key) ? '★' : '☆'} plain onPress={() => toggleFavourite($, item.key)} />
              )}
            </Box>
          </Box>
        </Box>
      )
    }

    const appliedName = current === null ? null : (filterThemes({ query: '', tab: 'all', family: null, favourites, recent, mine }).find(i => refKey(i.ref) === currentKey)?.name ?? (current.kind === 'seed' ? `From ${current.seed}` : null))
    const empty = query.trim() !== '' ? `No theme matches "${query.trim()}".` : EMPTY[tab]

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="row" justifyContent="space-between" alignItems="center">
          <Text>
            <Text bold>Themes</Text>
            <Text dimColor>{appliedName !== null ? ` · ${appliedName}` : ''}</Text>
          </Text>
          <Box flexDirection="row" gap={1}>
            <Button key="undo" label="Undo" onPress={() => undoLook($)} />
            <Button key="surprise" label="Surprise me" onPress={() => surprise($)} />
            <Button key="done" label="Done" variant="primary" onPress={() => foldStudio($)} />
          </Box>
        </Box>
        <Text dimColor>{notice ?? 'Press a theme: it applies to the whole app at once.'}</Text>
        {owners.length > 0 && (
          <Text dimColor>
            {owners.map(o => `${ATTR_NAMES[o.attr] ?? o.attr} set by ${o.plugin}`).join(' · ')}. Yours fills in the rest.
          </Text>
        )}
        <Input
          key="search"
          placeholder={`Search ${THEMES.length + mine.length} themes by name or family`}
          value={query}
          onInput={(v: string) => setQuery($, v)}
          onSubmit={(v: string) => setQuery($, v)}
        />
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {TABS.map(([id, label]) => (
            <Button key={`tab:${id}`} label={label} variant={tab === id ? 'primary' : 'secondary'} onPress={() => setTab($, id)} />
          ))}
        </Box>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {FAMILIES.map(f => (
            <Button
              key={`fam:${f}`}
              label={FAMILY_NAMES[f]}
              variant={family === f ? 'primary' : 'secondary'}
              {...(family === f ? {} : { plain: true as const })}
              onPress={() => setFamily($, f)}
            />
          ))}
        </Box>
        {items.length === 0 ? (
          <Text dimColor>{empty}</Text>
        ) : (
          grid.map((row, r) => (
            <Box key={`row:${r}`} flexDirection="row" gap={1}>
              {row.map(card)}
            </Box>
          ))
        )}
        {canFold && (
          <Button
            key="show-all"
            label={open.all ? 'Show fewer' : `Show all ${found.length}`}
            plain
            onPress={() => toggleSection($, id, 'all')}
          />
        )}
        <Box flexDirection="row" gap={1}>
          <Button key="section:colour" label={`From a colour ${open.colour ? '▾' : '▸'}`} plain onPress={() => toggleSection($, id, 'colour')} />
          <Button key="section:more" label={`More ${open.more ? '▾' : '▸'}`} plain onPress={() => toggleSection($, id, 'more')} />
        </Box>
        {open.colour && (
        <Box key="from-colour" flexDirection="column" borderStyle="round" paddingX={1} gap={1}>
          <Text>
            <Text bold>From a colour</Text> <Text dimColor>a whole theme, light and dark</Text>
          </Text>
          <Input
            key="draft"
            placeholder="#d6336c, or a name like teal"
            value={draft}
            onInput={(v: string) => setDraft($, v)}
            onSubmit={(v: string) => applyDraft($, v)}
          />
          {draftSeed !== null && (
            <Box key="draft-preview" flexDirection="column" width={width}>
              {picture(el, canDraw, themeFromColor(draftSeed), `Preview of a theme from ${draftSeed}`)}
            </Box>
          )}
          <Box flexDirection="row" gap={1}>
            <Button key="draft-apply" label="Make theme" variant="primary" onPress={() => applyTypedDraft($)} />
            <Button key="draft-save" label="Save to Mine" onPress={() => saveDraft($)} />
          </Box>
        </Box>
        )}
        {open.more && moreRow($, el, look, await read($, pendingAtom), await read($, blocksAtom))}
      </Box>
    )
  })
}
