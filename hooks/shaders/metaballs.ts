import { abs, buffer, clamp, dot, dt, exp, first, fract, fwidth, length, max, min, mix, normalize, picture, pointers, pow, range, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Metaballs: a lava lamp. Every blob is kept between frames with where it is, how fast it goes and how warm it is.
// Blobs warm at the foot of the window and rise, cool as they climb and sink again, slowed by the thick liquid,
// and melt together where they meet. The pointer warms the blobs near it, so they lift, and shoves them as it
// passes; a press is a burst of heat. The wax is drawn glossy and round: lit from the top left, with a highlight,
// a rim, and a glow that lights the liquid around it; warm wax is yellow, cool wax deep red. Shader space is y up.
// Quality: Medium six blobs, High eight, Ultra high ten. Slow, so nothing flashes. While Claude works (busy) the wax
// glows warmer and the blobs rise and sink about half again as fast.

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
const COUNT = 10

function random(n: number): number {
  return fract(sin(n * 91.73) * 43758.5453)
}

/** Blob `i`'s radius, in points. */
function radius(i: number): number {
  return (0.07 + 0.05 * fract(random(i + 1) * 3.7)) * size.y
}

// One column a blob. Row 0: xy where it is, zw how fast it goes (points); row 1: x how warm, 0 to 1; row 2, for
// the picture: xy where it is, z how warm, w its radius.
const blobs: Buffer = buffer({ size: [COUNT, 3], float: 32 }, p => {
  const i = p.cell.x
  const h = random(i + 1)
  const me = blobs.at(vec2(i, 0))
  const r = radius(i)
  let pos = vec2(me.xy)
  let vel = vec2(me.zw)
  let warm = blobs.at(vec2(i, 1)).x
  if (first) {
    pos = vec2(vec2(0.1 + 0.8 * fract(h * 5.3), 0.1 + 0.8 * fract(h * 8.1)) * size)
    vel = vec2(0)
    warm = fract(h * 2.9)
  }
  const k = min(dt, 0.05)
  const count = 6 + 2 * step(2.5, v.q) + 2 * step(3.5, v.q)
  const up = pos.y / size.y
  // Warmed at the foot, cooled as it climbs.
  let heat = (1 - smoothstep(0.05, 0.3, up)) * 0.35 * (1 - warm) - (0.02 + 0.08 * smoothstep(0.5, 0.95, up)) * warm
  let push = vec2(0, (warm - 0.45) * 70 * (1 + 0.5 * work()) + 6 * sin(time * 0.11 + h * 20))
  for (const q of pointers) {
    const there = 1 - step(0.001, q.gone)
    const d = vec2(pos - q.at)
    const dd = dot(d, d)
    heat = heat + 0.9 * exp(-dd / (2 * 140 * 140)) * (1 - warm) * there
    warm = warm + 0.45 * exp(-dd / (2 * 220 * 220)) * q.down * (1 - step(0.0001, q.age))
    // Shoved along by the pointer as it passes through.
    const path = vec2(q.at - q.was)
    const t = clamp(dot(vec2(pos - q.was), path) / max(dot(path, path), 0.0001), 0, 1)
    const gap = max(length(vec2(pos - q.was - path * t)) - r * 0.7, 0)
    vel = vec2(mix(vel, vec2(path / max(dt, 0.001) * 0.6), exp(-(gap * gap) / (2 * 40 * 40)) * there * (1 - exp(-k * 5))))
  }
  warm = clamp(warm + heat * k, 0, 1)
  // Soft walls, and blobs deep inside each other ease apart.
  const edge = r * 0.6
  push = vec2(push + vec2(max(edge - pos.x, 0) - max(pos.x - (size.x - edge), 0), max(edge - pos.y, 0) - max(pos.y - (size.y - edge), 0)) * 4)
  for (const j of range(COUNT)) {
    const d = vec2(pos - vec2(blobs.at(vec2(j, 0)).xy))
    const dist = length(d)
    const overlap = max((r + radius(j)) * 0.55 - dist, 0) * step(0.5, abs(j - i)) * step(j + 0.5, count)
    push = vec2(push + d / (dist + 1) * (overlap * 3))
  }
  vel = vec2(vec2(vel + push * k) * exp(-k * 0.7))
  pos = vec2(pos + vel * k)
  const rows = vec4(mix(vec4(pos, vel), vec4(warm, 0, 0, 1), step(0.5, p.cell.y)))
  return vec4(mix(rows, vec4(pos, warm, r), step(1.5, p.cell.y)))
})

export default shader({
  fps: 60,
  passes: [
    blobs,
    picture(p => {
      const c = scene.sample(p.uv)
      const count = 6 + 2 * step(2.5, v.q) + 2 * step(3.5, v.q)
      let field = 0
      let grad = vec2(0)
      let warmth = 0
      for (const i of range(COUNT)) {
        if (i < count) {
          const b = blobs.at(vec2(i, 2))
          const d = vec2(p.point - vec2(b.xy))
          const dd = max(dot(d, d), 1)
          const w = (b.w * b.w) / dd
          field = field + w
          grad = vec2(grad + d * (-2 * w / dd))
          warmth = warmth + w * b.z
        }
      }
      const warm = warmth / max(field, 0.0001)
      const inside = smoothstep(1 - fwidth(field), 1 + fwidth(field), field)
      // Height 1 - 1/field makes each blob a round dome, and merged ones a smooth saddle.
      const n = vec3(normalize(vec3(vec2(grad / max(field * field, 0.0001) * -55), 1)))
      const toLight = vec3(normalize(vec3(-0.4, 0.6, 0.7)))
      const diffuse = max(dot(n, toLight), 0)
      const shine = pow(max(dot(n, vec3(normalize(vec3(toLight + vec3(0, 0, 1))))), 0), 60)
      const rim = pow(1 - n.z, 3)
      const wax = vec3(mix(vec3(0.75, 0.1, 0.25), vec3(1, 0.72, 0.25), min(warm + 0.15 * work(), 1)))
      const lit = vec3(wax * (0.45 + 0.65 * diffuse) + vec3(shine * 0.55) + vec3(1, 0.6, 0.4) * (rim * 0.25))
      // The wax's glow lights the liquid around it.
      const glow = vec3(wax * (smoothstep(0.3, 1, field) * (1 - inside) * 0.28))
      return vec4(needs(vec3(mix(vec3(c.rgb + glow), lit, inside)), p.uv), 1)
    }),
  ],
})
