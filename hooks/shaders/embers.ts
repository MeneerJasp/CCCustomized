import { buffer, clamp, dot, dt, exp, first, fract, length, max, min, mix, mod, picture, pointers, px, scene, shader, shapes, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Embers: sparks from a fire below the window. Every spark is kept between frames with where it is, how fast it
// goes and how long it has lived. Each is born in the heat at the foot (shader space is y up) and rises on the
// hot air, tumbling in its eddies, slowed by the air, and cools as it climbs, from white-yellow through orange to
// a dull red, then dies and is born again below. Moving the pointer fans the air, so the sparks near it are blown
// along; a press throws a burst of sparks out from that spot. Each spark is drawn as the short streak it makes in
// a blink, with a soft glow, over heat that shimmers at the foot. Quality: Medium 140 sparks, High 220, Ultra
// high 320. Sparks are small and none blinks fast, so nothing flashes. While Claude works (busy) half as many sparks
// again fade in, and they burn hotter and rise faster over a brighter fire.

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
const COUNT = 480

function random(n: number): number {
  return fract(sin(mod(n, 9973) * 91.73) * 43758.5453)
}

// One column a spark. Row 0: xy where it is, zw how fast it goes (points); row 1: x its age, y how long it lives
// (seconds), z which life this is.
const sparks: Buffer = buffer({ size: [COUNT, 2], float: 32 }, p => {
  const i = p.cell.x
  const me = sparks.at(vec2(i, 0))
  const life = sparks.at(vec2(i, 1))
  let pos = vec2(me.xy)
  let vel = vec2(me.zw)
  let age = life.x
  let span = life.y
  let born = life.z
  const k = min(dt, 0.05)
  age = age + k
  // Born again below once it has burned out or left the window; at the start, spread through a life already.
  let renew = step(span, age) + step(size.y + 30, pos.y)
  if (first) {
    renew = 1
    born = i
  }
  let h = random(i * 13.7 + born * 7.31)
  if (renew > 0.5) {
    born = born + 1
    h = random(i * 13.7 + born * 7.31)
    span = 3 + 4 * fract(h * 5.1)
    age = first ? span * fract(h * 9.7) : 0
    pos = vec2(size.x * (fract(h * 3.3) * 1.2 - 0.1), -12 + (first ? size.y * fract(h * 9.7) * 0.8 : 0))
    vel = vec2((fract(h * 7.9) - 0.5) * 60, (70 + 120 * fract(h * 2.3)) * (1 + 0.4 * work()))
  }
  // A press throws one spark in six out from where it landed.
  for (const q of pointers) {
    if (q.down * (1 - step(0.0001, q.age)) > 0.5 && fract(h * 17.3) < 0.17) {
      const angle = 6.2832 * fract(h * 23.1)
      pos = vec2(q.at)
      vel = vec2(vec2(sin(angle + 1.5708), sin(angle)) * (150 + 250 * fract(h * 29.3)) + vec2(0, 60))
      age = 0
      span = 1.5 + 2 * fract(h * 31.7)
    }
  }
  const heat = 1 - clamp(age / max(span, 0.1), 0, 1)
  // The hot air lifts it less as it cools; eddies tumble it; the air slows it.
  let push = vec2(sin(pos.y * 0.013 + time * 1.1 + h * 40) * 55, sin(pos.x * 0.011 - time * 0.9 + h * 70) * 35 + 45 * heat * (1 + 0.8 * work()))
  for (const q of pointers) {
    const there = 1 - step(0.001, q.gone)
    const path = vec2(q.at - q.was)
    const t = clamp(dot(vec2(pos - q.was), path) / max(dot(path, path), 0.0001), 0, 1)
    const off = vec2(pos - q.was - path * t)
    vel = vec2(mix(vel, vec2(path / max(dt, 0.001) * 0.55), exp(-dot(off, off) / (2 * 80 * 80)) * there * (1 - exp(-k * 6))))
  }
  vel = vec2(vec2(vel + push * k) * exp(-k * 0.6))
  pos = vec2(pos + vel * k)
  return vec4(mix(vec4(pos, vel), vec4(age, span, born, 1), step(0.5, p.cell.y)))
})

/** A spark's colour as it cools, 1 just born to 0 burned out. */
function ember(heat: number): vec3 {
  const orange = vec3(mix(vec3(0.55, 0.08, 0.03), vec3(1, 0.45, 0.12), smoothstep(0, 0.45, heat)))
  return mix(orange, vec3(1, 0.88, 0.55), smoothstep(0.55, 1, heat))
}

// The streaks, sharp; and their glow, on a grid four times coarser.
const streaks: Buffer = buffer({})
const glow: Buffer = buffer({ scale: 0.25 })

/** How much spark `i` shows: the first 140 at Medium, 220 at High, 320 at Ultra high, and while busy half as many
 * again fade in. */
function shownOf(i: number): number {
  const count = 140 + 80 * step(2.5, v.q) + 100 * step(3.5, v.q)
  return mix(work(), 1, 1 - step(count, i)) * (1 - step(count * 1.5, i))
}

/** What a spark shows now: rgb its colour and brightness, a its heat. */
function look(i: number): vec4 {
  const life = sparks.at(vec2(i, 1))
  const heat = 1 - clamp(life.x / max(life.y, 0.1), 0, 1)
  const h = random(i * 13.7 + life.z * 7.31)
  const flicker = 0.75 + 0.25 * sin(time * (2 + 3 * fract(h * 11.3)) + h * 50)
  // It fades in over its first moments and out as it burns out.
  const shown = smoothstep(0, 0.15, life.x) * smoothstep(0, 0.25, heat) * flicker * shownOf(i)
  // While busy they burn hotter.
  return vec4(vec3(ember(min(heat + 0.2 * work(), 1)) * shown), heat)
}

const lines = shapes(
  { count: 4, instances: COUNT, cover: 0.08, draw: 'strip', into: streaks, blend: 'add', clear: true },
  (vertex, i) => {
    const s = sparks.at(vec2(i, 0))
    const vel = vec2(s.zw)
    const fast = max(length(vel), 0.001)
    const dir = vec2(vel / fast)
    const side = vec2(-dir.y, dir.x)
    const tone = vec4(look(i))
    const width = 0.7 + 0.9 * tone.a
    // As long as it travels in a twentieth of a second, so fast sparks streak.
    const back = fast * 0.05 + width
    const end = step(1.5, vertex)
    const across = 1 - 2 * mod(vertex, 2)
    const spot = vec2(vec2(s.xy) + dir * mix(width, -back, end) + side * (across * width))
    return { at: vec2(spot / size * 2 - 1), a: vec4(tone.rgb, across), b: vec4(end, 0, 0, 0), hide: shownOf(i) < 0.001 }
  },
  s => {
    const fade = 1 - s.a.w * s.a.w
    const k = fade * fade * mix(1, 0.25, s.b.x)
    return vec4(vec3(vec3(s.a.rgb) * k), k)
  },
)

const halos = shapes(
  { count: 1, instances: COUNT, cover: 0.4, draw: 'points', into: glow, blend: 'add', clear: true },
  (vertex, i) => {
    const tone = vec4(look(i))
    return { at: vec2(vec2(sparks.at(vec2(i, 0)).xy) / size * 2 - 1), size: 14, a: vec4(tone.rgb, 0), hide: shownOf(i) < 0.001 }
  },
  s => {
    const r = length(vec2(s.coord - 0.5)) * 2
    const k = exp(-r * r * 4) * (1 - smoothstep(0.8, 1, r)) * 0.3
    return vec4(vec3(vec3(s.a.rgb) * k), k)
  },
)

export default shader({
  fps: 60,
  passes: [
    sparks,
    streaks,
    glow,
    lines,
    halos,
    picture(p => {
      // Heat at the foot of the window, and around the pointer.
      let heat = 1 - smoothstep(0, 0.45, p.uv.y)
      for (const q of pointers) {
        const d = vec2((p.uv - vec2(q.where.xy)) * vec2(size.x / size.y, 1))
        heat = heat + exp(-dot(d, d) / 0.01) * 0.6 * (1 - smoothstep(0, 1, q.gone))
      }
      const wave = vec2(sin(p.uv.y * 60 - time * 2.5 + sin(p.uv.x * 20)) * 0.0022 * heat, 0)
      const c = scene.sample(vec2(p.uv + wave))
      const light = vec3(vec3(streaks.sample(p.uv).rgb) + vec3(glow.sample(p.uv).rgb))
      const fire = vec3(1, 0.42, 0.12)
      return vec4(needs(vec3(c.rgb + light + fire * (heat * heat * 0.12 * (1 + 0.5 * work()))), p.uv), 1)
    }),
  ],
})
