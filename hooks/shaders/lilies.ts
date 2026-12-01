import { abs, buffer, cos, dot, dt, exp, first, floor, fract, length, max, min, mix, mod, normalize, picture, pointers, pow, px, scene, shader, shapes, sin, size, smoothstep, sqrt, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer, Pixel } from 'claude-code/shader'

// Spider lilies: a field of red spider lilies at night, drawn whole from math. Each bloom is a crown of florets whose
// narrow, wavy petals curl hard back, ringed by long stamens arching up and out, each tipped with a small dark anther,
// seen a little from the side; the heads stand on tall leafless stems rooted below the window, in clusters at the
// left and right (placed in window heights, so a wide window keeps the middle clear), with a smaller, softer back row
// behind. Each bloom bleeds slowly from white to deep crimson and back over its own 30 to 40 s, the red creeping out
// from its heart; a crimson mist breathes behind the clusters, and white and crimson petals drift down and tumble,
// fewer over the middle. Shader space is y up. The pointer is a breath of wind: blooms near it lean and sway away (a
// spring holds each head, so its stem bends from the root) and the falling petals are blown aside. A press sends a
// gust ring outward that scatters the petals and bows the blooms it passes; all is settled within 2 s. A breeze rolls
// across the field in gusts; near the pointer heads swing hard and nod, stamens flutter, petals swirl round it and
// a sweep brushes the flowers along; a soft light follows it. Light or
// dark follows the drawing beneath, read at its top-left corner. Quality: Medium four florets a bloom and no back row,
// High six florets of six stamens and a style, with the back row, Ultra high seven florets with an extra stamen,
// finer petal detail and a near layer of out-of-focus petals. Colours turn over tens of seconds and petals fade in,
// so nothing flashes. While Claude works (busy) the wind picks up: the blooms sway further and faster and more
// petals fall, faster.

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

function random(n: number): number {
  return fract(sin(mod(n, 9973) * 91.73) * 43758.5453)
}

function hash(p: vec2): number {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
}

const cross3 = (a: vec3, b: vec3): vec3 => vec3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)

// x: the extra seconds busy has added to the wind, y: how far the wind has carried the falling petals (screen
// heights), z: light mode, eased (the drawing beneath is bright at its corner), w: the extra seconds of falling.
const clock: Buffer = buffer({ size: [1, 1], float: 32 }, () => {
  const last = clock.at(vec2(0))
  const c = scene.sample(vec2(0.03, 0.97))
  const bright = step(0.5, dot(vec3(c.rgb), vec3(0.3, 0.59, 0.11)))
  const carry = (0.02 + 0.012 * sin(time * 0.11)) * (1 + 1.6 * work())
  return vec4(
    (first ? 0 : last.x) + dt * work() * 1.4,
    (first ? 0 : last.y) + dt * carry,
    first ? bright : mix(last.z, bright, 1 - exp(-dt * 3)),
    (first ? 0 : last.w) + dt * work() * 0.8,
  )
})

// Where each bloom stands: x from its edge (in u, the height or less on a narrow window), y up the window, size.
// Rows 0 to 4 the front row, 5 to 9 the back; bloom b's row is b mod 10 halved, its side b mod 2. Picked by
// arithmetic rather than a table: no other shader here uses a table, and with one the app showed only the still
// drawing, which it does when a shader fails.
function slot(i: number): vec3 {
  let s = vec3(0.24, 0.73, 0.76)
  s = vec3(mix(s, vec3(0.125, 0.42, 0.84), step(0.5, i)))
  s = vec3(mix(s, vec3(0.18, 0.63, 0.88), step(1.5, i)))
  s = vec3(mix(s, vec3(0.305, 0.52, 0.92), step(2.5, i)))
  s = vec3(mix(s, vec3(0.068, 0.55, 1), step(3.5, i)))
  s = vec3(mix(s, vec3(0.35, 0.7, 0.5), step(4.5, i)))
  s = vec3(mix(s, vec3(0.15, 0.8, 0.52), step(5.5, i)))
  s = vec3(mix(s, vec3(0.032, 0.7, 0.6), step(6.5, i)))
  s = vec3(mix(s, vec3(0.262, 0.62, 0.56), step(7.5, i)))
  s = vec3(mix(s, vec3(0.09, 0.85, 0.48), step(8.5, i)))
  return s
}

/** Bloom `b` at rest: xy its head (points), z its petal length (points), w its own number. 0-9 front, 10-19 back. */
function rest(b: number): vec4 {
  const behind = step(9.5, b)
  const k = b - 10 * behind
  const side = mod(k, 2)
  const s = slot(floor(k * 0.5) + 5 * behind)
  const h = random(b * 7.31 + 1)
  const u = min(size.y, 0.62 * size.x)
  const x = (s.x + 0.025 * (h - 0.5) * side) * u
  return vec4(mix(x, size.x - x, side), (s.y + 0.04 * (fract(h * 7.7) - 0.5) * side) * size.y, 0.055 * u * s.z, h)
}

// One texel a bloom: xy how far its head is blown from rest, zw how fast it moves (points). A spring pulls it to
// where the wind wants it; the pointer leans it away and a press's gust ring bows it, and it settles in 1.5 s.
const sway: Buffer = buffer({ size: [20, 1], float: 32 }, p => {
  const b = p.cell.x
  const r = rest(b)
  const L = r.z
  const me = sway.at(p.cell)
  let off = first ? vec2(0) : vec2(me.xy)
  let vel = first ? vec2(0) : vec2(me.zw)
  const k = min(dt, 0.05)
  const t = time + clock.at(vec2(0)).x
  const reach = 1 - 0.5 * step(9.5, b)
  // A breeze that rolls across the field from left to right in gusts, stronger while Claude works.
  const across = r.x / size.x
  const wind = vec2(
    vec2(sin(t * 0.9 - across * 5 + b * 0.7) + 0.6 * sin(t * 1.9 - across * 9 + b * 1.3) + 0.35 * sin(t * 3.1 + b * 2.1), 0.25 * sin(t * 1.3 + b)) *
      (L * (0.16 + 0.42 * work())),
  )
  let force = vec2((wind - off) * 26 - vel * 3.2)
  for (const q of pointers) {
    const there = 1 - smoothstep(0, 0.3, q.gone)
    const d = vec2(r.xy + off - q.at)
    const dd = dot(d, d)
    const dist = sqrt(dd) + 1
    const away = vec2(d / dist)
    const near = exp(-dd / (2 * 260 * 260)) * there * reach
    // A breath of wind: it leans hard away from the pointer, and a sweep brushes it along like a hand.
    force = vec2(force + away * (L * 60 * near))
    vel = vec2(mix(vel, vec2((q.at - q.was) / max(dt, 0.001) * 0.55), min(near * k * 8, 1)))
    // A press sends a gust ring outward that bows it as it passes.
    const edge = dist - q.age * 700
    const gust = exp(-(edge * edge) / (2 * 90 * 90)) * exp(-q.age * 1.4) * (1 - smoothstep(1.4, 2, q.age)) * q.down * reach
    force = vec2(force + vec2(away + vec2(0, -0.5)) * (L * 110 * gust))
  }
  vel = vec2(vel + force * k)
  off = vec2(off + vel * k)
  return vec4(vec2(off * min(1, 2.4 * L / max(length(off), 0.001))), vel)
})

/** How red bloom `seed` is at `t` along a petal: the red creeps out from its heart and back over 30 to 40 s. */
function redAt(seed: number, t: number): number {
  const ph = fract(time / (30 + 10 * fract(seed * 13.1)) + seed)
  const front = smoothstep(0.08, 0.92, 1 - abs(ph * 2 - 1)) * 1.6 - 0.3
  return smoothstep(front + 0.2, front - 0.2, t)
}

function arc(a0: number, c: number, len: number): vec2 {
  return vec2(vec2(sin(a0 + c * len) - sin(a0), cos(a0) - cos(a0 + c * len)) / c)
}

const CRIMSON = vec3(0.8, 0.035, 0.075)

/** A petal, stamen or style of a bloom head: one strip of 14 pairs, with what its paint needs. */
function head(vertex: number, i: number, row: number, aa: number) {
  const light = clock.at(vec2(0)).z
  const bl = floor((i + 0.5) / 98)
  const rem = i - bl * 98
  const fl = floor((rem + 0.5) / 14)
  const el = rem - fl * 14
  const b = row + bl
  const florets = 4 + 2 * step(2.5, v.q) + step(3.5, v.q)
  const threads = 7 + step(3.5, v.q)
  const stamen = step(5.5, el)
  const hidden = max(max(step(florets - 0.5, fl), stamen * step(threads - 0.5, el - 6)), step(5, row) * (1 - step(2.5, v.q)))
  const seg = floor((vertex + 0.5) * 0.5)
  const side = mod(vertex, 2) * 2 - 1
  const r = rest(b)
  const off = vec2(sway.at(vec2(b, 0)).xy)
  const L = r.z
  const hf = random(b * 13.7 + fl * 3.1 + 2)
  const he = random(b * 31.3 + fl * 7.7 + el * 1.9 + 5)
  // The florets ring the stem top, numbered from the back to the front so the near ones are drawn last.
  const ring = floor((fl + 1) * 0.5) * (mod(fl, 2) * 2 - 1)
  const az = 1.5708 + ring * 6.2832 / florets + (r.w - 0.5) * 0.8 + (hf - 0.5) * 0.35
  const rise = 0.28 + 0.3 * (hf - 0.5)
  const d = vec3(cos(az) * cos(rise), sin(rise), -sin(az) * cos(rise))
  const u1 = vec3(normalize(vec3(-d.z, 0, d.x)))
  const u2 = vec3(cross3(u1, d))
  const base = vec3(d * (0.16 * L))
  const white = vec3(mix(vec3(0.95, 0.93, 0.92), vec3(0.99, 0.95, 0.945), light))
  let t = 0
  let at = vec3(0)
  let along = vec3(0)
  let wide = vec3(0)
  let hw = 0
  let colour = vec3(0)
  let shine = 0
  if (stamen < 0.5) {
    // A tepal: out from the floret, then curling hard back, wavy and twisting.
    t = seg / 13
    const psi = el * 1.0472 + hf * 6.2832
    const e = vec3(u1 * cos(psi) + u2 * sin(psi))
    const len = L * (1.2 + 0.2 * he)
    const a0 = 0.6 + 0.25 * he
    const c2 = 3.7 + (fract(he * 7.3) - 0.5)
    const t2 = max(t - 0.5, 0)
    const bend = vec2(arc(a0, 1, min(t, 0.5)) + arc(a0 + 0.5, c2, t2))
    const al = t < 0.5 ? a0 + t : a0 + 0.5 + c2 * t2
    const bn = vec3(cross3(d, e))
    at = vec3(base + vec3(d * bend.x + e * bend.y) * len + bn * (len * 0.045 * sin(t * 17 + he * 40) * smoothstep(0, 0.35, t)))
    along = vec3(d * cos(al) + e * sin(al))
    const tw = (fract(he * 3.7) - 0.5) * 2.2 * t
    wide = vec3(bn * cos(tw) + vec3(e * cos(al) - d * sin(al)) * sin(tw))
    const wave = 0.84 + 0.16 * sin(t * 23 + he * 60) + 0.06 * step(3.5, v.q) * sin(t * 51 + he * 20)
    hw = len * 0.072 * (1 - 0.72 * t * t) * wave * (0.5 + 0.5 * smoothstep(0, 0.22, t))
    const nf = vec3(normalize(vec3(cross3(along, wide))))
    const lit = 0.42 + 0.58 * abs(dot(nf, vec3(-0.447, 0.744, 0.496)))
    const red = redAt(r.w, t)
    shine = pow(abs(dot(nf, vec3(-0.238, 0.62, 0.748))), 18) * 0.55 * (1 - 0.4 * red)
    const deep = (0.7 + 0.3 * smoothstep(-0.8, 0.6, (at.y * 0.42 + at.z * 0.91) / L)) * (0.75 + 0.25 * smoothstep(0, 0.3, t))
    const shade = vec3(mix(vec3(0.38, 0.36, 0.37), vec3(0.86, 0.68, 0.66), light))
    colour = vec3(vec3(mix(white, CRIMSON, red)) * vec3(mix(shade, vec3(1), lit)) * deep)
  } else {
    // A stamen arching up and out, ending in a dark anther; the last thread of a floret is its style.
    const m = el - 6
    const style = step(threads - 1.5, m)
    t = seg < 11.5 ? seg / 11 * 0.93 : seg < 12.5 ? 0.965 : 1
    const psi = 1.5708 + (m / (threads - 2) - 0.5) * 2.2 * (1 - style) + (he - 0.5) * 0.35
    const e = vec3(u1 * cos(psi) + u2 * sin(psi))
    const len = L * (1.75 + 0.4 * fract(he * 5.1) + 0.2 * style)
    const a0 = 0.1 + 0.15 * he
    const c = 0.85 + 0.55 * fract(he * 9.1)
    const bend = vec2(arc(a0, c, t))
    const blown = min(length(vec2(sway.at(vec2(b, 0)).zw)) / max(L * 4, 1), 1)
    const flutter = len * 0.03 * t * t * sin((time + clock.at(vec2(0)).x) * (1.8 + fract(he * 3.3) + 4 * blown) + he * 30) * (1 + 2 * work() + 3 * blown)
    at = vec3(base + vec3(d * bend.x + e * bend.y) * len + u1 * flutter)
    along = vec3(d * cos(a0 + c * t) + e * sin(a0 + c * t))
    const anther = (1 - style) * step(0.95, t)
    hw = len * mix(0.0058, 0.0042, style) + L * 0.032 * anther * (seg > 12.5 ? 0.55 : 1) + style * step(0.95, t) * L * 0.01
    const pale = vec3(mix(white, vec3(0.9, 0.7, 0.72), light))
    colour = vec3(vec3(mix(pale, CRIMSON, redAt(r.w, 0.15 + 0.7 * t))) * (0.82 + 0.18 * t))
    colour = vec3(mix(colour, vec3(mix(vec3(0.36, 0.02, 0.04), vec3(0.42, 0.04, 0.05), light)), anther))
  }
  // Seen a little from above: the ring of florets flattens; the head nods the way it is blown.
  const lean = -off.x / (L * 3.5)
  const cl = cos(lean)
  const sl = sin(lean)
  const flat = vec2(at.x, at.y * 0.91 - at.z * 0.42)
  const dir = vec2(along.x, along.y * 0.91 - along.z * 0.42)
  const spot = vec2(cl * flat.x - sl * flat.y, sl * flat.x + cl * flat.y)
  const tan = vec2(cl * dir.x - sl * dir.y, sl * dir.x + cl * dir.y)
  const n = vec2(normalize(vec2(-tan.y, tan.x + 0.00001)))
  const w2 = vec2(wide.x, wide.y * 0.91 - wide.z * 0.42)
  const across = mix(0.28 + 0.72 * abs(dot(vec2(cl * w2.x - sl * w2.y, sl * w2.x + cl * w2.y), n)), 1, stamen)
  const real = hw * across / aa
  const drawn = real + 0.9
  const where = vec2(r.xy + off + off * (0.15 * t * t * stamen) + spot + n * (side * drawn * aa))
  return {
    at: vec2(where / size * 2 - 1),
    a: vec4(colour, side),
    b: vec4(drawn, real, t, shine + stamen * 10),
    hide: hidden > 0.5,
  }
}

/** A petal or thread's paint: soft edges a pixel wide, a darker midrib and rim, a sheen. */
function petal(a: vec4, b: vec4): vec4 {
  const dist = abs(a.w) * b.x
  const real = b.y
  const alpha = min(max(real - dist + 0.5, 0), 1) * min(1, real * 2 + 0.1)
  let colour = vec3(a.rgb)
  if (b.w < 5) {
    const across = min(dist / max(real, 0.01), 1)
    const seen = smoothstep(1.2, 4, real)
    const mid = exp(-across * across * 28) * 0.32 * seen
    const rim = smoothstep(0.5, 1, across) * mix(0.38, 0.6, clock.at(vec2(0)).z)
    colour = vec3(colour * (vec3(1) - vec3(0.45, 0.8, 0.75) * (mid + rim)))
    const side = a.w * b.x / max(real, 0.01)
    colour = vec3(colour + vec3(1, 0.9, 0.9) * (b.w * exp(-(side + 0.35) * (side + 0.35) * 18) * seen))
    colour = vec3(colour * (1 - 0.07 * step(3.5, v.q) * (0.5 + 0.5 * cos(across * 22)) * seen))
  }
  return vec4(colour * alpha, alpha)
}

/** A stem: from below the window up to its head, bending from the root as the head is blown. */
function stem(vertex: number, i: number, row: number, aa: number) {
  const light = clock.at(vec2(0)).z
  const b = row + i
  const t = floor((vertex + 0.5) * 0.5) / 13
  const side = mod(vertex, 2) * 2 - 1
  const r = rest(b)
  const off = vec2(sway.at(vec2(b, 0)).xy)
  const L = r.z
  const root = vec2(r.x + (fract(r.w * 5.3) - 0.5) * L * 3 + (r.x < size.x * 0.5 ? -1 : 1) * L * 0.8, -0.04 * size.y)
  const top = vec2(r.xy + off + vec2(0, -0.12 * L))
  const mid = vec2(mix(root.x, r.x + off.x * 0.4, 0.85), mix(root.y, top.y, 0.6))
  const c = vec2(root * ((1 - t) * (1 - t)) + mid * (2 * (1 - t) * t) + top * (t * t))
  const tg = vec2(vec2(mid - root) * (1 - t) + vec2(top - mid) * t)
  const n = vec2(normalize(vec2(-tg.y, tg.x + 0.00001)))
  const real = L * 0.055 * (1 - 0.3 * t) / aa
  const drawn = real + 0.9
  // Darker toward the root, where the night pools.
  const green = vec3(vec3(mix(vec3(0.075, 0.17, 0.07), vec3(0.33, 0.5, 0.27), light)) * mix(0.35 + 0.65 * smoothstep(0, 0.7, t), 1, light * 0.6))
  return {
    at: vec2(vec2(c + n * (side * drawn * aa)) / size * 2 - 1),
    a: vec4(green, side),
    b: vec4(drawn, real, t, 0),
    hide: step(5, row) * (1 - step(2.5, v.q)) > 0.5,
  }
}

function stemPaint(a: vec4, b: vec4): vec4 {
  const dist = abs(a.w) * b.x
  const alpha = min(max(b.y - dist + 0.5, 0), 1)
  const side = a.w * b.x / max(b.y, 0.01)
  const round = sqrt(max(1 - side * side, 0))
  const colour = vec3(vec3(a.rgb) * (0.45 + 0.55 * round) + vec3(0.1, 0.16, 0.07) * exp(-(side + 0.45) * (side + 0.45) * 14))
  return vec4(colour * alpha, alpha)
}

// The front row, sharp, with mipmaps for its glow; the back row at half a texel a point, so it is soft.
const near: Buffer = buffer({ filter: 'mipmap' })
const far: Buffer = buffer({ scale: 0.5 })

const farStems = shapes({ count: 28, instances: 10, cover: 0.05, draw: 'strip', into: far, blend: 'over', clear: true }, (vertex, i) => stem(vertex, i, 10, 2), s => stemPaint(s.a, s.b))
const farHeads = shapes({ count: 28, instances: 980, cover: 0.6, draw: 'strip', into: far, blend: 'over' }, (vertex, i) => head(vertex, i, 10, 2), s => petal(s.a, s.b))
const nearStems = shapes({ count: 28, instances: 10, cover: 0.06, draw: 'strip', into: near, blend: 'over', clear: true }, (vertex, i) => stem(vertex, i, 0, px), s => stemPaint(s.a, s.b))
const nearHeads = shapes({ count: 28, instances: 980, cover: 1.5, draw: 'strip', into: near, blend: 'over' }, (vertex, i) => head(vertex, i, 0, px), s => petal(s.a, s.b))

// A coarse field, a texel every dozen points: xy how far the pointer and a press blow the falling petals aside
// (screen heights), z the crimson mist behind the clusters, breathing slowly, w the light that follows the pointer.
const air: Buffer = buffer({ scale: 0.08, float: 16 }, p => {
  const aspect = size.x / size.y
  const st = vec2(p.point / size.y)
  let push = vec2(0)
  let lamp = 0
  for (const q of pointers) {
    const dq = vec2(st - vec2(q.where.x * aspect, q.where.y))
    const there = 1 - smoothstep(0, 0.3, q.gone)
    lamp = lamp + exp(-dot(dq, dq) / 0.02) * there
    const close = exp(-dot(dq, dq) / 0.05) * there
    push = vec2(push + vec2(dq * 0.9 + vec2(-dq.y, dq.x) * 0.6) * close)
    push = vec2(push + vec2((q.at - q.was) / max(dt, 0.001) / size.y) * (0.06 * close))
    const dd = length(dq)
    const edge = dd - q.age * 0.9
    push = vec2(push + dq * (0.16 / (dd + 0.001) * exp(-(edge * edge) / 0.012) * exp(-q.age * 1.6) * (1 - smoothstep(1.4, 2, q.age)) * q.down))
  }
  const u = min(1, 0.62 * aspect)
  const dl = vec2(vec2(st - vec2(0.18 * u, 0.66)) * vec2(1, 1.5))
  const dr = vec2(vec2(st - vec2(aspect - 0.18 * u, 0.66)) * vec2(1, 1.5))
  const spread = 0.07 * u * u + 0.02
  const mist = exp(-dot(dl, dl) / spread) * (0.8 + 0.2 * sin(time * 0.21)) + exp(-dot(dr, dr) / spread) * (0.8 + 0.2 * sin(time * 0.17 + 2))
  return vec4(push, mist, lamp)
})

/** One layer of falling petals, premultiplied: k 0 far and small, 1 nearer, 2 nearest and soft (Ultra high). */
function falling(st: vec2, k: number, fall: number, thr: number, white: vec3, aa: number): vec4 {
  const close = k * 0.5
  const scale = 11 - 3.6 * k
  const g = vec2(st.x * scale, st.y * scale + fall * (0.035 + 0.03 * close) * scale)
  const h = hash(vec2(floor(g) + k * 17))
  const present = smoothstep(thr, thr + 0.05, fract(h * 53.3))
  const f = vec2(fract(g) - vec2(0.5 + 0.2 * (fract(h * 7.7) - 0.5) + 0.12 * sin(fall * (0.6 + 0.7 * fract(h * 3.1)) + 6.28 * fract(h * 9.9)), 0.5 + 0.2 * (fract(h * 5.3) - 0.5)))
  // It spins slowly one way or the other, and turns over now and then.
  const turn = fall * (0.4 + 0.9 * fract(h * 13.7)) * (step(0.5, fract(h * 2.9)) * 2 - 1) + 6.28 * fract(h * 19.3)
  const flip = cos(fall * (0.8 + 0.9 * fract(h * 23.1)) + 6.28 * fract(h * 29.7))
  const ca = cos(turn)
  const sa = sin(turn)
  const lx = ca * f.x + sa * f.y
  const len = 0.13 + 0.05 * fract(h * 31.3)
  const ax = lx / len
  // A narrow strap, a little curled, wider toward its tip; it narrows as it turns edge-on.
  const ly = abs(-sa * f.x + ca * f.y - 0.22 * len * ax * ax * (step(0, flip) * 2 - 1))
  const wide = len * (0.05 + 0.16 * abs(flip)) * sqrt(max(1 - ax * ax, 0)) * (0.7 + 0.3 * ax)
  const pxc = scale * aa / size.y
  const alpha = min(max(0.5 + (wide - ly) / pxc, 0), 1) * min(max(0.5 + (len - abs(lx)) / pxc, 0), 1) * present * mix(0.55, 0.95, close)
  const e = ly / max(wide, 0.0001)
  const colour = vec3(vec3(mix(white, CRIMSON, step(0.45, fract(h * 41.7)))) * ((0.72 + 0.28 * step(0, flip)) * (0.8 + 0.2 * (1 - e * e))))
  return vec4(colour * alpha, alpha)
}

/** Layer `k` of falling petals at this pixel, `aa` points to a texel: fewer over the middle, where the
 * conversation is, and more while Claude works; carried by the wind and blown aside by the pointer. */
function petals(p: Pixel, k: number, aa: number): vec4 {
  const ck = clock.at(vec2(0))
  const thr = mix(0.86, 0.62, work()) + 0.08 * (1 - smoothstep(0.35, 0.8, abs(p.uv.x - 0.5) * 2))
  const white = vec3(mix(vec3(0.95, 0.93, 0.92), vec3(0.97, 0.84, 0.83), ck.z))
  const close = k * 0.5
  const st = vec2(p.point / size.y)
  const at = vec2(vec2(st.x - ck.y * (0.5 + 0.7 * close), st.y) - vec2(air.sample(p.uv).xy) * (0.6 + 0.8 * close))
  return falling(at, k, time + ck.w, thr, white, aa)
}

// The far petals, small and a little soft; and at Ultra high the nearest, big and out of focus, both drawn coarse.
const dust: Buffer = buffer({ scale: 0.6 }, p => petals(p, 0, 1 / 0.6))
const blur: Buffer = buffer({ scale: 0.35 }, p => (v.q > 3.5 ? petals(p, 2, 1 / 0.35) : vec4(0)))

export default shader({
  fps: 30,
  passes: [
    clock,
    sway,
    far,
    near,
    farStems,
    farHeads,
    nearStems,
    nearHeads,
    air,
    dust,
    blur,
    picture(p => {
      const ck = clock.at(vec2(0))
      const light = ck.z
      const a = air.sample(p.uv)
      const vq = vec2(vec2(p.uv - 0.5) * vec2(1, 1.15))
      const vignette = dot(vq, vq) * 1.6
      // The night, deep red near black; or a pale warm dawn in light mode; and the mist behind the clusters.
      const top = vec3(mix(vec3(0.03, 0.008, 0.014), vec3(0.985, 0.957, 0.94), light))
      const bottom = vec3(mix(vec3(0.085, 0.016, 0.022), vec3(0.955, 0.885, 0.865), light))
      let colour = vec3(vec3(mix(bottom, top, p.uv.y)) * (1 - mix(0.55, 0.12, light) * vignette))
      const tint = vec3(mix(vec3(0.42, 0.03, 0.06), vec3(0.93, 0.66, 0.67), light))
      colour = vec3(mix(vec3(colour + tint * (a.z * 0.55)), vec3(mix(colour, tint, a.z * 0.45)), light))
      // Back to front: far petals, the soft back row, the front row with its glow, nearer petals.
      const back = dust.sample(p.uv)
      colour = vec3(colour * (1 - back.a) + vec3(back.rgb))
      const behind = far.sample(p.uv)
      const haze = vec3(mix(vec3(0.3, 0.05, 0.07), vec3(0.95, 0.86, 0.85), light))
      colour = vec3(colour * (1 - behind.a * 0.8) + vec3(mix(vec3(behind.rgb), haze * behind.a, 0.45)) * 0.8)
      const front = near.sample(p.uv)
      const glow = vec3(near.sample(p.uv, 4).rgb)
      colour = vec3(colour * (1 - front.a) + vec3(front.rgb) + glow * (0.35 * (1 - light)))
      // A soft light follows the pointer through the field, like a lantern carried among the flowers.
      colour = vec3(colour + vec3(mix(vec3(0.5, 0.18, 0.16), vec3(0.12, 0.05, 0.04), light)) * (a.w * 0.35))
      // A low mist where the stems rise from the ground.
      colour = vec3(mix(colour, bottom * (1 - mix(0.55, 0.12, light) * vignette), (1 - smoothstep(0, 0.3, p.uv.y)) * 0.55))
      const drift = petals(p, 1, px)
      colour = vec3(colour * (1 - drift.a) + vec3(drift.rgb))
      const close = blur.sample(p.uv)
      colour = vec3(colour * (1 - close.a) + vec3(close.rgb))
      return vec4(needs(vec3(colour), p.uv), 1)
    }),
  ],
})
