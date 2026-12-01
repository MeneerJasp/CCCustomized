import { atom, read, update } from 'claude-code'
import type { EngineInterface, Timer } from 'claude-code'

import { readAuto } from './auto'

// Celebrations: when a command Claude ran passes its tests, makes a commit or pushes one, rings of gold light roll out
// over a Live background or photo. Every shader draws them while `busy` is above 2, and backdrop.tsx sends 3 while one
// plays; the app eases the light in and out around it.

const cheerAtom = atom({ plugin: 'cccustomized', key: 'cheer' } as const, false)
const cheerOffAtom = atom({ plugin: 'cccustomized', key: 'cheerOff' } as const, null as boolean | null)

/** How long a celebration holds before it settles: with the app's easing, about 2.5 s of light in all. */
const HOLD = 1500

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// What may stand before the command itself: variables set for it, and the tools that run another.
const RUNNER = /^(?:\w+=\S*\s+)*(?:(?:npx|bunx|pnpx|time|timeout\s+\d+\w?)\s+|(?:uv|poetry|pipenv)\s+run\s+|python3?\s+-m\s+)*/
const TESTS =
  /^(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test|pytest|vitest|jest|cargo\s+test|go\s+test|dotnet\s+test|mvn\b.*\btest|(?:\.\/)?gradlew?\s+test|rspec|phpunit|ctest|make\s+(?:test|check)|claude\s+plugin\s+test|deno\s+test|mix\s+test|swift\s+test|node\s+--test)\b/
const GIT = /^git(?:\s+-[Cc]\s+\S+|\s+--?[\w-]+(?:=\S+)?)*\s+(?:commit|push)\b/
// A run that exited cleanly yet failed (its output piped on, say) or did nothing.
const NOT_DONE = /\b[1-9]\d*\s+(?:failed|failing|failures?|errors?)\b|\bFAIL(?:ED)?\b|Everything up-to-date|--dry-run/

/** Whether a command Claude ran, and what it printed, is worth a celebration: tests that passed, a commit, a push that sent something. */
export function worthCheering(input: unknown, response: unknown): boolean {
  if (!isObj(input) || typeof input.command !== 'string' || input.run_in_background === true) return false
  if (isObj(response) && response.interrupted === true) return false
  const command = input.command
  const parts = command.split(/&&|\|\||[;|\n]/).map(part => part.trim().replace(RUNNER, ''))
  if (!parts.some(part => TESTS.test(part) || GIT.test(part))) return false
  const said = isObj(response) ? `${String(response.stdout ?? '')}\n${String(response.stderr ?? '')}` : String(response ?? '')
  return !NOT_DONE.test(`${command}\n${said}`)
}

/** Whether celebrations are on (the default); startAuto reads it at the session's start. */
async function isCheerOn($: EngineInterface): Promise<boolean> {
  let off = await read($, cheerOffAtom)
  if (off === null) {
    off = (await readAuto($)).cheer === false
    const known = off
    await update($, cheerOffAtom, () => known)
  }
  return !off
}

// shortcut: a module-level timer, as the clock's; a reload drops it, and the celebration then holds until the next one.
let ending: Timer | undefined

/** Celebrates: the light rolls out now and settles after HOLD; another meanwhile keeps it a little longer. */
export async function cheer($: EngineInterface): Promise<void> {
  if (!(await isCheerOn($))) return
  if (!(await read($, cheerAtom))) await update($, cheerAtom, () => true)
  ending?.cancel()
  ending = $.clock.after(HOLD, () => {
    ending = undefined
    void update($, cheerAtom, () => false).catch(() => undefined)
  })
}
