// cccustomized cccda2470622419
import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import type { Block, Family, Look, LookColors, MineEntry, Others, StudioTab, StudioView, ThemeRef } from '../types'
import { backgroundsView } from './backgrounds'
import { looksView } from './looks'
import { cover } from './cover'
import { applyNow, ATTR_NAMES, moreRow } from './customize'
import { FAMILIES, FAMILY_NAMES, THEMES, themeById, themeColors } from './library'
import { parseColor, themeFromColor } from './palette'
import { bannerSvg, previewSvg, swatches } from './preview'
import {
  applyDefault,
  applyDraft,
  applyRef,
  currentRef,
  openStudio,
  readStudio,
  refKey,
  refName,
  removeMine,
  saveDraft,
  setDraft,
  setFamily,
  setQuery,
  setTab,
  studioRowId,
  surprise,
  toggleFavourite,
  undoLook,
} from './studio-state'
import { controlledBy } from './theme'

// The Theme studio (/customize): a gallery of cards, each a picture of the app in that theme, drawn in the
// conversation itself (/customize's own output row, not a side panel). Pressing a card applies it to the
// whole app at once; Undo steps back; Done folds the row to one line.

const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })
const othersAtom = atom({ plugin: 'cccustomized', key: 'others' } as const, null as Others)
const pendingAtom = atom({ plugin: 'cccustomized', key: 'pending' } as const, false)
const blocksAtom = atom({ plugin: 'cccustomized', key: 'blocks' } as const, [] as Block[], { shape: 'blocks-1' })
const noticeAtom = atom({ plugin: 'cccustomized', key: 'notice' } as const, null as string | null)
const queryAtom = atom({ plugin: 'cccustomized', key: 'query' } as const, '')
const tabAtom = atom({ plugin: 'cccustomized', key: 'tab' } as const, 'all' as StudioTab)
const familyAtom = atom({ plugin: 'cccustomized', key: 'family' } as const, null as Family | null)
const draftAtom = atom({ plugin: 'cccustomized', key: 'draft' } as const, '')
const stripAtom = atom({ plugin: 'cccustomized', key: 'stripOn' } as const, true)
// Which side of the studio shows: Themes or Backgrounds.
const viewAtom = atom({ plugin: 'cccustomized', key: 'studioView' } as const, 'themes' as StudioView)
// Which placed studio row is open (the others show folded), and how many have been placed this session.
const rowsAtom = atom({ plugin: 'cccustomized', key: 'studioRows' } as const, { open: null as string | null, count: 0 })
// Per row: Show all, From a colour and More, each open or closed.
const sectionsAtom = atom({ plugin: 'cccustomized', key: 'sections' } as const, {} as Record<string, Sections>)

type Sections = { all: boolean; colour: boolean; more: boolean }
const CLOSED: Sections = { all: false, colour: false, more: false }

/** Cards per row for the conversation's width. */
export const perRow = (columns: number): number => (columns >= 120 ? 4 : columns >= 80 ? 3 : columns >= 44 ? 2 : 1)


async function foldStudio($: EngineInterface): Promise<void> {
  await update($, rowsAtom, rows => ({ ...rows, open: null }))
}

async function unfoldStudio($: EngineInterface, id: string): Promise<void> {
  await update($, rowsAtom, rows => ({ ...rows, open: id }))
}

async function setView($: EngineInterface, view: StudioView): Promise<void> {
  await update($, viewAtom, () => view)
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

// A colour dot for each family chip.
const FAMILY_DOTS: Record<Family, string> = {
  warm: '#e0784a',
  cool: '#88c0d0',
  neutral: '#a3a3a3',
  pastel: '#e7a3c5',
  vivid: '#2f6fed',
  retro: '#3fb950',
  contrast: '#0a5fd6',
}

/** The colours a ref paints with. */
const colorsOf = (ref: ThemeRef): LookColors | null => {
  if (ref.kind === 'seed') return themeFromColor(ref.seed)
  const entry = themeById(ref.id)
  return entry ? themeColors(entry) : null
}

/** A card in the grid: a theme, or App default (no ref), which takes the theme off. */
type Card = Omit<Item, 'ref'> & { ref: ThemeRef | null }

// App default's picture: the app's own dark grey with its clay accent. Built once: a palette takes ~50 ms.
let appColors: LookColors | undefined
const appDefault = (): Card => {
  appColors ??= themeFromColor('#d97757', { label: 'App default' })
  return { ref: null, key: 'default', name: 'App default', family: 'mine', colors: appColors, canFavourite: false }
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
  // The studio draws in this command's own output row: the desktop app draws no placed rows ($.ui.place).
  // The text names the row and is for the person alone; the model never reads it.
  on('command.run', { command: 'customize' }, async $ => ({ text: await openStudio($), isTextDisplayOnly: true as const })).catch(
    () => ({ text: 'cccustomized: the studio could not open.' }),
  )

  on('ui.render', { component: 'CommandOutput', props: { command: 'customize' } }, async ($, e, next) => {
    const id = studioRowId(e.props.text)
    if (id === null || e.props.isErrored) return next(e)
    const el = $.ui.resolve(e) as El
    const { Box, Text, Button, Input } = el
    const rows = await read($, rowsAtom)
    if (rows.open !== id) {
      const folded = currentRef(await read($, lookAtom))
      const name = folded === null ? "the app's own" : refName(folded, (await readStudio($)).mine)
      const dot = (folded && colorsOf(folded)?.roles?.accent) ?? undefined
      return (
        <Box flexDirection="row" justifyContent="space-between" borderStyle="round" paddingX={1} {...(dot ? { borderColor: dot } : {})}>
          <Text>
            {dot ? <Text color={dot}>● </Text> : null}
            <Text dimColor>Theme: </Text>
            <Text bold>{name}</Text>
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
    const cards: Card[] = isBrowsing ? [appDefault(), ...found] : found
    const canFold = isBrowsing && cards.length > across * 2
    const items = canFold && !open.all ? cards.slice(0, across * 2) : cards
    const grid: Card[][] = []
    for (let i = 0; i < items.length; i += across) grid.push(items.slice(i, i + across))

    // Room inside one card for its label: the card's share of the width, less its border, padding and gap.
    const cardColumns = Math.floor((e.viewport?.columns ?? 100) / across) - 6
    const card = (item: Card) => {
      const ref = item.ref
      // App default is applied while the look holds no theme at all (no preset, seed or colours of its own).
      const isApplied = ref === null ? current === null && look?.colors === undefined : currentKey === refKey(ref)
      const apply = () => (ref === null ? applyDefault($) : applyRef($, ref))
      const accent = item.colors.roles?.accent
      const family = ref === null ? "the app's own" : item.family === 'mine' ? 'mine' : FAMILY_NAMES[item.family].toLowerCase()
      // A theme made for one mode says so: applying it changes the app's light or dark.
      const tag = item.colors.only === 'dark' ? 'dark only' : item.colors.only === 'light' ? 'light only' : family
      // ✓, the name, the tag and the star: the tag gives way first when the card is too narrow.
      const familyLabel = item.name.length + tag.length + 6 <= cardColumns ? tag : ''
      return (
        <Box
          key={`card:${item.key}`}
          flexDirection="column"
          width={width}
          borderStyle={isApplied ? 'bold' : 'round'}
          paddingX={1}
          position="relative"
          {...(isApplied ? { borderColor: accent } : {})}
          hover={{ borderColor: accent }}
        >
          {canDraw && cover(el, item.key, apply)}
          {picture(el, canDraw, item.colors, ref === null ? 'App default preview' : `${item.name} theme preview`)}
          <Box flexDirection="row" justifyContent="space-between">
            <Button key={ref === null ? 'apply-default' : `apply:${item.key}`} plain onPress={apply}>
              {isApplied ? '✓ ' : ''}
              <Text bold>{item.name}</Text> <Text dimColor>{familyLabel}</Text>
            </Button>
            <Box key={`tools:${item.key}`} flexDirection="row" gap={1} position="relative">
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

    const appliedName = current === null ? null : refName(current, mine)
    const appliedColors = current === null ? null : colorsOf(current)
    const frameAccent = appliedColors?.roles?.accent
    const appliedFamily = current?.kind === 'library' ? themeById(current.id)?.family : undefined
    const subtitle = `${appliedName ?? "The app's own look"}${appliedFamily ? ` · ${FAMILY_NAMES[appliedFamily].toLowerCase()}` : ''} · ${THEMES.length} themes, or make one from any colour`
    const empty = query.trim() !== '' ? `No theme matches "${query.trim()}".` : EMPTY[tab]
    const view = await read($, viewAtom)
    const isPending = await read($, pendingAtom)
    const galleryOpts = { canDraw, across, width, cardColumns, showAll: open.all, look, accent: frameAccent }
    const bg =
      view === 'backgrounds' ? await backgroundsView($, el, galleryOpts) : view === 'looks' ? await looksView($, el, galleryOpts) : null
    const title = view === 'looks' ? 'Looks' : bg ? 'Backgrounds' : 'Themes'
    const words = bg ? bg.subtitle : subtitle

    return (
      <Box key="studio-frame" flexDirection="column" borderStyle="round" paddingX={1} gap={1} {...(frameAccent ? { borderColor: frameAccent } : {})}>
        {canDraw ? (
          <el.Svg source={bannerSvg({ title, subtitle: words, colors: appliedColors })} alt={`${title}: ${bg ? bg.name : (appliedName ?? "the app's own look")}`} />
        ) : (
          <Box flexDirection="column">
            <Text size="title" bold>
              {title}
            </Text>
            <Text dimColor>{words}</Text>
          </Box>
        )}
        <Box flexDirection="row" gap={1}>
          <Button key="view:looks" label="Looks" variant={view === 'looks' ? 'primary' : 'secondary'} onPress={() => setView($, 'looks')} />
          <Button key="view:themes" label="Themes" variant={bg ? 'secondary' : 'primary'} onPress={() => setView($, 'themes')} />
          <Button key="view:backgrounds" label="Backgrounds" variant={view === 'backgrounds' ? 'primary' : 'secondary'} onPress={() => setView($, 'backgrounds')} />
        </Box>
        <Text dimColor>
          {notice ??
            (view === 'looks'
              ? 'Press a look: theme, background, type and sound change together. Turn sound on with the speaker in the title bar.'
              : bg
                ? 'Press a background: it shows behind the whole app.'
                : 'Press a theme: it applies to the whole app at once.')}
        </Text>
        {owners.length > 0 && (
          <Text dimColor>
            {owners.map(o => `${ATTR_NAMES[o.attr] ?? o.attr} set by ${o.plugin}`).join(' · ')}. Yours fills in the rest.
          </Text>
        )}
        {bg ? bg.gallery : (
        <Box key="themes-side" flexDirection="column" gap={1}>
        <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
          {TABS.map(([id, label]) => (
            <Button key={`tab:${id}`} label={label} variant={tab === id ? 'primary' : 'secondary'} onPress={() => setTab($, id)} />
          ))}
          <Text dimColor>│</Text>
          {FAMILIES.map(f => (
            <Button
              key={`fam:${f}`}
              variant={family === f ? 'primary' : 'secondary'}
              {...(family === f ? {} : { plain: true as const })}
              onPress={() => setFamily($, f)}
            >
              <Text color={FAMILY_DOTS[f]}>●</Text> {FAMILY_NAMES[f]}
            </Button>
          ))}
        </Box>
        <Input
          key="search"
          placeholder={`Search ${THEMES.length + mine.length} themes by name or family`}
          value={query}
          onInput={(v: string) => setQuery($, v)}
          onSubmit={(v: string) => setQuery($, v)}
        />
        {items.length === 0 ? (
          <Text dimColor>{empty}</Text>
        ) : (
          grid.map((row, r) => (
            <Box key={`row:${r}`} flexDirection="row" gap={1}>
              {row.map(card)}
            </Box>
          ))
        )}
        </Box>
        )}
        <Box flexDirection="row" flexWrap="wrap" justifyContent="space-between" alignItems="center" gap={1}>
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            {(bg ? bg.canFold : canFold) && (
              <Button
                key="show-all"
                label={open.all ? 'Show fewer' : `Show all ${bg ? bg.total : found.length}`}
                plain
                onPress={() => toggleSection($, id, 'all')}
              />
            )}
            {!bg && <Button key="section:colour" label={`From a colour ${open.colour ? '▾' : '▸'}`} plain onPress={() => toggleSection($, id, 'colour')} />}
            {!bg && <Button key="section:more" label={`More ${open.more ? '▾' : '▸'}`} plain onPress={() => toggleSection($, id, 'more')} />}
          </Box>
          <Box flexDirection="row" gap={1}>
            {bg && isPending && <Button key="apply-now" label="Apply now" variant="primary" onPress={() => applyNow($)} />}
            <Button key="undo" label="Undo" onPress={() => undoLook($)} />
            {!bg && <Button key="surprise" label="🎲 Surprise me" onPress={() => surprise($)} />}
            <Button key="done" label="Done" variant="primary" onPress={() => foldStudio($)} />
          </Box>
        </Box>
        {!bg && open.colour && (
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
        {!bg && open.more && moreRow($, el, look, isPending, await read($, blocksAtom), await read($, stripAtom))}
      </Box>
    )
  }).catch(($, e, next) => {
    // If the studio cannot be drawn, show why rather than an empty row.
    if (studioRowId(e.props.text) === null) return next(e)
    const { Box, Text } = $.ui.resolve(e) as El
    const reason = next.error instanceof Error ? next.error.message : String(next.error)
    return (
      <Box flexDirection="column" borderStyle="round" paddingX={1}>
        <Text bold>Themes could not be drawn</Text>
        <Text dimColor>{reason.slice(0, 400)}</Text>
      </Box>
    )
  })
}
