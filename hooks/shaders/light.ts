import { buffer, dot, dt, exp, first, mix, picture, pointers, scene, shader, size, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Follow light: a soft light drifts after the pointer and lifts the colours under it, while the rest of the scene
// rests a little darker. It eases toward the pointer, never jumps, so nothing flashes. Without a pointer it rests
// near the top left. One texel keeps where the light is between frames.
const aim: Buffer = buffer({ size: [1, 1], float: 16 }, () => {
  let target = vec2(0.28, 0.3)
  for (const q of pointers) {
    if (q.gone < 0.01) target = vec2(q.where.xy)
  }
  const last = aim.at(vec2(0))
  const from = first ? target : vec2(last.xy)
  return vec4(vec2(mix(from, target, 1 - exp(-dt * 2.5))), 0, 1)
})

export default shader({
  fps: 60,
  passes: [
    aim,
    picture(p => {
      const spot = vec2(aim.at(vec2(0)).xy)
      const away = vec2((p.uv - spot) * size)
      const glow = exp(-dot(away, away) / (2 * 240 * 240))
      const c = scene.sample(p.uv)
      return vec4(vec3(c.rgb * (0.82 + 0.4 * glow) + vec3(0.05, 0.04, 0.03) * glow), 1)
    }),
  ],
})
