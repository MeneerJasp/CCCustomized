// cccustomized ccc856ceb6d3f54
import type { Register } from 'claude-code'

import { registerBackdrop } from './backdrop'
import { startBlocks } from './blocks'
import { registerCustomize, startCustomize } from './customize'
import { registerDraw, startDraw } from './draw'
import { registerEdit } from './edit'
import { registerSources, startSources } from './sources'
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
    await startTheme($).catch(error => $.ui.log(`cccustomized: theme did not start: ${String(error)}`, { to: 'debug' }))
    await startSources($).catch(error => $.ui.log(`cccustomized: sources did not start: ${String(error)}`, { to: 'debug' }))
    await startDraw($).catch(error => $.ui.log(`cccustomized: dashboard did not start: ${String(error)}`, { to: 'debug' }))
    await startCustomize($).catch(error => $.ui.log(`cccustomized: customize did not start: ${String(error)}`, { to: 'debug' }))
    await refreshStatus($).catch(error => $.ui.log(`cccustomized: status did not start: ${String(error)}`, { to: 'debug' }))
    return done
  })
  registerTheme(on)
  registerTools(on)
  registerSources(on)
  registerDraw(on)
  registerEdit(on)
  registerCustomize(on)
  registerBackdrop(on)
}
