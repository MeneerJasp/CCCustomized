import { dot, exp, floor, fract, mix, picture, pointers, range, scene, shader, sin, size, smoothstep, time, values, vec2, vec4 } from 'claude-code/shader'

// Liquid colour: the colour drawing under it flows like ink in water. Its picture is sampled through a slowly
// moving warp of noise, and the pointer stirs it. Quality: Medium one warp, High warps the warp, Ultra high a
// third time. Slow and smooth, so nothing flashes; light and dark follow the drawing.

const v = values({ q: [0, 4] })

function hash(p: vec2): number {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
}

function noise(p: vec2): number {
  const i = vec2(floor(p))
  const f = vec2(fract(p))
  const u = vec2(f * f * (3 - 2 * f))
  return mix(mix(hash(i), hash(vec2(i + vec2(1, 0))), u.x), mix(hash(vec2(i + vec2(0, 1))), hash(vec2(i + vec2(1, 1))), u.x), u.y)
}

function fbm(p: vec2): number {
  let total = 0
  let amp = 0.5
  let at = vec2(p)
  for (const k of range(3)) {
    total = total + amp * noise(at)
    at = vec2(at * 2.03 + vec2(1.7 + k, 9.2))
    amp = amp * 0.5
  }
  return total
}

export default shader({
  fps: 30,
  passes: [
    picture(p => {
      const t = time * 0.04
      const uv = p.uv
      let warp = vec2(fbm(vec2(uv * 2.2 + vec2(t, -t))), fbm(vec2(uv * 2.2 + vec2(5.2 - t, 1.3 + t))))
      if (v.q > 2.5) {
        warp = vec2(fbm(vec2(uv * 2.2 + warp * 1.8 + vec2(t * 1.3, 0))), fbm(vec2(uv * 2.2 + warp * 1.8 + vec2(3.1, -t))))
      }
      if (v.q > 3.5) {
        warp = vec2(fbm(vec2(uv * 3.1 + warp * 2.2 - vec2(0, t))), fbm(vec2(uv * 3.1 + warp * 2.2 + vec2(t, 2.4))))
      }
      let stir = vec2(0)
      for (const q of pointers) {
        const away = vec2((uv - vec2(q.where.xy)) * vec2(size.x / size.y, 1))
        stir = vec2(stir + away * exp(-dot(away, away) / 0.02) * (1 - smoothstep(0, 1, q.gone)))
      }
      const c = scene.sample(vec2(uv + (warp - 0.5) * 0.12 + stir * 0.1))
      return vec4(c.rgb, 1)
    }),
  ],
})
