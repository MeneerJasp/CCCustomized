import type { Register } from 'claude-code'

// A code block: a tiny mod that works something out and shows it in the CCCustomized dashboard.
// Edit the three marked parts below; the rest can stay. CCCustomized checks everything this sends,
// and this mod can only change the blocks it made (at most 8).
//
// Everything lives inside the start hook on purpose: Claude Code hands `$` (the engine) to hooks,
// and only code inside them may use it.

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const done = await next(e)

    // ── 1. The block: id (a-z, 0-9, -), title, and layout: stat, list, progress or text. ──
    const block = { id: 'my-block', title: 'My block', layout: 'stat', source: 'manual' }

    // ── 2. How often it refreshes. ──
    const everyMs = 5 * 60_000

    // ── 3. What it shows: for stat { value, label }, list { items }, progress { progress: 0–1, label },
    //       text { text } (Markdown). This example shows how many turns this session has had.
    //       This is your own code: it can use any $ noun Claude Code offers (files, commands, the
    //       network). Keep it to what the block needs. ──
    const read = async () => ({ value: String(await $.session.turns()), label: 'turns so far' })

    const tool = 'mcp__cccustomized__blocks'
    const push = async () => {
      await $.tool.call({ tool, action: 'set_data', id: block.id, data: await read() } as never)
    }
    let tries = 0
    const setUp = async (): Promise<void> => {
      // CCCustomized registers its tool when its own session start runs, which may be after this one.
      const made = await $.tool.call({ tool, action: 'upsert', block } as never).catch(() => undefined)
      if (made === undefined) {
        tries += 1
        if (tries < 6) $.clock.after(tries * 2000, () => void setUp())
        return
      }
      await push()
      $.clock.every(everyMs, () => void push())
    }
    $.clock.after(1000, () => void setUp())
    return done
  })
}
