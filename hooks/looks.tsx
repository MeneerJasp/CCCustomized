import type { EngineInterface } from 'claude-code'

import type { Look } from '../types'
import { cover } from './cover'
import { SCENES } from './scenes'
import { changeLook, note, say } from './studio-state'

// Looks: a whole mood in one press. Each sets a theme, a background and the conversation's type together, chosen to
// belong to each other. Undo steps back to the whole look before.

type LookCard = { id: string; name: string; tag: string; look: Look }

const serif = { Text: { fontFamily: ['serif'], fontSize: 16, lineHeight: 25 } }
const bubble = (radius: number) => ({ UserMessage: { backgroundColor: 'surface-2', radius, paddingX: 14, paddingY: 10 } })

export const LOOKS: readonly LookCard[] = [
  { id: 'rainy-evening', name: 'Rainy evening', tag: 'rain on the glass, a book open', look: { v: 1, preset: 'ocean', backdrop: { scene: 'ccc-live-rainglass' }, style: { ...serif, ...bubble(14) } } },
  { id: 'ember-forge', name: 'Ember forge', tag: 'sparks rising, the fire crackling', look: { v: 1, preset: 'rust', backdrop: { scene: 'ccc-live-embers' }, style: { Text: { fontFamily: ['sans'], fontSize: 15, lineHeight: 23 }, ...bubble(6) } } },
  { id: 'night-meadow', name: 'Night meadow', tag: 'fireflies and crickets', look: { v: 1, preset: 'forest', backdrop: { scene: 'ccc-live-swarm' }, style: { ...serif, ...bubble(18) } } },
  { id: 'deep-space', name: 'Deep space', tag: 'stars streaming past, a low hum', look: { v: 1, preset: 'midnight', backdrop: { scene: 'ccc-live-hyperspace' }, style: { Text: { fontFamily: ['sans'], fontSize: 15, lineHeight: 23 }, Heading: { fontFamily: ['mono'] }, ...bubble(4) } } },
  { id: 'northern-lights', name: 'Northern lights', tag: 'curtains of light, a soft chord', look: { v: 1, preset: 'fjord', backdrop: { scene: 'ccc-live-aurora' }, style: { ...serif, ...bubble(16) } } },
  { id: 'snow-cabin', name: 'Snow cabin', tag: 'a blizzard outside, warm inside', look: { v: 1, preset: 'ice', backdrop: { scene: 'ccc-live-blizzard' }, style: { ...serif, ...bubble(12) } } },
  { id: 'lava-lounge', name: 'Lava lounge', tag: 'slow warm wax, deep bass', look: { v: 1, preset: 'plum', backdrop: { scene: 'ccc-live-metaballs' }, style: { Text: { fontFamily: ['sans'], fontSize: 15, lineHeight: 23 }, ...bubble(22) } } },
  { id: 'still-pool', name: 'Still pool', tag: 'light on the water', look: { v: 1, preset: 'lagoon', backdrop: { scene: 'ccc-live-caustics' }, style: { Text: { fontFamily: ['sans'], fontSize: 15, lineHeight: 24 }, ...bubble(18) } } },
  { id: 'seaside', name: 'Seaside', tag: 'waves rolling in', look: { v: 1, preset: 'denim', backdrop: { scene: 'ccc-live-tide' }, style: { ...serif, ...bubble(14) } } },
  { id: 'spider-lilies', name: 'Spider lilies', tag: 'white blooms bleeding to crimson', look: { v: 1, preset: 'rosewood', backdrop: { scene: 'ccc-live-lilies' }, style: { ...serif, ...bubble(10) } } },
  { id: 'event-horizon', name: 'Event horizon', tag: 'a black hole bending the starlight', look: { v: 1, preset: 'saffron', backdrop: { scene: 'ccc-live-horizon' }, style: { Text: { fontFamily: ['sans'], fontSize: 15, lineHeight: 23 }, Heading: { fontFamily: ['mono'] }, ...bubble(12) } } },
  { id: 'neon-arcade', name: 'Neon arcade', tag: 'a synth sunset, typed in mono', look: { v: 1, preset: 'grape', backdrop: { scene: 'ccc-synthwave' }, style: { Text: { fontFamily: ['mono'], fontSize: 14, lineHeight: 21 }, Heading: { fontFamily: ['mono'] }, ...bubble(2) } } },
]

type El = Record<string, any>

/** Which look is in use: the stored look exactly as a card set it, or none. */
const currentLook = (look: Look | null): string | null => {
  const json = JSON.stringify(look)
  return LOOKS.find(l => JSON.stringify(l.look) === json)?.id ?? null
}

async function applyLookCard($: EngineInterface, card: LookCard): Promise<void> {
  const result = await changeLook($, card.look)
  await note($, say(result, card.name))
}

/** The Looks gallery: cards with the look's background as their picture (two rows until Show all). */
export async function looksView(
  $: EngineInterface,
  el: El,
  opts: { canDraw: boolean; across: number; width: string; cardColumns: number; showAll: boolean; look: Look | null; accent: string | undefined },
): Promise<{ gallery: unknown; canFold: boolean; total: number; name: string; subtitle: string }> {
  const { Box, Text, Button, Svg } = el
  const current = currentLook(opts.look)
  const canFold = LOOKS.length > opts.across * 2
  const shown = canFold && !opts.showAll ? LOOKS.slice(0, opts.across * 2) : LOOKS
  const rows: LookCard[][] = []
  for (let i = 0; i < shown.length; i += opts.across) rows.push(shown.slice(i, i + opts.across))
  const card = (c: LookCard) => {
    const isOn = current === c.id
    const scene = c.look.backdrop && 'scene' in c.look.backdrop ? c.look.backdrop.scene : ''
    const svg = (SCENES as Record<string, string>)[scene]
    const tag = c.name.length + c.tag.length + 4 <= opts.cardColumns ? c.tag : ''
    return (
      <Box
        key={`card:look-${c.id}`}
        flexDirection="column"
        width={opts.width}
        borderStyle={isOn ? 'bold' : 'round'}
        paddingX={1}
        position="relative"
        {...(isOn && opts.accent ? { borderColor: opts.accent } : {})}
        {...(opts.accent ? { hover: { borderColor: opts.accent } } : {})}
      >
        {opts.canDraw && cover(el, `look-${c.id}`, () => applyLookCard($, c))}
        {opts.canDraw && svg !== undefined && <Svg source={svg} alt={`${c.name}: ${c.tag}`} />}
        <Button key={`look:${c.id}`} plain onPress={() => applyLookCard($, c)}>
          {isOn ? '✓ ' : ''}
          <Text bold>{c.name}</Text> <Text dimColor>{tag}</Text>
        </Button>
      </Box>
    )
  }
  const gallery = (
    <Box key="look-gallery" flexDirection="column" gap={1}>
      {!opts.canDraw && <Text dimColor>Each look sets the theme, background and type together. Backgrounds show in the desktop and phone apps.</Text>}
      {rows.map((row, i) => (
        <Box key={`look-row:${i}`} flexDirection="row" gap={1}>
          {row.map(card)}
        </Box>
      ))}
    </Box>
  )
  const name = LOOKS.find(l => l.id === current)?.name ?? 'No look in use'
  return { gallery, canFold, total: LOOKS.length, name, subtitle: `${name} · ${LOOKS.length} looks: theme, background and type in one press` }
}
