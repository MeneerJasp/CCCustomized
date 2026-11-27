import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import type { Block, Look, LookBackdrop, Others } from '../types'
import { removeBlock } from './blocks'
import { setEditing } from './edit'
import { DASHBOARD } from './layout'
import { loadLook, validateLook } from './look'
import { THEMES } from './library'
import { SCENE_ALT, SCENES } from './scenes'
import { type ApplyResult, applyAndSave, applyLook, controlledBy } from './theme'

// /customize: presets, background, font and size for people who'd rather click than ask Claude.
// Every pick goes through the same checks and coexistence rules as the look tool.

export const CUSTOMIZE = 'cccustomized-customize'

const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })
const othersAtom = atom({ plugin: 'cccustomized', key: 'others' } as const, null as Others)
const pendingAtom = atom({ plugin: 'cccustomized', key: 'pending' } as const, false)
const blocksAtom = atom({ plugin: 'cccustomized', key: 'blocks' } as const, [] as Block[], { shape: 'blocks-1' })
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
const ATTR_NAMES: Record<string, string> = {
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
  const result = await applyAndSave($, isEmpty ? null : checked.value)
  await update($, noticeAtom, () => describe(result, 'Applied.'))
}

async function applyNow($: EngineInterface): Promise<void> {
  const result = await applyLook($, loadLook(await $.store.get('look')), { force: true })
  await update($, noticeAtom, () => describe(result, 'Applied now.'))
}

async function resetLook($: EngineInterface): Promise<void> {
  const result = await applyAndSave($, null)
  await update($, noticeAtom, () => describe(result, 'Your look is removed.'))
}

async function openLayoutEditor($: EngineInterface): Promise<void> {
  await $.ui.open({ id: DASHBOARD, title: 'Dashboard' })
  await $.store.set('dashboardOpen', true)
  await setEditing($, true)
}

/** Session start step: the /customize command. */
export async function startCustomize($: EngineInterface): Promise<void> {
  await $.command.register({ name: 'customize', description: 'Change the look of the app and manage dashboard blocks' })
}

export function registerCustomize(on: On): void {
  on('command.run', { command: 'customize' }, async $ => {
    await $.ui.open({ id: CUSTOMIZE, title: 'Customize', focus: true, closeOnEscape: true })
    return { text: 'Customize opened. You can also just ask Claude to change the look.' }
  }).catch(() => ({ text: 'cccustomized: Customize could not open.' }))

  on('ui.render', { component: 'Pane', requestId: CUSTOMIZE }, async ($, e) => {
    const { Box, Text, Button, Select } = $.ui.resolve(e) as Record<string, any>
    const look = await read($, lookAtom)
    const owners = controlledBy(await read($, othersAtom))
    const isPending = await read($, pendingAtom)
    const blocks = await read($, blocksAtom)
    const notice = await read($, noticeAtom)
    const text = look?.style?.Text as Rule | undefined
    const font = (text?.fontFamily as string[] | undefined)?.[0] ?? 'default'
    const size = typeof text?.fontSize === 'number' ? String(text.fontSize) : 'default'
    return (
      <Box flexDirection="column" gap={1}>
        <Text dimColor>Pick below, or just ask Claude, for example "make it look like a rainy evening".</Text>
        {owners.length > 0 && (
          <Text dimColor>
            {owners.map(o => `${ATTR_NAMES[o.attr] ?? o.attr} set by ${o.plugin}`).join(' · ')}. Yours fills in the rest.
          </Text>
        )}
        <Select
          key="preset"
          label="Colours"
          value={look?.preset ?? 'none'}
          options={[{ label: "The app's own", value: 'none' }, ...THEMES.map(t => ({ label: t.name, value: t.id }))]}
          onSelect={(value: string) => pick($, l => (value === 'none' ? without(l, 'preset') : { ...l, preset: value }))}
        />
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
        {notice !== null && <Text>{notice}</Text>}
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {isPending && <Button key="apply-now" label="Apply now" variant="primary" onPress={() => applyNow($)} />}
          <Button key="edit-layout" label="Edit layout" onPress={() => openLayoutEditor($)} />
          <Button key="reset" label="Reset look" onPress={() => resetLook($)} />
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
  })
}
