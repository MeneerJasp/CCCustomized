import { buffer, dot, dt, exp, first, fract, length, max, min, mix, mod, picture, pointers, pow, scene, shader, shapes, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Hyperspace: a real starfield in depth. Every star has its own place in space and comes toward the viewer, so
// far ones crowd near the heading and creep, near ones race out to the edges; each is drawn as the streak it makes
// while the shutter is open, so they stay dots at cruise and stretch into lines at speed. Hold a press to jump:
// the ship speeds up over a second or so, the streaks lengthen and the heading glows; let go and it slows back to
// cruise. Moving the pointer steers a little, eased like a ship turning. A longer streak spreads the same light
// thinner, so speed never brightens the screen. Quality: Medium 450 stars, High 675, Ultra high 900. Over a
// light sky the streaks darken it instead. While Claude works (busy) the ship cruises 1.8 times as fast, so the
// stars stream past quicker.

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

function random(n: number): number {
  return fract(sin(n * 91.73) * 43758.5453)
}

// x: the speed, in depth a second; y: how far the ship has gone (only its fraction matters); zw: where it heads,
// 0 to 1 across the window.
const drive: Buffer = buffer({ size: [1, 1], float: 32 }, () => {
  const last = drive.at(vec2(0))
  let held = 0
  let aim = vec2(0.5 + 0.02 * sin(time * 0.05), 0.5 + 0.015 * sin(time * 0.07 + 1))
  for (const q of pointers) {
    const there = 1 - step(0.001, q.gone)
    held = max(held, q.down * there)
    aim = vec2(mix(aim, vec2(vec2(0.5) + (vec2(q.where.xy) - 0.5) * 0.12), there))
  }
  const speed = first ? 0.1 : last.x
  const goal = mix(0.1 * (1 + 0.8 * work()), 0.65, held)
  const next = mix(speed, goal, 1 - exp(-dt * mix(0.9, 1.6, held)))
  const heading = vec2(mix(vec2(last.zw), aim, first ? 1 : 1 - exp(-dt * 1.2)))
  return vec4(next, fract((first ? 0 : last.y) + next * dt), heading)
})

// The streaks, added up. Eight bits a lane are plenty for light this faint, and half the cost of more.
const sky: Buffer = buffer({})

const stars = shapes(
  { count: 4, instances: 900, cover: 0.5, draw: 'strip', into: sky, blend: 'add', clear: true },
  (vertex, i) => {
    const count = 450 + 225 * step(2.5, v.q) + 225 * step(3.5, v.q)
    const h = random(i + 1)
    // Its place across the view, kept off the heading itself so every star moves.
    const turn = 6.2832 * fract(h * 13.1)
    const reach = 0.12 + 1.7 * pow(fract(h * 71.7), 0.5)
    const place = vec2(vec2(sin(turn + 1.5708), sin(turn)) * reach)
    const d = drive.at(vec2(0))
    // Its depth: 1 far, near 0 as it passes.
    const z = 0.03 + 0.97 * fract(fract(h * 5.37) - d.y)
    const tz = z + max(d.x * 0.1, 0.004)
    const centre = vec2(vec2(d.zw) * size)
    const scale = size.y * 0.06
    const head = vec2(centre + place * (scale / z))
    const tail = vec2(centre + place * (scale / tz))
    const along = vec2(head - tail)
    const long = max(length(along), 0.001)
    const dir = vec2(along / long)
    const side = vec2(-dir.y, dir.x)
    const width = 0.55 + 1.2 * smoothstep(0.6, 0.05, z)
    const end = step(1.5, vertex)
    const across = 1 - 2 * mod(vertex, 2)
    const spot = vec2(mix(vec2(head + dir * width), vec2(tail - dir * width), end) + side * (across * width))
    // Fades in from far away; a longer streak spreads its light thinner.
    const light = smoothstep(1, 0.6, z) * min(1, pow(7 / max(long, 1), 0.65))
    return { at: vec2(spot / size * 2 - 1), a: vec4(across, end, light, 0), hide: i >= count }
  },
  s => {
    const fade = 1 - s.a.x * s.a.x
    const k = fade * fade * s.a.z * mix(1, 0.3, s.a.y)
    const tone = vec3(mix(vec3(1, 0.98, 0.95), vec3(0.55, 0.7, 1), s.a.y))
    return vec4(vec3(tone * k), k)
  },
)

export default shader({
  fps: 60,
  passes: [
    drive,
    sky,
    stars,
    picture(p => {
      const c = scene.sample(p.uv)
      const light = vec3(sky.sample(p.uv).rgb)
      const d = drive.at(vec2(0))
      const away = vec2((p.uv - vec2(d.zw)) * vec2(size.x / size.y, 1))
      const warp = smoothstep(0.12, 0.65, d.x)
      // The heading glows at speed, and the edges dim a little, as if the view narrows.
      const core = exp(-dot(away, away) * mix(40, 12, warp)) * (0.05 + 0.18 * warp)
      const base = vec3(c.rgb * (1 - 0.18 * warp * min(length(away), 1)))
      const bright = dot(vec3(c.rgb), vec3(0.3, 0.59, 0.11))
      const lit = vec3(base + light + vec3(0.5, 0.62, 1) * core)
      const inked = vec3(base - light * vec3(0.45, 0.4, 0.3) - vec3(0.2, 0.15, 0.05) * core)
      return vec4(needs(vec3(mix(lit, inked, smoothstep(0.45, 0.7, bright))), p.uv), 1)
    }),
  ],
})
