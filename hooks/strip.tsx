import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Look, MineEntry, ThemeRef } from '../types'
import { THEMES, themeById, themeColors } from './library'
import { applyRef, currentRef, readStudio, refKey } from './studio-state'

// The theme strip above the message box: the applied theme, then favourites, recent and the library,
// as many as fit. A chip applies its theme (undoable in the studio); All themes opens the studio.

const stripAtom = atom({ plugin: 'cccustomized', key: 'stripOn' } as const, true)
const offsetAtom = atom({ plugin: 'cccustomized', key: 'stripOffset' } as const, 0)
const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })

export type Chip = { key: string; name: string; accent: string; ref: ThemeRef }

/** The strip's order: the applied theme, favourites, recent, then the library; each theme once. Pure. */
export function stripThemes(opts: { current: ThemeRef | null; favourites: string[]; recent: ThemeRef[]; mine: MineEntry[] }): Chip[] {
  const chipOf = (ref: ThemeRef): Chip | undefined => {
    if (ref.kind === 'library') {
      const entry = themeById(ref.id)
      return entry && { key: entry.id, name: entry.name, accent: themeColors(entry).roles?.accent ?? '#888888', ref }
    }
    const saved = opts.mine.find(m => m.seed === ref.seed)
    return { key: saved?.id ?? `seed-${ref.seed.slice(1)}`, name: saved?.name ?? `From ${ref.seed}`, accent: ref.seed, ref: { ...ref, name: saved?.name ?? ref.name } }
  }
  const favouriteRefs = opts.favourites.map((id): ThemeRef | undefined => {
    if (themeById(id)) return { kind: 'library', id }
    const saved = opts.mine.find(m => m.id === id)
    return saved && { kind: 'seed', seed: saved.seed, name: saved.name }
  })
  const refs = [opts.current, ...favouriteRefs, ...opts.recent, ...THEMES.map((t): ThemeRef => ({ kind: 'library', id: t.id }))]
  const seen = new Set<string>()
  const chips: Chip[] = []
  for (const ref of refs) {
    if (ref === null || ref === undefined || seen.has(refKey(ref))) continue
    seen.add(refKey(ref))
    const chip = chipOf(ref)
    if (chip) chips.push(chip)
  }
  return chips
}

// Room taken by "Theme", the arrows, All themes and ✕; and by one chip: dot, space, name, ✓ and the gap.
const FIXED = 28
const chipWidth = (chip: Chip) => chip.name.length + 5

/** The chips that fit from `offset`, and where the pages before and after start. */
export function page(chips: Chip[], offset: number, columns: number): { visible: Chip[]; prev: number | null; next: number | null } {
  const room = Math.max(12, columns - FIXED)
  const start = Math.min(Math.max(0, offset), Math.max(0, chips.length - 1))
  const visible: Chip[] = []
  let used = 0
  for (const chip of chips.slice(start)) {
    if (visible.length > 0 && used + chipWidth(chip) > room) break
    visible.push(chip)
    used += chipWidth(chip)
  }
  let back = start
  for (let width = 0; back > 0 && width + chipWidth(chips[back - 1]!) <= room; back -= 1) width += chipWidth(chips[back - 1]!)
  const end = start + visible.length
  return { visible, prev: start > 0 ? back : null, next: end < chips.length ? end : null }
}

async function setOffset($: EngineInterface, offset: number): Promise<void> {
  await update($, offsetAtom, () => offset)
}

/** Shows or hides the strip, remembered across sessions. */
export async function setStrip($: EngineInterface, isOn: boolean): Promise<void> {
  await update($, stripAtom, () => isOn)
  await $.store.set('strip', isOn ? 'on' : 'off')
}

/**
 * Hands the person /customize in the message box: a mod's own $.command.run skips its own command hook, so
 * the strip cannot open the studio itself. A draft they typed is never written over.
 */
async function openFromStrip($: EngineInterface): Promise<void> {
  const isEmpty = (await $.prompt.read()).text.trim() === ''
  const isFilled = isEmpty && (await $.prompt.fill({ text: '/customize' })).isFilled
  if (!isFilled) await $.ui.toast('Type /customize to see every theme')
}

/** Session start step: whether the person left the strip on. */
export async function startStrip($: EngineInterface): Promise<void> {
  const isOn = (await $.store.get('strip')) !== 'off'
  await update($, stripAtom, () => isOn)
}

type El = Record<string, any>

/** The strip's row, or null while it is off. A plain call: the engine keeps $ out of props. */
export async function stripView($: EngineInterface, el: El, columns: number): Promise<unknown> {
  if (!(await read($, stripAtom))) return null
  const { Box, Text, Button } = el
  const current = currentRef(await read($, lookAtom))
  const { favourites, recent, mine } = await readStudio($)
  const chips = stripThemes({ current, favourites, recent, mine })
  const { visible, prev, next } = page(chips, await read($, offsetAtom), columns)
  const currentKey = current === null ? null : refKey(current)
  return (
    <Box flexDirection="row" gap={1} alignItems="center">
      <Text dimColor>Theme</Text>
      {prev !== null && <Button key="strip-prev" label="‹" plain onPress={() => setOffset($, prev)} />}
      {visible.map(chip => (
        <Button key={`strip:${chip.key}`} plain onPress={() => applyRef($, chip.ref)}>
          <Text color={chip.accent}>●</Text> {refKey(chip.ref) === currentKey ? `✓ ${chip.name}` : chip.name}
        </Button>
      ))}
      {next !== null && <Button key="strip-next" label="›" plain onPress={() => setOffset($, next)} />}
      <Button key="strip-all" label="All themes" plain onPress={() => openFromStrip($)} />
      <Button key="strip-hide" label="✕" plain onPress={() => setStrip($, false)} />
    </Box>
  )
}
