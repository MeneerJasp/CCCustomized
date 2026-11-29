// cccustomized ccc6c6dd5f062a9
import { buffer, clamp, dot, dt, exp, first, floor, fract, length, max, mix, normalize, picture, pointers, scene, shader, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Your photo, live. The app takes no pictures, so tools/photo-to-background.html redraws a photo as a grid of
// 320 x 200 coloured cells (an Svg under 131 KB); that drawing is what shows where shaders don't play. Here the
// grid is read back once, cell by cell, and smoothed into a photo again (Catmull-Rom, the way photo editors
// enlarge), so on the GPU it is a soft photo, not a mosaic. Then it is brought to life: it sits a little deeper
// than the window and shifts with the pointer, the lower part (nearer) more than the top (farther), as if seen
// through glass; slow cloud shadows drift over it (Medium up); its brightest parts glow and breathe (High up); a
// soft light follows the pointer; a press sends a ripple through it, gone within a second. While Claude works
// (busy) a breeze sways the lower part and the clouds hurry. The heavy part is worked out once, when the window
// opens or changes size; each frame reads the photo once and its glow once. Shader space is y up.

const v = values({ q: [0, 4], busy: [0, 1] })

/** The converter's grid. */
const W = 320
const H = 200
/** How much deeper than the window the photo sits, so it can shift without showing an edge. */
const ZOOM = 1.035

/** Points a cell: the drawing covers the window (xMidYMid slice). */
function cellPoints(): number {
  return max(size.x / W, size.y / H)
}

/** The drawing's colour at a cell's centre; `cell` counts cells, y up. */
function read(cell: vec2): vec3 {
  const at = vec2((cell - vec2(W, H) * 0.5) * cellPoints() + size * 0.5)
  return vec3(scene.sample(vec2(at / size)).rgb)
}

/**
 * Each cell's colour. The drawing is softened a little (a blur of 0.3 cells, so it looks like a photo where
 * shaders don't play), which mixes a little of each neighbour into a cell's centre; this takes it back out
 * (the strength measured on Chromium's blur).
 */
const cells: Buffer = buffer({ size: [W, H], filter: 'linear', once: true }, p => {
  const c = vec2(p.uv * vec2(W, H))
  const side = vec3(read(vec2(c + vec2(1, 0))) + read(vec2(c - vec2(1, 0))) + read(vec2(c + vec2(0, 1))) + read(vec2(c - vec2(0, 1))))
  return vec4(clamp(vec3(read(c) * 1.15 - side * 0.0375), vec3(0), vec3(1)), 1)
})

/** The photo, smoothed back from the cells: Catmull-Rom in nine bilinear reads. */
const photo: Buffer = buffer({ once: true }, p => {
  const at = vec2((p.point - size * 0.5) / cellPoints() + vec2(W, H) * 0.5)
  const t1 = vec2(floor(at - 0.5) + 0.5)
  const f = vec2(at - t1)
  const w0 = vec2(f * (f * (1 - f * 0.5) - 0.5))
  const w1 = vec2(f * f * (f * 1.5 - 2.5) + 1)
  const w2 = vec2(f * (f * (2 - f * 1.5) + 0.5))
  const w3 = vec2(f * f * (f * 0.5 - 0.5))
  const w12 = vec2(w1 + w2)
  const a = vec2((t1 - 1) / vec2(W, H))
  const b = vec2((t1 + w2 / w12) / vec2(W, H))
  const c = vec2((t1 + 2) / vec2(W, H))
  let s = vec3(cells.sample(vec2(a.x, a.y)).rgb * (w0.x * w0.y))
  s = vec3(s + cells.sample(vec2(b.x, a.y)).rgb * (w12.x * w0.y))
  s = vec3(s + cells.sample(vec2(c.x, a.y)).rgb * (w3.x * w0.y))
  s = vec3(s + cells.sample(vec2(a.x, b.y)).rgb * (w0.x * w12.y))
  s = vec3(s + cells.sample(vec2(b.x, b.y)).rgb * (w12.x * w12.y))
  s = vec3(s + cells.sample(vec2(c.x, b.y)).rgb * (w3.x * w12.y))
  s = vec3(s + cells.sample(vec2(a.x, c.y)).rgb * (w0.x * w3.y))
  s = vec3(s + cells.sample(vec2(b.x, c.y)).rgb * (w12.x * w3.y))
  s = vec3(s + cells.sample(vec2(c.x, c.y)).rgb * (w3.x * w3.y))
  return vec4(clamp(s, vec3(0), vec3(1)), 1)
})

/** The photo's highlights (snow, sunlit cloud; not a merely bright sky), blurred wide: what glows. */
const glow: Buffer = buffer({ scale: 0.125, once: true }, p => {
  const at = vec2((p.point - size * 0.5) / cellPoints() + vec2(W, H) * 0.5)
  let c = vec3(0)
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      c = vec3(c + cells.sample(vec2(vec2(at + vec2(i - 1.5, j - 1.5) * 2.5) / vec2(W, H))).rgb * 0.0625)
    }
  }
  const lum = dot(c, vec3(0.2126, 0.7152, 0.0722))
  return vec4(vec3(c * smoothstep(0.78, 1, lum)), 1)
})

// xy: where the pointer is, eased, in points; z: how present it is, 0 to 1, eased in and out.
const aim: Buffer = buffer({ size: [1, 1], float: 32 }, () => {
  let target = vec2(size * 0.5)
  let here = 0
  for (const q of pointers) {
    if (q.gone < 0.01) {
      target = vec2(q.at)
      here = 1
    }
  }
  const last = aim.at(vec2(0))
  const from = first ? target : vec2(last.xy)
  const was = first ? 0 : last.z
  return vec4(vec2(mix(from, target, 1 - exp(-dt * 2.5))), mix(was, here, 1 - exp(-dt * 3)), 1)
})

// x: how far the clouds have drifted, faster while busy, kept small so it stays exact over long sessions.
const clock: Buffer = buffer({ size: [1, 1], float: 32 }, () => {
  const was = first ? 0 : clock.at(vec2(0)).x
  return vec4(fract((was + dt * (0.006 + 0.012 * v.busy)) / 64) * 64, 0, 0, 1)
})

function hash(p: vec2): number {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
}

function noise(p: vec2): number {
  const i = vec2(floor(p))
  const f = vec2(p - i)
  const u = vec2(f * f * (3 - f * 2))
  return mix(mix(hash(i), hash(vec2(i + vec2(1, 0))), u.x), mix(hash(vec2(i + vec2(0, 1))), hash(vec2(i + vec2(1, 1))), u.x), u.y)
}

export default shader({
  fps: 30,
  passes: [
    cells,
    photo,
    glow,
    aim,
    clock,
    picture(p => {
      const at = p.point
      const a = aim.at(vec2(0))
      const u = vec2(at / size)
      // Seen through glass: the pointer's offset from the middle shifts the photo, the near (lower) part most.
      const off = vec2(vec2(vec2(a.xy) - size * 0.5) / size) * a.z
      const near = mix(1, 0.35, u.y)
      let push = vec2(off * (-18 * near))
      // A breeze through the lower part while Claude works.
      push = vec2(push + vec2(sin(at.y / 37 + time * 1.7) + 0.5 * sin(at.x / 83 + time * 1.1), 0) * (2.2 * v.busy * smoothstep(0.75, 0.1, u.y)))
      // A ripple from each press.
      for (const q of pointers) {
        if (q.down > 0.5) {
          const away = vec2(at - q.at)
          const edge = length(away) - q.age * 380
          const wave = sin(edge * 0.05) * exp(-(edge * edge) / 2000) * exp(-q.age * 2.5) * (1 - smoothstep(0.8, 1.2, q.age))
          push = vec2(push + vec2(normalize(vec2(away + 0.001))) * (wave * 12))
        }
      }
      const uv = vec2(vec2(u - 0.5) / ZOOM + 0.5 + push / size)
      let c = vec3(photo.sample(uv).rgb)
      const lum = dot(c, vec3(0.2126, 0.7152, 0.0722))
      // Cloud shadows drifting over the land (Medium up), lightest on what is already bright.
      const drift = clock.at(vec2(0)).x
      const cloud = noise(vec2(u * vec2(2.3, 3.1) + vec2(drift * 3, drift))) * 0.65 + noise(vec2(u * vec2(5.1, 6.7) - vec2(drift * 5, 0))) * 0.35
      const shade = smoothstep(0.5, 0.78, cloud) * smoothstep(0.92, 0.35, lum) * 0.14 * step(1.5, v.q)
      c = vec3(c * (1 - shade))
      // The brightest parts glow and breathe (High up).
      const g = vec3(glow.sample(uv).rgb)
      c = vec3(c + g * ((0.12 + 0.05 * sin(time * 0.5)) * step(2.5, v.q)))
      // A soft light where the pointer is.
      const d = vec2(at - vec2(a.xy))
      const lit = exp(-dot(d, d) / (2 * 170 * 170)) * a.z * 0.12 * step(2.5, v.q)
      c = vec3(c * (1 + lit) + vec3(lit * 0.2))
      // A light vignette keeps the eye on the words.
      const r = vec2(u - 0.5)
      c = vec3(c * (1 - 0.22 * smoothstep(0.35, 0.95, dot(r, r) * 2.2)))
      return vec4(c, 1)
    }),
  ],
})
