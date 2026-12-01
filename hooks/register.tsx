// cccustomized ccc856ceb6d3f54
import type { Register } from 'claude-code'

import type { Look } from '../types'
import { startAuto } from './auto'
import { registerBackdrop } from './backdrop'
import { startBlocks } from './blocks'
import { registerCommands, startCommands } from './commands'
import { registerDraw, startDraw } from './draw'
import { registerEdit } from './edit'
import { registerSources, startSources } from './sources'
import { startStrip } from './strip'
import { registerStudio, startStudio } from './studio'
import { loadState } from './state'
import { refreshStatus } from './status'
import { registerTheme, startTheme } from './theme'
import { registerTools, startTools } from './tools'

export const register: Register = on => {
  // The engine allows one session.start hook per plugin: it runs every module's start step in order.
  // Each step stands alone: one that fails (say, a host that refuses tool registration) leaves the rest running.
  on('session.start', async ($, e, next) => {
    await loadState($)
    const done = await next(e)
    await startBlocks($).catch(error => $.ui.log(`cccustomized: blocks did not start: ${String(error)}`, { to: 'debug' }))
    await startTools($).catch(error => $.ui.log(`cccustomized: tools did not start: ${String(error)}`, { to: 'debug' }))
    await startSources($).catch(error => $.ui.log(`cccustomized: sources did not start: ${String(error)}`, { to: 'debug' }))
    await startDraw($).catch(error => $.ui.log(`cccustomized: dashboard did not start: ${String(error)}`, { to: 'debug' }))
    await startStudio($).catch(error => $.ui.log(`cccustomized: studio did not start: ${String(error)}`, { to: 'debug' }))
    await startStrip($).catch(error => $.ui.log(`cccustomized: strip did not start: ${String(error)}`, { to: 'debug' }))
    await refreshStatus($).catch(error => $.ui.log(`cccustomized: status did not start: ${String(error)}`, { to: 'debug' }))
    await startCommands($).catch(error => $.ui.log(`cccustomized: commands did not start: ${String(error)}`, { to: 'debug' }))
    // The look to open with: a folder's own, or the usual one shuffled. Undefined when that failed: the stored look.
    const look: Look | null | undefined = await startAuto($).catch(error => {
      $.ui.log(`cccustomized: auto did not start: ${String(error)}`, { to: 'debug' })
      return undefined
    })
    // Last: a converted photo keeps the app busy drawing it and building its shader for about 10 s, and every call to
    // the app waits meanwhile. Earlier, that wait landed in the steps above and the hook overran its 10 s budget.
    await startTheme($, look).catch(error => $.ui.log(`cccustomized: theme did not start: ${String(error)}`, { to: 'debug' }))
    return done
  })
  registerTheme(on)
  registerTools(on)
  registerSources(on)
  registerDraw(on)
  registerEdit(on)
  registerStudio(on)
  registerBackdrop(on)
  registerCommands(on)
}
