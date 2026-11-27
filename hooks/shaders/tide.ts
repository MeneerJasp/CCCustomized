import { exp, length, normalize, picture, pointers, scene, shader, sin, size, smoothstep, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Rippling tide. At rest, slow bands of light drift across the water and it sways. The pointer pushes a soft wake;
// a press sends out one bold ring that is gone within a second. The app frosts its panels over the backdrop, so
// every part is sized to show through that (seen live: the first, gentler version did not). One ring a press and
// slow light bands, so nothing flashes. The picture under it is the tide drawing: light and dark follow the app.
export default shader({
  fps: 60,
  passes: [
    picture(p => {
      const at = p.point
      let push = vec2(sin(at.y / 140 + time * 0.5) * 6, sin(at.x / 180 + time * 0.4) * 5)
      // Caustics: two slow crossing waves of light.
      let shine = 0.05 * sin(at.x / 210 + at.y / 330 + time * 0.35) * sin(at.y / 170 - at.x / 400 - time * 0.27)
      for (const q of pointers) {
        const away = vec2(at - q.at)
        const r = length(away)
        const out = vec2(normalize(vec2(away + 0.001)))
        if (q.down > 0.5) {
          const t = q.age
          const edge = r - t * 450
          const fade = exp(-t * 2.5) * (1 - smoothstep(0.7, 1, t))
          const wave = sin(edge * 0.06) * exp(-(edge * edge) / 1600) * fade
          push = vec2(push + out * wave * 24)
          shine = shine + wave * 0.16
        } else {
          const wake = exp(-(r * r) / (2 * 90 * 90)) * (1 - smoothstep(0, 1, q.gone))
          push = vec2(push + out * wake * 14)
          shine = shine + wake * 0.06
        }
      }
      const c = scene.sample(vec2(p.uv - push / size))
      return vec4(vec3(c.rgb + shine), 1)
    }),
  ],
})
