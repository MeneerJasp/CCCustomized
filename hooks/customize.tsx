import { update, atom } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Block, Look, LookBackdrop } from '../types'
import { removeBlock } from './blocks'
import { setEditing } from './edit'
import { DASHBOARD } from './layout'
import { loadLook, validateLook } from './look'
import { SCENE_ALT, SCENES } from './scenes'
import { setStrip } from './strip'
import { changeLook } from './studio-state'
import type { ApplyResult } from './theme'

// The studio's "More" row: background, font and text size pickers, Apply now, Edit layout, Reset, and the
// blocks list. Each gets a proper editor of its own later; until then they stay here, working.

const noticeAtom = atom({ plugin: 'cccustomized', key: 'notice' } as const, null as string | null)

const BACKGROUNDS: Record<string, { label: string; backdrop?: LookBackdrop }> = {
  none: { label: "The app's own" },
  wash: { label: 'Soft wash (follows light and dark)', backdrop: { gradient: { stops: ['surface-0', 'surface-2'], angle: 180 } } },
  glow: { label: 'Accent glow', backdrop: { gradient: { stops: ['bg-accent', 'surface-0'], shape: 'radial' } } },
  ...Object.fromEntries(Object.keys(SCENES).map(scene => [scene, { label: `Animated: ${SCENE_ALT[scene]}`, backdrop: { scene } }])),
}
const FONTS = ['sans', 'serif', 'mono', 'code', 'cursive'] as const
const SIZES = ['13', '15', '17', '20'] as const
const FONT_PARTS = ['Text', 'Heading', 'UserMessage', 'AssistantMessage'] as const
export const ATTR_NAMES: Record<string, string> = {
  backdrop: 'Background',
  colors: 'Colours',
  style: 'Message style',
  sound: 'Sound',
  overrideColorScheme: 'Light or dark',
}

type Rule = Record<string, unknown>
type Style = Record<string, Rule | Rule[]>

const without = (look: Look, key: keyof Look): Look => {
  const { [key]: _gone, ...rest } = look
  return rest as Look
}
const withStyle = (look: Look, style: Style): Look => {
  const kept = Object.fromEntries(Object.entries(style).filter(([, rule]) => Array.isArray(rule) || Object.keys(rule).length > 0))
  return Object.keys(kept).length > 0 ? { ...look, style: kept } : without(look, 'style')
}
const setFont = (rule: Rule, font: string | null): Rule => {
  const { fontFamily: _old, ...rest } = rule
  return font === null ? rest : { ...rest, fontFamily: [font] }
}

export const withFont = (look: Look, font: string | null): Look => {
  const style = { ...((look.style ?? {}) as Style) }
  for (const part of FONT_PARTS) {
    const rule = style[part]
    style[part] = Array.isArray(rule) ? rule.map(r => setFont(r, font)) : setFont(rule ?? {}, font)
  }
  return withStyle(look, style)
}

export const withSize = (look: Look, size: number | null): Look => {
  const style = { ...((look.style ?? {}) as Style) }
  const { fontSize: _size, lineHeight: _line, ...text } = (style.Text ?? {}) as Rule
  style.Text = size === null ? text : { ...text, fontSize: size, lineHeight: Math.min(48, Math.round(size * 1.5)) }
  return withStyle(look, style)
}

const backgroundOf = (look: Look | null): string => {
  const backdrop = look?.backdrop
  if (backdrop === undefined) return 'none'
  if ('scene' in backdrop && backdrop.scene in SCENES) return backdrop.scene
  const found = Object.entries(BACKGROUNDS).find(([, b]) => JSON.stringify(b.backdrop) === JSON.stringify(backdrop))
  return found?.[0] ?? 'none'
}

const describe = (result: ApplyResult, done: string): string =>
  'error' in result
    ? `Not applied: ${result.error}`
    : result.applied
      ? `${done}${result.dropped.length > 0 ? ` (this app version can't use ${result.dropped.join(' and ')})` : ''}`
      : `Saved. ${result.by} is drawing an animated background, so this shows from the next session. Apply now replaces ${result.by}'s background.`

/** One pick: change the stored look, check it, apply it under the coexistence rules, and say what happened. */
async function pick($: EngineInterface, change: (look: Look) => Look): Promise<void> {
  const current = loadLook(await $.store.get('look')) ?? { v: 1 }
  const checked = validateLook(change(current))
  if (!checked.ok) {
    await update($, noticeAtom, () => `Not applied: ${checked.error}`)
    return
  }
  const isEmpty = Object.keys(checked.value).length === 1
  const result = await changeLook($, isEmpty ? null : checked.value)
  await update($, noticeAtom, () => describe(result, 'Applied.'))
}

async function applyNow($: EngineInterface): Promise<void> {
  const result = await changeLook($, loadLook(await $.store.get('look')), { force: true })
  await update($, noticeAtom, () => describe(result, 'Applied now.'))
}

async function resetLook($: EngineInterface): Promise<void> {
  const result = await changeLook($, null)
  await update($, noticeAtom, () => describe(result, 'Your look is removed.'))
}

async function openLayoutEditor($: EngineInterface): Promise<void> {
  await $.ui.open({ id: DASHBOARD, title: 'Dashboard' })
  await $.store.set('dashboardOpen', true)
  await setEditing($, true)
}

type El = Record<string, any>

/** The More row. A plain call: the engine keeps $ out of props. */
export function moreRow($: EngineInterface, el: El, look: Look | null, isPending: boolean, blocks: Block[], isStripOn: boolean) {
  const { Box, Text, Button, Select } = el
  const text = look?.style?.Text as Rule | undefined
  const font = (text?.fontFamily as string[] | undefined)?.[0] ?? 'default'
  const size = typeof text?.fontSize === 'number' ? String(text.fontSize) : 'default'
  return (
    <Box flexDirection="column" gap={1}>
      <Text bold>More</Text>
      <Select
        key="background"
        label="Background"
        value={backgroundOf(look)}
        options={Object.entries(BACKGROUNDS).map(([value, b]) => ({ label: b.label, value }))}
        onSelect={(value: string) => pick($, l => (BACKGROUNDS[value]?.backdrop ? { ...l, backdrop: BACKGROUNDS[value].backdrop } : without(l, 'backdrop')))}
      />
      <Select
        key="font"
        label="Font"
        value={font}
        options={[{ label: "The app's own", value: 'default' }, ...FONTS.map(f => ({ label: f, value: f }))]}
        onSelect={(value: string) => pick($, l => withFont(l, value === 'default' ? null : value))}
      />
      <Select
        key="size"
        label="Text size"
        value={size}
        options={[{ label: "The app's own", value: 'default' }, ...SIZES.map(s => ({ label: `${s} pt`, value: s }))]}
        onSelect={(value: string) => pick($, l => withSize(l, value === 'default' ? null : Number(value)))}
      />
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {isPending && <Button key="apply-now" label="Apply now" variant="primary" onPress={() => applyNow($)} />}
        <Button key="edit-layout" label="Edit layout" onPress={() => openLayoutEditor($)} />
        <Button key="reset" label="Reset look" onPress={() => resetLook($)} />
        <Button key="strip-toggle" label={`Theme strip: ${isStripOn ? 'on' : 'off'}`} onPress={() => setStrip($, !isStripOn)} />
      </Box>
      {blocks.length > 0 && <Text dimColor>Blocks</Text>}
      {blocks.map(b => (
        <Box key={`row-${b.id}`} flexDirection="row" gap={1}>
          <Text>
            {b.title}
            {b.owner !== 'claude' && b.owner !== 'person' ? <Text dimColor> from {b.owner}</Text> : null}
          </Text>
          <Button key={`rm:${b.id}`} label="Remove" onPress={() => removeBlock($, b.id, 'person')} />
        </Box>
      ))}
    </Box>
  )
}
