import { atom, update } from 'claude-code'
import type { On } from 'claude-code'

import type { Look } from '../types'
import { loadLook } from './look'

// The values drawings read. Shape tags decline what an older version stored after a reload.
const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })

/** Loads what the store holds into the session's atoms before the other hooks run. */
export function registerState(on: On): void {
  on('session.start', async ($, e, next) => {
    const look = loadLook(await $.store.get('look'))
    await update($, lookAtom, () => look)
    return next(e)
  })
}
