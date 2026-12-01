import { expect, test } from 'claude-code/testing'

import { formatSource, gitWords } from '../hooks/format'
import { readSources } from '../hooks/sources'

const USAGE = {
  startedAt: 0,
  context: { window: 200000, tokens: 84000, percent: 42 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: 23 },
    { kind: 'seven_day', percentUsed: 61, resetsAt: '2026-12-01T00:00:00Z' },
  ],
  cost: { usd: 0.8412 },
}

// A stand-in for $ with only the nouns readSources reads.
const fake = (overrides: Record<string, unknown> = {}) =>
  ({
    session: {
      usage: async () => USAGE,
      model: async () => 'claude-opus-5-5',
      turns: async () => 7,
      cwd: async () => '/repo',
    },
    vcs: { detect: async () => ({ vcs: 'git', root: '/repo', branch: 'main' }) },
    clock: { now: async () => Date.UTC(2026, 10, 27, 17, 40) },
    ...overrides,
  }) as never

test('values fill from the session nouns', async () => {
  const v = await readSources(fake(), 3)
  expect(v).toMatchObject({ context: { percent: 42, window: 200000 }, cost: 0.8412, model: 'claude-opus-5-5', branch: 'main', turns: 7, tools: 3 })
  expect(formatSource('context', v)).toEqual({ value: '42%', label: 'context', progress: 0.42 })
  expect(formatSource('cost', v)).toEqual({ value: '$0.84', label: 'session cost' })
  expect(formatSource('limits', v)).toEqual({ value: '5h 23% · 7d 61%', label: 'usage limits', progress: 0.61 })
  expect(formatSource('model', v)).toEqual({ value: 'claude-opus-5-5', label: 'model' })
  expect(formatSource('branch', v)).toEqual({ value: 'main', label: 'branch' })
  expect(formatSource('turns', v)).toEqual({ value: '7', label: 'turns' })
  expect(formatSource('tools', v)).toEqual({ value: '3', label: 'tool calls' })
  expect(formatSource('clock', v).value).toMatch(/^\d{2}:\d{2}$/)
})

test('no repository: branch is null and shows "no repo"', async () => {
  const v = await readSources(fake({ vcs: { detect: async () => null } }), 0)
  expect(v.branch).toBeNull()
  expect(formatSource('branch', v).value).toBe('no repo')
})

test('with a branch block it reads the git copy: files changed, new, in conflict and commits to push', async () => {
  const detect = async () => ({ vcs: 'git', root: '/repo', branch: 'main' })
  const asked: string[] = []
  const status = async (e: { path: string }) => {
    asked.push(e.path)
    return {
      changes: [
        { path: 'a.ts', state: 'modified' },
        { path: 'b.ts', state: 'added' },
        { path: 'c.ts', state: 'deleted' },
        { path: 'd.ts', state: 'untracked' },
        { path: 'e.ts', state: 'conflict' },
      ],
      unpublished: 2,
    }
  }
  const v = await readSources(fake({ vcs: { detect, status } }), 0, true)
  expect(asked).toEqual(['/repo'])
  expect(v.git).toEqual({ changed: 3, untracked: 1, conflicts: 1, unpushed: 2 })
  expect(formatSource('branch', v)).toEqual({ value: 'main', label: '1 conflict · 3 changed · 1 new · 2 to push' })
  // Without a branch block git status isn't run; where the app can't say, the branch shows alone.
  expect((await readSources(fake({ vcs: { detect, status } }), 0)).git).toBeUndefined()
  expect(asked.length).toBe(1)
  const unknown = await readSources(fake({ vcs: { detect, status: async () => ({ unknown: 'not trusted' }) } }), 0, true)
  expect(unknown.git).toBeUndefined()
  expect(formatSource('branch', unknown)).toEqual({ value: 'main', label: 'branch' })
  expect(gitWords({ changed: 0, untracked: 0, conflicts: 0, unpushed: 0 })).toBe('clean, all pushed')
  expect(gitWords({ changed: 0, untracked: 0, conflicts: 2, unpushed: 0 })).toBe('2 conflicts')
})

test('before the first response there is no percent: it shows a dash', async () => {
  const v = await readSources(fake({ session: { usage: async () => ({ ...USAGE, context: { window: 200000 }, rateLimits: [] }), model: async () => 'm', turns: async () => 0, cwd: async () => '/' } }), 0)
  expect(formatSource('context', v)).toEqual({ value: '—', label: 'context' })
  expect(formatSource('limits', v)).toEqual({ value: '—', label: 'usage limits' })
})

test('one failing noun leaves the others filled', async () => {
  const broken = fake({
    session: {
      usage: async () => {
        throw new Error('no ledger')
      },
      model: async () => 'm',
      turns: async () => 2,
      cwd: async () => '/repo',
    },
  })
  const v = await readSources(broken, 0)
  expect(v.context).toBeUndefined()
  expect(v).toMatchObject({ model: 'm', turns: 2, branch: 'main' })
  expect(formatSource('cost', v).value).toBe('—')
})

// The running parts (tool count at the end of each turn, the one-minute clock) are tested in draw.test.tsx,
// through the number a block shows: the test engine has no $.state to read them back directly.
