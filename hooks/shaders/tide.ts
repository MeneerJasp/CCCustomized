import { exp, length, normalize, picture, pointers, scene, shader, sin, size, smoothstep, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Rippling tide: the water sways a little everywhere, the pointer pushes a narrow wake, and a press sends out one
// ring that is gone within a second. One ring a press, its shine kept faint (none under the app's panels), so
// nothing flashes. The picture under it is the tide drawing, so light and dark follow the app.
export default shader({
  fps: 60,
  passes: [
    picture(p => {
      let push = vec2(sin(p.point.y / 90 + time * 0.6) * 1.5, sin(p.point.x / 120 + time * 0.45) * 1.5)
      let shine = 0
      for (const q of pointers) {
        const away = vec2(p.point - q.at)
        const r = length(away)
        const out = vec2(normalize(vec2(away + 0.001)))
        if (q.down > 0.5) {
          const t = q.age
          const edge = r - t * 320
          const fade = exp(-t * 4) * (1 - smoothstep(0.6, 1, t))
          const wave = sin(edge * 0.08) * exp(-(edge * edge) / 900) * fade
          push = vec2(push + out * wave * 9)
          shine = shine + wave * 0.06 * (1 - q.over)
        } else {
          const wake = exp(-(r * r) / 1800) * (1 - smoothstep(0, 1, q.gone))
          push = vec2(push + out * wake * 4)
        }
      }
      const c = scene.sample(vec2(p.uv - push / size))
      return vec4(vec3(c.rgb + shine), 1)
    }),
  ],
})
