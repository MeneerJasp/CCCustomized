import { dot, exp, floor, fract, max, mix, picture, pointers, range, scene, shader, sin, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'

// Live aurora: three curtains of light flow over the northern-lights drawing, each with a sharp lower edge that
// fades upward, with rays running through it. Near the pointer they lift toward it and glow brighter. Over a dark
// sky the light adds; over the light version it tints instead, so it never washes out. Bright enough to show
// through the app's frosted panels (seen live: a fainter version did not). Slow and smooth: nothing flashes.
// Quality: Medium two curtains, High three, Ultra high four.

const v = values({ q: [0, 4] })

function hash(p: vec2): number {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
}

function noise(p: vec2): number {
  const i = vec2(floor(p))
  const f = vec2(fract(p))
  const u = vec2(f * f * (3 - 2 * f))
  const bottom = mix(hash(i), hash(vec2(i + vec2(1, 0))), u.x)
  const top = mix(hash(vec2(i + vec2(0, 1))), hash(vec2(i + vec2(1, 1))), u.x)
  return mix(bottom, top, u.y)
}

const COLOURS = [vec3(0.25, 0.95, 0.65), vec3(0.3, 0.75, 1), vec3(0.65, 0.45, 1), vec3(0.95, 0.5, 0.75)]

export default shader({
  fps: 30,
  passes: [
    picture(p => {
      const uv = p.uv
      const c = scene.sample(uv)
      // How near the pointer this spot is, 0 to 1.
      let near = 0
      for (const q of pointers) {
        const away = vec2((uv - vec2(q.where.xy)) * vec2(1.6, 1))
        near = max(near, exp(-dot(away, away) / 0.03) * (1 - smoothstep(0, 1, q.gone)))
      }
      let light = vec3(0)
      let strength = 0
      const curtains = 2 + step(2.5, v.q) + step(3.5, v.q)
      for (const k of range(4)) {
        if (k < curtains) {
          const drift = noise(vec2(uv.x * (1.6 + 0.5 * k) + time * (0.05 + 0.02 * k), 3.7 * k))
          const line = 0.16 + 0.07 * k + 0.14 * drift + 0.08 * near
          const below = uv.y - line
          const curtain = exp(-max(below, 0) * 45) * exp(-max(-below, 0) * 5)
          const rays = 0.6 + 0.4 * noise(vec2(uv.x * 42 + time * 0.3, 1.3 * k))
          const a = curtain * rays * (0.75 + 0.9 * near) * smoothstep(0.8, 0.3, uv.y)
          light = vec3(light + COLOURS[k]! * a)
          strength = strength + a
        }
      }
      const bright = dot(vec3(c.rgb), vec3(0.3, 0.59, 0.11))
      const dark = vec3(c.rgb + light)
      const pale = vec3(mix(vec3(c.rgb), vec3(light * 0.5), smoothstep(0, 1, strength) * 0.45))
      return vec4(vec3(mix(dark, pale, smoothstep(0.45, 0.7, bright))), 1)
    }),
  ],
})
