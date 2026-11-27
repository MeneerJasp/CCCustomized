// cccustomized cccda2470622419
import { atom, read } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import type { Block, Look, Others } from '../types'
import { ATTR_NAMES, moreRow } from './customize'
import { THEMES } from './library'
import {
  applyDraft,
  applyRef,
  readStudio,
  removeMine,
  saveDraft,
  setDraft,
  surprise,
  toggleFavourite,
  undoLook,
} from './studio-state'
import { controlledBy } from './theme'

// The Theme studio: /customize. Every card applies its theme to the whole app at once; Undo steps back.

export const CUSTOMIZE = 'cccustomized-customize'

const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })
const othersAtom = atom({ plugin: 'cccustomized', key: 'others' } as const, null as Others)
const pendingAtom = atom({ plugin: 'cccustomized', key: 'pending' } as const, false)
const blocksAtom = atom({ plugin: 'cccustomized', key: 'blocks' } as const, [] as Block[], { shape: 'blocks-1' })
const noticeAtom = atom({ plugin: 'cccustomized', key: 'notice' } as const, null as string | null)
const draftAtom = atom({ plugin: 'cccustomized', key: 'draft' } as const, '')

async function applyTypedDraft($: EngineInterface): Promise<void> {
  await applyDraft($, await read($, draftAtom))
}

/** Session start step: the /customize command. */
export async function startStudio($: EngineInterface): Promise<void> {
  await $.command.register({ name: 'customize', description: 'Browse and apply themes, or make one from any colour' })
}

export function registerStudio(on: On): void {
  on('command.run', { command: 'customize' }, async $ => {
    await $.ui.open({ id: CUSTOMIZE, title: 'Themes', focus: true, closeOnEscape: true })
    return { text: 'Themes opened. Press a theme to apply it; Undo takes it back. You can also just ask Claude.' }
  }).catch(() => ({ text: 'cccustomized: the studio could not open.' }))

  on('ui.render', { component: 'Pane', requestId: CUSTOMIZE }, async ($, e) => {
    const el = $.ui.resolve(e) as Record<string, any>
    const { Box, Text, Button, Input } = el
    const look = await read($, lookAtom)
    const notice = await read($, noticeAtom)
    const owners = controlledBy(await read($, othersAtom))
    const { favourites, mine } = await readStudio($)
    return (
      <Box flexDirection="column" gap={1}>
        {notice !== null && <Text>{notice}</Text>}
        {owners.length > 0 && (
          <Text dimColor>
            {owners.map(o => `${ATTR_NAMES[o.attr] ?? o.attr} set by ${o.plugin}`).join(' · ')}. Yours fills in the rest.
          </Text>
        )}
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          <Button key="undo" label="Undo" onPress={() => undoLook($)} />
          <Button key="surprise" label="Surprise me" onPress={() => surprise($)} />
        </Box>
        {THEMES.map(t => (
          <Box key={`card:${t.id}`} flexDirection="row" gap={1}>
            <Button key={`apply:${t.id}`} label={t.name} plain onPress={() => applyRef($, { kind: 'library', id: t.id })} />
            <Button key={`fav:${t.id}`} label={favourites.includes(t.id) ? '★' : '☆'} plain onPress={() => toggleFavourite($, t.id)} />
          </Box>
        ))}
        {mine.map(m => (
          <Box key={`card:${m.id}`} flexDirection="row" gap={1}>
            <Button key={`apply:${m.id}`} label={m.name} plain onPress={() => applyRef($, { kind: 'seed', seed: m.seed, name: m.name })} />
            <Button key={`mine-rm:${m.id}`} label="Remove" plain onPress={() => removeMine($, m.id)} />
          </Box>
        ))}
        <Input key="draft" label="From a colour" placeholder="#d6336c or teal" onInput={(v: string) => setDraft($, v)} onSubmit={(v: string) => applyDraft($, v)} />
        <Box flexDirection="row" gap={1}>
          <Button key="draft-apply" label="Make theme" variant="primary" onPress={() => applyTypedDraft($)} />
          <Button key="draft-save" label="Save to Mine" onPress={() => saveDraft($)} />
        </Box>
        {moreRow($, el, look, await read($, pendingAtom), await read($, blocksAtom))}
      </Box>
    )
  })
}
