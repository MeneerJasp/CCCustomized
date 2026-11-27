import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import type { Look, Others } from '../types'
import { loadLook, mergeLook, validateLook } from './look'
import { PRESETS } from './presets'
import { SCENES } from './scenes'
import { applyLook, type ApplyResult, controlledBy } from './theme'

const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })
const othersAtom = atom({ plugin: 'cccustomized', key: 'others' } as const, null as Others)
const pendingAtom = atom({ plugin: 'cccustomized', key: 'pending' } as const, false)

/** 'claude' for the model's own calls (the engine raised them), else the calling mod's name. */
export const callerOf = (next: { origin: { plugin: string } }): string =>
  next.origin.plugin === 'engine' ? 'claude' : next.origin.plugin

type ToolAnswer = { result: string } | { isError: true; result: string }
export const answer = (value: unknown): ToolAnswer => ({
  result: typeof value === 'string' ? value : JSON.stringify(value, null, 1),
})
export const refuse = (text: string): ToolAnswer => ({ isError: true, result: `cccustomized: ${text}` })

const SCENE_NAMES = [...Object.keys(SCENES), 'ccc-custom']

const LOOK_DESCRIPTION = `Change how the Claude app looks: colours, background, conversation fonts and message boxes. Everything is checked before it is applied; a refused value names its field and the allowed range, and the current look stays.

Actions:
- {"action":"get"}: the stored look, preset and scene names, which attributes another visual mod controls, and whether a change is pending.
- {"action":"set","look":{...},"merge":true}: merge into the stored look (merge:false replaces it) and apply.
- {"action":"reset"}: remove this look (another mod's look stays).
- {"action":"apply_now"}: apply a pending look now, replacing another mod's animated background.

Look fields (all optional except v):
- v: 1
- preset: ${Object.keys(PRESETS).join(' | ')} (a base; other fields override it)
- colors: { label, roles: {accent,danger,success,warning,pro: "#rrggbb"}, light|dark: { anchors: {surface-0..surface-3, text-primary, text-secondary, text-muted: "#rrggbb"}, git: {added,removed,modified,merged,closed,conflicting,draft} }, only: light|dark, codeTheme: {light,dark}, contrast: "more" }. surface-0 is the page and the darkest surface in both modes; text-primary needs strong contrast or Desktop won't paint the palette.
- backdrop: exactly one of {color}, {gradient}, {vector}, or {scene: ${SCENE_NAMES.join(' | ')}, glass: {blur 0–64, opacity 0–1, tint "#rrggbb"} | false}. ccc-custom needs svg: pure vector SVG text (max 131072 chars; no images, scripts, links, url() except url(#id), fonts or data). Animate with slow CSS in its own <style>.
- style: parts Text, Heading (type only), UserMessage, AssistantMessage (type, box, rotate; one rule or a list of up to 4), ToolUse (box, color, fontFamily). Type: color, fontFamily ["sans"|"serif"|"mono"|"code"|"cursive"], fontSize 11–28, fontWeight regular|medium|semibold|bold, italic, letterSpacing −1–4, lineHeight 12–48 (≥ fontSize). Box: backgroundColor, fill, radius 0–64 (or four), borderColor, borderWidth 0–8, shadow {x,y,blur,color}|"none", padding 0–48 (paddingX/Y/Top/Right/Bottom/Left). rotate −3–3.
- sound: ThemeSound (ambience and cues); overrideColorScheme: light|dark.
Colours are "#rrggbb", "#rrggbbaa" or a theme colour name (surface-1, text-primary, ...).

Only the conversation's text can change font; the session list, menus and message box keep the app's look. Fonts are the five generic families.`

const LOOK_SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['get', 'set', 'reset', 'apply_now'] },
    look: { type: 'object' },
    merge: { type: 'boolean' },
    force: { type: 'boolean' },
  },
  required: ['action'],
}

/** Registers the tools. Called from the one session.start hook. */
export async function startTools($: EngineInterface): Promise<void> {
  await $.tool.register({ name: 'look', description: LOOK_DESCRIPTION, inputSchema: LOOK_SCHEMA })
}

async function saveLook($: EngineInterface, look: Look | null): Promise<void> {
  if (look === null) await $.store.delete('look')
  else await $.store.set('look', look)
  await update($, lookAtom, () => look)
}

const say = (result: Exclude<ApplyResult, { error: string }>, done: string): string =>
  result.applied
    ? `${done}${result.dropped.length > 0 ? ` This app version can't use ${result.dropped.join(' and ')}; the rest is applied.` : ''}`
    : `Saved. ${result.by} is drawing an animated background now, so this shows from the next session start. Call {"action":"apply_now"} to replace ${result.by}'s background now.`

export function registerTools(on: On): void {
  on('tool.run', { tool: 'mcp__cccustomized__look' as never }, async ($, e, next) => {
    if (callerOf(next) !== 'claude') {
      return refuse('only Claude can change the look; a code block may use the blocks tool.')
    }
    const input = e as unknown as { action?: unknown; look?: unknown; merge?: unknown; force?: unknown }
    switch (input.action) {
      case 'get':
        return answer({
          look: loadLook(await $.store.get('look')),
          presets: Object.keys(PRESETS),
          scenes: SCENE_NAMES,
          controlledBy: controlledBy(await read($, othersAtom)),
          pending: await read($, pendingAtom),
        })
      case 'set': {
        const given = validateLook(input.look)
        if (!given.ok) return refuse(`look.${given.error}`)
        const stored = loadLook(await $.store.get('look'))
        const merged = input.merge === false || stored === null ? given.value : mergeLook(stored, given.value)
        const checked = validateLook(merged)
        if (!checked.ok) return refuse(`look.${checked.error}`)
        const result = await applyLook($, checked.value)
        if ('error' in result) return refuse(result.error)
        await saveLook($, checked.value)
        return answer(say(result, 'Applied.'))
      }
      case 'reset': {
        const result = await applyLook($, null, { force: input.force === true })
        if ('error' in result) return refuse(result.error)
        await saveLook($, null)
        return answer(say(result, 'Your look is removed.'))
      }
      case 'apply_now': {
        const result = await applyLook($, loadLook(await $.store.get('look')), { force: true })
        if ('error' in result) return refuse(result.error)
        return answer(say(result, 'Applied now.'))
      }
      default:
        return refuse('action: one of get, set, reset, apply_now')
    }
  }).catch(() => refuse('internal error; the look was not changed.'))
}
