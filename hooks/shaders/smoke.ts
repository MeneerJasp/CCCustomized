import { abs, buffer, clamp, dot, dt, exp, first, fract, length, max, min, mix, normalize, picture, pointers, range, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Smoke: a real fluid. Three plumes rise from the foot of the silk drawing, carried up by their own warmth, and
// curl as they go. The air is kept between frames as a velocity field on a coarse grid: each frame it is carried
// along by itself, warm smoke lifts it, its swirls are kept alive (vorticity confinement), and it is made to flow
// without bunching up (a pressure solve). Moving the pointer drags the air along with it, so the smoke is pushed
// and peels off in eddies behind it; a press breathes out a puff of air and smoke that shoves the smoke around it
// away. The smoke itself is carried on a finer grid and lit from the top left. Shader space is y up. Quality:
// Medium two plumes and flat smoke, High three plumes, lit, Ultra high stronger swirls. Slow and soft, so nothing
// flashes; over the light version the smoke is a darker grey. While Claude works (busy) the plumes pour out half again
// as much smoke and blow it up half again as fast.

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

// The air's grid is 1 texel to 8 points, and works in texels and seconds.
const AIR = 0.125

/** A gentle step, so a slow frame never throws the air. */
const step_ = (): number => min(dt, 0.05)

/** Where a plume rises from, in points, and how strongly; `k` is 0, 1 or 2. */
function plume(k: number): vec3 {
  const x = 0.22 + 0.28 * k + 0.025 * sin(time * 0.23 + k * 2.1) + 0.012 * sin(time * 0.71 + k * 4.3)
  const strength = 0.75 + 0.25 * sin(time * 0.31 + k * 1.7)
  return vec3(x * size.x, 14, strength * (1 + 0.5 * work()) * step(k + 0.5, 2 + step(2.5, v.q)))
}

/** How far `at` is from the segment from `a` to `b`. */
function toSegment(at: vec2, a: vec2, b: vec2): number {
  const ab = vec2(b - a)
  const t = clamp(dot(vec2(at - a), ab) / max(dot(ab, ab), 0.0001), 0, 1)
  return length(vec2(at - a - ab * t))
}

// The air's spin, from last frame's air.
const curl: Buffer = buffer({ scale: AIR, float: 32 }, p => {
  const l = air.at(vec2(p.cell - vec2(1, 0))).y
  const r = air.at(vec2(p.cell + vec2(1, 0))).y
  const b = air.at(vec2(p.cell - vec2(0, 1))).x
  const t = air.at(vec2(p.cell + vec2(0, 1))).x
  return vec4(0.5 * (r - l - (t - b)), 0, 0, 1)
})

// The air this frame, before the pressure solve: carried along by itself, then lifted, spun and pushed.
const moved: Buffer = buffer({ scale: AIR, float: 32 }, p => {
  const h = step_()
  const here = vec2(air.at(p.cell).xy)
  let vel = vec2(air.sample(vec2((p.cell + 0.5 - here * h) / air.size)).xy)
  if (first) vel = vec2(0)
  vel = vec2(vel * exp(-h * 0.25))
  const at = vec2(p.uv * size)
  // Warm smoke rises.
  vel.y = vel.y + h * 10 * dye.sample(p.uv).x
  // Vorticity confinement: push along the edge of each swirl, so the curls do not smear away.
  const w = curl.at(p.cell).x
  const grad = vec2(
    abs(curl.at(vec2(p.cell + vec2(1, 0))).x) - abs(curl.at(vec2(p.cell - vec2(1, 0))).x),
    abs(curl.at(vec2(p.cell + vec2(0, 1))).x) - abs(curl.at(vec2(p.cell - vec2(0, 1))).x),
  )
  const n = vec2(grad / (length(grad) + 0.0001))
  const spin = 1.2 + 1.2 * step(2.5, v.q) + 1.4 * step(3.5, v.q)
  vel = vec2(vel + vec2(n.y * w, -n.x * w) * (spin * h))
  // Each plume blows up, swaying, so it breaks into eddies as it climbs.
  for (const k of range(3)) {
    const src = vec3(plume(k))
    const d = vec2(at - vec2(src.xy))
    const g = exp(-dot(d, d) / (2 * 22 * 22)) * src.z
    vel = vec2(mix(vel, vec2(4 * sin(time * 1.3 + k * 2.4), 16 * (1 + 0.5 * work())), min(g * h * 8, 1)))
  }
  // The pointer drags the air along its path, as a hand through smoke.
  for (const q of pointers) {
    const there = 1 - step(0.001, q.gone)
    const push = vec2(vec2(q.at - q.was) / max(dt, 0.001) * AIR)
    const fast = min(length(push), 160)
    const drag = vec2(normalize(vec2(push + 0.0001)) * fast)
    const away = toSegment(at, q.was, q.at)
    const g = exp(-(away * away) / (2 * 30 * 30)) * there * step(0.5, fast)
    vel = vec2(mix(vel, drag, g * 0.7))
  }
  return vec4(vel, 0, 1)
})

// How much the air bunches up, less a press's puff of new air, which the solve then makes flow outward.
const spread: Buffer = buffer({ scale: AIR, float: 32 }, p => {
  const l = moved.at(vec2(p.cell - vec2(1, 0))).x
  const r = moved.at(vec2(p.cell + vec2(1, 0))).x
  const b = moved.at(vec2(p.cell - vec2(0, 1))).y
  const t = moved.at(vec2(p.cell + vec2(0, 1))).y
  let div = 0.5 * (r - l + t - b)
  const at = vec2(p.uv * size)
  for (const q of pointers) {
    if (q.down > 0.5) {
      const d = vec2(at - q.at)
      div = div - 26 * exp(-dot(d, d) / (2 * 26 * 26)) * (1 - smoothstep(0.15, 0.35, q.age))
    }
  }
  return vec4(div, 0, 0, 1)
})

// The pressure, solved a little more each run, starting from last frame's.
const pressure: Buffer = buffer({ scale: AIR, float: 32, repeat: 20 }, p => {
  const l = pressure.at(vec2(p.cell - vec2(1, 0))).x
  const r = pressure.at(vec2(p.cell + vec2(1, 0))).x
  const b = pressure.at(vec2(p.cell - vec2(0, 1))).x
  const t = pressure.at(vec2(p.cell + vec2(0, 1))).x
  const solved = (l + r + b + t - spread.at(p.cell).x) * 0.25
  return vec4(first ? 0 : solved, 0, 0, 1)
})

// The air at the end of the frame: what moved, less the pressure's push.
const air: Buffer = buffer({ scale: AIR, float: 32 }, p => {
  const l = pressure.at(vec2(p.cell - vec2(1, 0))).x
  const r = pressure.at(vec2(p.cell + vec2(1, 0))).x
  const b = pressure.at(vec2(p.cell - vec2(0, 1))).x
  const t = pressure.at(vec2(p.cell + vec2(0, 1))).x
  return vec4(vec2(vec2(moved.at(p.cell).xy) - vec2(r - l, t - b) * 0.5), 0, 1)
})

// The smoke, on a grid four times finer: carried by the air, fed by the plumes and puffs, fading as it climbs.
const dye: Buffer = buffer({ scale: 0.5, float: 16 }, p => {
  const h = step_()
  const back = vec2(p.uv - vec2(air.sample(p.uv).xy) / air.size * h)
  let d = first ? 0 : dye.sample(back).x
  d = d * exp(-h * (0.12 + 0.6 * smoothstep(0.7, 1, p.uv.y)))
  const at = vec2(p.uv * size)
  for (const k of range(3)) {
    const src = vec3(plume(k))
    const e = vec2(at - vec2(src.xy))
    d = d + exp(-dot(e, e) / (2 * 12 * 12)) * src.z * h * 3
  }
  for (const q of pointers) {
    if (q.down > 0.5) {
      const e = vec2(at - q.at)
      d = d + exp(-dot(e, e) / (2 * 16 * 16)) * h * 5 * (1 - smoothstep(0.15, 0.35, q.age))
    }
  }
  return vec4(min(d, 3), 0, 0, 1)
})

export default shader({
  fps: 30,
  passes: [
    curl,
    moved,
    spread,
    pressure,
    air,
    dye,
    picture(p => {
      const c = scene.sample(p.uv)
      const d = dye.sample(p.uv).x
      // Lit from the top left: smoke with more smoke between it and the light is darker, so it billows.
      let lit = 1
      if (v.q > 2.5) lit = clamp(1 + (d - dye.sample(vec2(p.uv + vec2(-9, 12) / size)).x) * 1.4, 0.5, 1.3)
      const cover = (1 - exp(-d * 2.2)) * 0.88
      const bright = dot(vec3(c.rgb), vec3(0.3, 0.59, 0.11))
      // Thin smoke scatters blue, thick smoke is whiter.
      const pale = vec3(mix(vec3(0.62, 0.7, 0.86), vec3(0.88, 0.88, 0.9), smoothstep(0.15, 1.2, d)))
      const tint = vec3(mix(pale, vec3(0.34, 0.35, 0.4), smoothstep(0.45, 0.7, bright)))
      return vec4(needs(vec3(mix(vec3(c.rgb), vec3(tint * lit), cover)), p.uv), 1)
    }),
  ],
})
