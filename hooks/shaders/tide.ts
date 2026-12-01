import { cos, dot, exp, floor, fract, length, max, min, normalize, picture, pointers, pow, scene, shader, sin, size, smoothstep, time, values, vec2, vec3, vec4 } from 'claude-code/shader'

// Rippling tide: a lit water surface over the tide drawing. The surface is a height field (a slow swell, a drop
// every few seconds, a ring per press, a wake behind the pointer); its slope bends the drawing beneath (refraction)
// and catches the light (a crisp highlight), so the water reads as water. Each term's slope is worked out exactly
// rather than by sampling the surface again, which keeps it cheap enough to draw sharp. Shader space is y up.
// Quality: Medium the swell and rings, High adds a cross swell, Ultra high a fine chop. One ring at a time and
// slow, so nothing flashes. Light and dark follow the drawing. 30 frames a second keep it at full sharpness: slow
// water looks as smooth, and reading the drawing through the moving surface is most of the cost. While Claude works
// (busy) the swell rises and a second drop falls between the first, so a drop lands every 1.3 s.

const v = values({ q: [0, 4], busy: [0, 3] })

// busy is 1 while Claude works, 2 while it waits for you (a question or a permission prompt) and 3 while a
// celebration plays: work is how much it works, and needs draws the waiting and the celebration.
const work = (): number => min(v.busy, 1)

/**
 * A soft warm light rising from the bottom edge and breathing slowly while Claude waits for you to answer; and while a
 * celebration plays (busy above 2: tests passed, a commit, a push), rings of gold light rolling out from the bottom
 * middle over a swell of light. The waiting light is worked out only in the lower half (a branch on the pixel's place
 * costs only the area it covers), the celebration only while it plays (a branch on a value costs nothing otherwise).
 */
const needs = (c: vec3, uv: vec2): vec3 => {
  let out = c
  const cheer = min(max(v.busy - 2, 0), 1)
  if (uv.y > 0.5) {
    const rise = smoothstep(0.5, 1, uv.y)
    const glow = min(max(v.busy - 1, 0), 1) * (1 - cheer) * (0.5 + 0.18 * sin(time * 2.4)) * rise * rise * rise
    out = vec3(c + (vec3(1) - c) * vec3(1, 0.66, 0.32) * glow)
  }
  if (cheer > 0.004) {
    // Measured in screen heights from just below the bottom middle, so the rings stay round. Each ring is a sawtooth
    // rolling outward, brightest at its leading edge with a soft glow behind it; a fade keeps them near the bottom.
    const d = length(vec2((uv.x - 0.5) * size.x / size.y, uv.y - 1.08))
    const wave = fract(d * 3.5 - time * 1.4)
    const crest = wave * wave * wave * wave
    const fade = max(1 - d * 0.75, 0)
    const light = cheer * fade * (0.32 * fade + 0.55 * crest)
    out = vec3(out + (vec3(1) - out) * vec3(1, 0.8, 0.45) * min(light, 1))
  }
  return out
}

const random = (n: number): number => fract(sin(n * 91.73) * 43758.5453)

/** The slope (xy) of one ring centred at `c`, `t` seconds old, gone within `life` seconds. */
function ring(at: vec2, c: vec2, t: number, speed: number, life: number, height: number): vec2 {
  const d = vec2(at - c)
  const r = max(length(d), 0.001)
  const u = r - t * speed
  const fade = exp(-t * (2.5 / life)) * (1 - smoothstep(life * 0.7, life, t)) * height
  const env = exp(-(u * u) / 1800)
  const slope = (0.07 * cos(u * 0.07) - (u / 900) * sin(u * 0.07)) * env * fade
  return vec2(d / r * slope)
}

/** The slope of a swell `a sin(k . p - w t)`. */
function swell(at: vec2, k: vec2, w: number, a: number): vec2 {
  return vec2(k * (a * cos(dot(k, at) - w * time)))
}

export default shader({
  fps: 30,
  passes: [
    picture(p => {
      const at = p.point
      const lift = 1 + 0.5 * work()
      let slope = vec2(swell(at, vec2(0.011, 0.004), 0.5, 1.4 * lift))
      if (v.q > 2.5) slope = vec2(slope + swell(at, vec2(-0.004, 0.013), 0.42, 1.1 * lift))
      if (v.q > 3.5) slope = vec2(slope + swell(at, vec2(0.031, -0.022), 1.1, 0.35))
      // A drop every 2.6 s, somewhere new.
      const n = floor(time / 2.6)
      slope = vec2(slope + ring(at, vec2(vec2(random(n), random(n + 7.3)) * size), time - n * 2.6, 240, 2, 26))
      // While busy, another drop halfway between, fading in with busy.
      if (work() > 0.001) {
        const m = floor((time - 1.3) / 2.6)
        slope = vec2(slope + ring(at, vec2(vec2(random(m + 3.1), random(m + 11.9)) * size), time - 1.3 - m * 2.6, 240, 2, 26 * work()))
      }
      for (const q of pointers) {
        if (q.down > 0.5) {
          slope = vec2(slope + ring(at, q.at, q.age, 420, 1, 34))
        } else {
          const d = vec2(at - q.at)
          slope = vec2(slope - d * (exp(-dot(d, d) / (2 * 80 * 80)) * 14 / (80 * 80)) * (1 - smoothstep(0, 1, q.gone)))
        }
      }
      const c = scene.sample(vec2(p.uv - slope * 9 / size))
      const normal = vec3(normalize(vec3(-slope * 1.6, 1)))
      const shine = pow(max(dot(normal, vec3(normalize(vec3(-0.35, 0.45, 1)))), 0), 90) * 0.55
      return vec4(needs(vec3(c.rgb * (0.92 + 0.08 * normal.z) + shine), p.uv), 1)
    }),
  ],
})
