import { exp, floor, fract, length, normalize, picture, pointers, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'

// Rippling tide. Slow bands of light drift across the water and it sways; every few seconds a drop falls somewhere
// and sends out one ring, so it stays alive while the pointer is still. The pointer pushes a wake and a press sends
// a ring (seen live: the pointer arrives, over the app too, but not while the app shows a question box under a
// reply). The app frosts its panels over the backdrop, so every part is sized to show through that. One ring at a
// time and slow light bands, so nothing flashes. Light and dark follow the tide drawing under it. Quality: Medium
// leaves out the light bands, High has them, Ultra high adds a second, finer set.

const v = values({ q: [0, 4] })

const random = (n: number): number => fract(sin(n * 91.73) * 43758.5453)

/** One ring from `centre`, `t` seconds old, gone within `life` seconds: how far it pushes and how bright it is. */
function ring(at: vec2, centre: vec2, t: number, speed: number, life: number): vec3 {
  const away = vec2(at - centre)
  const edge = length(away) - t * speed
  const fade = exp(-t * (3 / life)) * (1 - smoothstep(life * 0.7, life, t))
  const wave = sin(edge * 0.06) * exp(-(edge * edge) / 1600) * fade
  return vec3(vec2(normalize(vec2(away + 0.001)) * wave), wave)
}

const BEAT = 2.6

export default shader({
  fps: 60,
  passes: [
    picture(p => {
      const at = p.point
      let push = vec2(sin(at.y / 140 + time * 0.5) * 6, sin(at.x / 180 + time * 0.4) * 5)
      // Caustics: two slow crossing waves of light.
      let shine = 0.05 * step(2.5, v.q) * sin(at.x / 210 + at.y / 330 + time * 0.35) * sin(at.y / 170 - at.x / 400 - time * 0.27)
      if (v.q > 3.5) shine = shine + 0.03 * sin(at.x / 90 - at.y / 140 + time * 0.5) * sin(at.y / 75 + at.x / 160 - time * 0.42)
      // A drop: one ring every BEAT seconds, somewhere new each time.
      const n = floor(time / BEAT)
      const drop = ring(at, vec2(vec2(random(n), random(n + 7.3)) * size), time - n * BEAT, 260, 2)
      push = vec2(push + vec2(drop.xy) * 18)
      shine = shine + drop.z * 0.12
      for (const q of pointers) {
        if (q.down > 0.5) {
          const hit = ring(at, q.at, q.age, 450, 1)
          push = vec2(push + vec2(hit.xy) * 24)
          shine = shine + hit.z * 0.16
        } else {
          const away = vec2(at - q.at)
          const r = length(away)
          const wake = exp(-(r * r) / (2 * 90 * 90)) * (1 - smoothstep(0, 1, q.gone))
          push = vec2(push + vec2(normalize(vec2(away + 0.001))) * wake * 14)
          shine = shine + wake * 0.06
        }
      }
      const c = scene.sample(vec2(p.uv - push / size))
      return vec4(vec3(c.rgb + shine), 1)
    }),
  ],
})
