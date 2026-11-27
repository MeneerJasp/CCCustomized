import { abs, cos, exp, length, normalize, picture, pointers, pow, range, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'

// Pool: bright caustic lines dance across the tiles, the water wobbles them, and a press sends out one ring that is
// gone within a second. Quality: Medium three passes of the caustic, High four, Ultra high five. The pattern moves
// slowly, so nothing flashes; light and dark follow the pool drawing under it.

const v = values({ q: [0, 4] })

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
    picture(p => {
      const at = p.point
      let push = vec2(sin(at.y / 120 + time * 0.6) * 4, sin(at.x / 150 + time * 0.5) * 4)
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
      const light = caustic(vec2(uv * vec2(size.x / size.y, 1)), time * 0.25)
      return vec4(vec3(c.rgb + vec3(0.75, 0.95, 1) * light * 0.35), 1)
    }),
  ],
})
