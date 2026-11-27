import { dot, exp, floor, fract, max, mix, picture, range, scene, shader, sin, smoothstep, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Live aurora: three curtains of light flow slowly over the northern-lights drawing. Each has a sharp lower edge
// and fades upward, with faint rays running through it. Over a dark sky the light adds; over the light version it
// tints instead, so it never washes out. Everything moves slowly and smoothly, so nothing flashes.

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

const COLOURS = [vec3(0.25, 0.95, 0.65), vec3(0.3, 0.75, 1), vec3(0.6, 0.45, 1)]

export default shader({
  fps: 30,
  passes: [
    picture(p => {
      const uv = p.uv
      const c = scene.sample(uv)
      let light = vec3(0)
      let strength = 0
      for (const k of range(3)) {
        const line = 0.16 + 0.07 * k + 0.12 * noise(vec2(uv.x * (1.6 + 0.5 * k) + time * (0.025 + 0.01 * k), 3.7 * k))
        const below = uv.y - line
        const curtain = exp(-max(below, 0) * 70) * exp(-max(-below, 0) * 7)
        const rays = 0.65 + 0.35 * noise(vec2(uv.x * 42 + time * 0.2, 1.3 * k))
        const a = curtain * rays * 0.4 * smoothstep(0.75, 0.3, uv.y)
        light = vec3(light + COLOURS[k]! * a)
        strength = strength + a
      }
      const bright = dot(vec3(c.rgb), vec3(0.3, 0.59, 0.11))
      const dark = vec3(c.rgb + light)
      const pale = vec3(mix(vec3(c.rgb), vec3(light * 0.55), smoothstep(0, 1, strength) * 0.35))
      return vec4(vec3(mix(dark, pale, smoothstep(0.45, 0.7, bright))), 1)
    }),
  ],
})
