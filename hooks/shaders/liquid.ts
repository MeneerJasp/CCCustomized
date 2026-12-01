import { buffer, clamp, dot, dt, exp, first, floor, fract, length, max, min, mix, picture, pointers, range, scene, shader, sin, size, smoothstep, sqrt, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Liquid colour: marbled ink, as on a marbling tray. A slow pattern of folded noise makes the base, in this
// scene's colours. Where each spot's ink came from is kept between frames, so the ink really moves: moving the
// pointer combs through it (a press combs harder), and the strokes stay. A press drops new ink, which spreads in
// a disc and pushes the ink around it outward without losing any, so rings form, as real marbling drops do. The
// strokes slowly relax and the drops slowly fade, so the tray heals in a minute or so. Quality: Medium one fold,
// High two, Ultra high two with finer veins. Slow, so nothing flashes; over the light version the colours are
// pastel. While Claude works (busy) the marble folds and flows 1.7 times as fast and its inks glow a little brighter.

const v = values({ q: [0, 4], busy: [0, 3] })

// busy is 1 while Claude works, 2 while it waits for you (a question or a permission prompt) and 3 while a
// celebration plays: work is how much it works, and needs draws the waiting and the celebration.
const work = (): number => min(v.busy, 1)

/**
 * A soft warm light rising from the bottom edge and breathing slowly while Claude waits for you to answer; and while a
 * celebration plays (busy above 2: tests passed, a commit, a push), rings of gold light rolling out from the bottom
 * middle over a swell of light. The waiting light is worked out only in the lower half (a branch on the pixel's place
 * costs only the area it covers), the celebration only while it plays (a branch on a value costs nothing otherwise).
 */
const needs = (c: vec3, uv: vec2): vec3 => {
  let out = c
  const cheer = min(max(v.busy - 2, 0), 1)
  if (uv.y > 0.5) {
    const rise = smoothstep(0.5, 1, uv.y)
    const glow = min(max(v.busy - 1, 0), 1) * (1 - cheer) * (0.5 + 0.18 * sin(time * 2.4)) * rise * rise * rise
    out = vec3(c + (vec3(1) - c) * vec3(1, 0.66, 0.32) * glow)
  }
  if (cheer > 0.004) {
    // Measured in screen heights from just below the bottom middle, so the rings stay round. Each ring is a sawtooth
    // rolling outward, brightest at its leading edge with a soft glow behind it; a fade keeps them near the bottom.
    const d = length(vec2((uv.x - 0.5) * size.x / size.y, uv.y - 1.08))
    const wave = fract(d * 3.5 - time * 1.4)
    const crest = wave * wave * wave * wave
    const fade = max(1 - d * 0.75, 0)
    const light = cheer * fade * (0.32 * fade + 0.55 * crest)
    out = vec3(out + (vec3(1) - out) * vec3(1, 0.8, 0.45) * min(light, 1))
  }
  return out
}

// x: the extra seconds busy has added, so the marble speeds up without jumping.
const clock: Buffer = buffer({ size: [1, 1], float: 32 }, () => vec4((first ? 0 : clock.at(vec2(0)).x) + dt * work() * 0.7, 0, 0, 1))

function hash(p: vec2): number {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
}

function random(n: number): number {
  return fract(sin(n * 91.73) * 43758.5453)
}

function noise(p: vec2): number {
  const i = vec2(floor(p))
  const f = vec2(fract(p))
  const u = vec2(f * f * (3 - 2 * f))
  return mix(mix(hash(i), hash(vec2(i + vec2(1, 0))), u.x), mix(hash(vec2(i + vec2(0, 1))), hash(vec2(i + vec2(1, 1))), u.x), u.y)
}

function fbm(p: vec2): number {
  return 0.5 * noise(p) + 0.25 * noise(vec2(p * 2.03 + vec2(1.7, 9.2))) + 0.125 * noise(vec2(p * 4.01 + vec2(8.3, 2.8)))
}

/** How big a drop is `age` seconds after its press: it spreads for half a second. */
function spread(age: number): number {
  return 95 * sqrt(smoothstep(0, 0.5, max(age, 0)))
}

/** Where the ink now at `here` (points) was a frame ago. */
function source(here: vec2): vec2 {
  let at = vec2(here)
  for (const q of pointers) {
    const there = 1 - step(0.001, q.gone)
    const path = vec2(q.at - q.was)
    const reach = 22 + 18 * q.down
    const t = clamp(dot(vec2(at - q.was), path) / max(dot(path, path), 0.0001), 0, 1)
    const off = vec2(at - q.was - path * t)
    at = vec2(at - path * (exp(-dot(off, off) / (2 * reach * reach)) * there * (0.5 + 0.5 * q.down)))
    // A spreading drop pushes everything around it out, keeping its area: what is now at distance r was at
    // sqrt(r^2 - the area the drop grew by).
    if (q.down > 0.5) {
      const grew = spread(q.age) * spread(q.age) - spread(q.age - dt) * spread(q.age - dt)
      const d = vec2(at - q.at)
      const dd = max(dot(d, d), 0.0001)
      at = vec2(vec2(q.at) + d * sqrt(max(dd - grew, 0) / dd))
    }
  }
  return at
}

/** The base pattern where the ink came from (`at`, in points): folded noise, 0 to 1. */
function pattern(at: vec2): number {
  const st = vec2(at / size.y)
  const t = (time + clock.at(vec2(0)).x) * 0.035
  let fold = vec2(fbm(vec2(st * 1.6 + vec2(t, -t))), fbm(vec2(st * 1.6 + vec2(5.2 - t, 1.3))))
  if (v.q > 2.5) fold = vec2(fbm(vec2(st * 1.6 + fold * 2 + vec2(t * 1.3, 2.1))), fbm(vec2(st * 1.6 + fold * 2 + vec2(3.1, -t))))
  return fbm(vec2(st * 1.4 + fold * 2.6))
}

// xy: where each spot's ink came from, in points; z: the base pattern there. The pattern is smooth, so a grid a
// quarter as fine holds it, and the picture draws its thin veins sharp from it.
const flow: Buffer = buffer({ scale: 0.5, float: 32 }, p => {
  const here = vec2(p.uv * size)
  let from = vec2(flow.sample(vec2(source(here) / size)).xy)
  if (first) from = vec2(here)
  from = vec2(mix(from, here, 1 - exp(-min(dt, 0.05) / 45)))
  return vec4(from, pattern(from), 1)
})

/** One of the scene's four inks, by `r` from 0 to 1 and round again. The light version's are these, paler. */
function inkColour(r: number): vec3 {
  let c = vec3(mix(vec3(0, 0.7, 0.64), vec3(0.3, 0.49, 1), smoothstep(0.2, 0.3, r)))
  c = vec3(mix(c, vec3(1, 0.36, 0.54), smoothstep(0.45, 0.55, r)))
  c = vec3(mix(c, vec3(1, 0.82, 0.25), smoothstep(0.7, 0.8, r)))
  return mix(c, vec3(0, 0.7, 0.64), smoothstep(0.95, 1, r))
}

// The drops' ink, carried the same way: rgb its colour, a how much of it is here. The picture draws its edge
// crisp from where `a` crosses a half, so a coarse grid holds it.
const drops: Buffer = buffer({ scale: 0.25 }, p => {
  const here = vec2(p.uv * size)
  let ink = vec4(drops.sample(vec2(source(here) / size)))
  if (first) ink = vec4(0)
  ink.a = ink.a * exp(-min(dt, 0.05) / 60)
  for (const q of pointers) {
    if (q.down > 0.5) {
      // Each press picks its ink by when it began, so it keeps it while it spreads.
      const colour = vec3(inkColour(random(floor((time - q.age) * 10))))
      const inside = 1 - smoothstep(spread(q.age) - 1.5, spread(q.age), length(vec2(here - q.at)))
      ink = vec4(mix(ink, vec4(colour, 1), inside * (1 - step(0.55, q.age))))
    }
  }
  return ink
})

// Whether the drawing is the light version, from its darkest of nine spots: its bright inks would fool a single
// look in the dark one.
const mode: Buffer = buffer({ size: [1, 1] }, () => {
  let darkest = 1
  for (const i of range(9)) {
    const at = vec2(0.1 + 0.4 * (i - 3 * floor(i / 3)), 0.1 + 0.4 * floor(i / 3))
    darkest = min(darkest, dot(vec3(scene.sample(at).rgb), vec3(0.3, 0.59, 0.11)))
  }
  return vec4(smoothstep(0.45, 0.7, darkest), 0, 0, 1)
})

export default shader({
  fps: 30,
  passes: [
    clock,
    flow,
    drops,
    mode,
    picture(p => {
      const light = mode.at(vec2(0)).x
      const f = flow.sample(p.uv).z
      const t = (time + clock.at(vec2(0)).x) * 0.035
      // Thin veins of the dark ground run where the folds crowd together.
      const fine = 18 + 10 * step(3.5, v.q)
      const vein = smoothstep(0.9, 1, sin(f * fine + t * 6))
      const ground = vec3(mix(vec3(0.03, 0.07, 0.1), vec3(0.96, 0.97, 0.98), light))
      const ink = drops.sample(p.uv)
      const dropped = smoothstep(0.42, 0.58, ink.a) * min(ink.a * 2, 1)
      const colour = vec3(vec3(mix(vec3(inkColour(fract(f * 1.3 + t * 0.5))), vec3(ink.rgb), dropped)) * (1 + 0.15 * work()))
      return vec4(needs(vec3(mix(vec3(mix(colour, vec3(1), 0.55 * light)), ground, vein * 0.75 * (1 - dropped))), p.uv), 1)
    }),
  ],
})
