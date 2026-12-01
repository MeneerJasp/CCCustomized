import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { weatherOfCode } from '../hooks/auto'
import { flockOf, withWeather } from '../hooks/backdrop'
import { worthCheering } from '../hooks/cheer'
import { sunElevation, sunLevel, withSun } from '../hooks/sun'
import { openStudio, start, world } from './helpers'

// What changes by itself or at once: the glow while Claude waits for the person, the slash commands, shuffle, a look
// kept for a folder, the weather outside on a photo, day and night, and a photo's own drawing for phones.

const backdrop = (scene: string, surface: 'desktop' | 'mobile' = 'desktop') =>
  ({ plugin: 'cccustomized', surface, component: 'Backdrop', requestId: 'backdrop', props: { scene, plugin: 'cccustomized', glass: false } }) as const
const done = { answer: '', durationMs: 1, isAborted: false, reason: 'answer' }
type Run = { command: { run: (e: never) => Promise<unknown> } }
const run = async ($: Run, command: string, args = '') =>
  ((await $.command.run({ command, args, origin: { kind: 'person' }, presentation: { isFullscreen: true, columns: 120 } } as never)) as { text?: string }).text ?? ''

// A converted photo as tools/photo-to-background.html makes it (see alive.test.tsx), and a plain drawing.
const PHOTO =
  '<svg xmlns="http://www.w3.org/2000/svg"><style>[Whole]:not([whole]) g{filter:none}[shaderonly]{display:none}[whole]{transform-origin:100% 0;transform:scale(3.3333)}</style>' +
  '<g Whole="1"><svg id="ccc-photo" x="70%" width="30%" height="30%" viewBox="0 0 128 72" preserveAspectRatio="none"><rect width="128" height="72" fill="#336699"/>' +
  '</svg></g><svg id="ccc-data" ShaderOnly="1" width="100%" height="100%" viewBox="0 0 1920 1080" preserveAspectRatio="none"><text y="0">\u28ff\u2801\u2803</text></svg></svg>'
const PHONE = '<svg xmlns="http://www.w3.org/2000/svg" data-phone="1" viewBox="0 0 144 256" preserveAspectRatio="xMidYMid slice"><rect width="144" height="256" fill="#336699"/></svg>'
const RED = '<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" fill="#331122"/></svg>'
const GREEN = RED.replace('#331122', '#223311')

/** The settings hooks' events, answered beneath the plugins as the engine does when no settings hook is set. */
const classic = (on: On) => {
  on('classic.Notification', () => ({}) as never)
  on('classic.PostToolUse', () => ({}) as never)
}
/** A fixed clock: noon on 1 December 2026. */
const NOW = Date.UTC(2026, 11, 1, 12)
const clock = (on: On) => on('clock.now', () => ({ value: NOW }) as never)

const shaderOf = async (ui: { find: (q: Record<string, unknown>) => Promise<{ props: Record<string, unknown> } | undefined> }) =>
  (await ui.find({ type: 'Shader' }))?.props as { module?: string; values?: Record<string, number> } | undefined

test('a Live background glows while a permission prompt waits, and settles once it is answered', async ($, on) => {
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-live-aurora' } } })
  classic(on)
  on('turn.start', () => ({ turnId: 't1' }) as never)
  await start($)
  const ui = await $.ui.mount(backdrop('ccc-live-aurora'))
  const busy = async () => (await shaderOf(ui))?.values?.busy
  await $.turn.start({ text: 'go', turnId: 't1' } as never)
  await $.classic.Notification({ message: 'Claude needs your permission to use Bash', notification_type: 'permission_prompt' } as never)
  expect(await busy()).toBe(2)
  await $.classic.PostToolUse({ tool_name: 'Bash', tool_input: { command: 'ls' }, tool_response: {}, tool_use_id: 'u1' } as never)
  expect(await busy()).toBe(1)
  // Waiting for the next prompt is not a question.
  await $.classic.Notification({ message: 'Claude is waiting for your input', notification_type: 'idle_prompt' } as never)
  expect(await busy()).toBe(1)
  await $.classic.Notification({ message: 'Claude needs your permission to use Write', notification_type: 'permission_prompt' } as never)
  await $.turn.complete({ ...done, turnId: 't1' } as never)
  expect(await busy()).toBe(0)
  await ui.unmount()
})

test("Claude's own question glows until it is answered; /bg glow off turns the glow off", async ($, on) => {
  const { stored } = world(on, { look: { v: 1, backdrop: { scene: 'ccc-live-tide' } } })
  classic(on)
  on('turn.start', () => ({ turnId: 't2' }) as never)
  let busy = async (): Promise<number | undefined> => undefined
  let during: number | undefined
  // The person's answer, beneath the plugin: the background is read while the question waits.
  on('tool.call', { tool: 'AskUserQuestion' as never }, async () => {
    during = await busy()
    return { result: 'Blue' } as never
  })
  await start($)
  const ui = await $.ui.mount(backdrop('ccc-live-tide'))
  busy = async () => (await shaderOf(ui))?.values?.busy
  await $.turn.start({ text: 'ask me', turnId: 't2' } as never)
  await $.tool.call({ tool: 'AskUserQuestion', questions: [] } as never)
  expect(during).toBe(2)
  expect(await busy()).toBe(1)
  expect(await run($, 'bg', 'glow off')).toContain('No glow')
  expect(stored.auto).toEqual({ glow: false })
  await $.classic.Notification({ message: 'Claude needs your permission', notification_type: 'permission_prompt' } as never)
  expect(await busy()).toBe(1)
  await ui.unmount()
})

test('tests that passed, a commit or a push roll light over the background for a moment; /bg celebrate off stops it', async ($, on) => {
  const time = mock.clock(on, { now: NOW })
  const { stored } = world(on, { look: { v: 1, backdrop: { scene: 'ccc-live-aurora' } } })
  classic(on)
  await start($)
  const ui = await $.ui.mount(backdrop('ccc-live-aurora'))
  const busy = async () => (await shaderOf(ui))?.values?.busy
  const bash = (command: string, stdout = '') =>
    $.classic.PostToolUse({ tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '', interrupted: false }, tool_use_id: 'u' } as never)
  await bash('npm test', 'Tests: 12 passed, 12 total')
  expect(await busy()).toBe(3)
  await time.advance(1500)
  expect(await busy()).toBe(0)
  // Looking for a test runner's name runs no tests, and a run that printed failures did not pass.
  await bash('grep -rn "jest" src')
  await bash('npm test 2>&1 | tail -3', 'Tests: 2 failed, 10 passed')
  expect(await busy()).toBe(0)
  expect(await run($, 'bg', 'celebrate off')).toBe('No celebrations.')
  expect(stored.auto).toEqual({ cheer: false })
  await bash('git commit -m "Add a thing"', '[main 1a2b3c4] Add a thing')
  expect(await busy()).toBe(0)
  await ui.unmount()
})

test('which commands are worth a celebration', () => {
  const ran = (command: string, stdout = '', stderr = '') => worthCheering({ command }, { stdout, stderr, interrupted: false })
  const passes = [
    'npm test',
    'pnpm run test:unit',
    'npx vitest run',
    'python -m pytest -q',
    'CI=1 cargo test',
    'cd app && go test ./...',
    'git commit -m "Fix it"',
    'git -C repo push origin main',
    'git add . && git commit -m x && git push',
  ]
  expect(passes.filter(command => !ran(command))).toEqual([])
  const fails = [
    ran('grep -rn "jest" src'),
    ran('echo pytest'),
    ran('git status'),
    ran('git log --grep=commit'),
    ran('git commit --dry-run'),
    ran('npm test', 'Tests: 1 failed, 3 passed'),
    ran('cargo test', 'test result: FAILED. 3 passed; 1 failed'),
    ran('git push', '', 'Everything up-to-date'),
    worthCheering({ command: 'npm test', run_in_background: true }, { stdout: '' }),
    worthCheering({ command: 'npm test' }, { stdout: '', interrupted: true }),
  ]
  expect(fails.filter(Boolean)).toEqual([])
})

test('/weather, /birds and /bg change the photo in use at once, keeping it one entry of My backgrounds', async ($, on) => {
  const { stored } = world(on, { myScenes: [{ id: 'my-1', name: 'Harbour', svg: PHOTO, phone: PHONE }], look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Harbour', svg: PHOTO, phone: PHONE } } })
  await start($)
  const svg = () => String((stored.look as { backdrop: { svg: string } }).backdrop.svg)
  expect(await run($, 'weather', 'heavy snow')).toBe('Heavy snow on Harbour.')
  expect(svg()).toBe(withWeather(PHOTO, { kind: 'snow', amount: 'heavy' }))
  expect(await run($, 'weather', 'working')).toBe('Heavy snow on Harbour, only while Claude works.')
  expect(await run($, 'birds', 'lots')).toBe('16 gulls over Harbour.')
  expect(flockOf(svg()).birds).toBe(16)
  expect(await run($, 'weather', 'off')).toBe('No weather on Harbour.')
  expect(await run($, 'weather', 'sleet')).toContain('Which weather?')
  expect(stored.myScenes).toEqual([{ id: 'my-1', name: 'Harbour', svg: svg(), phone: PHONE }])
  // The phone drawing stays with the photo through every change.
  expect(stored.look).toMatchObject({ backdrop: { phone: PHONE } })
  expect(await run($, 'bg', 'live aurora')).toBe('Live aurora is on.')
  expect(stored.look).toMatchObject({ backdrop: { scene: 'ccc-live-aurora' } })
  expect(await run($, 'weather', 'rain')).toContain('converted photos')
  expect(await run($, 'bg', 'harb')).toBe('Harbour is on.')
  expect(await run($, 'bg', 'nothing like it')).toContain('No background called')
  expect(await run($, 'bg', 'off')).toContain('Background off')
  expect((stored.look as { backdrop?: unknown } | undefined)?.backdrop).toBeUndefined()
})

test('/look puts on a look or a theme by name and lists the looks', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  expect(await run($, 'look')).toContain('Rainy evening')
  expect(await run($, 'look', 'rainy evening')).toBe('Rainy evening is on.')
  expect(stored.look).toMatchObject({ preset: 'ocean', backdrop: { scene: 'ccc-live-rainglass' } })
  expect(await run($, 'look', 'RUST')).toBe('Rust is on.')
  expect(stored.look).toMatchObject({ preset: 'rust', backdrop: { scene: 'ccc-live-rainglass' } })
})

test('/look here keeps the look for this folder: changes made there stay with it, and here off brings the usual look back', async ($, on) => {
  const { stored } = world(on, { look: { v: 1, preset: 'ocean' } })
  await start($)
  expect(await run($, 'look', 'here')).toContain('whenever a chat opens in work')
  expect(stored.auto).toEqual({ folders: { '/work': { v: 1, preset: 'ocean' } }, from: '/work', usual: { v: 1, preset: 'ocean' } })
  await run($, 'look', 'rust')
  expect(stored.auto).toMatchObject({ folders: { '/work': { v: 1, preset: 'rust' } }, usual: { v: 1, preset: 'ocean' } })
  expect(await run($, 'look')).toContain('work keeps a look of its own')
  expect(await run($, 'look', 'here off')).toContain('your usual look is back')
  expect(stored.look).toEqual({ v: 1, preset: 'ocean' })
  expect(stored.auto).toEqual({ folders: {} })
})

test('a chat in a folder with a look of its own opens with it, keeping the usual look for elsewhere', async ($, on) => {
  const { stored, seen } = world(on, { look: { v: 1, preset: 'ocean' }, auto: { folders: { '/work': { v: 1, preset: 'rust' } } } })
  await start($)
  expect(stored.look).toEqual({ v: 1, preset: 'rust' })
  expect(stored.auto).toMatchObject({ from: '/work', usual: { v: 1, preset: 'ocean' } })
  expect(seen.at(-1)?.op).toBe('set')
})

test('a chat in another folder brings the usual look back', async ($, on) => {
  const { stored } = world(
    on,
    { look: { v: 1, preset: 'rust' }, auto: { folders: { '/work': { v: 1, preset: 'rust' } }, from: '/work', usual: { v: 1, preset: 'ocean' } } },
    { root: () => 'C:\\Projects\\Other' },
  )
  await start($)
  expect(stored.look).toEqual({ v: 1, preset: 'ocean' })
  expect(stored.auto).toEqual({ folders: { '/work': { v: 1, preset: 'rust' } } })
})

test('shuffle puts on another of My backgrounds as a chat starts', async ($, on) => {
  const { stored, logs } = world(on, {
    myScenes: [
      { id: 'my-1', name: 'Red', svg: RED },
      { id: 'my-2', name: 'Green', svg: GREEN },
    ],
    look: { v: 1, preset: 'ocean', backdrop: { scene: 'ccc-custom', name: 'Red', svg: RED } },
    auto: { shuffle: 'chat' },
  })
  clock(on)
  await start($)
  expect(logs).toEqual([])
  expect(stored.look).toEqual({ v: 1, preset: 'ocean', backdrop: { scene: 'ccc-custom', name: 'Green', svg: GREEN } })
  expect(stored.auto).toMatchObject({ shuffle: 'chat', shuffled: { id: 'my-2' } })
})

test('shuffle each day waits for the next day, and /bg shuffle turns it on and off', async ($, on) => {
  const { stored } = world(on, {
    myScenes: [
      { id: 'my-1', name: 'Red', svg: RED },
      { id: 'my-2', name: 'Green', svg: GREEN },
    ],
    look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Red', svg: RED } },
    auto: { shuffle: 'day', shuffled: { day: new Date(NOW).toDateString(), id: 'my-1' } },
  })
  clock(on)
  await start($)
  expect(stored.look).toMatchObject({ backdrop: { name: 'Red' } })
  expect(await run($, 'bg', 'shuffle off')).toContain('Shuffle is off')
  expect(stored.auto).toEqual({})
  expect(await run($, 'bg', 'shuffle chat')).toContain('from My backgrounds in each new chat')
  expect(stored.auto).toEqual({ shuffle: 'chat' })
  expect(await run($, 'bg', 'shuffle sometimes')).toContain('How often?')
})

/** A pretend weather service: Open-Meteo's two answers, the weather code given by `code`. */
const weatherService = (on: On, code: () => number) => {
  const asked: string[] = []
  on('http.fetch', (_, e) => {
    const url = String((e as { url: string }).url)
    asked.push(url)
    const body = url.includes('geocoding')
      ? url.includes('Nowhere')
        ? {}
        : { results: [{ name: 'Oslo', latitude: 59.91, longitude: 10.75, country: 'Norway' }] }
      : { current: { weather_code: code() } }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } } as never
  })
  return asked
}

test('/weather real shows the weather in a town on the photo, through the weather shader even while it is dry', async ($, on) => {
  const { stored } = world(on, { myScenes: [{ id: 'my-1', name: 'Harbour', svg: PHOTO }], look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Harbour', svg: PHOTO } } })
  let code = 63
  const asked = weatherService(on, () => code)
  await start($)
  expect(await run($, 'weather', 'real Oslo')).toContain('the weather in Oslo, Norway: rain right now')
  expect(asked[0]).toContain('name=Oslo')
  expect(asked[1]).toContain('latitude=59.91&longitude=10.75')
  expect(stored.auto).toEqual({ town: { name: 'Oslo, Norway', lat: 59.91, lon: 10.75, fx: 1 } })
  const ui = await $.ui.mount(backdrop('ccc-custom'))
  expect(await shaderOf(ui)).toMatchObject({ module: 'hooks/shaders/photo-weather.ts', values: { fx: 1 } })
  // The photo's drawing is left as it is: only the shader's number changes with the weather.
  expect((stored.look as { backdrop: { svg: string } }).backdrop.svg).toBe(PHOTO)
  code = 0
  expect(await run($, 'weather', 'real Oslo')).toContain('dry right now')
  expect(await shaderOf(ui)).toMatchObject({ module: 'hooks/shaders/photo-weather.ts', values: { fx: 0 } })
  expect(await run($, 'weather', 'real Nowhere')).toContain("Couldn't find a town called Nowhere")
  expect(await run($, 'weather')).toContain('the weather in Oslo, Norway, dry now')
  // Choosing the photo's own weather turns the real weather off.
  expect(await run($, 'weather', 'snow')).toBe('Snow on Harbour. The real weather is off now.')
  expect(stored.auto).toEqual({})
  expect(await shaderOf(ui)).toMatchObject({ module: 'hooks/shaders/photo-weather.ts', values: { fx: 2 } })
  await ui.unmount()
})

test('the weather codes the weather service gives become rain, snow or mist on the photo, and none when dry', () => {
  expect(weatherOfCode(0)).toBeUndefined()
  expect(weatherOfCode(3)).toBeUndefined()
  expect(weatherOfCode(45)).toEqual({ kind: 'mist' })
  expect(weatherOfCode(53)).toEqual({ kind: 'rain', amount: 'light' })
  expect(weatherOfCode(63)).toEqual({ kind: 'rain' })
  expect(weatherOfCode(95)).toEqual({ kind: 'rain', amount: 'heavy' })
  expect(weatherOfCode(73)).toEqual({ kind: 'snow' })
  expect(weatherOfCode(86)).toEqual({ kind: 'snow', amount: 'heavy' })
})

test("a phone shows a converted photo's phone drawing in place of its soft cells; the desktop keeps the photo shader", async ($, on) => {
  world(on, { look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Harbour', svg: PHOTO, phone: PHONE } } })
  await start($)
  const phone = await $.ui.mount(backdrop('ccc-custom', 'mobile'))
  expect((await phone.find({ type: 'Svg' }))?.props.source).toBe(PHONE)
  await phone.unmount()
  const desk = await $.ui.mount(backdrop('ccc-custom'))
  expect(await shaderOf(desk)).toMatchObject({ module: 'hooks/shaders/photo.ts' })
  await desk.unmount()
})

test('the look tool takes the phone drawing from beside a converted photo file, and keeps it in My backgrounds', async ($, on) => {
  const { stored } = world(on)
  const files: Record<string, string> = { 'C:/photos/harbour background.svg': PHOTO, 'C:/photos/harbour background phone.svg': PHONE }
  const at = (e: unknown) => (e as { path: string }).path.replace(/\\/g, '/')
  on('fs.stat', (_, e) => {
    const text = files[at(e)]
    if (text === undefined) throw new Error('ENOENT')
    return { value: { kind: 'file', size: text.length, mtimeMs: 0, isLink: false } } as never
  })
  on('fs.read', (_, e) => ({ value: files[at(e)] }) as never)
  await start($)
  const ran = (await $.tool.call({
    tool: 'mcp__cccustomized__look',
    action: 'set',
    look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Harbour', svgFile: 'C:/photos/harbour background.svg' } },
  } as never)) as { isError?: true }
  expect(ran.isError).toBeUndefined()
  expect(stored.look).toMatchObject({ backdrop: { svg: PHOTO, phone: PHONE } })
  expect(stored.myScenes).toEqual([{ id: 'my-1', name: 'Harbour', svg: PHOTO, phone: PHONE }])
})

test('the Backgrounds panel sets shuffle and the glow, and Outside offers /weather real for a photo', async ($, on) => {
  const { stored } = world(on, { myScenes: [{ id: 'my-1', name: 'Harbour', svg: PHOTO }], look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Harbour', svg: PHOTO } } })
  const filled: string[] = []
  on('prompt.fill', (_, e) => {
    filled.push((e as { text: string }).text)
    return { isFilled: true } as never
  })
  await start($)
  const ui = await openStudio($)
  await ui.press({ key: 'view:backgrounds' })
  await ui.press({ key: 'bg-shuffle:day' })
  expect(stored.auto).toEqual({ shuffle: 'day' })
  expect(await ui.find({ text: /A different background each day/ })).toBeDefined()
  await ui.press({ key: 'bg-glow:off' })
  expect(stored.auto).toEqual({ shuffle: 'day', glow: false })
  await ui.press({ key: 'bg-cheer:off' })
  expect(stored.auto).toEqual({ shuffle: 'day', glow: false, cheer: false })
  await ui.press({ key: 'bg-weather:outside' })
  expect(filled).toEqual(['/weather real '])
  // Day and night needs a town: with none for the weather either, it offers /bg sun.
  await ui.press({ key: 'bg-sun:on' })
  expect(filled).toEqual(['/weather real ', '/bg sun '])
  await ui.unmount()
})

// Day and night: Oslo at 23:17 UTC on 21 June 2026 is just after its midsummer midnight, the sun 6.6° down.
const OSLO_MIDNIGHT = Date.UTC(2026, 5, 21, 23, 17)

test("the sun's height: high at midsummer noon in Oslo, just below the horizon at midnight, overhead on the equator in March", () => {
  const near = (got: number, want: number) => expect(Math.abs(got - want)).toBeLessThan(1)
  near(sunElevation(Date.UTC(2026, 5, 21, 11, 17), 59.91, 10.75), 53.5)
  near(sunElevation(OSLO_MIDNIGHT, 59.91, 10.75), -6.6)
  expect(sunElevation(Date.UTC(2026, 2, 20, 12, 7), 0, 0)).toBeGreaterThan(88)
  expect([sunLevel(30), sunLevel(6), sunLevel(-30)]).toEqual([1, 0.5, -1])
})

test('the sun rides in the photo shader’s q and comes back out as the shader reads it, after the app rounds it', () => {
  // As shaders/photo.ts level() and sun(); the app keeps about 1024 steps of q's range, 0 to 4.
  const read = (q: number) => {
    const kept = (Math.round((q / 4) * 1023) / 1023) * 4
    const level = Math.floor(kept + 0.01)
    return [level, Math.max(-1, Math.min(1, 1 - (kept - level) / 0.45))]
  }
  for (const q of [2, 3, 4]) {
    expect(withSun(q, null)).toBe(q)
    for (const sun of [1, 0.5, 0, -0.37, -1]) {
      const [level, back] = read(withSun(q, sun))
      expect({ q, sun, level }).toEqual({ q, sun, level: q })
      expect(Math.abs((back ?? 0) - sun)).toBeLessThan(0.01)
    }
  }
})

test('/bg sun follows the sun in a town: the photo shader takes it in q, and /bg sun off gives the photo back', async ($, on) => {
  const { stored } = world(on, { myScenes: [{ id: 'my-1', name: 'Harbour', svg: PHOTO }], look: { v: 1, backdrop: { scene: 'ccc-custom', name: 'Harbour', svg: PHOTO } } })
  on('clock.now', () => ({ value: OSLO_MIDNIGHT }) as never)
  const asked = weatherService(on, () => 0)
  await start($)
  expect(await run($, 'bg', 'sun on')).toContain('Which town?')
  expect(await run($, 'bg', 'sun Oslo')).toBe("Your photo now follows the sun in Oslo, Norway: it's night there now. /bg sun off stops it.")
  expect(stored.auto).toEqual({ sun: { name: 'Oslo, Norway', lat: 59.91, lon: 10.75 } })
  const ui = await $.ui.mount(backdrop('ccc-custom'))
  const q = async () => Number((await shaderOf(ui))?.values?.q)
  expect(Math.abs((await q()) - withSun(3, sunLevel(-6.6)))).toBeLessThan(0.01)
  expect(await run($, 'bg', 'sun')).toBe('Your photo follows the sun in Oslo, Norway. /bg sun off stops it.')
  expect(await run($, 'bg', 'sun off')).toContain('Day and night is off')
  expect(await q()).toBe(3)
  expect(stored.auto).toEqual({})
  // On again at the town the real weather uses: no second look-up.
  await run($, 'weather', 'real Oslo')
  const lookups = asked.filter(url => url.includes('geocoding')).length
  expect(await run($, 'bg', 'sun on')).toContain('follows the sun in Oslo, Norway')
  expect(asked.filter(url => url.includes('geocoding')).length).toBe(lookups)
  expect((await q()) % 1).toBeGreaterThan(0.5)
  await ui.unmount()
})
