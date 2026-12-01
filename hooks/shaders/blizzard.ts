import { abs, buffer, dot, dt, exp, first, floor, fract, length, max, min, mix, picture, pointers, range, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Blizzard: layers of snow fall and blow past, the far ones small, slow and sharp, the near ones larger, faster and
// soft (out of focus). Shader space is y up, so falling is y going down. The air is one texel kept between
// frames: a breeze that gusts on its own, which the pointer's movement pushes like a hand through air (move fast
// to the left and the snow blows left, then the gust dies down), and how far the wind has carried the snow so far,
// so a change of wind never makes the snow jump. A press puffs the snow out from that spot. Quality: Medium three
// layers, High five, Ultra high seven. Flakes are small and slow, so nothing flashes; over a light sky they are a
// soft blue-grey. While Claude works (busy) the snow falls about 1.7 times as fast and the gusts blow harder.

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

// x: the wind now (screen heights a second, + is right); y: how far it has carried the snow; z: the extra seconds of
// falling busy has added, so the snow speeds up without jumping.
const air: Buffer = buffer({ size: [1, 1], float: 32 }, () => {
  const last = air.at(vec2(0))
  const wind = first ? 0 : last.x
  const carried = first ? 0 : last.y
  const ahead = first ? 0 : last.z
  let push = 0
  for (const q of pointers) {
    push = push + (q.where.x - q.where.z) / max(dt, 0.001) * (1 - smoothstep(0, 0.3, q.gone))
  }
  const breeze = (0.18 * sin(time * 0.13) + 0.08 * sin(time * 0.41 + 1.3)) * (1 + 0.8 * work())
  const target = breeze + max(-2.5, min(2.5, push * 1.4))
  const next = mix(wind, target, 1 - exp(-dt * (0.7 + 5 * min(abs(push), 1))))
  return vec4(next, carried + next * dt, ahead + work() * 0.7 * dt, 1)
})

export default shader({
  fps: 60,
  passes: [
    air,
    picture(p => {
      const c = scene.sample(p.uv)
      const wind = air.at(vec2(0))
      const carried = wind.y
      // The snow's own time: the time, running faster while busy.
      const falling = time + wind.z
      const aspect = size.x / size.y
      let st = vec2(p.uv.x * aspect, p.uv.y)
      // A press puffs the snow outward from where it landed, then the air settles.
      for (const q of pointers) {
        if (q.down > 0.5) {
          const d = vec2(st - vec2(q.where.x * aspect, q.where.y))
          st = vec2(st - d * (0.6 * exp(-dot(d, d) / 0.012) * exp(-q.age * 2.5)))
        }
      }
      const layers = 3 + 2 * step(2.5, v.q) + 2 * step(3.5, v.q)
      let snow = 0
      for (const k of range(7)) {
        if (k < layers) {
          const near = k / 6
          const scale = 26 - 2.8 * k
          const fall = falling * (0.05 + 0.07 * near) * scale
          // Falling is y going down and wind to the right is x going up: a flake drawn at g sits at
          // y = (g - fall) / scale and x = g / scale + carried, so both grow the right way with time.
          const g = vec2((st.x - carried * (0.5 + 0.7 * near)) * scale, st.y * scale + fall)
          const id = vec2(floor(g))
          // One lookup, spread into the five numbers a flake needs.
          const h = hash(id)
          const sway = 0.12 * sin(time * (0.6 + 0.8 * fract(h * 17.13)) + 6.28 * fract(h * 31.71))
          const spot = vec2(0.25 + 0.5 * h + sway, 0.25 + 0.5 * fract(h * 7.77))
          const r = 0.04 + 0.07 * near
          const soft = max(p.px * scale / size.y * 1.2, 0.05 * near)
          const flake = (1 - smoothstep(r - soft, r + soft, length(vec2(fract(g) - spot)))) * step(0.42, fract(h * 53.3))
          snow = snow + flake * (0.45 + 0.55 * near)
        }
      }
      const bright = dot(vec3(c.rgb), vec3(0.3, 0.59, 0.11))
      const flakeColour = vec3(mix(vec3(0.96, 0.98, 1), vec3(0.42, 0.52, 0.68), smoothstep(0.45, 0.7, bright)))
      return vec4(needs(vec3(mix(vec3(c.rgb), flakeColour, min(snow, 1) * 0.9)), p.uv), 1)
    }),
  ],
})
