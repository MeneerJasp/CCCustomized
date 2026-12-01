import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Look } from '../types'
import { loadLook } from './look'

// The values drawings read. Shape tags decline what an older version stored after a reload.
const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })
const stylesAtom = atom({ plugin: 'cccustomized', key: 'blockStyles' } as const, {} as Record<string, number>)
const qualityAtom = atom({ plugin: 'cccustomized', key: 'bgQuality' } as const, {} as Record<string, number>)

/** The entries of a stored record whose key and whole-number value pass: a hand-edited store cannot break a drawing. */
const wholeNumbers = (raw: unknown, key: RegExp, high: number): Record<string, number> =>
  Object.fromEntries(
    Object.entries(typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : {}).filter(
      ([k, n]) => key.test(k) && Number.isInteger(n) && (n as number) >= 0 && (n as number) <= high,
    ),
  ) as Record<string, number>

/** Loads what the store holds into the session's atoms. Called first by the one session.start hook. */
export async function loadState($: EngineInterface): Promise<void> {
  const look = loadLook(await $.store.get('look'))
  await update($, lookAtom, () => look)
  const styles = wholeNumbers(await $.store.get('blockStyles'), /^[a-z0-9-]{1,32}$/, 2)
  await update($, stylesAtom, () => styles)
  const quality = wholeNumbers(await $.store.get('bgQuality'), /^live-[a-z]{1,24}$/, 4)
  await update($, qualityAtom, () => quality)
}
