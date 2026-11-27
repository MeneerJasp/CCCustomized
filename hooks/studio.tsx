// cccustomized cccda2470622419
import { atom, read } from 'claude-code'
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

// The Theme studio (/customize): a gallery of cards, each a picture of the app in that theme.
// Pressing a card applies it to the whole app at once; Undo steps back.

export const CUSTOMIZE = 'cccustomized-customize'

const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })
const othersAtom = atom({ plugin: 'cccustomized', key: 'others' } as const, null as Others)
const pendingAtom = atom({ plugin: 'cccustomized', key: 'pending' } as const, false)
const blocksAtom = atom({ plugin: 'cccustomized', key: 'blocks' } as const, [] as Block[], { shape: 'blocks-1' })
const noticeAtom = atom({ plugin: 'cccustomized', key: 'notice' } as const, null as string | null)
const queryAtom = atom({ plugin: 'cccustomized', key: 'query' } as const, '')
const tabAtom = atom({ plugin: 'cccustomized', key: 'tab' } as const, 'all' as StudioTab)
const familyAtom = atom({ plugin: 'cccustomized', key: 'family' } as const, null as Family | null)
const draftAtom = atom({ plugin: 'cccustomized', key: 'draft' } as const, '')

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
    await $.ui.open({ id: CUSTOMIZE, title: 'Themes', focus: true, closeOnEscape: true })
    return { text: 'Themes opened. Press a theme to apply it; Undo takes it back. You can also just ask Claude.' }
  }).catch(() => ({ text: 'cccustomized: the studio could not open.' }))

  on('ui.render', { component: 'Pane', requestId: CUSTOMIZE }, async ($, e) => {
    const el = $.ui.resolve(e) as El
    const { Box, Text, Button, Input } = el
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
    const items = filterThemes({ query, tab, family, favourites, recent, mine })
    const perRow = e.props.bodyColumns >= 44 ? 2 : 1
    const rows: Item[][] = []
    for (let i = 0; i < items.length; i += perRow) rows.push(items.slice(i, i + perRow))

    const card = (item: Item) => {
      const isApplied = currentKey === refKey(item.ref)
      const accent = item.colors.roles?.accent
      const familyLabel = item.family === 'mine' ? 'mine' : FAMILY_NAMES[item.family].toLowerCase()
      return (
        <Box
          key={`card:${item.key}`}
          flexDirection="column"
          width={perRow === 2 ? '50%' : '100%'}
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
            {notice ?? (appliedName !== null ? `Applied ${appliedName}` : 'Press a theme: it applies to the whole app at once.')}
          </Text>
          <Box flexDirection="row" gap={1}>
            <Button key="undo" label="Undo" onPress={() => undoLook($)} />
            <Button key="surprise" label="Surprise me" onPress={() => surprise($)} />
          </Box>
        </Box>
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
          rows.map((row, r) => (
            <Box key={`row:${r}`} flexDirection="row" gap={1}>
              {row.map(card)}
            </Box>
          ))
        )}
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
            <Box key="draft-preview" flexDirection="column" width={perRow === 2 ? '50%' : '100%'}>
              {picture(el, canDraw, themeFromColor(draftSeed), `Preview of a theme from ${draftSeed}`)}
            </Box>
          )}
          <Box flexDirection="row" gap={1}>
            <Button key="draft-apply" label="Make theme" variant="primary" onPress={() => applyTypedDraft($)} />
            <Button key="draft-save" label="Save to Mine" onPress={() => saveDraft($)} />
          </Box>
        </Box>
        {moreRow($, el, look, await read($, pendingAtom), await read($, blocksAtom))}
      </Box>
    )
  })
}
