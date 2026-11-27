import { dot, exp, floor, fract, length, picture, pointers, range, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'

// Embers: glowing sparks rise and sway, fading as they climb, over heat that shimmers near the bottom and around
// the pointer. Quality: Medium two layers of sparks, High three, Ultra high four. Each spark rises slowly and
// fades once, so nothing flashes; light and dark follow the warm drawing under it.

const v = values({ q: [0, 4] })

function hash(p: vec2): number {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
}

export default shader({
  fps: 60,
  passes: [
    picture(p => {
      let heat = smoothstep(0.55, 1, p.uv.y)
      for (const q of pointers) {
        const d = vec2((p.uv - vec2(q.where.xy)) * vec2(size.x / size.y, 1))
        heat = heat + exp(-dot(d, d) / 0.01) * 0.8 * (1 - smoothstep(0, 1, q.gone))
      }
      const shimmer = vec2(sin(p.uv.y * 60 - time * 1.6) * 0.0025 * heat, 0)
      const c = scene.sample(vec2(p.uv + shimmer))
      const layers = 2 + step(2.5, v.q) + step(3.5, v.q)
      const uv = vec2(p.uv * vec2(size.x / size.y, 1))
      let glow = 0
      for (const k of range(4)) {
        if (k < layers) {
          const scale = 5 + 3 * k
          const g = vec2(uv.x * scale + sin(uv.y * 6 + time * 0.4 + k) * 0.3, uv.y * scale + time * (0.25 + 0.08 * k))
          const cell = vec2(floor(g))
          const spot = vec2(0.25 + 0.5 * hash(cell), 0.25 + 0.5 * hash(vec2(cell + 5.3)))
          const d = length(vec2(fract(g) - spot))
          const spark = exp(-d * d * 400) * step(0.55, hash(vec2(cell + 2.9)))
          glow = glow + spark * (0.4 + 0.6 * smoothstep(0, 1, p.uv.y))
        }
      }
      const fire = vec3(1, 0.55, 0.2)
      return vec4(vec3(c.rgb + fire * glow * 0.9 + fire * heat * 0.06), 1)
    }),
  ],
})
