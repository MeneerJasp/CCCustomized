import { abs, atan, buffer, clamp, cos, dot, dt, exp, first, floor, fract, fwidth, length, log, max, min, mix, mod, PI, picture, pointers, pow, range, scene, shader, shapes, sin, size, smoothstep, sqrt, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Event horizon: a black hole, ray traced. For every point of the window the light is followed back from the eye,
// bent by the hole's gravity step by step (the Schwarzschild orbit, integrated), to where it crosses the glowing
// disk of matter round the hole, once in front and again after it has been bent round behind, or falls in, or
// gets away to the sky. So the far side of the disk shows bent up over the hole and under it, a thin ring of light
// hugs the shadow, and the stars and nebula behind are pulled into arcs round it. The heavy part (the light paths
// and a deep sky of nebula and stars) is worked out once, when the window opens or changes size, and kept; each
// frame then only turns the disk and lights it, so it stays sharp on any graphics card. The disk turns as matter
// does, faster near the hole, its near-side approaching half brighter and bluer, its streaks drawn out by the
// turning, with sparks of matter spiralling in (High up). The pointer carries a small lens of its own that bends
// the stars and the disk round it, a ring of stars at its rim; a press sends one ripple of bent space outward,
// gone within a second, which bends but never brightens, so nothing flashes. While Claude works (busy) the disk
// turns faster and burns hotter. Light or dark follows the drawing beneath, read at its top-left corner: by day a
// pale sky, an ink-black hole and a gold disk. Units are the hole's mass (its horizon is 2 across); shader space
// is y up. Quality: Medium without the sparks, High 1,200 of them, Ultra high 2,400.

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

/** How far off the eye is. */
const D = 120
/** The shadow's reach: light passing nearer than this falls in. */
const BC = 5.196
/** How far above the disk's plane the eye is, and how far the disk is tilted on the screen (radians). */
const EL = 0.17
const ROLL = 0.13
/** The disk runs from the last stable orbit out to here. */
const RIN = 6
const ROUT = 18
const TAU = 6.2832
/** How fast the disk turns (radians a second at radius 1), and how long its streaks are drawn out before they reset. */
const SPIN = 4.2
const FLOW = 26

/** The view: xy where the hole is (points), z points a radian. Up and right of the middle, clear of the words. */
function view(): vec3 {
  const u = min(size.x, size.y)
  return vec3(size.x - 0.3 * u, size.y - 0.37 * u, (0.075 * u * D) / BC)
}

/** Where this point is from the hole, turned with the disk (points). */
function offset(at: vec2): vec2 {
  const w = view()
  const o = vec2(at - vec2(w.xy))
  const c = cos(ROLL)
  const s = sin(ROLL)
  return vec2(c * o.x + s * o.y, c * o.y - s * o.x)
}

function hash(p: vec2): number {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
}

function random(n: number): number {
  return fract(sin(mod(n, 9973) * 91.73) * 43758.5453)
}

function noise(p: vec2): number {
  const i = vec2(floor(p))
  const f = vec2(fract(p))
  const u = vec2(f * f * (3 - f * 2))
  return mix(mix(hash(i), hash(vec2(i + vec2(1, 0))), u.x), mix(hash(vec2(i + vec2(0, 1))), hash(vec2(i + vec2(1, 1))), u.x), u.y)
}

/** Noise that repeats every `per` cells, so the disk's texture closes round on itself. */
function loopNoise(p: vec2, per: vec2): number {
  const i = vec2(floor(p))
  const f = vec2(fract(p))
  const u = vec2(f * f * (3 - f * 2))
  const a = hash(vec2(mod(i, per)))
  const b = hash(vec2(mod(vec2(i + vec2(1, 0)), per)))
  const c = hash(vec2(mod(vec2(i + vec2(0, 1)), per)))
  const d = hash(vec2(mod(vec2(i + vec2(1, 1)), per)))
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y)
}

/** The orbit table's columns run over how near the light passes the hole: denser close to the shadow's edge. */
const X0 = 0.25
const BMAX = 24
const BPHI = 110

function colOf(b: number): number {
  const below = X0 * (1 - sqrt(max(1 - b / BC, 0)))
  const above = X0 + (1 - X0) * sqrt(max((b - BC) / (BMAX - BC), 0))
  return mix(below, above, step(BC, b))
}

function bOf(x: number): number {
  const s = max(X0 - x, 0) / X0
  const t = max(x - X0, 0) / (1 - X0)
  return mix(BC * (1 - s * s), BC + (BMAX - BC) * t * t, step(X0, x))
}

// Light paths, worked out once. Every path from the eye lies in a plane through the hole and its shape there
// depends only on how near it passes (b), so one table holds them all: column b, row the angle swept round the
// hole from the eye (0 to pi), and in it u b, where u is 1 over the distance from the hole (the Schwarzschild
// orbit u'' = 3u^2 - u, stepped from the eye): x at that angle, y half a turn further, where the light crosses the
// disk's plane again. 9 once the light has fallen in, -1 once it is away.
const orbit: Buffer = buffer({ once: true, size: [512, 512], float: 32 }, p => {
  const b = max(bOf(p.uv.x), 0.05)
  let u = 1 / D
  let du = sqrt(max(1 / (b * b) - u * u * (1 - 2 * u), 0))
  let state = 0
  let first = 0
  for (const k of range(240)) {
    // The first 120 steps reach the row's angle, the next 120 the half turn beyond it.
    const hp = mix(p.uv.y * PI, PI, step(119.5, k)) / 120
    if (k == 120) {
      first = mix(mix(u * b, -1, step(0.5, state)), 9, step(1.5, state))
    }
    if (state < 0.5) {
      const um = u + du * (hp * 0.5)
      const dum = du + (3 * u * u - u) * (hp * 0.5)
      u = u + dum * hp
      du = du + (3 * um * um - um) * hp
      if (u > 0.5) {
        state = 2
      }
      if (u < 0) {
        state = 1
      }
    }
  }
  return vec4(first, mix(mix(u * b, -1, step(0.5, state)), 9, step(1.5, state)), 0, 1)
})

// For light that gets away: how far round the hole it has swept when it does, by b (denser near the shadow).
const away: Buffer = buffer({ once: true, size: [1024, 1], float: 32 }, p => {
  const b = BC + (BPHI - BC) * p.uv.x * p.uv.x + 0.0004
  const hp = 0.016
  let u = 1 / D
  let du = sqrt(max(1 / (b * b) - u * u * (1 - 2 * u), 0))
  let phi = 0
  let at = 8
  let got = 0
  for (const k of range(500)) {
    if (got < 0.5) {
      const um = u + du * (hp * 0.5)
      const dum = du + (3 * u * u - u) * (hp * 0.5)
      const un = u + dum * hp
      du = du + (3 * um * um - um) * hp
      if (un < 0) {
        at = phi + (hp * u) / (u - un)
        got = 1
      }
      u = un
      phi = phi + hp
    }
  }
  return vec4(at, 0, 0, 1)
})

/** The light through this point: x how near the hole it passes (b, M), y how far to the side (M), zw which way
 * from the hole it is on the screen (unit, turned with the disk). */
function ray(at: vec2): vec4 {
  const o = offset(at)
  const len = length(o) + 0.0001
  const b = D * sin(atan(len, view().z))
  return vec4(b, (b * o.x) / len, vec2(o / len))
}

/** Where that light crosses the disk's plane, first (xy) and again (zw), in disk coordinates (M); far off for a
 * crossing it never makes. */
function crossings(r: vec4): vec4 {
  const up = sin(EL)
  const phi = atan(up, -cos(EL) * r.w)
  const w = orbit.sample(vec2(colOf(r.x), phi / PI))
  const u = vec2(vec2(w.xy) / max(r.x, 0.05))
  const ok = vec2(vec2(step(0.0001, u) * step(u, vec2(0.5))) * step(r.x, BMAX))
  const rad = vec2(mix(vec2(999), vec2(1 / max(u, vec2(0.0001))), ok))
  // Half a turn on, the light is on the other side of the hole: the same sums, turned.
  const along = vec2(rad.x * cos(phi), -rad.y * cos(phi))
  const across = vec2(rad.x * sin(phi), -rad.y * sin(phi))
  return vec4(across.x * r.z, across.x * r.w * up - along.x * cos(EL), across.y * r.z, across.y * r.w * up - along.y * cos(EL))
}

/** Where in the sky that light ends up, seen from the hole's side (0 straight behind it). */
function skyAt(r: vec4): vec2 {
  const turn = away.sample(vec2(sqrt(max((r.x - BC) / (BPHI - BC), 0)), 0.5)).x
  return vec2(vec2(r.zw) * (sin(turn) / max(1 - cos(turn), 0.0005)))
}

/** fbm of `n` octaves. */
function fbm(p: vec2, n: number): number {
  let s = 0
  let a = 0.5
  let at = vec2(p)
  for (const k of range(n)) {
    s = s + a * noise(at)
    at = vec2(vec2(at.x * 1.6 - at.y * 1.2, at.x * 1.2 + at.y * 1.6) + k * 1.7)
    a = a * 0.5
  }
  return s
}

/** One layer of stars, `cells` to a unit of sky: x how bright, y how warm. */
function stars(s: vec2, cells: number, keep: number, pxs: number): vec2 {
  const g = vec2(s * cells)
  const id = vec2(floor(g))
  const h = hash(vec2(id + cells))
  const at = vec2(vec2(id + 0.25 + vec2(fract(h * 17.3), fract(h * 31.7)) * 0.5) / cells)
  const d = length(vec2(s - at))
  const bright = step(keep, h) * pow(fract(h * 113.1), 3)
  const sigma = pxs * (0.6 + 1.4 * bright)
  return vec2(bright * exp(-(d * d) / (2 * sigma * sigma)) + bright * 0.07 * exp(-d / (sigma * 5)), fract(h * 57.9))
}

// The sky behind, worked out once at full sharpness where the bent light lands: x the nebula's hue (violet to teal),
// y how thick it is (dust lanes cut through), z a third of the stars' light, w how warm they are.
const sky: Buffer = buffer({ once: true }, p => {
  const s = skyAt(ray(p.point))
  const pxs = p.px / (2 * view().z)
  const band = exp(-pow(dot(s, vec2(0.45, 0.89)) - 0.03, 2) / 0.006)
  const warp = vec2(fbm(vec2(s * 7 + 3.1), 5), fbm(vec2(s * 7 + 8.4), 5))
  const cloud = fbm(vec2(s * 5 + warp * 1.6), 7)
  const dust = smoothstep(0.52, 0.72, fbm(vec2(s * 11 + warp * 2.2 + 5), 6))
  const thick = smoothstep(0.3, 0.85, cloud) * (0.35 + 0.9 * band) * (1 - 0.75 * dust)
  const hue = smoothstep(0.35, 0.65, warp.x)
  const a = stars(s, 90, 0.6, pxs)
  const b = stars(s, 260, 0.45 - 0.25 * band, pxs)
  const c = stars(s, 700, 0.55 - 0.35 * band, pxs)
  const glow = a.x * 2.2 + b.x * 1.1 + c.x * 0.6 * (0.4 + band)
  const warm = mix(b.y, a.y, step(b.x, a.x))
  return vec4(hue, thick, min((glow * (1 - 0.6 * dust)) / 3, 1), warm)
})

// The disk's matter, made once: lumpy, streaked noise that closes round the hole (x across the turn, y outward).
const swirl: Buffer = buffer({ once: true, size: [1024, 256], wrap: 'repeat', filter: 'mipmap' }, p => {
  let s = 0
  let a = 0.5
  let per = vec2(9, 12)
  for (const k of range(7)) {
    s = s + a * loopNoise(vec2(p.uv * per + k * 7.31), per)
    per = vec2(per * 2)
    a = a * 0.53
  }
  const ridge = 1 - abs(2 * s - 1)
  return vec4(s, ridge * ridge, 0, 1)
})

// The disk's own time, which runs faster while Claude works: x in seconds (for the sparks); z how far the disk has
// turned as a whole, kept within a turn, and w how far its streaks are drawn out, 0 to 1, so neither loses
// precision over a long day. y: light mode, eased (the drawing beneath is bright at its corner).
const clock: Buffer = buffer({ size: [1, 1], float: 32 }, () => {
  const last = clock.at(vec2(0))
  const c = scene.sample(vec2(0.03, 0.97))
  const bright = step(0.5, dot(vec3(c.rgb), vec3(0.3, 0.59, 0.11)))
  const step1 = dt * (1 + 0.9 * work())
  return vec4(
    (first ? 0 : last.x) + step1,
    first ? bright : mix(last.y, bright, 1 - exp(-dt * 3)),
    mod((first ? 0 : last.z) + step1 * (SPIN / 27), TAU),
    fract((first ? 0 : last.w) + step1 / FLOW),
  )
})

// xy: where the pointer is, eased (points); z: how present it is, eased in and out.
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
  return vec4(vec2(mix(from, target, 1 - exp(-dt * 7))), mix(first ? 0 : last.z, here, 1 - exp(-dt * 2.5)), 1)
})

// A coarse field, a texel every eight points: how far a press's ripple of bent space shifts what is seen (points).
// One bold ring a press, out at 760 points a second and gone within 1.15 s.
const bend: Buffer = buffer({ scale: 0.125, float: 16 }, p => {
  let shift = vec2(0)
  for (const q of pointers) {
    if (q.down > 0.5) {
      const away = vec2(p.point - q.at)
      const dist = length(away) + 0.001
      const edge = dist - q.age * 760
      const wave = sin(edge * 0.045) * exp(-(edge * edge) / 2600) * exp(-q.age * 2.4) * (1 - smoothstep(0.8, 1.15, q.age))
      shift = vec2(shift + away * ((wave * 13) / dist))
    }
  }
  return vec4(shift, 0, 1)
})

/** Black body, roughly: deep red, orange, white, then blue-white for the hottest. */
function heat(t: number): vec3 {
  let c = vec3(0.32, 0.025, 0.008)
  c = vec3(mix(c, vec3(0.95, 0.28, 0.05), smoothstep(0.2, 0.55, t)))
  c = vec3(mix(c, vec3(1, 0.72, 0.42), smoothstep(0.55, 0.9, t)))
  c = vec3(mix(c, vec3(1, 0.95, 0.88), smoothstep(0.9, 1.2, t)))
  c = vec3(mix(c, vec3(0.72, 0.84, 1), smoothstep(1.2, 1.65, t)))
  return c
}

/**
 * The disk where light crossed its plane at `c` (M): its glow, premultiplied, and how much it hides behind it.
 * `bx` is how far to the side of the hole the light passed (M), which says how fast that part comes toward the eye.
 */
function disk(c: vec2, bx: number, ck: vec4, fine: number): vec4 {
  const r = max(length(c), 0.001)
  const phi = atan(c.y, c.x)
  const there = smoothstep(RIN - 0.2, RIN + 0.6, r) * (1 - smoothstep(ROUT - 7, ROUT, r))
  const x = RIN / r
  // Brightest at the inner edge, fading outward.
  const glow = x * x * x * (1 - 0.85 * sqrt(x)) * 6.7
  // Doppler and gravity: the half coming toward the eye is brighter and bluer, light from deep in is reddened.
  const g = sqrt(max(1 - 3 / r, 0.02)) / max(1 + pow(r, -1.5) * bx * cos(EL), 0.25)
  // The matter turns faster near the hole; its streaks are drawn out by that, then crossfade to a fresh copy.
  const om = SPIN * pow(r, -1.5)
  const mid = SPIN / 27
  const f1 = ck.w
  const f2 = fract(ck.w + 0.5)
  const out = (log(r) - log(RIN)) / (log(ROUT) - log(RIN))
  const uA = (phi - ck.z - (om - mid) * f1 * FLOW) / TAU
  const uB = (phi - ck.z - (om - mid) * f2 * FLOW) / TAU
  const lod = clamp(log(max(max(fwidth(out) * 256, min(fwidth(uA), fwidth(fract(uA + 0.5))) * 1024), 1)) / 0.693, 0, 7)
  // The far image under the hole is small: it turns whole, one sample, so it never needs the crossfade.
  const a = swirl.sample(vec2(mix((phi - ck.z) / TAU, uA, fine), out), lod)
  const b = swirl.sample(vec2(uB, out + 0.37), lod)
  const wA = mix(1, 1 - abs(2 * f1 - 1), fine)
  const s = mix(b.x, a.x, wA)
  const rid = mix(b.y, a.y, wA)
  const dens = 0.3 + 1.25 * s * s + 0.35 * rid
  const temp = g * pow(x, 0.7) * 1.12 * (1 + 0.12 * work())
  const bright = glow * g * g * g * dens * there * (1 + 0.3 * work())
  const alpha = clamp(there * (0.2 + 0.8 * min(glow, 1)) * (0.5 + 0.7 * s), 0, 0.97)
  return vec4(vec3(heat(temp) * bright), alpha)
}

/** How bright the photon ring is at this ray: light that circled the hole before getting away, a hair outside
 * the shadow, brighter on the approaching side. `width` in M. */
function ring(r: vec4, width: number): number {
  return exp(-pow((r.x - BC * 1.004) / width, 2)) * (0.55 + 0.45 * smoothstep(3, -3, r.y)) * (1 + 0.25 * work())
}

/** The square round the hole that holds the disk, its ring and their light: its lower-left corner (points), side. */
function region(): vec3 {
  const w = view()
  const side = (44 * w.z) / D
  return vec3(vec2(w.xy) - side * 0.5, side)
}

/** Whether a point (points) is in that square: above 0 inside it. */
function within(at: vec2): number {
  const g = region()
  const rel = vec2(vec2(at - vec2(g.xy)) / g.z)
  return min(min(rel.x, rel.y), min(1 - rel.x, 1 - rel.y))
}

/** Whether a crossing (M) lands on the disk: above 0 if so. */
function onDisk(c: vec2): number {
  const r = length(c)
  return min(r - (RIN - 0.25), ROUT - r)
}

/** Whether light through a point can meet the disk at all, from where the point is alone: above 0 if so. The disk
 * shows as a thin band out to its rim, and its far side bent up over the hole and under it, within 11 of it. */
function mayHit(r: vec4): number {
  return max(11.5 - r.x, min(4 - abs(r.x * r.w), 19.5 - abs(r.y)))
}

/** The disk's light at a point, both crossings, the nearer in front, and a soft copy of the ring: premultiplied. */
function lit(at: vec2, ringWidth: number): vec4 {
  const r = ray(at)
  const ck = clock.at(vec2(0))
  const c = crossings(r)
  let one = vec4(0)
  if (onDisk(vec2(c.xy)) > 0) {
    one = disk(vec2(c.xy), r.y, ck, 1)
  }
  // The image bent round under the hole lies close to its shadow.
  let two = vec4(0)
  if (onDisk(vec2(c.zw)) > 0) {
    two = disk(vec2(c.zw), r.y, ck, 0)
  }
  const rgb = vec3(vec3(one.rgb) + vec3(two.rgb) * ((1 - one.a) * 0.9) + vec3(1, 0.8, 0.6) * (ring(r, ringWidth) * 0.5))
  return vec4(rgb, 1 - (1 - one.a) * (1 - two.a * 0.9))
}

/** The sky's colour from what was baked for it (`k`): by night deep nebula and stars, by day pale paper. */
function skyColour(k: vec4, uv: vec2, light: number): vec3 {
  const twinkle = 0.82 + 0.18 * sin(time * 1.1 + uv.x * 917 + uv.y * 613)
  const nebDark = vec3(mix(vec3(0.3, 0.09, 0.42), vec3(0.04, 0.24, 0.38), k.x))
  const starDark = vec3(mix(vec3(0.78, 0.86, 1), vec3(1, 0.86, 0.7), k.w))
  const baseDark = vec3(mix(vec3(0.004, 0.006, 0.016), vec3(0.016, 0.01, 0.03), uv.y))
  const dark = vec3(baseDark + nebDark * (k.y * 0.55) + starDark * (k.z * 3 * twinkle))
  const paper = vec3(mix(vec3(0.955, 0.94, 0.925), vec3(0.975, 0.965, 0.955), uv.y))
  const nebLight = vec3(mix(vec3(0.92, 0.77, 0.82), vec3(0.76, 0.85, 0.93), k.x))
  const day = vec3(mix(vec3(mix(paper, nebLight, min(k.y * 0.7, 0.8))), vec3(0.22, 0.24, 0.33), min(k.z * 1.8 * twinkle, 0.75)))
  return vec3(mix(dark, day, light))
}

// The disk's light at a quarter of a texel a point, with mipmaps: blurred, it is the light it throws round itself.
const halo: Buffer = buffer({ scale: 0.25, float: 16, filter: 'mipmap' }, p => {
  let out = vec4(0)
  if (within(p.point) > -0.05) {
    if (mayHit(ray(p.point)) > -1) {
      out = vec4(vec3(lit(p.point, 0.3).rgb), 1)
    }
  }
  return out
})

// The square round the hole, finished each frame as sharp as the picture: the sky as the bent light finds it, the
// shadow, the disk in front, the sharp ring and the light thrown round them. Outside it the picture reads the sky.
const glowing: Buffer = buffer({}, p => {
  let out = vec4(0)
  if (within(p.point) > 0) {
    const light = clock.at(vec2(0)).y
    const r = ray(p.point)
    const edge = fwidth(r.x) * 0.7 + 0.0001
    const fell = smoothstep(BC + edge, BC - edge, r.x)
    const behind = vec3(mix(skyColour(sky.sample(p.uv), p.uv, light), vec3(mix(vec3(0), vec3(0.035, 0.03, 0.045), light)), fell))
    let d = vec4(0)
    if (mayHit(r) > 0) {
      d = lit(p.point, 0.16)
    }
    const fade = smoothstep(22, 17, r.x)
    const blur = vec3(vec3(halo.sample(p.uv, 1.5).rgb) * fade)
    const wide = exp(-max(r.x - BC, 0) / 7) * (0.5 + 0.5 * smoothstep(12, -12, r.y)) * (1 + 0.3 * work()) * fade
    const shine = vec3(vec3(d.rgb) + vec3(1, 0.82, 0.62) * (ring(r, 0.07) * 0.8))
    const glow = vec3(shine * mix(1, 0.62, light) + vec3(blur * 1.1 + vec3(0.5, 0.2, 0.07) * (wide * 0.22)) * mix(1, 0.35, light))
    out = vec4(vec3(behind * (1 - d.a) + glow), 1)
  }
  return out
})

/** Where spark `i` is now: xy on the screen (points), z how bright, w hot (approaching) or cool. */
function spark(i: number): vec4 {
  const t = clock.at(vec2(0)).x
  const h = random(i * 3.17 + 1)
  const r0 = ROUT - 2 * fract(h * 7.7)
  // It spirals in from r0 to the inner edge over its own 40 to 90 s: r = r0 (1 - s)^0.4, turning as it goes.
  const life = 40 + 50 * fract(h * 13.1)
  const lim = 1 - pow(RIN / r0, 2.5)
  const sw = fract(h * 5.3 + t / life) * lim
  const r = r0 * pow(1 - sw, 0.4)
  const turned = ((SPIN * pow(r0, -1.5) * life) / 0.4) * (1 - pow(1 - sw, 0.4))
  const phi = h * TAU + turned
  const lift = (fract(h * 29.3) - 0.5) * 0.5
  // On the disk (its plane tilted EL toward the eye), then seen from the eye.
  const X = r * cos(phi)
  const Z = r * sin(phi)
  const px3 = X
  const py3 = Z * sin(EL) + lift * cos(EL)
  const pz3 = -Z * cos(EL) + lift * sin(EL)
  let th = vec2(vec2(px3, py3) / (D - pz3))
  // Behind the hole its light is bent outward round it, as a lens does.
  const back = max(-pz3, 0)
  const bs = length(th) * D + 0.0001
  const lensed = (bs + sqrt(bs * bs + 16 * back)) * 0.5
  th = vec2(th * (lensed / bs))
  const w = view()
  const s = vec2(th * w.z)
  const c = cos(ROLL)
  const sn = sin(ROLL)
  const scr = vec2(vec2(w.xy) + vec2(c * s.x - sn * s.y, sn * s.x + c * s.y))
  // Faint as it comes in and as it nears the edge, and hidden where it would sit inside the shadow behind.
  const fade = smoothstep(0, 0.12, sw / lim) * (1 - smoothstep(0.85, 1, sw / lim))
  const hidden = step(0.001, back) * step(lensed, BC * 1.02)
  return vec4(scr, fade * (1 - hidden) * (0.35 + 0.65 * fract(h * 41.3)), step(0, -cos(phi)))
}

const sparks = shapes(
  { count: 1, instances: 2400, cover: 0.2, draw: 'points', blend: 'add' },
  (vertex, i) => {
    const s = spark(i)
    const keep = (1 - step(2.5, v.q)) + step(1200, i) * (1 - step(3.5, v.q))
    return {
      at: vec2(vec2(s.xy) / size * 2 - 1),
      size: 3 + 2 * fract(i * 0.618),
      a: vec4(vec3(mix(vec3(1, 0.62, 0.32), vec3(0.85, 0.9, 1), s.w)), s.z),
      hide: keep + step(s.z, 0.01) > 0.5,
    }
  },
  sp => {
    const d = length(vec2(sp.coord - 0.5)) * 2
    const a = exp(-d * d * 5) * (1 - step(1, d)) * sp.a.w * mix(0.55, 0.3, clock.at(vec2(0)).y)
    return vec4(vec3(sp.a.rgb) * a, a)
  },
)

export default shader({
  fps: 30,
  passes: [
    orbit,
    away,
    sky,
    swirl,
    clock,
    aim,
    bend,
    halo,
    glowing,
    picture(p => {
      // The pointer's own small lens: light passing near it is bent round it, and a press's ripple of bent space.
      const am = aim.at(vec2(0))
      let at = vec2(p.point)
      const rel = vec2(at - vec2(am.xy))
      const rr = dot(rel, rel) + 40
      at = vec2(at - rel * ((34 * 34 * am.z) / rr) * exp(-rr / (2 * 320 * 320)))
      at = vec2(at + vec2(bend.sample(p.uv).xy))
      const uv = vec2(at / size)
      let colour = vec3(0)
      // Which of the two to read goes by where the point itself is, so it is known before anything is read; a
      // lens near the square's edge reads its edge rather than past it.
      if (within(p.point) > 0.004) {
        const g = region()
        colour = vec3(glowing.sample(vec2(clamp(at, vec2(vec2(g.xy) + 1), vec2(vec2(g.xy) + g.z - 1)) / size)).rgb)
      } else {
        colour = skyColour(sky.sample(uv), uv, clock.at(vec2(0)).y)
      }
      // A soft vignette, deeper by night.
      const vq = vec2(vec2(p.uv - 0.5) * vec2(1, 1.2))
      colour = vec3(colour * (1 - mix(0.4, 0.08, clock.at(vec2(0)).y) * dot(vq, vq)))
      return vec4(needs(vec3(colour), p.uv), 1)
    }),
    sparks,
  ],
})
