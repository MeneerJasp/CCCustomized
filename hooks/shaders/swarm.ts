import { buffer, cos, dot, dt, exp, first, fract, mix, picture, pointers, range, scene, shader, sin, size, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Swarm: fireflies circle a point that eases after the pointer (or wanders on its own), each on its own orbit and
// pace, each with a soft halo. Quality: Medium 12 flies, High 18, Ultra high 24. Each glow breathes slowly, so
// nothing flashes. One texel keeps where the swarm is between frames. Each fly's orbit comes from golden-ratio
// steps rather than a hash: the checker first said only fast graphics cards could play it.

const v = values({ q: [0, 4] })

const home: Buffer = buffer({ size: [1, 1], float: 16 }, () => {
  let target = vec2(0.5 + 0.25 * sin(time * 0.07), 0.45 + 0.2 * cos(time * 0.05))
  for (const q of pointers) {
    if (q.gone < 0.01) target = vec2(q.where.xy)
  }
  const last = home.at(vec2(0))
  const from = first ? target : vec2(last.xy)
  return vec4(vec2(mix(from, target, 1 - exp(-dt * 1.5))), 0, 1)
})

export default shader({
  fps: 30,
  passes: [
    home,
    picture(p => {
      const c = scene.sample(p.uv)
      const centre = vec2(home.at(vec2(0)).xy)
      const count = 12 + 6 * step(2.5, v.q) + 6 * step(3.5, v.q)
      const aspect = vec2(size.y / size.x, 1)
      let glow = 0
      for (const i of range(24)) {
        if (i < count) {
          const a = fract(i * 0.618034)
          const b = fract(i * 0.414214 + 0.3)
          const turn = time * (0.12 + 0.3 * b) * (step(0.5, fract(i * 0.732051)) * 2 - 1) + i * 2.4
          const orbit = 0.05 + 0.16 * a
          const wobble = vec2(sin(time * 0.7 + i), cos(time * 0.9 + i * 1.3)) * 0.02
          const at = vec2(centre + vec2(cos(turn), sin(turn)) * orbit * aspect + wobble)
          const d = vec2((p.uv - at) * size)
          const d2 = dot(d, d)
          const breathe = 0.6 + 0.4 * sin(time * 1.1 + i * 3.1)
          glow = glow + (exp(-d2 / 72) + 0.25 * exp(-d2 / 650)) * breathe
        }
      }
      return vec4(vec3(c.rgb + vec3(1, 0.85, 0.4) * glow * 0.9), 1)
    }),
  ],
})
