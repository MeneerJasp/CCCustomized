import { buffer, cos, dot, dt, exp, first, length, mix, picture, pointers, scene, shader, sin, size, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Follow light: a soft light eases after the pointer and lifts the colours under it, while the rest of the scene
// rests darker. With no pointer it wanders slowly on its own. Strong enough to show through the app's frosted
// panels (seen live: a gentler version did not). It eases, never jumps, so nothing flashes. One texel keeps where
// the light is between frames. Quality: Medium the glow alone, High adds a bright core, Ultra high a slow shimmer.

const v = values({ q: [0, 4] })
const aim: Buffer = buffer({ size: [1, 1], float: 16 }, () => {
  let target = vec2(0.5 + 0.3 * sin(time * 0.11), 0.42 + 0.22 * cos(time * 0.08))
  for (const q of pointers) {
    if (q.gone < 0.01) target = vec2(q.where.xy)
  }
  const last = aim.at(vec2(0))
  const from = first ? target : vec2(last.xy)
  return vec4(vec2(mix(from, target, 1 - exp(-dt * 4))), 0, 1)
})

export default shader({
  fps: 60,
  passes: [
    aim,
    picture(p => {
      const spot = vec2(aim.at(vec2(0)).xy)
      const away = vec2((p.uv - spot) * size)
      const d2 = dot(away, away)
      const shimmer = 1 + 0.12 * step(3.5, v.q) * sin(time * 0.6 + length(away) / 60)
      const glow = exp(-d2 / (2 * 200 * 200 * shimmer))
      const core = exp(-d2 / (2 * 50 * 50)) * step(2.5, v.q)
      const c = scene.sample(p.uv)
      return vec4(vec3(c.rgb * (0.6 + 0.65 * glow) + vec3(0.1, 0.08, 0.05) * glow + vec3(0.06) * core), 1)
    }),
  ],
})
