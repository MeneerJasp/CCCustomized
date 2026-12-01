import { atom, read } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import type { Others, Place } from '../types'
import { hasFullRights, loadBlocks, MAX_BLOCKS, MAX_PER_MOD, removeBlock, setBlockData, upsertBlock } from './blocks'
import { EXAMPLE_BLOCKS, EXAMPLE_LOOKS } from './examples'
import { LOOKS } from './looks'
import { PLACES, validateLayout } from './layout'
import { loadLook, mergeLook, validateLook } from './look'
import { FAMILIES, FAMILY_NAMES, THEMES } from './library'
import { applyRef, changeLook, lookFor, readStudio } from './studio-state'
import { keepMyScene, readMyScenes } from './mine'
import { parseWeather, WEATHERS, withBirds, withWeather } from './backdrop'
import { BACKGROUNDS } from './scene-library'
import { checkSceneSvg, isPhoto, MAX_SVG } from './scenes'
import { applyAndSave, applyLook, type ApplyResult, controlledBy } from './theme'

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

const LOOK_DESCRIPTION = `Change how the Claude app looks: colours, background, conversation fonts and message boxes. Values are checked first; a refusal names the field and range, and the current look stays.

Actions:
- {"action":"get"}: the stored look, theme names, the background library and My backgrounds, ready-made looks (a whole mood: theme, Live background and type; set one's look to apply it), example looks, which attributes another visual mod controls, and whether a change is pending.
- {"action":"set","look":{...},"merge":true}: merge into the stored look (merge:false replaces it) and apply.
- {"action":"reset"}: remove this look (another mod's look stays).
- {"action":"apply_now"}: apply a pending look now, replacing another mod's animated background.

Look fields (all optional except v):
- v: 1
- preset: one of the 34 themes (both light and dark): ${FAMILIES.map(f => `${FAMILY_NAMES[f]}: ${THEMES.filter(t => t.family === f).map(t => t.id).join(', ')}`).join('; ')}.
- seed: "#rrggbb", a whole theme (both modes) made from that one colour. Use preset or seed, not both; colors then fine-tunes on top.
- colors: { label, roles: {accent,danger,success,warning,pro: "#rrggbb"}, light|dark: { anchors: {surface-0..surface-3, text-primary, text-secondary, text-muted: "#rrggbb"}, git: {added,removed,modified,merged,closed,conflicting,draft} }, only: light|dark, codeTheme: {light,dark}, contrast: "more" }. surface-0 is the page and the darkest surface in both modes; text-primary needs strong contrast or Desktop won't paint the palette.
- backdrop: exactly one of {color}, {gradient}, {vector}, or {scene, glass: {blur 0–64, opacity 0–1, tint "#rrggbb"} | false}. scene: a library scene (${BACKGROUNDS.filter(b => 'scene' in b.backdrop).map(b => b.id).join(', ')}, as ccc-<id>) or ccc-custom.
- To make the person a background ("make me an animated background of ..."): scene "ccc-custom", name (a few words), svg: pure vector SVG (max 131072 chars; no images, scripts, links, url() except url(#id), fonts or data), viewBox with preserveAspectRatio="xMidYMid slice", slow CSS animation (10 s or more a cycle, nothing flashing) in its own <style>, a light version via @media (prefers-color-scheme: light), finished-looking when still, subjects off the centre and the bottom. It is kept in their My backgrounds; backdrop {mine: id} puts one back. A photo file: the cccustomized photo-background skill converts it to an .svg; give that path as svgFile in place of svg (this tool reads it; never read or paste it), with a name. A photo can have weather and gulls: backdrop {weather: "${WEATHERS.join('|')} [light|heavy] [working]" or "none" (working: only while you work), birds: 0–16}; alone: the photo in use. Videos: redraw what they show as vector shapes.
- style: parts Text, Heading (type only), UserMessage, AssistantMessage (type, box, rotate; one rule or a list of up to 4), ToolUse (box, color, fontFamily). Type: color, fontFamily ["sans"|"serif"|"mono"|"code"|"cursive"], fontSize 11–28, fontWeight regular|medium|semibold|bold, italic, letterSpacing −1–4, lineHeight 12–48 (≥ fontSize). Box: backgroundColor, fill, radius 0–64 (or four), borderColor, borderWidth 0–8, shadow {x,y,blur,color}|"none", padding 0–48 (paddingX/Y/Top/Right/Bottom/Left). rotate −3–3.
- sound: ThemeSound (ambience and cues); overrideColorScheme: light|dark.
Colours are "#rrggbb", "#rrggbbaa" or a theme colour name (surface-1, text-primary, ...).

Fonts change only the conversation's text, in the five generic families; menus and the message box keep the app's.`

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

const BLOCKS_DESCRIPTION = `Add, change and remove dashboard blocks. A block is data, not code: a title, a layout and where its content comes from. Content is checked before it is shown.

Actions:
- {"action":"get"}: the blocks, where each is placed, and example blocks.
- {"action":"upsert","block":{...},"place":"dashboard"}: add or replace a block; place is dashboard (sidebar), float (a second panel; floating where the app supports it), band (one row above the message box) or status (the status line).
- {"action":"set_data","id":"...","data":{...}}: update a manual block's content (cheap; use this for refreshes).
- {"action":"remove","id":"..."}

Block: { id: 1–32 of a-z 0-9 -, title: ≤64 chars, layout: stat | list | progress | text, source, data?, perProject? }
- source: context (context-window fill), limits (5-hour and weekly usage), cost (session cost), model, branch (the git branch, with files changed and commits to push), turns, tools (tool calls this session), clock (updates each minute), weather (the weather now and today in the person's town, every 20 minutes; they set the town with /weather town <name>), or manual (content you supply).
- data (manual only): stat {value ≤64, label ≤64}; list {items: ≤20 × ≤200 chars}; progress {progress 0–1, label}; text {text: Markdown ≤2000 chars}.
- perProject: true keeps a manual block's data separately for each project folder (for example open PRs per repository).
At most ${MAX_BLOCKS} blocks. To fill a manual block, gather the information with your normal tools first, then set_data.`

const BLOCKS_SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['get', 'upsert', 'remove', 'set_data'] },
    block: { type: 'object' },
    place: { type: 'string', enum: [...PLACES] },
    id: { type: 'string' },
    data: { type: 'object' },
  },
  required: ['action'],
}

/** Registers the tools. Called from the one session.start hook. */
export async function startTools($: EngineInterface): Promise<void> {
  await $.tool.register({ name: 'look', description: LOOK_DESCRIPTION, inputSchema: LOOK_SCHEMA })
  await $.tool.register({ name: 'blocks', description: BLOCKS_DESCRIPTION, inputSchema: BLOCKS_SCHEMA })
}

/**
 * A drawing given as a file (backdrop.svgFile, an .svg the photo converter made), read in as backdrop.svg, so Claude
 * never has to paste its 125,000 characters. Only .svg files are read, only for Claude's own calls, and what is
 * read is checked like any drawing before it is used. The converter's drawing for phones, saved beside it as
 * "<name> phone.svg", goes with it as backdrop.phone when it is there and checks out.
 */
async function readSvgFile($: EngineInterface, look: unknown): Promise<{ look: unknown } | { error: string }> {
  const backdrop = typeof look === 'object' && look !== null ? (look as { backdrop?: unknown }).backdrop : undefined
  if (typeof backdrop !== 'object' || backdrop === null || !('svgFile' in backdrop)) return { look }
  const { svgFile, ...rest } = backdrop as Record<string, unknown>
  if (typeof svgFile !== 'string' || !/\.svg$/i.test(svgFile)) return { error: 'look.backdrop.svgFile: the path of an .svg file' }
  if ('svg' in rest) return { error: 'look.backdrop: svg or svgFile, not both' }
  const stat = await $.fs.stat(svgFile).catch(() => undefined)
  if (stat?.kind !== 'file') return { error: `look.backdrop.svgFile: no file at ${svgFile}` }
  // A UTF-8 character is at most 4 bytes; the length check after reading is the real one.
  if (stat.size > MAX_SVG * 4) return { error: `look.backdrop.svgFile: svg text of at most ${MAX_SVG} characters` }
  const svg = await $.fs.read(svgFile).catch(() => undefined)
  if (svg === undefined) return { error: `look.backdrop.svgFile: could not read ${svgFile}` }
  const phoneFile = svgFile.replace(/\.svg$/i, ' phone.svg')
  const phoneStat = await $.fs.stat(phoneFile).catch(() => undefined)
  const phone = phoneStat?.kind === 'file' && phoneStat.size <= MAX_SVG * 4 ? await $.fs.read(phoneFile).catch(() => undefined) : undefined
  const withPhone = phone !== undefined && !('phone' in rest) && checkSceneSvg(phone) === null ? { phone } : {}
  return { look: { ...(look as object), backdrop: { ...rest, ...withPhone, svg } } }
}

/**
 * A background of My backgrounds by id or name (backdrop.mine), and weather and gulls for a photo (backdrop.weather,
 * backdrop.birds), written into its drawing: that one, the one given, or the photo in use when the backdrop gives
 * none. `was` is the stored drawing they change, so My backgrounds keeps one entry.
 */
async function readExtras($: EngineInterface, look: unknown): Promise<{ look: unknown; was?: string } | { error: string }> {
  const backdrop = typeof look === 'object' && look !== null ? (look as { backdrop?: unknown }).backdrop : undefined
  if (typeof backdrop !== 'object' || backdrop === null || !('weather' in backdrop || 'birds' in backdrop || 'mine' in backdrop)) return { look }
  const { weather, birds, mine, ...rest } = backdrop as Record<string, unknown>
  const spec = typeof weather === 'string' && weather !== 'none' ? parseWeather(weather) : undefined
  if (weather !== undefined && weather !== 'none' && spec === undefined) return { error: `look.backdrop.weather: one of ${WEATHERS.join(', ')}, with light or heavy and working if wanted, or none` }
  if (birds !== undefined && !(typeof birds === 'number' && Number.isInteger(birds) && birds >= 0 && birds <= 16)) return { error: 'look.backdrop.birds: a whole number from 0 to 16' }
  const given = typeof rest.svg === 'string' ? rest.svg : undefined
  let saved: { name: string; svg: string; phone?: string } | undefined
  if (mine !== undefined) {
    const all = await readMyScenes($)
    saved = all.find(m => m.id === mine || m.name.toLowerCase() === String(mine).toLowerCase())
    if (saved === undefined) return { error: `look.backdrop.mine: one of ${all.map(m => `${m.id} (${m.name})`).join(', ') || 'none: My backgrounds is empty'}` }
    if (given !== undefined) return { error: 'look.backdrop: mine or svg, not both' }
  }
  const stored = loadLook(await $.store.get('look'))?.backdrop
  const inUse = stored && 'scene' in stored && stored.scene === 'ccc-custom' ? stored : undefined
  const svg = saved?.svg ?? given ?? inUse?.svg
  if (svg === undefined || ((weather !== undefined || birds !== undefined) && !isPhoto(svg))) return { error: 'look.backdrop: weather and birds go on a converted photo (svgFile, mine, or the photo in use)' }
  let drawn = svg
  if (weather !== undefined) drawn = withWeather(drawn, spec)
  if (birds !== undefined) drawn = withBirds(drawn, birds as number)
  if (given !== undefined) return { look: { ...(look as object), backdrop: { ...rest, svg: drawn } } }
  const phone = saved !== undefined ? saved.phone : inUse?.phone
  return { look: { ...(look as object), backdrop: { scene: 'ccc-custom', name: saved?.name ?? inUse?.name ?? 'My background', ...(phone !== undefined ? { phone } : {}), ...rest, svg: drawn } }, was: svg }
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
          themes: THEMES.map(t => ({ id: t.id, name: t.name, family: t.family })),
          mine: (await readStudio($)).mine,
          backgrounds: BACKGROUNDS.map(b => ({ name: b.name, group: b.group, backdrop: b.backdrop })),
          myBackgrounds: (await readMyScenes($)).map(m => ({ id: m.id, name: m.name })),
          controlledBy: controlledBy(await read($, othersAtom)),
          pending: await read($, pendingAtom),
          looks: LOOKS.map(l => ({ id: l.id, name: l.name, mood: l.tag, look: l.look })),
          examples: EXAMPLE_LOOKS,
        })
      case 'set': {
        const filed = await readSvgFile($, input.look)
        if ('error' in filed) return refuse(filed.error)
        const extra = await readExtras($, filed.look)
        if ('error' in extra) return refuse(extra.error)
        const given = validateLook(extra.look)
        if (!given.ok) return refuse(`look.${given.error}`)
        const ref = given.value.preset !== undefined ? ({ kind: 'library', id: given.value.preset } as const) : given.value.seed !== undefined ? ({ kind: 'seed', seed: given.value.seed } as const) : null
        // A theme on its own goes the studio's way: undoable there, and listed under Recent.
        if (ref !== null && input.merge !== false && Object.keys(given.value).every(key => key === 'v' || key === 'preset' || key === 'seed')) {
          const result = await applyRef($, ref)
          return 'error' in result ? refuse(result.error) : answer(say(result, 'Applied.'))
        }
        const stored = loadLook(await $.store.get('look'))
        // A new preset or seed replaces the stored theme rather than merging with it.
        const base = stored !== null && ref !== null ? lookFor(stored, ref) : stored
        const merged = input.merge === false || base === null ? given.value : mergeLook(base, given.value)
        const checked = validateLook(merged)
        if (!checked.ok) return refuse(`look.${checked.error}`)
        const result = await changeLook($, checked.value)
        if ('error' in result) return refuse(result.error)
        // A background Claude drew is kept in the person's My backgrounds.
        const drawn = checked.value.backdrop
        if (drawn && 'scene' in drawn && drawn.scene === 'ccc-custom' && drawn.svg) {
          // Weather or gulls put on the photo in use change its entry rather than adding another.
          const now = drawn.svg
          if (extra.was !== undefined) await $.store.set('myScenes', (await readMyScenes($)).map(m => (m.svg === extra.was ? { ...m, svg: now } : m)))
          await keepMyScene($, drawn.name ?? 'My background', now, drawn.phone)
        }
        return answer(say(result, 'Applied.'))
      }
      case 'reset': {
        const result = await changeLook($, null, { force: input.force === true })
        if ('error' in result) return refuse(result.error)
        return answer(say(result, 'Your look is removed.'))
      }
      case 'apply_now': {
        const result = await changeLook($, loadLook(await $.store.get('look')), { force: true })
        if ('error' in result) return refuse(result.error)
        return answer(say(result, 'Applied now.'))
      }
      default:
        return refuse('action: one of get, set, reset, apply_now')
    }
  }).catch(() => refuse('internal error; the look was not changed.'))

  // Claude may change any block; a code block (another mod) only the blocks it owns, and sees only those.
  on('tool.run', { tool: 'mcp__cccustomized__blocks' as never }, async ($, e, next) => {
    const caller = callerOf(next)
    const input = e as unknown as { action?: unknown; block?: unknown; place?: unknown; id?: unknown; data?: unknown }
    if (input.place !== undefined && !PLACES.includes(input.place as Place)) return refuse(`place: one of ${PLACES.join(', ')}`)
    switch (input.action) {
      case 'get': {
        const all = loadBlocks(await $.store.get('blocks'))
        const layout = validateLayout(await $.store.get('layout'), all)
        const visible = all.filter(b => hasFullRights(caller) || b.owner === caller)
        return answer({
          blocks: visible.map(b => ({ ...b, place: layout.place[b.id] })),
          limits: { blocks: MAX_BLOCKS, perCodeBlock: MAX_PER_MOD },
          examples: EXAMPLE_BLOCKS,
        })
      }
      case 'upsert': {
        const saved = await upsertBlock($, input.block, caller, input.place as Place | undefined)
        return saved.ok ? answer(`Saved block ${saved.value.id}.`) : refuse(saved.error)
      }
      case 'remove': {
        const removed = await removeBlock($, String(input.id), caller)
        return removed.ok ? answer(`Removed block ${String(input.id)}.`) : refuse(removed.error)
      }
      case 'set_data': {
        const updated = await setBlockData($, String(input.id), input.data, caller)
        return updated.ok ? answer(`Updated block ${updated.value.id}.`) : refuse(updated.error)
      }
      default:
        return refuse('action: one of get, upsert, remove, set_data')
    }
  }).catch(() => refuse('internal error; no block was changed.'))
}
