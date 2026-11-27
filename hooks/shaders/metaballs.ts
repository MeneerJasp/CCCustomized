import { cos, dot, floor, max, mix, picture, pointers, range, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'

// Metaballs: warm blobs drift on slow loops, melt together where they meet and part again; the pointer is one more
// blob. Their edges catch a little light. Quality: Medium five blobs, High seven, Ultra high eight with a brighter
// rim. Slow, so nothing flashes; the colours sit well on the lava drawing in both modes.

const v = values({ q: [0, 4] })

/** 0, 1 or 2 for a blob, so they come in three sizes. */
function hash3(i: number): number {
  return i - 3 * floor(i / 3)
}

export default shader({
  fps: 60,
  passes: [
    picture(p => {
      const c = scene.sample(p.uv)
      const aspect = vec2(size.x / size.y, 1)
      const count = 5 + 2 * step(2.5, v.q) + step(3.5, v.q)
      let field = 0
      for (const i of range(8)) {
        if (i < count) {
          const at = vec2(0.5 + 0.38 * sin(time * (0.05 + 0.017 * i) + i * 1.7), 0.5 + 0.32 * cos(time * (0.045 + 0.015 * i) + i * 2.3))
          const d = vec2((p.uv - at) * aspect)
          field = field + (0.006 + 0.003 * hash3(i)) / max(dot(d, d), 0.00001)
        }
      }
      for (const q of pointers) {
        const d = vec2((p.uv - vec2(q.where.xy)) * aspect)
        field = field + 0.005 * (1 - smoothstep(0, 1, q.gone)) / max(dot(d, d), 0.00001)
      }
      const inside = smoothstep(0.9, 1.1, field)
      const rim = (smoothstep(0.9, 1, field) - smoothstep(1, 1.3, field)) * (0.35 + 0.4 * step(3.5, v.q))
      const warm = vec3(mix(vec3(1, 0.42, 0.45), vec3(1, 0.78, 0.45), p.uv.y))
      return vec4(vec3(mix(vec3(c.rgb), warm * (0.9 + rim), inside * 0.88)), 1)
    }),
  ],
})
