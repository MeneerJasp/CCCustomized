import { buffer, clamp, dot, dt, first, floor, fract, length, max, min, mix, picture, pointers, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Rain on glass: a misted window over the city lights. The mist is kept between frames: moving the pointer wipes a
// clear streak through it (a press wipes wider), and the glass slowly mists over again, in blotches, as real glass
// does. Drops slide down in stick-and-slip surges along wandering paths, each a little lens that shows the lights
// behind it upside down, and leave a clear trail of tiny droplets that dries and mists over behind them. Shader
// space is y up, so sliding down is y going down. Quality: Medium two sizes of drops, High three, Ultra high adds
// beads of condensation in the mist. Nothing swings light to dark quickly, so nothing flashes. While Claude works
// (busy) the rain is heavier: drops fade into nearly every column, not seven in ten.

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

function hash(p: vec2): number {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
}

/** How far `at` is from the segment from `a` to `b`. */
function toSegment(at: vec2, a: vec2, b: vec2): number {
  const ab = vec2(b - a)
  const t = clamp(dot(vec2(at - a), ab) / max(dot(ab, ab), 0.0001), 0, 1)
  return length(vec2(at - a - ab * t))
}

/**
 * One layer of drops, one to a column `w` points wide, sliding at about `speed` points a second. Gives xy how far
 * the drop bends the view (points), z how much of a drop or trail droplet this spot is, w the light on it (its
 * highlight, less its darker rim). The path does not depend on `r`, so the mist can clear a wider swathe.
 */
function drops(at: vec2, w: number, r: number, speed: number, seed: number): vec4 {
  const c = floor(at.x / w)
  // One lookup, spread into the numbers a drop needs.
  const h = hash(vec2(c, seed))
  const odds = fract(h * 23.17)
  // Seven columns in ten have a drop; while busy, most of the rest fade one in too.
  const has = mix(step(0.3, odds), step(0.05, odds), work())
  const span = size.y + 160
  // Drops stick, then slip: twelve surges a trip, each from a pause.
  const g = ((time * speed * (0.6 + 0.8 * fract(h * 13.7))) / span + fract(h * 7.31)) * 12
  const slide = (floor(g) + smoothstep(0.25, 0.95, fract(g))) / 12
  const y = size.y + 80 - fract(slide) * span
  const phase = 6.2832 * fract(h * 5.3)
  const x = (c + 0.5 + 0.3 * (fract(h * 3.9) - 0.5)) * w
  const rd = r * (0.75 + 0.5 * fract(h * 9.1))
  // Rounder below, drawn out above, along a wandering path.
  const path = x + w * 0.05 * sin(at.y * 0.035 + phase)
  const d = vec2(at.x - path, at.y - y)
  const e = vec2(d.x, d.y / (1 + 0.55 * step(0, d.y)))
  const k = length(e) / rd
  const drop = (1 - smoothstep(0.8, 1, k)) * has
  // Behind it, a line of tiny droplets it left, smaller the longer ago it passed.
  const row = floor(at.y / 7)
  const t = fract(h * 31.7 + row * 0.6180339)
  const cy = (row + 0.5) * 7
  const centre = vec2(path + (t - 0.5) * rd * 0.6, cy)
  const above = at.y - y
  const left = has * step(0, above) * clamp(1 - above / (70 + 200 * fract(h * 41.3)), 0, 1)
  const tr = max(rd * 0.3 * (0.4 + 0.6 * t) * left * step(0.35, fract(t * 7.7)), 0.001)
  const near = vec2(at - centre)
  const trail = (1 - smoothstep(tr * tr * 0.36, tr * tr, dot(near, near))) * step(0.02, tr) * (1 - drop)
  // A drop shows the view from much wider, upside down; light catches its top left, its rim is darker.
  const bend = vec2(d * (-2.6 * drop) + near * (-1.6 * trail))
  const lit = vec2(e / rd - vec2(-0.3, 0.42))
  const shine = clamp(1 - dot(lit, lit) * 11, 0, 1) * drop * 0.55
  const rim = k * k * drop * 0.35
  return vec4(bend, drop + trail, shine - rim + trail * 0.12)
}

// The lights, blurred as mist sees them: twice smaller, then once more, each from a few samples.
const half: Buffer = buffer({ scale: 0.25 }, p => {
  const o = vec2(vec2(3, 3) / size)
  const a = vec3(scene.sample(vec2(p.uv + o)).rgb)
  const b = vec3(scene.sample(vec2(p.uv - o)).rgb)
  const c = vec3(scene.sample(vec2(p.uv + vec2(o.x, -o.y))).rgb)
  const d = vec3(scene.sample(vec2(p.uv + vec2(-o.x, o.y))).rgb)
  return vec4(vec3((a + b + c + d) * 0.25), 1)
})

const soft: Buffer = buffer({ scale: 0.0625 }, p => {
  const o = vec2(vec2(10, 10) / size)
  let sum = vec3(half.sample(p.uv).rgb)
  sum = vec3(sum + half.sample(vec2(p.uv + vec2(o.x, 0))).rgb + half.sample(vec2(p.uv - vec2(o.x, 0))).rgb)
  sum = vec3(sum + half.sample(vec2(p.uv + vec2(0, o.y))).rgb + half.sample(vec2(p.uv - vec2(0, o.y))).rgb)
  sum = vec3(sum + half.sample(vec2(p.uv + o * 0.7)).rgb + half.sample(vec2(p.uv - o * 0.7)).rgb)
  sum = vec3(sum + half.sample(vec2(p.uv + vec2(o.x, -o.y) * 0.7)).rgb + half.sample(vec2(p.uv + vec2(-o.x, o.y) * 0.7)).rgb)
  return vec4(vec3(sum / 9), 1)
})

// a: how misted the glass is, 0 clear to 1 fully misted, kept between frames; rgb: the colour of the mist there.
const fog: Buffer = buffer({ scale: 0.25, float: 16 }, p => {
  const at = vec2(p.uv * size)
  let f = first ? 0.95 : fog.sample(p.uv).a
  // It mists over again in about twenty seconds, faster in some patches than others.
  const patch = 0.5 + 0.5 * sin(at.x * 0.021 + 0.7) * sin(at.y * 0.017 + 1.3)
  f = min(f + dt * (0.03 + 0.04 * patch), 1)
  for (const q of pointers) {
    const here = 1 - step(0.001, q.gone)
    const reach = 26 + 24 * q.down
    f = f * (1 - (1 - smoothstep(reach * 0.5, reach, toSegment(at, q.was, q.at))) * here)
  }
  // Each drop clears its own path.
  let wet = drops(at, 84, 10, 70, 1.3).z + drops(at, 47, 7, 55, 5.7).z
  if (v.q > 2.5) wet = wet + drops(at, 29, 5, 40, 9.1).z
  const blur = soft.sample(p.uv)
  const bright = dot(vec3(blur.rgb), vec3(0.3, 0.59, 0.11))
  const grey = vec3(mix(vec3(blur.rgb), vec3(bright), 0.35))
  // Mist greys a dark view and whitens a light one.
  const misted = vec3(mix(vec3(grey * 0.78 + vec3(0.12, 0.14, 0.17)), vec3(mix(grey, vec3(1), 0.4)), smoothstep(0.45, 0.7, bright)))
  return vec4(misted, f * (1 - min(wet, 1)))
})

export default shader({
  fps: 30,
  passes: [
    half,
    soft,
    fog,
    picture(p => {
      const at = p.point
      let lens = vec4(drops(at, 84, 7.5, 70, 1.3))
      lens = vec4(lens + drops(at, 47, 5, 55, 5.7))
      if (v.q > 2.5) lens = vec4(lens + drops(at, 29, 3.2, 40, 9.1))
      const m = min(lens.z, 1)
      const glassFog = fog.sample(p.uv)
      const mist = glassFog.a * (1 - m)
      let light = lens.w
      // Ultra high: beads of condensation sit in the mist.
      if (v.q > 3.5) {
        const g = vec2(at / 10)
        const bh = hash(vec2(floor(g)))
        const br = 0.07 + 0.13 * fract(bh * 3.3)
        const bd = vec2(fract(g) - vec2(0.25 + 0.5 * bh, 0.25 + 0.5 * fract(bh * 7.7)))
        const edge = p.px / 10
        const bead = (1 - smoothstep(br - edge * 1.5, br, length(bd))) * step(0.3, fract(bh * 11.1)) * smoothstep(0.35, 0.8, mist)
        const glint = vec2(bd - vec2(-0.3 * br, 0.35 * br))
        light = light + bead * ((1 - smoothstep(0, br * br * 0.36, dot(glint, glint))) * 0.45 - 0.1)
      }
      const view = scene.sample(vec2(p.uv + vec2(lens.xy) / size))
      const glass = vec3(mix(vec3(view.rgb), vec3(glassFog.rgb), mist * 0.94))
      return vec4(needs(vec3(glass * (1 - 0.08 * m) + vec3(light)), p.uv), 1)
    }),
  ],
})
