// cccustomized ccc856ceb6d3f54
import type { Register } from 'claude-code'

import { registerBackdrop } from './backdrop'
import { loadState } from './state'
import { registerTheme, startTheme } from './theme'

export const register: Register = on => {
  // The engine allows one session.start hook per plugin: it runs every module's start step in order.
  on('session.start', async ($, e, next) => {
    await loadState($)
    const done = await next(e)
    await startTheme($)
    return done
  })
  registerTheme(on)
  registerBackdrop(on)
}
