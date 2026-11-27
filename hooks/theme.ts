import { atom, read, update } from 'claude-code'
import type { EngineInterface, On, ThemeSetArgs } from 'claude-code'

import type { Look, Others } from '../types'
import { buildTheme, loadLook } from './look'

// One theme stands per session and the last set wins. These rules keep ours and another mod's together:
// their attributes win where they name one, ours fill the gaps, and we never re-send their scene
// (a scene belongs to whoever made the call, so re-sending it under our name would blank it).

const SELF = 'cccustomized'
const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })
const othersAtom = atom({ plugin: 'cccustomized', key: 'others' } as const, null as Others)
const pendingAtom = atom({ plugin: 'cccustomized', key: 'pending' } as const, false)

export type ApplyResult =
  | { applied: true; dropped: string[] }
  | { applied: false; pending: true; by: string }
  | { applied: false; error: string }

type Args = Record<string, unknown>

const hasScene = (args: Args | undefined): boolean => {
  const backdrop = args?.backdrop
  return typeof backdrop === 'object' && backdrop !== null && 'scene' in backdrop
}

/** Our theme args for a look, or the error that stops it. Null look: no args. */
const ourArgs = (look: Look | null): { args: Args } | { error: string } => {
  if (look === null) return { args: {} }
  const built = buildTheme(look)
  return built.ok ? { args: built.value.args as Args } : { error: built.error }
}

/** Sets args, dropping sound then style if this build refuses them. */
async function setWithFallback($: EngineInterface, args: Args): Promise<string[]> {
  const dropped: string[] = []
  let attempt = { ...args }
  for (;;) {
    try {
      await $.theme.set(attempt as ThemeSetArgs)
      return dropped
    } catch (error) {
      const next = 'sound' in attempt ? 'sound' : 'style' in attempt ? 'style' : undefined
      if (next === undefined) throw error
      const { [next]: _gone, ...rest } = attempt
      attempt = rest
      dropped.push(next)
      if (Object.keys(attempt).length === 0) return dropped
    }
  }
}

/**
 * Applies a look (null: ours removed) under the coexistence rules. Never calls $.theme.set from a
 * theme.set hook, so another mod that re-sets its theme cannot loop with us.
 */
export async function applyLook($: EngineInterface, look: Look | null, opts: { force?: boolean } = {}): Promise<ApplyResult> {
  const ours = ourArgs(look)
  if ('error' in ours) return { applied: false, error: ours.error }
  const others = await read($, othersAtom)
  const theirs = others?.args as Args | undefined
  let args: Args
  if (theirs === undefined) {
    args = ours.args
  } else if (!hasScene(theirs)) {
    args = { ...ours.args, ...theirs }
  } else if (!opts.force) {
    await update($, pendingAtom, () => true)
    return { applied: false, pending: true, by: others!.plugin }
  } else {
    const { backdrop: _theirScene, ...rest } = theirs
    args = { ...ours.args, ...rest }
    if (ours.args.backdrop === undefined) delete args.backdrop
  }
  if (Object.keys(args).length === 0) await $.theme.clear()
  const dropped = Object.keys(args).length === 0 ? [] : await setWithFallback($, args)
  await update($, pendingAtom, () => false)
  return { applied: true, dropped }
}

/** Stores a look (null: none) and hands it to the drawings. */
export async function saveLook($: EngineInterface, look: Look | null): Promise<void> {
  if (look === null) await $.store.delete('look')
  else await $.store.set('look', look)
  await update($, lookAtom, () => look)
}

/** Applies a look and stores it only when it was applied or is waiting (pending): a refused look changes nothing. */
export async function applyAndSave($: EngineInterface, look: Look | null, opts: { force?: boolean } = {}): Promise<ApplyResult> {
  const result = await applyLook($, look, opts)
  if (!('error' in result)) await saveLook($, look)
  return result
}

/** Which attributes another mod controls now, for /customize and the look tool. */
export const controlledBy = (others: Others): { attr: string; plugin: string }[] =>
  others === null ? [] : Object.keys(others.args).map(attr => ({ attr, plugin: others.plugin }))

export function registerTheme(on: On): void {
  // Their call: remember it, fill its gaps with ours. Our own calls pass straight through.
  on('theme.set', async ($, e, next) => {
    const by = next.origin.plugin
    if (by === SELF) return next(e)
    const theirs = JSON.parse(JSON.stringify(e)) as Args
    await update($, othersAtom, () => ({ plugin: by, args: theirs }))
    const ours = ourArgs(loadLook(await $.store.get('look')))
    if ('error' in ours) return next(e)
    return next({ ...ours.args, ...theirs } as ThemeSetArgs)
  }).catch(($, e, next) => next(e))

  // Their clear: let it through, forget theirs, and keep our look standing alone.
  on('theme.clear', async ($, e, next) => {
    if (next.origin.plugin === SELF) return next(e)
    const cleared = await next(e)
    await update($, othersAtom, () => null)
    const look = loadLook(await $.store.get('look'))
    if (look !== null) await applyLook($, look)
    return cleared
  }).catch(($, e, next) => next(e))

}

/** At session start: apply what is stored, unless another mod's scene stands (our look already rode its call). */
export async function startTheme($: EngineInterface): Promise<void> {
  const look = loadLook(await $.store.get('look'))
  const others = await read($, othersAtom)
  if (look !== null && !hasScene(others?.args)) await applyLook($, look)
}
