import { buffer, dot, dt, exp, first, fract, length, max, min, mix, normalize, picture, pointers, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Your own background, live: the drawing Claude made for you, brought to life over it. Near the pointer the drawing
// leans gently away, as if breathed on, and a soft light follows it (High and up); a press sends a ripple out
// through the drawing that is gone within a second. While Claude works (busy) the whole drawing sways a little, like
// a breeze through it, and settles when the turn is done. Everything eases, so nothing jumps or flashes; the
// drawing's own animation plays underneath. Works for any drawing: it only bends and lights what is there.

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

// xy: where the pointer is, eased, in points; z: how present it is, 0 to 1, eased in and out.
const aim: Buffer = buffer({ size: [1, 1], float: 32 }, () => {
  let target = vec2(size * 0.5)
  let here = 0
  for (const q of pointers) {
    if (q.gone < 0.01) {
      target = vec2(q.at)
      here = 1
    }
  }
  const last = aim.at(vec2(0))
  const from = first ? target : vec2(last.xy)
  const was = first ? 0 : last.z
  return vec4(vec2(mix(from, target, 1 - exp(-dt * 6))), mix(was, here, 1 - exp(-dt * 3)), 1)
})

export default shader({
  fps: 30,
  passes: [
    aim,
    picture(p => {
      const at = p.point
      const a = aim.at(vec2(0))
      const d = vec2(at - vec2(a.xy))
      const near = exp(-dot(d, d) / (2 * 150 * 150)) * a.z
      // Leaning away from the pointer.
      let push = vec2(vec2(d / (length(d) + 20)) * (near * 14))
      // A breeze through the drawing while Claude works.
      push = vec2(push + vec2(sin(at.y / 160 + time * 0.7), sin(at.x / 210 + time * 0.55)) * (2.5 * work()))
      // A ripple from each press.
      for (const q of pointers) {
        if (q.down > 0.5) {
          const away = vec2(at - q.at)
          const edge = length(away) - q.age * 380
          const wave = sin(edge * 0.05) * exp(-(edge * edge) / 2000) * exp(-q.age * 2.5) * (1 - smoothstep(0.8, 1.2, q.age))
          push = vec2(push + vec2(normalize(vec2(away + 0.001))) * (wave * 16))
        }
      }
      const c = scene.sample(vec2(p.uv - push / size))
      // A soft light where the pointer is, from High up.
      const glow = near * 0.16 * step(2.5, v.q)
      return vec4(needs(vec3(c.rgb * (1 + glow) + vec3(glow * 0.25)), p.uv), 1)
    }),
  ],
})
