import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { BgGroup, Look, LookBackdrop, MyScene } from '../types'
import { readAuto, setCheer, setGlow, setShuffle, setSun, setTown, weatherWords } from './auto'
import type { Shuffle } from './auto'
import type { Weather } from './backdrop'
import { flockOf, weatherSpec, withBirds, withWeather } from './backdrop'
import { cover } from './cover'
import { loadLook } from './look'
import { readMyScenes, removeMyScene, sceneOf } from './mine'
import { sceneKit } from './scene-kit'
import { BACKGROUNDS, BG_GROUPS } from './scene-library'
import { isPhoto, plainPhoto } from './scenes'
import { changeLook, chip, FOLDED_ROWS, note, offerPrompt, say } from './studio-state'
import type { ApplyResult } from './theme'

// The Backgrounds side of the studio: No background, Add your own, the library as moving pictures, and My
// backgrounds (scenes Claude drew for the person, kept in the store). Applying one keeps the rest of the look.

const groupAtom = atom({ plugin: 'cccustomized', key: 'bgGroup' } as const, null as BgGroup | 'mine' | null)
const qualityAtom = atom({ plugin: 'cccustomized', key: 'bgQuality' } as const, {} as Record<string, number>)

/** The five quality levels, Ultra low (0) to Ultra high (4), and what each one does. High (3) is the default. */
const QUALITY: [string, string][] = [
  ['Ultra low', 'A still picture: no motion, almost no work for your computer.'],
  ['Low', 'Only the drawing moves: light work, no graphics-card effects.'],
  ['Medium', 'The live effects, lighter.'],
  ['High', 'The full live effects.'],
  ['Ultra high', 'Extra detail, for a strong graphics card.'],
]

/** Sets a Live background's quality and remembers it across sessions. */
async function setQuality($: EngineInterface, id: string, level: number): Promise<void> {
  await update($, qualityAtom, all => ({ ...all, [id]: level }))
  await $.store.set('bgQuality', await read($, qualityAtom))
}

/** The Birds row for a photo: each choice's name, the gulls it sets, and the most gulls it stands for. */
const BIRDS: [string, number, number][] = [
  ['Off', 0, 0],
  ['Few', 6, 7],
  ['Flock', 12, 13],
  ['Lots', 16, 16],
]

/** The Weather row for a photo: each choice's name, what it draws (none for Off) and what it says. */
const WEATHER_CHIPS: [string, Weather | undefined, string][] = [
  ['Off', undefined, 'Add weather over your photo.'],
  ['Rain', 'rain', 'Rain streaks past, harder while Claude works.'],
  ['Snow', 'snow', 'Snow drifts down, the nearest flakes large and soft.'],
  ['Petals', 'petals', 'Blossom petals tumble down on the breeze.'],
  ['Fireflies', 'fireflies', 'Fireflies wander and blink low over the ground.'],
  ['Embers', 'embers', 'Embers rise from below and flicker.'],
  ['Mist', 'mist', 'Mist drifts low over the ground.'],
]

/** The How much choices for a photo's weather: each one's name and amount (none for Normal). */
const AMOUNTS: [string, 'light' | 'heavy' | undefined][] = [
  ['Light', 'light'],
  ['Normal', undefined],
  ['Heavy', 'heavy'],
]

/** The Shuffle choices: each one's name and how often a new background comes (none for Off). */
const SHUFFLES: [string, Shuffle | null][] = [
  ['Off', null],
  ['Each day', 'day'],
  ['Each chat', 'chat'],
]

/**
 * Puts a photo of My backgrounds back with its gulls or weather changed: kept with it in My backgrounds and shown now
 * (Undo steps back).
 */
export async function redraw($: EngineInterface, m: MyScene, svg: string): Promise<ApplyResult | undefined> {
  if (svg === m.svg) return undefined
  await $.store.set('myScenes', (await readMyScenes($)).map(x => (x.id === m.id ? { ...x, svg } : x)))
  return applyBackdrop($, { ...sceneOf(m), svg }, m.name)
}

/** The photo of My backgrounds in use now, whatever its gulls and weather; none when the background is no photo of theirs. */
export async function photoInUse($: EngineInterface): Promise<MyScene | undefined> {
  const mine = await readMyScenes($)
  const id = currentCard(loadLook(await $.store.get('look'))?.backdrop, mine)
  return mine.find(m => m.id === id && isPhoto(m.svg))
}

/** A photo's own weather chosen in the panel: the weather outside, when shown, gives way to it. */
async function ownWeather($: EngineInterface, m: MyScene, svg: string): Promise<void> {
  if ((await readAuto($)).town !== undefined) await setTown($, null)
  await redraw($, m, svg)
}

/** Puts a background on, or takes it off (null): the theme, font and size stay, and Undo steps back. */
export async function applyBackdrop($: EngineInterface, backdrop: LookBackdrop | null, name: string): Promise<ApplyResult> {
  const { backdrop: _old, ...rest } = loadLook(await $.store.get('look')) ?? { v: 1 as const }
  const look: Look | null = backdrop !== null ? { ...rest, v: 1, backdrop } : Object.keys(rest).length > 1 ? { ...rest, v: 1 } : null
  const result = await changeLook($, look)
  await note($, backdrop === null && result.applied ? 'Background off: the app shows its own.' : say(result, name))
  return result
}

async function setGroup($: EngineInterface, group: BgGroup | 'mine'): Promise<void> {
  await update($, groupAtom, now => (now === group ? null : group))
}

/** Which card the stored background is: 'none', a library id or a My backgrounds id; null when none matches. */
function currentCard(backdrop: LookBackdrop | undefined, mine: MyScene[]): string | null {
  if (backdrop === undefined) return 'none'
  // A photo is the same card whatever its gulls and weather, so Undo after a Birds or Weather change still finds it.
  const drawing = (svg?: string) => (svg !== undefined && isPhoto(svg) ? withWeather(withBirds(svg, 0), undefined) : svg)
  if ('scene' in backdrop) return backdrop.scene === 'ccc-custom' ? (mine.find(m => drawing(m.svg) === drawing(backdrop.svg))?.id ?? null) : backdrop.scene.slice(4)
  const json = JSON.stringify(backdrop)
  return BACKGROUNDS.find(b => JSON.stringify(b.backdrop) === json)?.id ?? null
}

// The two pictures that are not scenes: an empty frame crossed out, and a dashed frame with a plus.
const plain = (id: string, body: string) =>
  sceneKit(id, { dark: { bg: '#1d1b26', ink: '#6b6880' }, light: { bg: '#f4f3f8', ink: '#a9a6bb' } }, 1).svg('', '', body)
const NONE_PICTURE = plain('none', `<rect class="none-f-bg" width="1600" height="1000"/><line class="none-k-ink" x1="560" y1="760" x2="1040" y2="240" stroke-width="18" stroke-linecap="round"/>`)
const ADD_PICTURE = plain(
  'add',
  `<rect class="add-f-bg" width="1600" height="1000"/><rect class="add-k-ink" x="120" y="100" width="1360" height="800" rx="48" fill="none" stroke-width="12" stroke-dasharray="40 28"/>` +
    `<path class="add-k-ink" d="M800 360 V640 M660 500 H940" stroke-width="22" stroke-linecap="round"/>`,
)

type El = Record<string, any>
type Card = { key: string; press: string; name: string; tag: string; svg: string; alt: string; apply: () => Promise<unknown>; remove?: () => Promise<unknown> }

/**
 * The Backgrounds gallery: chips, then the cards (two rows until Show all). A plain call: the engine keeps $ out of
 * props. Answers the drawing, whether Show all applies, how many there are, and the banner's words.
 */
export async function backgroundsView(
  $: EngineInterface,
  el: El,
  opts: { canDraw: boolean; across: number; width: string; cardColumns: number; showAll: boolean; look: Look | null; accent: string | undefined },
): Promise<{ gallery: unknown; canFold: boolean; total: number }> {
  const { Box, Text, Button, Svg } = el
  const group = await read($, groupAtom)
  const mine = await readMyScenes($)
  const current = currentCard(opts.look?.backdrop, mine)
  const groupName = (g: BgGroup) => BG_GROUPS.find(([id]) => id === g)?.[1].toLowerCase() ?? g
  const cards: Card[] = [
    ...(group === null
      ? [
          { key: 'none', press: 'bg:none', name: 'No background', tag: "the app's own", svg: NONE_PICTURE, alt: 'No background', apply: () => applyBackdrop($, null, 'No background') },
          {
            key: 'add',
            press: 'bg-add',
            name: '+ Add your own',
            tag: 'ask Claude',
            svg: ADD_PICTURE,
            alt: 'Add your own background',
            apply: () => offerPrompt($, 'Make me an animated background of ', 'Ask Claude: "Make me an animated background of …"'),
          },
        ]
      : []),
    // Your own come first, so they never hide past Show all.
    ...(group === null || group === 'mine' ? mine : []).map(m => ({
      key: m.id,
      press: `bg:${m.id}`,
      name: m.name,
      tag: 'mine',
      svg: plainPhoto(m.svg),
      alt: `${m.name}, a background of your own`,
      apply: () => applyBackdrop($, sceneOf(m), m.name),
      remove: () => removeMyScene($, m.id),
    })),
    ...(group === 'mine' ? [] : BACKGROUNDS.filter(b => group === null || b.group === group)).map(b => ({
      key: b.id,
      press: `bg:${b.id}`,
      name: b.name,
      tag: groupName(b.group),
      svg: b.svg,
      alt: b.alt,
      apply: () => applyBackdrop($, b.backdrop, b.name),
    })),
  ]
  const canFold = group === null && cards.length > opts.across * FOLDED_ROWS
  const shown = canFold && !opts.showAll ? cards.slice(0, opts.across * FOLDED_ROWS) : cards
  const rows: Card[][] = []
  for (let i = 0; i < shown.length; i += opts.across) rows.push(shown.slice(i, i + opts.across))

  const card = (c: Card) => {
    const isOn = current === c.key
    // ✓, the name, the tag and Remove: the tag gives way first when the card is too narrow.
    const tag = c.name.length + c.tag.length + (c.remove ? 12 : 4) <= opts.cardColumns ? c.tag : ''
    return (
      <Box
        key={`card:bg-${c.key}`}
        flexDirection="column"
        width={opts.width}
        borderStyle={isOn ? 'bold' : 'round'}
        paddingX={1}
        position="relative"
        {...(isOn && opts.accent ? { borderColor: opts.accent } : {})}
        {...(opts.accent ? { hover: { borderColor: opts.accent } } : {})}
      >
        {opts.canDraw && cover(el, `bg-${c.key}`, c.apply)}
        {opts.canDraw && <Svg source={c.svg} alt={c.alt} />}
        <Box flexDirection="row" justifyContent="space-between">
          <Box flexDirection="row" gap={1}>
            <Button key={c.press} plain onPress={c.apply}>
              {isOn ? '✓ ' : ''}
              {c.name}
            </Button>
            {tag !== '' && <Text dimColor>{tag}</Text>}
          </Box>
          {c.remove && (
            <Box key={`tools:bg-${c.key}`} position="relative">
              <Button key={`bg-rm:${c.key}`} label="Remove" plain onPress={c.remove} />
            </Box>
          )}
        </Box>
      </Box>
    )
  }

  // The quality row shows while a Live background is in use.
  const liveOn = BACKGROUNDS.find(b => b.id === current && b.group === 'live')
  const quality = liveOn ? ((await read($, qualityAtom))[liveOn.id] ?? 3) : 3
  // The Birds and Weather rows show while a converted photo of My backgrounds is in use, where pictures are drawn.
  const photoOn = opts.canDraw ? mine.find(m => m.id === current && isPhoto(m.svg)) : undefined
  const birds = photoOn ? flockOf(photoOn.svg).birds : 0
  const weather = photoOn ? weatherSpec(photoOn.svg) : undefined
  const auto = await readAuto($)
  const town = auto.town
  const glow = auto.glow !== false
  const cheers = auto.cheer !== false
  const chips: [BgGroup | 'mine', string][] = [...BG_GROUPS, ...(mine.length > 0 ? [['mine', 'My backgrounds'] as [BgGroup | 'mine', string]] : [])]
  const gallery = (
    <Box key="bg-gallery" flexDirection="column" gap={1}>
      {!opts.canDraw && <Text dimColor>Backgrounds show in the desktop and phone apps. You can still choose one here.</Text>}
      <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
        {chips.map(([g, label]) => (
          <Button
            key={`bg-group:${g}`}
            label={label}
            {...chip(group === g)}
            onPress={() => setGroup($, g)}
          />
        ))}
      </Box>
      {liveOn && (
        <Box key="bg-quality" flexDirection="column">
          <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
            <Text dimColor>Quality</Text>
            {QUALITY.map(([label], level) => (
              <Button
                key={`bg-quality:${level}`}
                label={label}
                {...chip(level === quality)}
                onPress={() => setQuality($, liveOn.id, level)}
              />
            ))}
          </Box>
          <Text dimColor>{QUALITY[quality]?.[1]}</Text>
        </Box>
      )}
      {photoOn && (
        <Box key="bg-birds" flexDirection="column">
          <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
            <Text dimColor>Birds</Text>
            {BIRDS.map(([label, count, most], i) => (
              <Button
                key={`bg-birds:${count}`}
                label={label}
                {...chip(birds <= most && birds > (BIRDS[i - 1]?.[2] ?? -1))}
                onPress={() => redraw($, photoOn, withBirds(photoOn.svg, count))}
              />
            ))}
          </Box>
          <Text dimColor>
            {birds > 0 ? 'Gulls fly across your photo, near and far. They veer away from your mouse and climb when you click.' : 'Add gulls flying across your photo.'}
          </Text>
        </Box>
      )}
      {photoOn && (
        <Box key="bg-weather" flexDirection="column">
          <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
            <Text dimColor>Weather</Text>
            {WEATHER_CHIPS.map(([label, kind]) => (
              <Button
                key={`bg-weather:${kind ?? 'off'}`}
                label={label}
                {...chip(town === undefined && kind === weather?.kind)}
                onPress={() => ownWeather($, photoOn, withWeather(photoOn.svg, kind ? { ...weather, kind } : undefined))}
              />
            ))}
            <Button
              key="bg-weather:outside"
              label="Outside"
              {...chip(town !== undefined)}
              onPress={() =>
                town !== undefined
                  ? setTown($, null).then(text => note($, text))
                  : offerPrompt($, '/weather real ', 'Type /weather real and your town, for the weather there on your photo.')
              }
            />
          </Box>
          {weather && town === undefined && (
            <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
              <Text dimColor>How much</Text>
              {AMOUNTS.map(([label, amount]) => (
                <Button
                  key={`bg-weather-amount:${amount ?? 'normal'}`}
                  label={label}
                  {...chip(amount === weather.amount)}
                  onPress={() => redraw($, photoOn, withWeather(photoOn.svg, { kind: weather.kind, amount, working: weather.working }))}
                />
              ))}
              <Button
                key="bg-weather-working"
                label="Only while Claude works"
                {...chip(weather.working === true)}
                onPress={() => redraw($, photoOn, withWeather(photoOn.svg, { ...weather, working: !weather.working }))}
              />
            </Box>
          )}
          <Text dimColor>
            {town !== undefined
              ? `The weather in ${town.name}, ${weatherWords(town.fx)} now. It's checked every 20 minutes.`
              : (WEATHER_CHIPS.find(([, kind]) => kind === weather?.kind)?.[2] ?? '') +
                (weather?.working ? " It comes when Claude starts working and clears when it's done." : weather ? ' It parts around your mouse.' : '')}
          </Text>
        </Box>
      )}
      {photoOn && (
        <Box key="bg-sun" flexDirection="column">
          <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
            <Text dimColor>Day and night</Text>
            <Button
              key="bg-sun:on"
              label="Follow the sun"
              {...chip(auto.sun !== undefined)}
              onPress={() =>
                auto.sun !== undefined
                  ? undefined
                  : town !== undefined
                    ? setSun($, undefined).then(text => note($, text))
                    : offerPrompt($, '/bg sun ', 'Type /bg sun and your town, for your photo to follow the sun there.')
              }
            />
            <Button key="bg-sun:off" label="Off" {...chip(auto.sun === undefined)} onPress={() => setSun($, null).then(text => note($, text))} />
          </Box>
          <Text dimColor>
            {auto.sun !== undefined
              ? `Your photo follows the sun in ${auto.sun.name}: warmer at sunset, darker at night with a few stars, light again at dawn.`
              : 'Your photo can follow the sun where you live: warmer at sunset, darker at night with a few stars, light again at dawn.'}
          </Text>
        </Box>
      )}
      {group === null && (
        <Box key="bg-shuffle" flexDirection="column">
          <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
            <Text dimColor>Shuffle</Text>
            {SHUFFLES.map(([label, how]) => (
              <Button
                key={`bg-shuffle:${how ?? 'off'}`}
                label={label}
                {...chip(how === (auto.shuffle ?? null))}
                onPress={() => setShuffle($, how).then(text => note($, text))}
              />
            ))}
          </Box>
          {auto.shuffle && (
            <Text dimColor>
              {`A different background ${auto.shuffle === 'day' ? 'each day' : 'in each new chat'}, from ${mine.length >= 2 ? 'My backgrounds' : 'the Live ones until you have two of your own'}.`}
            </Text>
          )}
        </Box>
      )}
      {group === null && (
        <Box key="bg-glow" flexDirection="column">
          <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
            <Text dimColor>When Claude needs you</Text>
            <Button key="bg-glow:on" label="Glow" {...chip(glow)} onPress={() => setGlow($, true).then(text => note($, text))} />
            <Button key="bg-glow:off" label="Off" {...chip(!glow)} onPress={() => setGlow($, false).then(text => note($, text))} />
          </Box>
          {glow && <Text dimColor>Live backgrounds and photos glow softly along the bottom while a question or permission prompt waits for you.</Text>}
        </Box>
      )}
      {group === null && (
        <Box key="bg-cheer" flexDirection="column">
          <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
            <Text dimColor>When tests pass or Claude commits</Text>
            <Button key="bg-cheer:on" label="Celebrate" {...chip(cheers)} onPress={() => setCheer($, true).then(text => note($, text))} />
            <Button key="bg-cheer:off" label="Off" {...chip(!cheers)} onPress={() => setCheer($, false).then(text => note($, text))} />
          </Box>
          {cheers && <Text dimColor>Rings of gold light roll out over Live backgrounds and photos for a couple of seconds.</Text>}
        </Box>
      )}
      {rows.map((row, r) => (
        <Box key={`bg-row:${r}`} flexDirection="row" gap={1}>
          {row.map(card)}
        </Box>
      ))}
    </Box>
  )
  return { gallery, canFold, total: cards.length }
}
