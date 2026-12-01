import type { EngineInterface, On } from 'claude-code'

import { folderLookName, keepForFolder, readAuto, setCheer, setGlow, setShuffle, setSun, setTown, weatherWords } from './auto'
import type { Shuffle } from './auto'
import { flockOf, parseWeather, weatherSpec, WEATHERS, withBirds, withWeather } from './backdrop'
import type { WeatherSpec } from './backdrop'
import { applyBackdrop, photoInUse, redraw } from './backgrounds'
import { THEMES } from './library'
import { LOOKS } from './looks'
import { readMyScenes, sceneOf } from './mine'
import { BACKGROUNDS } from './scene-library'
import { refreshWeather, setHome } from './forecast'
import { applyRef, changeLook, readStudio, say } from './studio-state'
import type { ApplyResult } from './theme'

// Slash commands that change the look at once: no turn for Claude, so nothing to wait for and no usage spent, and
// they run even mid-turn. Their answers are for the person alone.

const COMMANDS = [
  { name: 'bg', description: 'Put on a background by name, take it off, or shuffle', argumentHint: '[name | off | shuffle day|chat|off | glow on|off | celebrate on|off | sun <town>|on|off]' },
  { name: 'weather', description: 'Weather on your photo, or the real weather in your town', argumentHint: '[rain|snow|petals|fireflies|embers|mist [light|heavy] [working] | off | real <town> | town <town>]' },
  { name: 'birds', description: 'Gulls flying over your photo', argumentHint: '[off | few | flock | lots | 0-16]' },
  { name: 'look', description: 'Put on a look or theme by name, or keep this look for this folder', argumentHint: '[name | here | here off]' },
] as const

const NO_PHOTO = 'That goes on one of your converted photos. Put one on with /bg <name>, or ask Claude to make a photo your background.'

/** Words as they are matched: lower case, letters and digits only. */
const plain = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, '')

/** The option named `name`: exactly, else one starting with it, else one holding it (case and spaces don't count). */
function byName<T extends { names: string[] }>(options: readonly T[], name: string): T | undefined {
  const want = plain(name)
  if (want === '') return undefined
  const named = (o: T) => o.names.map(plain)
  return options.find(o => named(o).includes(want)) ?? options.find(o => named(o).some(n => n.startsWith(want))) ?? options.find(o => named(o).some(n => n.includes(want)))
}

/** What an apply came to, in words, or `done` when it was applied. */
const told = (result: ApplyResult | undefined, name: string, done: string): string =>
  result === undefined || ('applied' in result && result.applied) ? done : say(result, name)

const words = (spec: WeatherSpec): string =>
  `${spec.amount ? `${spec.amount} ` : ''}${spec.kind}${spec.working ? ', only while Claude works' : ''}`

async function bg($: EngineInterface, args: string): Promise<string> {
  const [first = '', ...more] = args.split(/\s+/).filter(Boolean)
  const word = first.toLowerCase()
  const rest = more.join(' ').toLowerCase()
  const mine = await readMyScenes($)
  if (word === '') {
    const auto = await readAuto($)
    return [
      `Your backgrounds: ${mine.map(m => m.name).join(', ') || 'none yet'}.`,
      '/bg <name> puts one on (yours, or any in /customize); /bg off takes it off.',
      `/bg shuffle day|chat|off (now ${auto.shuffle ?? 'off'}); /bg glow on|off, the glow while Claude waits for you (now ${auto.glow === false ? 'off' : 'on'}); /bg celebrate on|off, light when tests pass or Claude commits or pushes (now ${auto.cheer === false ? 'off' : 'on'}).`,
      `/bg sun <town>, on or off: your photo follows the sun there, darker at night (now ${auto.sun ? `on, ${auto.sun.name}` : 'off'}).`,
    ].join('\n')
  }
  if (word === 'off' || word === 'none') return told(await applyBackdrop($, null, 'No background'), 'No background', "Background off: the app's own shows.")
  if (word === 'shuffle') {
    const how: Shuffle | null | undefined = /^(day|daily|each day)$/.test(rest) ? 'day' : /^(chat|each chat|new chat)$/.test(rest) ? 'chat' : rest === 'off' ? null : undefined
    return how === undefined ? 'How often? /bg shuffle day, /bg shuffle chat or /bg shuffle off.' : setShuffle($, how)
  }
  if (word === 'glow' && (rest === 'on' || rest === 'off')) return setGlow($, rest === 'on')
  if ((word === 'celebrate' || word === 'celebrations') && (rest === 'on' || rest === 'off')) return setCheer($, rest === 'on')
  if (word === 'sun') {
    if (rest === '') {
      const sun = (await readAuto($)).sun
      return sun ? `Your photo follows the sun in ${sun.name}. /bg sun off stops it.` : 'Which town? /bg sun Oslo, for example: your photo then follows the sun there. /bg sun on uses your real-weather town.'
    }
    const said = await setSun($, rest === 'off' ? null : rest === 'on' ? undefined : more.join(' '))
    await refreshWeather($)
    return said
  }
  const options = [
    ...mine.map(m => ({ names: [m.name, m.id], name: m.name, backdrop: sceneOf(m) })),
    ...BACKGROUNDS.map(b => ({ names: [b.name, b.id], name: b.name, backdrop: b.backdrop })),
  ]
  const found = byName(options, args)
  if (found === undefined) return `No background called "${args}". /bg lists yours, and /customize shows them all.`
  return told(await applyBackdrop($, found.backdrop, found.name), found.name, `${found.name} is on.`)
}

/** Words that change only the amount or when of the weather a photo has: "/weather heavy". */
const ADJUST = ['light', 'heavy', 'normal', 'working', 'always']

async function weather($: EngineInterface, args: string): Promise<string> {
  const list = args.toLowerCase().split(/\s+/).filter(Boolean)
  const town = (await readAuto($)).town
  if (list[0] === 'town') {
    const place = args.trim().slice(4).trim()
    if (place === '') {
      const home = (await readAuto($)).home
      return home ? `The weather block shows ${home.name}. /weather town off forgets it.` : 'Which town? /weather town Oslo, for example, for the weather block.'
    }
    return setHome($, /^(off|none|forget)$/i.test(place) ? null : place)
  }
  if (list[0] === 'real') {
    const place = args.trim().slice(4).trim()
    if (place === '') return town ? `Your photos show the weather in ${town.name}: ${weatherWords(town.fx)} now. /weather real off stops it.` : 'Which town? /weather real Oslo, for example.'
    const said = await setTown($, /^(off|none|stop)$/i.test(place) ? null : place)
    await refreshWeather($)
    return said
  }
  const photo = await photoInUse($)
  const now = photo ? weatherSpec(photo.svg) : undefined
  if (list.length === 0) {
    const shown = town ? `the weather in ${town.name}, ${weatherWords(town.fx)} now` : now ? words(now) : 'none'
    return `Weather on your photo: ${shown}.\n/weather ${WEATHERS.join('|')} [light|heavy] [working], /weather off, or /weather real <town> for the weather outside.`
  }
  if (photo === undefined) return NO_PHOTO
  let spec: WeatherSpec | undefined
  if (list[0] !== 'off' && list[0] !== 'none') {
    spec = parseWeather(args)
    if (spec === undefined && now !== undefined && list.every(w => ADJUST.includes(w))) {
      const amount = list.includes('light') ? 'light' : list.includes('heavy') ? 'heavy' : list.includes('normal') ? undefined : now.amount
      const working = list.includes('working') ? true : list.includes('always') ? undefined : now.working
      spec = { kind: now.kind, ...(amount ? { amount } : {}), ...(working ? { working } : {}) }
    }
    if (spec === undefined) return `Which weather? ${WEATHERS.join(', ')}, with light or heavy and working if you like: /weather heavy snow.`
  }
  if (town !== undefined) await setTown($, null)
  const result = await redraw($, photo, withWeather(photo.svg, spec))
  const off = town !== undefined ? ' The real weather is off now.' : ''
  const what = spec ? `${words({ kind: spec.kind, ...(spec.amount ? { amount: spec.amount } : {}) }).replace(/^./, c => c.toUpperCase())} on ${photo.name}${spec.working ? ', only while Claude works' : ''}.` : `No weather on ${photo.name}.`
  return told(result, photo.name, `${what}${off}`)
}

const FLOCKS: Record<string, number> = { off: 0, none: 0, few: 6, flock: 12, lots: 16 }

async function birds($: EngineInterface, args: string): Promise<string> {
  const word = args.trim().toLowerCase()
  const photo = await photoInUse($)
  if (photo === undefined) return NO_PHOTO
  const now = flockOf(photo.svg).birds
  if (word === '') return `${now === 0 ? 'No' : now} gulls over ${photo.name}. /birds off, few, flock, lots, or a number up to 16.`
  const n = Object.hasOwn(FLOCKS, word) ? (FLOCKS[word] ?? 0) : /^\d{1,2}$/.test(word) ? Number(word) : -1
  if (n < 0 || n > 16) return 'How many gulls? off, few, flock, lots, or a number from 0 to 16.'
  const said = n === 0 ? `No gulls over ${photo.name}.` : `${n} gulls over ${photo.name}.`
  if (n === now) return said
  return told(await redraw($, photo, withBirds(photo.svg, n)), photo.name, said)
}

async function look($: EngineInterface, args: string): Promise<string> {
  const word = args.trim()
  if (word === '') {
    const folder = await folderLookName($)
    return [
      `Looks: ${LOOKS.map(l => l.name).join(', ')}.`,
      '/look <name> puts one on; a theme name works too.',
      folder !== null ? `${folder} keeps a look of its own: /look here off forgets it.` : '/look here keeps the look in use for this folder.',
    ].join('\n')
  }
  if (/^here$/i.test(word)) return keepForFolder($, true)
  if (/^here\s+(off|none|forget)$/i.test(word)) return keepForFolder($, false)
  const mine = (await readStudio($)).mine
  const options = [
    ...LOOKS.map(l => ({ names: [l.name, l.id], name: l.name, apply: () => changeLook($, l.look) })),
    ...THEMES.map(t => ({ names: [t.name, t.id], name: t.name, apply: () => applyRef($, { kind: 'library', id: t.id }) })),
    ...mine.map(m => ({ names: [m.name], name: m.name, apply: () => applyRef($, { kind: 'seed', seed: m.seed, name: m.name }) })),
  ]
  const found = byName(options, word)
  if (found === undefined) return `No look or theme called "${word}". /look lists the looks, and /customize shows every theme.`
  return told(await found.apply(), found.name, `${found.name} is on.`)
}

/** Session start step: the commands. Each runs at once, even while Claude works on a turn. */
export async function startCommands($: EngineInterface): Promise<void> {
  for (const command of COMMANDS) await $.command.register({ ...command, immediate: true })
}

/** A command's answer, for the person alone. */
const answer = (text: string) => ({ text, isTextDisplayOnly: true as const })
const FAILED = 'cccustomized: that did not finish; /customize shows what is on now.'

export function registerCommands(on: On): void {
  on('command.run', { command: 'bg' }, async ($, e) => answer(await bg($, e.args.trim()))).catch(() => answer(FAILED))
  on('command.run', { command: 'weather' }, async ($, e) => answer(await weather($, e.args.trim()))).catch(() => answer(FAILED))
  on('command.run', { command: 'birds' }, async ($, e) => answer(await birds($, e.args.trim()))).catch(() => answer(FAILED))
  on('command.run', { command: 'look' }, async ($, e) => answer(await look($, e.args.trim()))).catch(() => answer(FAILED))
}
