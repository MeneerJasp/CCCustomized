import { expect, test } from 'claude-code/testing'
import type { Register } from 'claude-code'

// Spike 1 and 2 in the kit: what a plugin's hooks see when another plugin calls.
// Inline plugins run in their own environment, so they report through $.ui.log.
const host: Register = on => {
  on('tool.call', { tool: 'mcp__spike-host__spike' }, ($, e, next) => {
    $.ui.log(`tool.call origin=${next.origin.plugin}`)
    return next(e)
  })
  on('tool.run', { tool: 'mcp__spike-host__spike' }, ($, e, next) => {
    $.ui.log(`tool.run origin=${next.origin.plugin}`)
    return { result: 'pong' }
  })
  on('theme.set', ($, e, next) => {
    $.ui.log(`theme.set origin=${next.origin.plugin}`)
    return next(e)
  })
}

const other: Register = on => {
  on('session.start', async ($, e, next) => {
    const done = await next(e)
    const ran = await $.tool.call({ tool: 'mcp__spike-host__spike' } as never)
    $.ui.log(`other got ${JSON.stringify(ran)}`)
    await $.theme.set({ backdrop: { color: '#000000' } })
    return done
  })
}

test(
  'spike: origin seen at tool.call/tool.run and theme.set from another plugin',
  { plugins: [{ name: 'spike-host', register: host }, { name: 'other-mod', register: other }] },
  async ($, on) => {
    const lines: string[] = []
    on('ui.log', (_, e) => { lines.push(String((e as { text?: string }).text ?? JSON.stringify(e))); return { value: undefined } as never })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('tool.call', () => ({ result: 'bottom' }))
    on('theme.set', () => ({ value: { isDrawn: true, requestId: 't' } }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    await $.tool.call({ tool: 'mcp__spike-host__spike' } as never)
    console.log(lines.join('\n'))
    expect(lines.some(l => l.includes('theme.set origin=other-mod'))).toBe(true)
  },
)
