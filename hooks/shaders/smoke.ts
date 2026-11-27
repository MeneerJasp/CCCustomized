import { dot, exp, floor, fract, mix, picture, pointers, range, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'

// Smoke: soft wisps curl upward over the silk drawing and part around the pointer. The wisps are noise folded into
// itself. Quality: Medium three layers of noise, High four, Ultra high five with a second fold. Slow and soft, so
// nothing flashes; over the light version the smoke is a darker grey.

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
  const octaves = 3 + step(2.5, v.q) + step(3.5, v.q)
  let total = 0
  let amp = 0.5
  let at = vec2(p)
  for (const k of range(5)) {
    if (k < octaves) {
      total = total + amp * noise(at)
      at = vec2(at * 2.02 + vec2(3.1, 1.7))
      amp = amp * 0.5
    }
  }
  return total
}

export default shader({
  fps: 30,
  passes: [
    picture(p => {
      let uv = vec2(p.uv * vec2(size.x / size.y, 1))
      for (const q of pointers) {
        const d = vec2((p.uv - vec2(q.where.xy)) * vec2(size.x / size.y, 1))
        uv = vec2(uv + d * exp(-dot(d, d) / 0.015) * 1.2 * (1 - smoothstep(0, 1, q.gone)))
      }
      const rise = vec2(0, time * 0.06)
      let fold = vec2(fbm(vec2(uv * 2 + rise)), fbm(vec2(uv * 2 + vec2(4.3, 1.1) + rise)))
      if (v.q > 3.5) fold = vec2(fbm(vec2(uv * 2.5 + fold + rise)), fbm(vec2(uv * 2.5 - fold + vec2(2.2, 0) + rise)))
      const density = fbm(vec2(uv * 3 + fold * 1.6 + vec2(0, time * 0.1)))
      const smoke = smoothstep(0.45, 0.85, density) * 0.4
      const c = scene.sample(p.uv)
      const bright = dot(vec3(c.rgb), vec3(0.3, 0.59, 0.11))
      const tint = vec3(mix(vec3(0.85, 0.86, 0.9), vec3(0.35, 0.36, 0.42), smoothstep(0.45, 0.7, bright)))
      return vec4(vec3(mix(vec3(c.rgb), tint, smoke)), 1)
    }),
  ],
})
