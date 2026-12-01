import { abs, buffer, cos, dt, exp, first, fract, length, max, min, normalize, picture, pointers, pow, range, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Pool: bright caustic lines dance across the tiles, the water wobbles them, and a press sends out one ring that is
// gone within a second. Quality: Medium three passes of the caustic, High four, Ultra high five. The pattern moves
// slowly, so nothing flashes; light and dark follow the pool drawing under it. While Claude works (busy) the water
// moves about 1.6 times as fast and the caustics shine a little brighter.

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

// x: the extra seconds busy has added, so the water speeds up without its pattern jumping.
const clock: Buffer = buffer({ size: [1, 1], float: 32 }, () => vec4((first ? 0 : clock.at(vec2(0)).x) + dt * work() * 0.6, 0, 0, 1))

/** The classic caustic: a few passes of a trigonometric warp, then how bright the folded light is. */
function caustic(uv: vec2, t: number): number {
  const passes = 3 + step(2.5, v.q) + step(3.5, v.q)
  const base = vec2(uv * 7.5 - 250)
  let i = vec2(base)
  let c = 1
  for (const n of range(5)) {
    if (n < passes) {
      const tt = t * (1 - 3.5 / (n + 1))
      i = vec2(base + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x)))
      c = c + 1 / length(vec2(base.x / (sin(i.x + tt) / 0.005), base.y / (cos(i.y + tt) / 0.005)))
    }
  }
  c = 1.17 - pow(c / passes, 1.4)
  return pow(abs(c), 8)
}

export default shader({
  fps: 30,
  passes: [
    clock,
    picture(p => {
      const at = p.point
      const t = time + clock.at(vec2(0)).x
      let push = vec2(sin(at.y / 120 + t * 0.6) * 4, sin(at.x / 150 + t * 0.5) * 4)
      for (const q of pointers) {
        if (q.down > 0.5) {
          const away = vec2(at - q.at)
          const edge = length(away) - q.age * 420
          const wave = sin(edge * 0.06) * exp(-(edge * edge) / 1600) * exp(-q.age * 3) * (1 - smoothstep(0.7, 1, q.age))
          push = vec2(push + vec2(normalize(vec2(away + 0.001))) * wave * 22)
        }
      }
      const uv = vec2(p.uv - push / size)
      const c = scene.sample(uv)
      const light = caustic(vec2(uv * vec2(size.x / size.y, 1)), t * 0.25)
      return vec4(needs(vec3(c.rgb + vec3(0.75, 0.95, 1) * light * (0.35 + 0.1 * work())), p.uv), 1)
    }),
  ],
})
