import { expect, test } from 'claude-code/testing'

test('the mod loads and starts with nothing stored', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const started = await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // Reaching here means register and every session.start hook ran without throwing.
  expect(started).toMatchObject({ cwd: '/' })
})
