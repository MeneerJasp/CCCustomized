import { abs, buffer, dot, dt, exp, first, floor, fract, length, max, min, mix, mod, picture, pointers, range, scene, shader, sign, sin, size, smoothstep, step, time, turn, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Live aurora: curtains of light hang in the upper sky (shader space is y up), each with a crisp lower edge that
// fades upward, green low and violet high with a pink fringe, and fine rays that drift along it. Each curtain's
// edge is a string kept between frames that carries waves: moving the pointer through a curtain drags it, so it
// ripples away along the sky and settles; a press sends a surge of light running both ways along the curtain
// nearest it. The edges and rays are worked out once a frame along a strip, so every pixel only looks them up.
// Over a dark sky the light adds; over the light version it tints. Quality: Medium two curtains, High three,
// Ultra high four. Slow; one surge a press, so nothing flashes. While Claude works (busy) the curtains shine about
// half again as bright and ripple and drift about 1.8 times as fast.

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

// x: the extra seconds busy has added, so the sky speeds up without its curtains jumping.
const clock: Buffer = buffer({ size: [1, 1], float: 32 }, () => vec4((first ? 0 : clock.at(vec2(0)).x) + dt * work() * 0.8, 0, 0, 1))

/** The sky's own time: the time, running faster while busy. */
const now = (): number => time + clock.at(vec2(0)).x

function random(n: number): number {
  return fract(sin(mod(n, 289) * 91.73) * 43758.5453)
}

/** Smooth noise along a line. */
function wobble(x: number): number {
  const i = floor(x)
  const f = fract(x)
  return mix(random(i), random(i + 1), f * f * (3 - 2 * f))
}

/** Where curtain `k`'s edge rests at `x` (0 to 1 across), 0 to 1 up the window. */
function rest(x: number, k: number): number {
  const t = now()
  const a = 0.035 * sin(x * (4.1 + k) + t * (0.05 + 0.02 * k) + k * 1.7)
  const b = 0.02 * sin(x * (9.3 + 2 * k) - t * 0.09 + k * 4.1)
  return 0.5 + 0.075 * k + a + b + 0.008 * sin(x * 23 + t * 0.21 + k)
}

// One row a curtain, 128 points along it: x how far its edge is pushed, y how fast; z and w a surge of light
// running east and west. Four short steps a frame keep the waves steady.
const string: Buffer = buffer({ size: [128, 4], float: 32, repeat: 4 }, p => {
  const k = p.cell.y
  const h = min(dt, 0.05) * 0.25
  const me = string.at(p.cell)
  const l = string.at(vec2(p.cell - vec2(1, 0))).x
  const r = string.at(vec2(p.cell + vec2(1, 0))).x
  const row = (k + 0.5) / 4
  let u = me.x
  let vel = me.y
  // A surge moves 64 points a second; it is read from where it was a step ago.
  let east = string.sample(vec2((p.cell.x + 0.5 - 64 * h) / 128, row)).z * exp(-h * 1.1)
  let west = string.sample(vec2((p.cell.x + 0.5 + 64 * h) / 128, row)).w * exp(-h * 1.1)
  if (first) {
    u = 0
    vel = 0
    east = 0
    west = 0
  }
  const x = (p.cell.x + 0.5) / 128
  vel = vel + h * (38 * 38 * (l + r - 2 * u) - 1.4 * vel - 5 * u)
  for (const q of pointers) {
    const there = 1 - step(0.001, q.gone)
    const move = vec2((vec2(q.where.xy) - vec2(q.where.zw)) / max(dt, 0.001))
    const edge = rest(q.where.x, k)
    const up = q.where.y - edge
    const near = exp(-(up * up) / (2 * 0.1 * 0.1)) * there
    const across = x - q.where.x
    const g = exp(-(across * across) / (2 * 0.035 * 0.035))
    // Dragged by the pointer's rise and fall, and pushed away from its side as it sweeps past.
    const push = move.y + 0.4 * abs(move.x) * sign(-up)
    vel = mix(vel, push * 0.5, min(g * near * h * 12, 1))
    const fresh = q.down * (1 - step(0.0001, q.age)) * (1 - step(0.5, turn))
    east = east + g * near * fresh
    west = west + g * near * fresh
  }
  u = u + vel * h
  return vec4(u, vel, min(east, 1.5), min(west, 1.5))
})

// Along each curtain, 1024 points: x its edge, y how bright its rays are there, z its surge.
const curtain: Buffer = buffer({ size: [1024, 4], float: 16 }, p => {
  const k = p.cell.y
  const x = (p.cell.x + 0.5) / 1024
  const s = string.sample(vec2(x, (k + 0.5) / 4))
  const t = now()
  const rays = wobble(x * 90 + t * 0.6 + k * 13) * 0.55 + wobble(x * 37 - t * 0.35 + k * 7) * 0.45
  const patch = 0.45 + 0.55 * smoothstep(0.2, 0.8, 0.5 + 0.5 * sin(x * 2.3 + t * 0.04 + k * 2))
  return vec4(rest(x, k) + s.x, rays * rays * 1.9 * patch, s.z + s.w, 1)
})

const GREEN = vec3(0.2, 1, 0.58)
const VIOLET = vec3(0.55, 0.32, 1)
const PINK = vec3(1, 0.32, 0.62)

export default shader({
  fps: 60,
  passes: [
    clock,
    string,
    curtain,
    picture(p => {
      const c = scene.sample(p.uv)
      const count = 2 + step(2.5, v.q) + step(3.5, v.q)
      let light = vec3(0)
      let amount = 0
      for (const k of range(4)) {
        if (k < count) {
          const s = curtain.sample(vec2(p.uv.x, (k + 0.5) / 4))
          const dy = p.uv.y - s.x
          const tall = 0.17 - 0.025 * k
          // Crisp below, fading upward; the far curtains are fainter.
          const a = smoothstep(-0.006, 0.003, dy) * exp(-max(dy, 0) / tall * 2.4) * s.y * (1 - 0.17 * k) * (1 + 1.4 * s.z) * (1 + 0.5 * work())
          const tone = vec3(mix(GREEN, VIOLET, smoothstep(0, tall, dy)) + PINK * ((1 - smoothstep(0, 0.012, dy)) * 0.6))
          // The sky around a curtain glows faintly too.
          const haze = exp(-abs(dy) * 9) * 0.12 * (1 - 0.2 * k) * (1 + 0.5 * work())
          light = vec3(light + tone * a + GREEN * haze)
          amount = amount + a
        }
      }
      const bright = dot(vec3(c.rgb), vec3(0.3, 0.59, 0.11))
      const dark = vec3(c.rgb + light * 0.85)
      const pale = vec3(mix(vec3(c.rgb), vec3(light * 0.5), smoothstep(0, 1, amount) * 0.5))
      return vec4(needs(vec3(mix(dark, pale, smoothstep(0.45, 0.7, bright))), p.uv), 1)
    }),
  ],
})
