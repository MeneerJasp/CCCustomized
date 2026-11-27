import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Look } from '../types'
import { loadLook } from './look'

// The values drawings read. Shape tags decline what an older version stored after a reload.
const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })

/** Loads what the store holds into the session's atoms. Called first by the one session.start hook. */
export async function loadState($: EngineInterface): Promise<void> {
  const look = loadLook(await $.store.get('look'))
  await update($, lookAtom, () => look)
}
