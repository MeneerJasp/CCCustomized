import { expect, test } from 'claude-code/testing'

import { buildTheme } from '../hooks/look'
import { SCENES } from '../hooks/scenes'
import { checkSound, CUE_MOMENTS, soundFor } from '../hooks/sounds'

// Every theme comes with sound: a soft cue for each of Claude's moments, and with a background, an ambience that
// fits it. The app plays it only once the person turns the theme's sound on.

test('every background has an ambience that fits it, and every one keeps to the app limits', () => {
  for (const scene of Object.keys(SCENES)) {
    const sound = soundFor({ scene })
    expect({ scene, ambience: (sound.ambience?.layers.length ?? 0) > 0 }).toEqual({ scene, ambience: scene !== 'ccc-custom' })
    expect({ scene, problem: checkSound(sound) }).toEqual({ scene, problem: null })
  }
})

test('every theme has a cue for each moment Claude has', () => {
  const sound = soundFor(undefined)
  expect(sound.ambience).toBeUndefined()
  expect(Object.keys(sound.cues ?? {}).sort()).toEqual([...CUE_MOMENTS].sort())
  expect(checkSound(sound)).toBeNull()
})

test('the check refuses what the app would refuse', () => {
  const bad: [unknown, string][] = [
    [{ ambience: { layers: [] } }, 'ambience.layers'],
    [{ ambience: { layers: [{ wave: 'pink', drone: true, gain: 2 }] } }, 'gain'],
    [{ ambience: { layers: [{ wave: 'sine', drone: true, notes: ['H9'] }] } }, 'notes'],
    [{ ambience: { layers: [{ wave: 'sine', drone: true, notes: [] }] } }, 'notes'],
    [{ cues: { done: { layers: [{ wave: 'bell', notes: ['C5'], release: 9 }] } } }, 'release'],
    [{ cues: { done: { layers: [{ wave: 'bell', notes: ['C5'], step: 3 }] } } }, 'step'],
    [{ ambience: { layers: [{ wave: 'crackle', scatter: 40 }] } }, 'scatter'],
    [{ ambience: { layers: [{ wave: 'brown', drone: true, filter: { type: 'lowpass', hz: 5 } }] } }, 'filter'],
    [{ ambience: { layers: [{ wave: 'brown', drone: true }], reverb: 2 } }, 'reverb'],
    [{ cues: { wink: { layers: [{ wave: 'sine', notes: ['C5'] }] } } }, 'cues.wink'],
  ]
  for (const [sound, field] of bad) expect({ field, problem: checkSound(sound)?.includes(field) ?? false }).toEqual({ field, problem: true })
})

test('a look brings the sound of its background; a sound of its own wins', () => {
  const live = buildTheme({ v: 1, preset: 'ocean', backdrop: { scene: 'ccc-live-rainglass' } })
  expect(live.ok && (live.value.args as { sound?: unknown }).sound).toEqual(soundFor({ scene: 'ccc-live-rainglass' }))
  const plain = buildTheme({ v: 1, preset: 'ocean' })
  expect(plain.ok && (plain.value.args as { sound?: unknown }).sound).toEqual(soundFor(undefined))
  const own = { ambience: { layers: [{ wave: 'pink', drone: true, gain: 0.2 }] } }
  const mine = buildTheme({ v: 1, preset: 'ocean', backdrop: { scene: 'ccc-live-embers' }, sound: own })
  expect(mine.ok && (mine.value.args as { sound?: unknown }).sound).toEqual(own)
})
