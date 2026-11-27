import { dot, floor, fract, length, picture, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'

// Rain on glass: drops slide down the glass at their own pace and bend the blurred city lights behind them like
// little lenses, each with a highlight. Every column of cells falls at its own speed, so the drops never march in
// step. Quality: Medium two sizes of drops, High three, Ultra high four. Slow, so nothing flashes.

const v = values({ q: [0, 4] })

function hash(p: vec2): number {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
}

/** One layer of drops at `cell` points: the lens offset (xy) and how much of a drop this spot is (z). */
function drops(at: vec2, cell: number, speed: number, seed: number): vec3 {
  const column = floor(at.x / cell)
  const fall = time * speed * (0.6 + 0.8 * hash(vec2(column, seed)))
  const g = vec2(at.x / cell, at.y / cell - fall)
  const id = vec2(floor(g))
  const f = vec2(fract(g))
  const has = step(0.45, hash(vec2(id + seed)))
  const centre = vec2(0.3 + 0.4 * hash(vec2(id + 7.1 + seed)), 0.5)
  const d = vec2((f - centre) * vec2(1, 0.8))
  const inside = (1 - smoothstep(0.16, 0.2, length(d))) * has
  return vec3(vec2(d * inside * cell * 0.6), inside)
}

export default shader({
  fps: 30,
  passes: [
    picture(p => {
      const at = p.point
      let lens = vec3(drops(at, 70, 0.05, 1.3))
      lens = vec3(lens + drops(at, 42, 0.08, 5.7))
      if (v.q > 2.5) lens = vec3(lens + drops(at, 26, 0.11, 9.1))
      if (v.q > 3.5) lens = vec3(lens + drops(at, 16, 0.14, 3.3))
      const c = scene.sample(vec2(p.uv - vec2(lens.xy) / size))
      const shine = lens.z * smoothstep(0.4, 0, length(vec2(fract(at / 70) - vec2(0.45, 0.4)))) * 0.15
      return vec4(vec3(c.rgb * (1 - 0.12 * lens.z) + shine), 1)
    }),
  ],
})
