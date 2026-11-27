import { dot, floor, fract, length, mix, picture, pointers, range, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'

// Blizzard: layers of snow blow past, the far ones small and slow, the near ones larger and faster. The wind
// follows the pointer's side of the window, or sways on its own. Quality: Medium three layers, High five, Ultra
// high seven. Flakes are small and slow, so nothing flashes; over a light sky they show as soft blue-grey.

const v = values({ q: [0, 4] })

function hash(p: vec2): number {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
}

export default shader({
  fps: 60,
  passes: [
    picture(p => {
      const c = scene.sample(p.uv)
      let wind = sin(time * 0.1) * 0.25
      for (const q of pointers) {
        wind = mix(wind, (q.where.x - 0.5) * 0.8, 1 - smoothstep(0, 1, q.gone))
      }
      const layers = 3 + 2 * step(2.5, v.q) + 2 * step(3.5, v.q)
      const uv = vec2(p.uv * vec2(size.x / size.y, 1))
      let snow = 0
      for (const k of range(7)) {
        if (k < layers) {
          const scale = 6 + 3.5 * k
          const g = vec2(uv * scale + vec2(time * wind * (1 + 0.3 * k), -time * (0.35 + 0.12 * k)))
          const cell = vec2(floor(g))
          const spot = vec2(0.2 + 0.6 * hash(cell), 0.2 + 0.6 * hash(vec2(cell + 3.7)))
          const flake = (1 - smoothstep(0.03, 0.09, length(vec2(fract(g) - spot)))) * step(0.35, hash(vec2(cell + 9.1)))
          snow = snow + flake * (0.35 + 0.65 / (1 + 0.4 * k))
        }
      }
      const bright = dot(vec3(c.rgb), vec3(0.3, 0.59, 0.11))
      const flakeColour = vec3(mix(vec3(0.95, 0.97, 1), vec3(0.45, 0.55, 0.7), smoothstep(0.45, 0.7, bright)))
      return vec4(vec3(mix(vec3(c.rgb), flakeColour, smoothstep(0, 1, snow) * 0.85)), 1)
    }),
  ],
})
