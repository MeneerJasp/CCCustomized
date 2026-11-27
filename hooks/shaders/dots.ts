import { dot, exp, picture, pointers, scene, shader, sin, size, smoothstep, time, values, vec2, vec3, vec4 } from 'claude-code/shader'

// Magnetic dots: the dot grid bulges toward the pointer like a lens and glows a little there; at rest a slow wave
// rolls through it. Quality: Medium the lens alone, High adds the wave, Ultra high splits the colours slightly at
// the lens's edge. Smooth and slow, so nothing flashes; light and dark follow the grid drawing.

const v = values({ q: [0, 4] })

export default shader({
  fps: 60,
  passes: [
    picture(p => {
      const aspect = vec2(size.x / size.y, 1)
      let pull = vec2(0)
      let near = 0
      for (const q of pointers) {
        const d = vec2((p.uv - vec2(q.where.xy)) * aspect)
        const f = exp(-dot(d, d) / 0.02) * (1 - smoothstep(0, 1, q.gone))
        pull = vec2(pull + d * f * 0.45)
        near = near + f
      }
      let wave = vec2(0)
      if (v.q > 2.5) wave = vec2(sin(p.uv.y * 9 + time * 0.5) * 0.004, sin(p.uv.x * 7 - time * 0.4) * 0.004)
      const at = vec2(p.uv - pull / aspect + wave)
      let c = vec3(scene.sample(at).rgb)
      if (v.q > 3.5) {
        const split = vec2(pull * 0.04 / aspect)
        c = vec3(scene.sample(vec2(at + split)).r, c.g, scene.sample(vec2(at - split)).b)
      }
      return vec4(vec3(c + vec3(0.25, 0.3, 0.6) * near * 0.12), 1)
    }),
  ],
})
