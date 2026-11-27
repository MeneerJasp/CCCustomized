import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Look } from '../types'
import { loadLook } from './look'

// The values drawings read. Shape tags decline what an older version stored after a reload.
const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })
const stylesAtom = atom({ plugin: 'cccustomized', key: 'blockStyles' } as const, {} as Record<string, number>)

/** Loads what the store holds into the session's atoms. Called first by the one session.start hook. */
export async function loadState($: EngineInterface): Promise<void> {
  const look = loadLook(await $.store.get('look'))
  await update($, lookAtom, () => look)
  // Each block's style: whole numbers 0 to 2 only, so a hand-edited store cannot break a card.
  const raw = await $.store.get('blockStyles')
  const styles = Object.fromEntries(
    Object.entries(typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : {}).filter(([, n]) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 2),
  ) as Record<string, number>
  await update($, stylesAtom, () => styles)
}
