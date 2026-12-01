import { buffer, dot, dt, exp, first, floor, fract, length, max, min, mix, picture, pointers, range, scene, shader, sin, size, smoothstep, sqrt, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Magnetic dots: a grid of dots drawn crisp here, each on a spring to its place and to its four neighbours, kept
// between frames with how far it is pulled and how fast it moves. The pointer is a magnet: dots near it are drawn
// in toward it, swell and light up, and spring back when it leaves. A press knocks the dots around it outward and
// the knock runs through the grid as a wave, from spring to spring, and dies away. The ground is the drawing's
// own sky, with its dots taken out. Quality: Medium the dots alone, High they swell and light up as they move,
// Ultra high they glow. The grid's quickest sway is under three a second, so nothing flashes. While Claude works
// (busy) a slow swell runs through the grid, and the dots brighten a little.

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
const GAP = 30
const COLS = 96
const ROWS = 64
// The furthest a dot strays, so each pixel only has to look at the four dots around it.
const REACH = GAP * 0.45

/** Where the grid starts, in points: centred on the window. */
const origin = (): vec2 => vec2((size - vec2(COLS, ROWS) * GAP) * 0.5)

// The sky without its dots: of five looks around each spot, the darkest over a dark sky (where the dots are
// lighter) or the lightest over a light one, on a coarse grid since the sky is smooth.
const sky: Buffer = buffer({ scale: 0.125 }, p => {
  const o = vec2(vec2(13, 13) / size)
  let dark = vec3(scene.sample(p.uv).rgb)
  let pale = vec3(dark)
  for (const k of range(4)) {
    const s = vec3(scene.sample(vec2(p.uv + o * vec2(k < 2 ? 1 : -1, k - 2 * floor(k / 2) < 1 ? 1 : -1))).rgb)
    const lum = dot(s, vec3(0.3, 0.59, 0.11))
    dark = vec3(mix(dark, s, step(lum, dot(dark, vec3(0.3, 0.59, 0.11)))))
    pale = vec3(mix(pale, s, step(dot(pale, vec3(0.3, 0.59, 0.11)), lum)))
  }
  const light = smoothstep(0.45, 0.7, dot(pale, vec3(0.3, 0.59, 0.11)))
  return vec4(vec3(mix(dark, pale, light)), light)
})

// One texel a dot: xy how far it is pulled from its place, zw how fast it moves, in points.
const dots: Buffer = buffer({ size: [COLS, ROWS], float: 32 }, p => {
  const me = dots.at(p.cell)
  let pull = vec2(me.xy)
  let vel = vec2(me.zw)
  if (first) {
    pull = vec2(0)
    vel = vec2(0)
  }
  const k = min(dt, 1 / 30)
  const around = vec2(
    vec2(dots.at(vec2(p.cell + vec2(1, 0))).xy) + vec2(dots.at(vec2(p.cell - vec2(1, 0))).xy) + vec2(dots.at(vec2(p.cell + vec2(0, 1))).xy) + vec2(dots.at(vec2(p.cell - vec2(0, 1))).xy),
  )
  // Its own spring, its neighbours' springs, and the drag that settles it.
  let force = vec2(pull * -14 + (around - pull * 4) * 40 - vel * 1.6)
  // While busy, a slow swell runs through the grid, a few points each way.
  force = vec2(force + vec2(sin(p.cell.y * 0.35 + time * 1.3), sin(p.cell.x * 0.3 - time * 1.1)) * (55 * work()))
  const at = vec2(vec2(origin() + (p.cell + 0.5) * GAP) + pull)
  for (const q of pointers) {
    const there = 1 - step(0.001, q.gone)
    const d = vec2(q.at - at)
    const dd = dot(d, d)
    const toward = vec2(d / (sqrt(dd) + 1))
    force = vec2(force + toward * (900 * exp(-dd / (2 * 110 * 110)) * there))
    vel = vec2(vel - toward * (650 * exp(-dd / (2 * 45 * 45)) * q.down * (1 - step(0.0001, q.age))))
  }
  vel = vec2(vel + force * k)
  pull = vec2(pull + vel * k)
  const far = length(pull)
  pull = vec2(pull * min(1, REACH / max(far, 0.001)))
  return vec4(pull, vel)
})

export default shader({
  fps: 60,
  passes: [
    sky,
    dots,
    picture(p => {
      const ground = sky.sample(p.uv)
      const light = ground.a
      const base = vec3(mix(vec3(0.56, 0.64, 1), vec3(0.35, 0.41, 0.78), light))
      const hot = vec3(mix(vec3(0.82, 0.9, 1), vec3(0.2, 0.26, 0.9), light))
      const at = vec2(p.point - origin())
      const corner = vec2(floor(at / GAP - 0.5))
      let colour = vec3(ground.rgb)
      for (const i of range(4)) {
        const cell = vec2(corner + vec2(i - 2 * floor(i / 2), floor(i / 2)))
        const s = dots.at(cell)
        const d = length(vec2(at - (cell + 0.5) * GAP - vec2(s.xy)))
        // How stirred it is: pulled far, or moving fast.
        const stirred = min(length(vec2(s.xy)) / REACH * 0.8 + length(vec2(s.zw)) / 300, 1) * step(2.5, v.q)
        const r = 3.2 + 2.4 * stirred
        const solid = 1 - smoothstep(r - p.px * 0.6, r + p.px * 0.6, d)
        const halo = exp(-max(d - r, 0) * 0.35) * stirred * 0.35 * step(3.5, v.q) * (1 - solid)
        const tone = vec3(mix(base, hot, max(stirred, 0.25 * work())))
        colour = vec3(mix(colour, tone, max(solid * 0.85, halo)))
      }
      return vec4(needs(vec3(colour), p.uv), 1)
    }),
  ],
})
