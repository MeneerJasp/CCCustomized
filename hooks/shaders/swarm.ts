import { abs, buffer, cos, dot, dt, exp, first, fract, length, max, min, mix, picture, pointers, px, range, scene, shader, shapes, sin, size, smoothstep, sqrt, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Swarm: fireflies over the meadow. Every fly is kept between frames with where it is and how fast it goes, and
// flies its own loose loop around the swarm, which drifts after the pointer (or wanders on its own); flies keep
// out of each other's way. A fast sweep of the pointer scares the ones near it off; a press scatters them all and
// they dim for a moment, startled, then drift back. Each glows in slow blinks, with a soft halo that lights the
// grass, and at Ultra high leaves a faint trail. A blink lasts over half a second and comes every few, so nothing
// flashes. Quality: Medium 16 flies, High 28, Ultra high 40 with trails. While Claude works (busy) the flies fly 1.6
// times as fast, glow brighter and blink twice as often.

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
const COUNT = 40

function random(n: number): number {
  return fract(sin(n * 91.73) * 43758.5453)
}

// xy: where the swarm gathers, in points; z: the extra seconds busy has added, so the flies speed up without jumping.
const home: Buffer = buffer({ size: [1, 1], float: 32 }, () => {
  let target = vec2(vec2(0.5 + 0.25 * sin(time * 0.07), 0.5 + 0.18 * cos(time * 0.05)) * size)
  for (const q of pointers) {
    if (q.gone < 0.01) target = vec2(q.at)
  }
  const last = home.at(vec2(0))
  const from = first ? target : vec2(last.xy)
  return vec4(vec2(mix(from, target, 1 - exp(-dt * 0.9))), (first ? 0 : last.z) + dt * work() * 0.6, 1)
})

// One texel a fly: xy where it is, zw how fast it goes, in points.
const flies: Buffer = buffer({ size: [COUNT, 1], float: 32 }, p => {
  const i = p.cell.x
  const h = random(i + 1)
  const me = flies.at(p.cell)
  const centre = vec2(home.at(vec2(0)).xy)
  let pos = vec2(me.xy)
  let vel = vec2(me.zw)
  if (first) {
    pos = vec2(centre + (vec2(h, fract(h * 7.1)) - 0.5) * 300)
    vel = vec2(0)
  }
  const k = min(dt, 0.05)
  const count = 16 + 12 * step(2.5, v.q) + 12 * step(3.5, v.q)
  const t = time + home.at(vec2(0)).z
  // Where it wants to be: its own slow loop around the swarm, wobbling.
  const turn = t * (0.15 + 0.25 * fract(h * 5.7)) * (step(0.5, fract(h * 9.1)) * 2 - 1) + 6.28 * h
  const reach = 50 + 130 * fract(h * 3.3)
  const want = vec2(centre + vec2(cos(turn), sin(turn) * 0.7) * reach + vec2(sin(t * 0.7 + i * 1.3), sin(t * 0.9 + i * 2.1)) * 25)
  let pull = vec2(vec2(want - pos) * 1.2 - vel * 1.1)
  // Keeping out of each other's way.
  for (const j of range(COUNT)) {
    const d = vec2(pos - vec2(flies.at(vec2(j, 0)).xy))
    const dd = dot(d, d)
    pull = vec2(pull + d * ((5000 / (dd + 100)) * step(dd, 900) * step(0.5, abs(j - i)) * step(j + 0.5, count)))
  }
  for (const q of pointers) {
    const there = 1 - step(0.001, q.gone)
    const d = vec2(pos - q.at)
    const dd = dot(d, d)
    const away = vec2(d / (sqrt(dd) + 1))
    const moving = length(vec2(q.at - q.was)) / max(dt, 0.001)
    // A fast sweep scares the flies near it; a press scatters them all, once.
    pull = vec2(pull + away * (max(moving - 500, 0) * 3 * exp(-dd / (2 * 110 * 110)) * there))
    vel = vec2(vel + away * (420 * exp(-dd / (2 * 240 * 240)) * q.down * (1 - step(0.0001, q.age))))
  }
  // A firefly's flutter.
  pull = vec2(pull + vec2(sin(t * 3.1 + i * 7.3), sin(t * 2.7 + i * 3.9)) * 40)
  vel = vec2(vel + pull * k)
  return vec4(vec2(pos + vel * k), vel)
})

/** How bright fly `i` glows now: slow blinks, dimmed for a moment near a fresh press. */
function glowOf(i: number, at: vec2): number {
  const h = random(i + 1)
  const period = 2.5 + 2.5 * fract(h * 13.3)
  const phase = fract(time / period + h)
  // While busy, a second blink comes halfway between, as long as the first.
  const other = fract(phase + 0.5) - 0.5
  const blink = 0.3 + 0.7 * (exp(-((phase - 0.5) * (phase - 0.5)) * period * period * 9) + exp(-(other * other) * period * period * 9) * work())
  let calm = 1
  for (const q of pointers) {
    const d = vec2(at - q.at)
    calm = calm * (1 - 0.8 * exp(-dot(d, d) / (2 * 260 * 260)) * q.down * (1 - smoothstep(0.2, 1.4, q.age)))
  }
  return blink * calm * (1 + 0.3 * work())
}

// The flies, sharp, fading behind them at Ultra high; and their halos, on a grid four times coarser.
const sparks: Buffer = buffer({}, p => vec4(vec3(max(vec3(sparks.sample(p.uv).rgb) * (step(3.5, v.q) * exp(-dt * 5)) - 0.004, 0)), 1))
const halos: Buffer = buffer({ scale: 0.25 })

const cores = shapes(
  { count: 1, instances: COUNT, cover: 0.02, draw: 'points', into: sparks, blend: 'add' },
  (vertex, i) => {
    const count = 16 + 12 * step(2.5, v.q) + 12 * step(3.5, v.q)
    const f = vec2(flies.at(vec2(i, 0)).xy)
    return { at: vec2(f / size * 2 - 1), size: min(8 / px, 64), a: vec4(glowOf(i, f), 0, 0, 0), hide: i >= count }
  },
  s => {
    const r = length(vec2(s.coord - 0.5)) * 2
    const k = (1 - smoothstep(0, 1, r)) * (1 - smoothstep(0, 1, r)) * s.a.x
    return vec4(vec3(vec3(1, 1, 0.75) * k), k)
  },
)

const glows = shapes(
  { count: 1, instances: COUNT, cover: 0.6, draw: 'points', into: halos, blend: 'add', clear: true },
  (vertex, i) => {
    const count = 16 + 12 * step(2.5, v.q) + 12 * step(3.5, v.q)
    const f = vec2(flies.at(vec2(i, 0)).xy)
    return { at: vec2(f / size * 2 - 1), size: 64, a: vec4(glowOf(i, f), 0, 0, 0), hide: i >= count }
  },
  s => {
    const r = length(vec2(s.coord - 0.5)) * 2
    const k = exp(-r * r * 5) * (1 - smoothstep(0.8, 1, r)) * s.a.x * 0.35
    return vec4(vec3(vec3(0.85, 1, 0.4) * k), k)
  },
)

export default shader({
  fps: 30,
  passes: [
    home,
    flies,
    sparks,
    halos,
    cores,
    glows,
    picture(p => {
      const c = scene.sample(p.uv)
      const light = vec3(vec3(sparks.sample(p.uv).rgb) + vec3(halos.sample(p.uv).rgb))
      const bright = dot(vec3(c.rgb), vec3(0.3, 0.59, 0.11))
      // Over the light meadow the glow is a warm shade, since light on light would vanish.
      return vec4(needs(vec3(mix(vec3(c.rgb + light), vec3(c.rgb * (vec3(1) - light * vec3(0.2, 0.15, 0.6))), smoothstep(0.5, 0.75, bright))), p.uv), 1)
    }),
  ],
})
