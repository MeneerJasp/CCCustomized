import type { LookBackdrop } from '../types'

// Sound for every look. The app makes it from numbers (no recordings) and plays it only once the person turns the
// theme's sound on: an ambience that fits the background, and a soft cue for each of Claude's moments (a message
// sent, a tool call, a question, the turn done or failed, a compaction, a click on the bare background).
// Everything is kept quiet and short: tool cues come often, and the app never turns a sound up.

type Layer = Record<string, unknown>
export type Sound = { ambience?: { layers: Layer[]; reverb?: number }; cues?: Record<string, { layers: Layer[]; reverb?: number }> }

export const CUE_MOMENTS = ['send', 'tool', 'compact', 'done', 'ask', 'error', 'click'] as const

/** The cues every look shares: a glassy tick, a soft tap, two bell notes for done, a rising pair for a question. */
const CUES: NonNullable<Sound['cues']> = {
  send: { layers: [{ wave: 'sine', notes: ['E6'], attack: 0.003, release: 0.12, gain: 0.18, filter: { type: 'lowpass', hz: 4000 } }] },
  tool: { layers: [{ wave: 'pink', attack: 0.002, release: 0.05, gain: 0.08, filter: { type: 'bandpass', hz: 2600 } }] },
  compact: { layers: [{ wave: 'white', attack: 0.2, release: 0.6, gain: 0.1, filter: { type: 'bandpass', hz: 500, to: 2500 } }] },
  done: { layers: [{ wave: 'bell', notes: ['G5', 'C6'], step: 0.13, release: 1.2, gain: 0.22 }], reverb: 0.3 },
  ask: { layers: [{ wave: 'bell', notes: ['E5', 'A5'], step: 0.11, release: 0.8, gain: 0.22 }], reverb: 0.2 },
  error: { layers: [{ wave: 'triangle', notes: ['D4', 'A3'], step: 0.16, release: 0.5, gain: 0.18, filter: { type: 'lowpass', hz: 1400 } }] },
  click: { layers: [{ wave: 'bell', notes: ['C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6'], release: 1, gain: 0.16 }], reverb: 0.4 },
}

/** Ambiences, one for each kind of background. Gains stay low: it plays under everything else. */
const AMBIENCES: Record<string, NonNullable<Sound['ambience']>> = {
  // Rain ticking on glass, a soft wash behind it, and now and then a drip.
  rain: {
    layers: [
      { wave: 'crackle', drone: true, gain: 0.22, filter: { type: 'lowpass', hz: 5200 } },
      { wave: 'pink', drone: true, gain: 0.16, filter: { type: 'lowpass', hz: 1400 } },
      { wave: 'sine', notes: ['C6', 'E6', 'G6', 'A6'], scatter: 0.25, attack: 0.002, release: 0.25, glide: -3, gain: 0.05 },
    ],
    reverb: 0.25,
  },
  // A fire: crackle, a low roar that breathes, and the odd pop.
  fire: {
    layers: [
      { wave: 'crackle', drone: true, gain: 0.26, filter: { type: 'bandpass', hz: 2200 } },
      { wave: 'brown', drone: true, gain: 0.24, filter: { type: 'lowpass', hz: 320 }, tremolo: { hz: 0.18, depth: 0.35 } },
      { wave: 'white', scatter: 0.4, attack: 0.002, release: 0.06, gain: 0.07, filter: { type: 'highpass', hz: 2500 } },
    ],
  },
  // Wind that gusts and turns, over a low rumble.
  wind: {
    layers: [
      { wave: 'white', drone: true, gain: 0.16, filter: { type: 'bandpass', hz: 600, to: 2200 }, tremolo: { hz: 0.12, depth: 0.55 } },
      { wave: 'brown', drone: true, gain: 0.18, filter: { type: 'lowpass', hz: 260 } },
    ],
    reverb: 0.2,
  },
  // A summer night: crickets, far off, over still air.
  night: {
    layers: [
      { wave: 'sine', notes: [4300, 4700], scatter: 2.5, attack: 0.002, release: 0.04, gain: 0.04, pan: -0.3 },
      { wave: 'sine', notes: [3900, 4500], scatter: 1.6, attack: 0.002, release: 0.04, gain: 0.035, pan: 0.4 },
      { wave: 'pink', drone: true, gain: 0.08, filter: { type: 'lowpass', hz: 500 } },
    ],
    reverb: 0.3,
  },
  // Waves rolling in and drawing back.
  sea: {
    layers: [
      { wave: 'brown', drone: true, gain: 0.3, filter: { type: 'lowpass', hz: 420, to: 1500 }, tremolo: { hz: 0.09, depth: 0.6 } },
      { wave: 'pink', drone: true, gain: 0.08, filter: { type: 'highpass', hz: 2500 }, tremolo: { hz: 0.09, depth: 0.7 } },
    ],
    reverb: 0.2,
  },
  // Water close by: a lapping wash and small bubbles.
  water: {
    layers: [
      { wave: 'pink', drone: true, gain: 0.14, filter: { type: 'lowpass', hz: 900 }, tremolo: { hz: 0.3, depth: 0.3 } },
      { wave: 'sine', notes: ['C5', 'E5', 'G5', 'C6'], scatter: 0.5, attack: 0.002, release: 0.14, glide: 12, gain: 0.05 },
    ],
    reverb: 0.3,
  },
  // Deep space: a slow low hum and a faint high shimmer.
  space: {
    layers: [
      { wave: 'saw', notes: ['A1', 'E2'], drone: true, gain: 0.1, filter: { type: 'lowpass', hz: 260 } },
      { wave: 'sine', notes: ['A4', 'E5'], drone: true, gain: 0.03, tremolo: { hz: 0.1, depth: 0.6 } },
      { wave: 'bell', notes: ['E6', 'B6', 'A6'], scatter: 0.06, attack: 0.01, release: 2, gain: 0.04 },
    ],
    reverb: 0.6,
  },
  // A soft open chord that swells like the lights, with a bell now and then.
  aurora: {
    layers: [
      { wave: 'sine', notes: ['C3', 'G3', 'E4'], drone: true, gain: 0.09, filter: { type: 'lowpass', hz: 1100, to: 2400 }, tremolo: { hz: 0.08, depth: 0.4 } },
      { wave: 'bell', notes: ['C5', 'E5', 'G5', 'B5', 'D6'], scatter: 0.08, attack: 0.01, release: 2, gain: 0.05 },
    ],
    reverb: 0.6,
  },
  // A breeze through grass and leaves.
  breeze: {
    layers: [
      { wave: 'pink', drone: true, gain: 0.12, filter: { type: 'bandpass', hz: 900, to: 1800 }, tremolo: { hz: 0.1, depth: 0.5 } },
      { wave: 'crackle', scatter: 0.3, attack: 0.01, release: 0.3, gain: 0.04, filter: { type: 'highpass', hz: 3000 } },
    ],
    reverb: 0.15,
  },
  // A warm room: low hum and a quiet chord.
  lounge: {
    layers: [
      { wave: 'pink', drone: true, gain: 0.08, filter: { type: 'lowpass', hz: 450 } },
      { wave: 'triangle', notes: ['F3', 'C4', 'A4'], drone: true, gain: 0.05, filter: { type: 'lowpass', hz: 900 }, tremolo: { hz: 0.06, depth: 0.3 } },
    ],
    reverb: 0.4,
  },
  // Slow warm blobs: a round low drone and soft bubbles.
  bubbles: {
    layers: [
      { wave: 'triangle', notes: ['D3', 'A3'], drone: true, gain: 0.08, filter: { type: 'lowpass', hz: 700 }, tremolo: { hz: 0.05, depth: 0.4 } },
      { wave: 'sine', notes: ['D5', 'F5', 'A5'], scatter: 0.35, attack: 0.01, release: 0.3, glide: 7, gain: 0.05 },
    ],
    reverb: 0.4,
  },
  // A neon arcade at night: a held bass and a slow arpeggio falling in by chance.
  retro: {
    layers: [
      { wave: 'saw', notes: ['A1'], drone: true, gain: 0.08, filter: { type: 'lowpass', hz: 400, to: 900 } },
      { wave: 'square', notes: ['A4', 'C5', 'E5', 'G5'], scatter: 0.6, attack: 0.005, release: 0.18, gain: 0.03, filter: { type: 'lowpass', hz: 2400 } },
    ],
    reverb: 0.35,
  },
}

/** Which ambience each background has. */
const KIND: Record<string, keyof typeof AMBIENCES> = {
  'ccc-rain': 'rain', 'ccc-window': 'rain', 'ccc-live-rainglass': 'rain',
  'ccc-live-embers': 'fire',
  'ccc-snow': 'wind', 'ccc-live-blizzard': 'wind', 'ccc-dunes': 'wind',
  'ccc-fireflies': 'night', 'ccc-live-swarm': 'night',
  'ccc-tide': 'sea', 'ccc-live-tide': 'sea',
  'ccc-live-caustics': 'water', 'ccc-live-liquid': 'water',
  'ccc-stars': 'space', 'ccc-nebula': 'space', 'ccc-orbits': 'space', 'ccc-meteors': 'space', 'ccc-live-hyperspace': 'space',
  'ccc-aurora': 'aurora', 'ccc-live-aurora': 'aurora',
  'ccc-clouds': 'breeze', 'ccc-petals': 'breeze', 'ccc-leaves': 'breeze', 'ccc-live-smoke': 'breeze',
  'ccc-drift': 'lounge', 'ccc-lanterns': 'lounge', 'ccc-bokeh': 'lounge', 'ccc-live-light': 'lounge', 'ccc-live-dots': 'lounge',
  'ccc-lava': 'bubbles', 'ccc-live-metaballs': 'bubbles', 'ccc-mesh': 'bubbles', 'ccc-silk': 'bubbles', 'ccc-shapes': 'bubbles',
  'ccc-synthwave': 'retro', 'ccc-code': 'retro', 'ccc-pixels': 'retro',
}

/** A look's sound: the cues, and the ambience of its background when it has a scene of ours. */
export function soundFor(backdrop: LookBackdrop | Record<string, unknown> | undefined): Sound {
  const scene = backdrop && 'scene' in backdrop && typeof backdrop.scene === 'string' ? backdrop.scene : undefined
  const kind = scene !== undefined ? KIND[scene] : undefined
  return { ...(kind ? { ambience: AMBIENCES[kind] } : {}), cues: CUES }
}

// The app's limits, as its theme types give them: a sound outside them is refused.
const NOTE = /^[A-G](#|b)?[0-8]$/
const range = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
const TONES = ['sine', 'triangle', 'square', 'saw', 'bell']
const NOISES = ['white', 'pink', 'brown', 'crackle']

function checkLayer(l: Layer, path: string, ambient: boolean): string | null {
  const isTone = TONES.includes(l.wave as string)
  if (!isTone && !NOISES.includes(l.wave as string)) return `${path}.wave: one of ${[...TONES, ...NOISES].join(', ')}`
  if (l.gain !== undefined && !range(l.gain, 0, 1)) return `${path}.gain: 0 to 1`
  if (l.pan !== undefined && !range(l.pan, -1, 1)) return `${path}.pan: -1 to 1`
  const f = l.filter as { type?: unknown; hz?: unknown; to?: unknown } | undefined
  if (f !== undefined && (!['lowpass', 'highpass', 'bandpass'].includes(f.type as string) || !range(f.hz, 20, 10000) || (f.to !== undefined && !range(f.to, 20, 10000)))) return `${path}.filter: a type and hz 20 to 10000`
  const t = l.tremolo as { hz?: unknown; depth?: unknown } | undefined
  if (t !== undefined && (!range(t.hz, 0.05, 30) || !range(t.depth, 0, 1))) return `${path}.tremolo: hz 0.05 to 30, depth 0 to 1`
  if (isTone) {
    const notes = l.notes
    if (!Array.isArray(notes) || notes.length < 1 || notes.length > 16) return `${path}.notes: 1 to 16`
    for (const n of notes) if (!(typeof n === 'string' ? NOTE.test(n) : n === 0 || range(n, 20, 10000))) return `${path}.notes: note names, 20 to 10000 hertz or 0`
    if (l.step !== undefined && !range(l.step, 0, 2)) return `${path}.step: 0 to 2`
    if (l.glide !== undefined && !range(l.glide, -24, 24)) return `${path}.glide: -24 to 24`
  }
  const drone = l.drone === true
  if (drone && !ambient) return `${path}.drone: only in an ambience`
  if (ambient && !drone && !range(l.scatter, 0.02, 10)) return `${path}.scatter: 0.02 to 10 a second, or drone: true`
  if (!drone) {
    if (l.attack !== undefined && !range(l.attack, 0.002, 2)) return `${path}.attack: 0.002 to 2`
    if (l.release !== undefined && !range(l.release, 0.01, 4)) return `${path}.release: 0.01 to 4`
  }
  return null
}

function checkPart(part: unknown, path: string, ambient: boolean): string | null {
  const p = part as { layers?: unknown; reverb?: unknown } | undefined
  if (typeof p !== 'object' || p === null || !Array.isArray(p.layers) || p.layers.length < 1 || p.layers.length > 8) return `${path}.layers: 1 to 8`
  if (p.reverb !== undefined && !range(p.reverb, 0, 1)) return `${path}.reverb: 0 to 1`
  for (const [i, layer] of p.layers.entries()) {
    const problem = checkLayer(layer as Layer, `${path}.layers[${i}]`, ambient)
    if (problem !== null) return problem
  }
  return null
}

/** What the app would refuse in a sound, or null. A test holds every sound of ours to it. */
export function checkSound(sound: unknown): string | null {
  const s = sound as Sound
  if (typeof s !== 'object' || s === null) return 'sound: an object'
  if (s.ambience !== undefined) {
    const problem = checkPart(s.ambience, 'ambience', true)
    if (problem !== null) return problem
  }
  for (const [moment, cue] of Object.entries(s.cues ?? {})) {
    if (!(CUE_MOMENTS as readonly string[]).includes(moment)) return `cues.${moment}: one of ${CUE_MOMENTS.join(', ')}`
    const problem = checkPart(cue, `cues.${moment}`, false)
    if (problem !== null) return problem
  }
  return null
}
