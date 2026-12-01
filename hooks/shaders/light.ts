import { buffer, clamp, dot, dt, exp, first, fract, length, max, min, mix, mod, picture, pointers, px, scene, shader, shapes, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Follow light: a pool of warm light eases after the pointer over a darker room, and dust hangs in the air. Every
// mote is kept between frames with where it is and how fast it goes: slow currents carry it, and it glitters
// when it drifts into the light. Moving the pointer stirs the air: motes near its path are carried along and
// pushed aside, then glide to rest. A press puffs them away from it. With no pointer the light wanders slowly on
// its own. It eases, never jumps, and the glitter is slow, so nothing flashes. Quality: Medium 160 motes and the
// glow, High 260 and a bright core, Ultra high 360 with a few out of focus near the eye. While Claude works (busy)
// the currents carry the dust 1.7 times as fast and the light glows a little brighter.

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
const COUNT = 360

function random(n: number): number {
  return fract(sin(n * 91.73) * 43758.5453)
}

const aim: Buffer = buffer({ size: [1, 1], float: 16 }, () => {
  let target = vec2(0.5 + 0.3 * sin(time * 0.11), 0.48 + 0.22 * sin(time * 0.08 + 1.57))
  for (const q of pointers) {
    if (q.gone < 0.01) target = vec2(q.where.xy)
  }
  const last = aim.at(vec2(0))
  const from = first ? target : vec2(last.xy)
  return vec4(vec2(mix(from, target, 1 - exp(-dt * 4))), 0, 1)
})

// One texel a mote: xy where it is, zw how fast it goes, in points.
const motes: Buffer = buffer({ size: [COUNT, 1], float: 32 }, p => {
  const h = random(p.cell.x + 1)
  const last = motes.at(p.cell)
  let pos = vec2(last.xy)
  let vel = vec2(last.zw)
  if (first) {
    pos = vec2(vec2(h, fract(h * 7.13)) * size)
    vel = vec2(0)
  }
  const k = min(dt, 0.05)
  // Slow currents in the air, never quite still, and dust settles a little.
  const drift = vec2(vec2(sin(pos.y * 0.0042 + time * 0.11 + h * 6.28) * 9, sin(pos.x * 0.0037 - time * 0.09 + h * 3.1 + 1.57) * 7 - 2) * (1 + 0.7 * work()))
  vel = vec2(mix(vel, drift, 1 - exp(-k * 1.6)))
  for (const q of pointers) {
    const there = 1 - step(0.001, q.gone)
    const path = vec2(q.at - q.was)
    const moving = vec2(path / max(dt, 0.001))
    const t = clamp(dot(vec2(pos - q.was), path) / max(dot(path, path), 0.0001), 0, 1)
    const off = vec2(pos - q.was - path * t)
    const g = exp(-dot(off, off) / (2 * 55 * 55)) * there * (1 - exp(-k * 7))
    const fast = min(length(moving), 2500)
    // Carried along behind the pointer, and pushed aside from its path.
    vel = vec2(vel + (vec2(moving * 0.45) - vel) * g)
    vel = vec2(vel + vec2(off / (length(off) + 1)) * (fast * 0.3 * g))
    if (q.down > 0.5) {
      const d = vec2(pos - q.at)
      const puff = exp(-dot(d, d) / (2 * 90 * 90)) * (1 - smoothstep(0, 0.12, q.age))
      vel = vec2(vel + vec2(d / (length(d) + 1)) * (puff * 4200 * k))
    }
  }
  // Off one edge, back in at the other.
  pos = vec2(mod(vec2(pos + vel * k + 40), vec2(size + 80)) - 40)
  return vec4(pos, vel)
})

// The motes, added up.
const dust: Buffer = buffer({})

const specks = shapes(
  { count: 1, instances: COUNT, cover: 0.05, draw: 'points', into: dust, blend: 'add', clear: true },
  (vertex, i) => {
    const count = 160 + 100 * step(2.5, v.q) + 100 * step(3.5, v.q)
    const m = motes.at(vec2(i, 0))
    const h = random(i + 1)
    const d = vec2(vec2(m.xy) - vec2(aim.at(vec2(0)).xy) * size)
    const lit = exp(-dot(d, d) / (2 * 190 * 190))
    // Ultra high: one in ten floats close to the eye, big, soft and faint.
    const near = step(0.9, fract(h * 3.7)) * step(3.5, v.q)
    const across = mix(1.2 + 1.8 * fract(h * 11.3), 14 + 12 * fract(h * 5.1), near)
    const glitter = 0.6 + 0.4 * sin(time * (0.5 + 1.1 * fract(h * 9.1)) + h * 40)
    const light = (0.1 + 0.9 * lit) * glitter * mix(1, 0.16, near)
    return { at: vec2(vec2(m.xy) / size * 2 - 1), size: min(across / px, 64), a: vec4(light, near, 0, 0), hide: i >= count }
  },
  s => {
    const r = length(vec2(s.coord - 0.5)) * 2
    // A sharp speck, or a disc of light that is brighter toward its rim, as out-of-focus light is.
    const sharp = 1 - smoothstep(0.25, 1, r)
    const disc = (1 - smoothstep(0.8, 1, r)) * (0.55 + 0.45 * r)
    const k = mix(sharp, disc, s.a.y) * s.a.x
    return vec4(vec3(vec3(1, 0.9, 0.72) * k), k)
  },
)

export default shader({
  fps: 60,
  passes: [
    aim,
    motes,
    dust,
    specks,
    picture(p => {
      const away = vec2((p.uv - vec2(aim.at(vec2(0)).xy)) * size)
      const d2 = dot(away, away)
      const glow = exp(-d2 / (2 * 210 * 210)) * (1 + 0.25 * work())
      const core = exp(-d2 / (2 * 55 * 55)) * step(2.5, v.q)
      const c = scene.sample(p.uv)
      const glints = vec3(dust.sample(p.uv).rgb)
      const bright = dot(vec3(c.rgb), vec3(0.3, 0.59, 0.11))
      const room = vec3(c.rgb * (0.55 + 0.7 * glow) + vec3(0.12, 0.09, 0.05) * glow + vec3(0.07, 0.06, 0.05) * core)
      // Over a light room the specks would vanish, so there they are a warm shade instead.
      return vec4(needs(vec3(mix(vec3(room + glints * 0.9), vec3(room - glints * vec3(0.25, 0.3, 0.4)), smoothstep(0.55, 0.8, bright))), p.uv), 1)
    }),
  ],
})
