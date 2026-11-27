import { atan, dot, exp, floor, fract, length, log, mix, picture, PI, pointers, range, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'

// Hyperspace: stars stream slowly outward past the viewer, from a centre that leans toward the pointer. Each layer
// is a ring of cells in log-radius and angle that drifts outward; a cell may hold one small star, stretched along
// its path. Quality: Medium three layers, High four, Ultra high five. Sparse, small and slow, so nothing flashes.
// Over a light sky the stars darken it instead of brightening.

const v = values({ q: [0, 4] })

function hash(p: vec2): number {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
}

export default shader({
  fps: 60,
  passes: [
    picture(p => {
      const c = scene.sample(p.uv)
      let centre = vec2(0.5, 0.45)
      for (const q of pointers) {
        centre = vec2(centre + (vec2(q.where.xy) - centre) * 0.18 * (1 - smoothstep(0, 1, q.gone)))
      }
      const d = vec2((p.uv - centre) * vec2(size.x / size.y, 1))
      const r = length(d)
      const a = atan(d.y, d.x)
      const layers = 3 + step(2.5, v.q) + step(3.5, v.q)
      let light = 0
      for (const k of range(5)) {
        if (k < layers) {
          const g = vec2((a / PI) * (18 + 6 * k), log(r + 0.0001) * (3 + k) - time * (0.22 + 0.05 * k))
          const cell = vec2(floor(g))
          const f = vec2(fract(g))
          const spot = vec2(hash(cell), hash(vec2(cell + 13.7)))
          const off = vec2((f - spot) * vec2(1, 0.3))
          light = light + exp(-dot(off, off) * 900) * step(0.6, hash(vec2(cell + 4.1)))
        }
      }
      light = light * smoothstep(0.03, 0.3, r)
      const bright = dot(vec3(c.rgb), vec3(0.3, 0.59, 0.11))
      const lit = vec3(c.rgb + vec3(0.85, 0.9, 1) * light)
      const inked = vec3(c.rgb - vec3(0.35, 0.3, 0.2) * light)
      return vec4(vec3(mix(lit, inked, smoothstep(0.45, 0.7, bright))), 1)
    }),
  ],
})
