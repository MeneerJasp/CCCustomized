import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Family, Look, MineEntry, StudioTab, ThemeRef } from '../types'
import { THEMES, themeById } from './library'
import { loadLook } from './look'
import { parseColor } from './palette'
import { type ApplyResult, applyAndSave } from './theme'

// What the studio remembers, and what its buttons do. Favourites, recent and Mine last across sessions
// ($.store). The search, tab, family, draft colour and undo steps last for the session ($.state).

const undoAtom = atom({ plugin: 'cccustomized', key: 'undo' } as const, [] as (Look | null)[], { shape: 'undo-1' })
const noticeAtom = atom({ plugin: 'cccustomized', key: 'notice' } as const, null as string | null)
// The folder whose own look this session shows (auto.ts), which keeps every change made here.
const lookFromAtom = atom({ plugin: 'cccustomized', key: 'lookFrom' } as const, null as string | null)
const queryAtom = atom({ plugin: 'cccustomized', key: 'query' } as const, '')
const tabAtom = atom({ plugin: 'cccustomized', key: 'tab' } as const, 'all' as StudioTab)
const familyAtom = atom({ plugin: 'cccustomized', key: 'family' } as const, null as Family | null)
const draftAtom = atom({ plugin: 'cccustomized', key: 'draft' } as const, '')
const rowsAtom = atom({ plugin: 'cccustomized', key: 'studioRows' } as const, { open: null as string | null, count: 0 })

/**
 * A fresh studio row, open, folding any that was: answers /customize's output text, which names the row.
 * shortcut: row numbers restart with the session's state, so a resumed transcript's old row of the same
 * number opens too; give the text a per-session stamp if that shows up.
 */
export async function openStudio($: EngineInterface): Promise<string> {
  const rows = await read($, rowsAtom)
  await update($, rowsAtom, () => ({ open: `studio-${rows.count + 1}`, count: rows.count + 1 }))
  return `Theme studio ${rows.count + 1}`
}

/**
 * The studio row an output text names (`Theme studio 3` is `studio-3`), or null for any other text. The app
 * puts the names of the plugins hooking the command in front (`cccustomized+other: Theme studio 3`).
 */
export const studioRowId = (text: string): string | null => {
  const n = /(?:^|: )Theme studio (\d+)$/.exec(text)?.[1]
  return n === undefined ? null : `studio-${n}`
}

export const MAX_UNDO = 20
export const MAX_RECENT = 12
export const MAX_MINE = 50

const HEX = /^#[0-9a-f]{6}$/

export const refKey = (ref: ThemeRef): string => (ref.kind === 'library' ? `library:${ref.id}` : `seed:${ref.seed}`)
export const mineId = (seed: string): string => `mine-${seed.slice(1)}`

/** A stored ref key back into a ref, or null when it names nothing that exists any more. */
export function refOf(key: unknown): ThemeRef | null {
  if (typeof key !== 'string') return null
  if (key.startsWith('library:')) return themeById(key.slice(8)) ? { kind: 'library', id: key.slice(8) } : null
  if (key.startsWith('seed:') && HEX.test(key.slice(5))) return { kind: 'seed', seed: key.slice(5) }
  return null
}

const mineOf = (raw: unknown): MineEntry[] =>
  Array.isArray(raw)
    ? raw
        .filter((m): m is MineEntry => typeof m === 'object' && m !== null && HEX.test(String((m as MineEntry).seed)))
        .map(m => ({ id: mineId(m.seed), name: typeof m.name === 'string' && m.name.length > 0 ? m.name.slice(0, 40) : `From ${m.seed}`, seed: m.seed }))
    : []

/** Favourites, recent and Mine from the store, with anything that no longer resolves left out. Never throws. */
export async function readStudio($: EngineInterface): Promise<{ favourites: string[]; recent: ThemeRef[]; mine: MineEntry[] }> {
  // Hand-edited or repeated entries show once.
  const mine = mineOf(await $.store.get('mine')).filter((m, i, all) => all.findIndex(o => o.seed === m.seed) === i)
  const favRaw = await $.store.get('favourites')
  const favourites = Array.isArray(favRaw)
    ? [...new Set(favRaw.filter((id): id is string => typeof id === 'string' && (themeById(id) !== undefined || mine.some(m => m.id === id))))]
    : []
  const recentRaw = await $.store.get('recent')
  const refs = Array.isArray(recentRaw) ? recentRaw.map(refOf).filter((r): r is ThemeRef => r !== null) : []
  const recent = refs.filter((r, i) => refs.findIndex(o => refKey(o) === refKey(r)) === i)
  return { favourites, recent, mine }
}

/** The name a ref shows: the library name, the Mine name, or "From #rrggbb". */
export function refName(ref: ThemeRef, mine: MineEntry[]): string {
  if (ref.kind === 'library') return themeById(ref.id)?.name ?? ref.id
  return ref.name ?? mine.find(m => m.seed === ref.seed)?.name ?? `From ${ref.seed}`
}

/** The look with its theme taken off: background, message style and sound stay. */
function withoutTheme(current: Look | null): Look {
  const { preset: _preset, seed: _seed, colors: _colors, ...rest } = current ?? { v: 1 as const }
  return { ...rest, v: 1 }
}

/** The look with its theme swapped: background, message style and sound stay. */
export function lookFor(current: Look | null, ref: ThemeRef): Look {
  return { ...withoutTheme(current), ...(ref.kind === 'library' ? { preset: ref.id } : { seed: ref.seed }) }
}

/** Which ref the stored look is showing, if it is a theme. */
export function currentRef(look: Look | null): ThemeRef | null {
  if (look?.preset !== undefined && themeById(look.preset)) return { kind: 'library', id: look.preset }
  if (look?.seed !== undefined) return { kind: 'seed', seed: look.seed }
  return null
}

export const say = (result: ApplyResult, name: string): string =>
  'error' in result
    ? `Couldn't apply ${name}: ${result.error}`
    : result.applied
      ? `Applied ${name}${result.dropped.length > 0 ? ` (this app version can't use ${result.dropped.join(' and ')})` : ''}`
      : `Saved ${name}. ${result.by} is drawing an animated background, so it shows from your next session, or press Apply now.`

export async function note($: EngineInterface, text: string): Promise<void> {
  await update($, noticeAtom, () => text)
}

/** Puts text in an empty message box for the person to finish; over a draft they typed, says what to type instead. */
export async function offerPrompt($: EngineInterface, text: string, hint: string): Promise<void> {
  const isEmpty = (await $.prompt.read()).text.trim() === ''
  const isFilled = isEmpty && (await $.prompt.fill({ text })).isFilled
  if (!isFilled) await $.ui.toast(hint)
}

/**
 * A look changed while this session's folder has a look of its own: the folder keeps the change (auto.ts keeps the
 * folders' looks in the store's `auto`). Plain store calls: auto.ts imports this file.
 */
async function followFolder($: EngineInterface, look: Look | null): Promise<void> {
  const from = await read($, lookFromAtom)
  if (from === null) return
  const auto = await $.store.get('auto')
  const folders = typeof auto === 'object' && auto !== null ? (auto as { folders?: unknown }).folders : undefined
  if (typeof folders === 'object' && folders !== null) await $.store.set('auto', { ...(auto as Record<string, unknown>), folders: { ...folders, [from]: look } })
}

/** Applies and stores a look; the app refusing it, or failing, changes nothing. */
async function tryApply($: EngineInterface, look: Look | null, opts: { force?: boolean } = {}): Promise<ApplyResult> {
  try {
    const result = await applyAndSave($, look, opts)
    if (!('error' in result)) await followFolder($, look)
    return result
  } catch (error) {
    return { applied: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/** Any change to the look (a theme, a font, a reset, Apply now, Claude's): the look before it goes on the undo stack. */
export async function changeLook($: EngineInterface, look: Look | null, opts: { force?: boolean } = {}): Promise<ApplyResult> {
  const before = loadLook(await $.store.get('look'))
  const result = await tryApply($, look, opts)
  if (!('error' in result)) await update($, undoAtom, stack => [...stack, before].slice(-MAX_UNDO))
  return result
}

/** What a look shows, in words: its theme's name, or the app's own. */
async function lookName($: EngineInterface, look: Look | null): Promise<string> {
  const ref = currentRef(look)
  return ref === null ? "the app's own look" : refName(ref, (await readStudio($)).mine)
}

/** Applies a theme to the whole app: the look before it goes on the undo stack, the theme to the front of recent. */
export async function applyRef($: EngineInterface, ref: ThemeRef): Promise<ApplyResult> {
  const before = loadLook(await $.store.get('look'))
  const { mine, recent } = await readStudio($)
  const name = refName(ref, mine)
  const result = await changeLook($, lookFor(before, ref))
  await note($, say(result, name))
  if ('error' in result) return result
  const keys = [refKey(ref), ...recent.map(refKey).filter(key => key !== refKey(ref))].slice(0, MAX_RECENT)
  await $.store.set('recent', keys)
  return result
}

/** Back to the app's own colours (App default): the rest of the look stays, and with nothing left it goes. */
export async function applyDefault($: EngineInterface): Promise<ApplyResult> {
  const rest = withoutTheme(loadLook(await $.store.get('look')))
  const result = await changeLook($, Object.keys(rest).length > 1 ? rest : null)
  await note($, 'error' in result ? `Couldn't go back to the app's own colours: ${result.error}` : "Back to the app's own colours")
  return result
}

/** Steps back one change made in this session. */
export async function undoLook($: EngineInterface): Promise<void> {
  const stack = await read($, undoAtom)
  if (stack.length === 0) {
    await note($, 'Nothing to undo')
    return
  }
  const result = await tryApply($, stack.at(-1) ?? null)
  if ('error' in result) {
    await note($, `Couldn't undo: ${result.error}`)
    return
  }
  await update($, undoAtom, s => s.slice(0, -1))
  await note($, `Back to ${await lookName($, stack.at(-1) ?? null)}`)
}

export async function toggleFavourite($: EngineInterface, id: string): Promise<void> {
  const { favourites } = await readStudio($)
  await $.store.set('favourites', favourites.includes(id) ? favourites.filter(f => f !== id) : [...favourites, id])
}

export async function saveMine($: EngineInterface, seed: string, name?: string): Promise<void> {
  const { mine } = await readStudio($)
  if (mine.some(m => m.seed === seed)) {
    await note($, `${seed} is already in Mine`)
    return
  }
  if (mine.length >= MAX_MINE) {
    await note($, `Mine is full (${MAX_MINE}): remove one first.`)
    return
  }
  const entry: MineEntry = { id: mineId(seed), name: name?.trim().slice(0, 40) || `From ${seed}`, seed }
  await $.store.set('mine', [...mine, entry])
  await note($, `Saved ${entry.name} to Mine`)
}

export async function removeMine($: EngineInterface, id: string): Promise<void> {
  const { mine } = await readStudio($)
  await $.store.set('mine', mine.filter(m => m.id !== id))
}

/** A random library theme that is neither the current one nor among the last three. */
export async function surprise($: EngineInterface): Promise<void> {
  const current = currentRef(loadLook(await $.store.get('look')))
  const { recent } = await readStudio($)
  const avoid = new Set([current, ...recent.slice(0, 3)].filter((r): r is ThemeRef => r !== null).map(refKey))
  const choices = THEMES.filter(t => !avoid.has(`library:${t.id}`))
  const pick = choices[Math.floor(Math.random() * choices.length)]
  if (pick !== undefined) await applyRef($, { kind: 'library', id: pick.id })
}

/** The typed colour, applied as a whole theme; a word that is not a colour says so. */
export async function applyDraft($: EngineInterface, text: string): Promise<void> {
  await update($, draftAtom, () => text)
  const seed = await colourOrSay($, text)
  if (seed !== null) await applyRef($, { kind: 'seed', seed })
}

export async function saveDraft($: EngineInterface): Promise<void> {
  const seed = await colourOrSay($, await read($, draftAtom))
  if (seed !== null) await saveMine($, seed)
}

/** The typed colour, or null after saying what is wrong with it. */
async function colourOrSay($: EngineInterface, text: string): Promise<string | null> {
  if (text.trim() === '') {
    await note($, 'Type a colour first, like #d6336c or teal.')
    return null
  }
  const seed = parseColor(text)
  if (seed === null) await note($, `"${text.trim()}" is not a colour. Try #d6336c, or a name like teal.`)
  return seed
}

export async function setDraft($: EngineInterface, text: string): Promise<void> {
  await update($, draftAtom, () => text)
}
export async function setQuery($: EngineInterface, text: string): Promise<void> {
  await update($, queryAtom, () => text)
}
export async function setTab($: EngineInterface, tab: StudioTab): Promise<void> {
  await update($, tabAtom, () => tab)
}
export async function setFamily($: EngineInterface, family: Family | null): Promise<void> {
  await update($, familyAtom, current => (current === family ? null : family))
}

/** Rows of cards a gallery shows until Show all. */
export const FOLDED_ROWS = 3

/** A choice among several: the chosen one drawn as a button, the rest as quiet text. */
export const chip = (isOn: boolean) => (isOn ? { variant: 'secondary' as const } : { plain: true as const, dimColor: true })
