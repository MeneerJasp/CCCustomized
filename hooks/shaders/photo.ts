// cccustomized ccc6c6dd5f062a9
import { abs, buffer, clamp, cos, dot, dt, exp, first, floor, fract, int, length, max, min, mix, normalize, picture, PI, pointers, scene, shader, signed, sin, size, smoothstep, step, time, unsigned, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Your photo, live. The app takes no pictures, so tools/photo-to-background.html redraws a photo as a grid of
// 128 x 72 coloured cells (16:9) over the window, and packs what the cells miss into a thin strip along its bottom: the
// brightness of the photo at 640 x 360, as 8 x 8 blocks of cosines (as JPEG keeps a photo), drawn as bytes of colour.
// Here both are read back once, when the window opens or changes size: the cells smoothed into a photo again
// (Catmull-Rom, the way photo editors enlarge), the cosines found, turned back into detail, its block seams smoothed,
// and added, then sharpened a little as a photo editor would (no grain: it read as noise). It covers the whole window. A row of
// the strip that did not read back (its check fails, in a very small window) adds no detail; the photo stays, softer.
// Then it is brought to life: it sits a little deeper than the window and shifts with the pointer, the lower part
// (nearer) more than the top (farther), as if seen through glass; slow cloud shadows drift over it (Medium up); its
// brightest parts brighten and breathe (High up); a soft light follows the pointer; a press sends a ripple through it,
// gone within a second. While Claude works (busy) a breeze sways the lower part and the clouds hurry. Each frame
// reads the photo once (nothing hazes or darkens it: it should look like the photo), so slower graphics cards can
// still draw it at full resolution. Shader space is y up.

const v = values({ q: [0, 4], busy: [0, 1] })

// Must match tools/photo-to-background.html: the literals below. Everything else is worked out from them, as the
// converter does, so a change of grid cannot leave a stale offset behind (one did: the coefficients read from the
// wrong bits showed as striped blocks).
/** The converter's grid of cells. */
const W = 128
const H = 72
/** The detail's grid, and its 8 x 8 blocks. */
const DW = 640
const DH = 360
const BW = DW / 8
const BH = DH / 8
/** The strip: 24 rows of 3 segments, each 85 cells of three bytes, its last byte a check on the rest. */
const ROWS = 24
const COLS = 3
const SEGS = ROWS * COLS
/** The strip's share of the window's height, along its bottom (0.45% a row); the photo covers the rest. */
const STRIP = ROWS * 0.0045
const CELLS = 85
const PAYLOAD = CELLS * 3 - 1
/**
 * Stars, which the converter takes out of the photo and the shader draws back sharp: their count is in the head (8
 * bits, after the step), and each takes 40 bits at the end of the bytes, the first star last.
 */
const STAR_BITS = 40
const END = SEGS * PAYLOAD * 8
/**
 * The layout's mark, after the step and the star count. A drawing made by an older converter has another there, and
 * gets no detail rather than the wrong bits read as detail.
 */
const FORMAT = 165
/** Bit offsets in the bytes: the step, the star count, the mark, each class's widths (16 classes, 3 bits a cosine), each block's class (4 bits), the cosines. */
const TAB = 32
const MAP = TAB + 16 * 64 * 3
const DATA = MAP + BW * BH * 4
/** The segments that hold everything before the cosines. */
const HEAD = floor((DATA - 1) / (PAYLOAD * 8)) + 1
/** How much deeper than the window the photo sits, so it can shift without showing an edge. */
const ZOOM = 1.035

/** Points a cell in the drawing: the photo whole in the window above the strip (xMidYMid meet), every cell readable. */
function boxPoints(): number {
  return min(size.x / W, (size.y * (1 - STRIP)) / H)
}

/** Points a cell on screen: the photo covering the whole window. */
function cellPoints(): number {
  return max(size.x / W, size.y / H)
}

/** The drawing's colour at a cell's centre; `cell` counts cells, y up. */
function read(cell: vec2): vec3 {
  const at = vec2((cell - vec2(W, H) * 0.5) * boxPoints() + vec2(size.x * 0.5, size.y * (STRIP + (1 - STRIP) * 0.5)))
  return vec3(scene.sample(vec2(at / size)).rgb)
}

/** `floor(a / b)` for whole numbers, safe from a division that lands a hair under. */
function over(a: number, b: number): number {
  return floor((a + 0.5) / b)
}

/** The strip's cells, as they came through: segment s (three to a row, from the top) up, its cells across. */
const raw: Buffer = buffer({ size: [CELLS, SEGS], filter: 'nearest', once: true }, p => {
  const col = p.cell.y - over(p.cell.y, COLS) * COLS
  const row = over(p.cell.y, COLS)
  return vec4(vec3(scene.sample(vec2((col * CELLS + p.cell.x + 0.5) / (COLS * CELLS), STRIP * (1 - (row + 0.5) / ROWS))).rgb), 1)
})

/** A cell's three bytes, 0 to 255. */
function bytesAt(cell: vec2): vec3 {
  return vec3(floor(vec3(raw.at(cell).rgb) * 255 + 0.5))
}

/** Each segment's check: 1 where its bytes, weighed by place, match its last byte, else 0. */
const good: Buffer = buffer({ size: [SEGS, 1], filter: 'nearest', once: true }, p => {
  let sum = 0
  // 85 cells, as 5 x 17: a loop runs at most 64 turns.
  for (let a = 0; a < 5; a++) {
    for (let k = 0; k < 17; k++) {
      const i = a * 17 + k
      const b = bytesAt(vec2(i, p.cell.x))
      sum = sum + b.r * (i * 3 + 1) + b.g * (i * 3 + 2) + b.b * (i * 3 + 3) * step(i, CELLS - 1.5)
      sum = sum - over(sum, 251) * 251
    }
  }
  return vec4(1 - step(0.5, abs(sum - bytesAt(vec2(CELLS - 1, p.cell.x)).b)), 0, 0, 1)
})

/** 1 when every segment before the cosines read back and the layout is this one, else 0: no detail at all without them. */
const trusted: Buffer = buffer({ size: [1, 1], filter: 'nearest', once: true }, () => {
  let all = 1
  for (let s = 0; s < HEAD; s++) all = all * good.at(vec2(s, 0)).r
  return vec4(all * (1 - step(0.5, abs(bitsAt(24, 8) - FORMAT))), 0, 0, 1)
})

/** Byte p of the packed detail, 0 to 255. */
function byteAt(p: number): number {
  const s = over(p, PAYLOAD)
  const n = p - s * PAYLOAD
  const i = over(n, 3)
  const lane = n - i * 3
  return dot(bytesAt(vec2(i, s)), vec3(1 - step(0.5, lane), step(0.5, lane) - step(1.5, lane), step(1.5, lane)))
}

/** `w` bits (0 to 8) from bit `pos`, most significant first. */
function bitsAt(pos: number, w: number): number {
  const p = over(pos, 8)
  const both = int(byteAt(p) * 256 + byteAt(min(p + 1, SEGS * PAYLOAD - 1)))
  return signed((both >> int(16 - (pos - p * 8) - w)) & ((1 << int(w)) - 1))
}

/** 1 where bit `pos` read back, else 0. */
function fine(pos: number): number {
  const p = over(pos, 8)
  return good.at(vec2(over(p, PAYLOAD), 0)).r * good.at(vec2(over(min(p + 1, SEGS * PAYLOAD - 1), PAYLOAD), 0)).r
}

/** For each class (up) and cosine (across): its width in bits, and where it starts in a block of that class. */
const widths: Buffer = buffer({ size: [64, 16], float: 32, filter: 'nearest', once: true }, p => {
  let start = 0
  let w = 0
  for (let j = 0; j < 64; j++) {
    const i = bitsAt(TAB + (p.cell.y * 64 + j) * 3, 3)
    const wj = step(0.5, i) * (i + 1)
    start = start + wj * step(j + 0.5, p.cell.x)
    w = w + wj * (1 - step(0.5, abs(j - p.cell.x)))
  }
  return vec4(w, start, 0, 1)
})

/** A block's class, 0 to 15; blocks across, then down from the top, as packed. */
function classOf(bx: number, by: number): number {
  return bitsAt(MAP + (by * BW + bx) * 4, 4)
}

/** The bits a block of class c takes. */
function blockBits(c: number): number {
  const e = widths.at(vec2(63, c))
  return e.x + e.y
}

/** The bits each row of blocks takes. */
const rowBits: Buffer = buffer({ size: [1, BH], float: 32, filter: 'nearest', once: true }, p => {
  let s = 0
  for (let a = 0; a < 5; a++) {
    for (let k = 0; k < 16; k++) s = s + blockBits(classOf(a * 16 + k, p.cell.y))
  }
  return vec4(s, 0, 0, 1)
})

/** Where each block's cosines start, in bits (x), and its class (y); blocks across, then down from the top (up). */
const blocks: Buffer = buffer({ size: [BW, BH], float: 32, filter: 'nearest', once: true }, p => {
  let at = DATA
  for (let j = 0; j < BH; j++) at = at + rowBits.at(vec2(0, j)).x * step(j + 0.5, p.cell.y)
  for (let a = 0; a < 5; a++) {
    for (let k = 0; k < 16; k++) at = at + blockBits(classOf(a * 16 + k, p.cell.y)) * step(a * 16 + k + 0.5, p.cell.x)
  }
  return vec4(at, classOf(p.cell.x, p.cell.y), 0, 1)
})

/** Each block's cosines, laid out as the block: cosine (u across, v down) at the block's texel (u, v), y up. */
const coef: Buffer = buffer({ size: [DW, DH], float: 16, filter: 'nearest', once: true }, p => {
  const y = DH - 1 - p.cell.y
  const bx = over(p.cell.x, 8)
  const by = over(y, 8)
  const b = blocks.at(vec2(bx, by))
  const e = widths.at(vec2((y - by * 8) * 8 + p.cell.x - bx * 8, b.y))
  const w = e.x
  const pos = b.x + e.y
  const q = (byteAt(0) * 256 + byteAt(1)) / 256
  const steps = bitsAt(pos, w) - signed((1 << int(max(w, 1) - 1)) - 1)
  return vec4(steps * q * step(0.5, w) * fine(pos) * fine(pos + w - 1) * trusted.at(vec2(0)).r, 0, 0, 1)
})

/** A cosine of the 8 x 8 transform: frequency u at place x. */
function basis(u: number, x: number): number {
  return mix(0.5, 0.35355339, 1 - step(0.5, u)) * cos(((2 * x + 1) * u * PI) / 16)
}

/** Each block undone across: t(x, v) = sum over u of basis(u, x) cosine(u, v). */
const across: Buffer = buffer({ size: [DW, DH], float: 16, filter: 'nearest', once: true }, p => {
  const x0 = over(p.cell.x, 8) * 8
  let t = 0
  for (let u = 0; u < 8; u++) t = t + basis(u, p.cell.x - x0) * coef.at(vec2(x0 + u, p.cell.y)).r
  return vec4(t, 0, 0, 1)
})

/** The detail: what the cells miss of the photo's brightness, 0 to 1 a step, y up. */
const blocky: Buffer = buffer({ size: [DW, DH], float: 16, filter: 'nearest', once: true }, p => {
  const y = DH - 1 - p.cell.y
  const y0 = over(y, 8) * 8
  let r = 0
  for (let k = 0; k < 8; k++) r = r + basis(k, y - y0) * across.at(vec2(p.cell.x, DH - 1 - y0 - k)).r
  return vec4(r / 255, 0, 0, 1)
})

/**
 * One texel with the block seam nearest it along `dir` (texels, y up) smoothed: `k` is its place in its block, 0 to
 * 7, counted the way the blocks are packed. The two texels either side of a seam move toward each other where the
 * step is under three steps q (the codec's), and a real edge stays.
 */
function seam(b: Buffer, cell: vec2, k: number, dir: vec2): number {
  const toP0 = k < 3.5 ? -1 - k : 7 - k
  const step0 = b.at(vec2(cell + dir * (toP0 + 1))).r - b.at(vec2(cell + dir * toP0)).r
  const q = (byteAt(0) * 256 + byteAt(1)) / 256 / 255
  const pull = k > 6.5 ? 0.375 : k < 0.5 ? -0.375 : k > 5.5 ? 0.125 : k < 1.5 ? -0.125 : 0
  return b.at(cell).r + step0 * pull * max(0, 1 - abs(step0) / (3 * q))
}

/** The seams across smoothed. */
const across2: Buffer = buffer({ size: [DW, DH], float: 16, filter: 'nearest', once: true }, p => {
  return vec4(seam(blocky, p.cell, p.cell.x - over(p.cell.x, 8) * 8, vec2(1, 0)), 0, 0, 1)
})

/** And down: the detail as it is added. */
const detail: Buffer = buffer({ size: [DW, DH], float: 16, filter: 'linear', once: true }, p => {
  const y = DH - 1 - p.cell.y
  return vec4(seam(across2, p.cell, y - over(y, 8) * 8, vec2(0, -1)), 0, 0, 1)
})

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

/**
 * The cells' colours, each averaged with the cells around it (5 x 5) of nearly the same colour, keeping its own
 * brightness: a palette of a few dozen colours draws a flat dark sky as blotches of its nearest darks, and their
 * average is the sky's own colour, while a real change of colour stays. The detail was worked out against these.
 */
const tone: Buffer = buffer({ size: [W, H], filter: 'linear', once: true }, p => {
  const c = vec3(cells.at(p.cell).rgb)
  let sum = vec3(0)
  let weight = 0
  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < 5; i++) {
      const n = vec3(cells.at(vec2(clamp(vec2(p.cell + vec2(i - 2, j - 2)), vec2(0), vec2(W - 1, H - 1)))).rgb)
      const d = vec3(n - c)
      const w = exp(-dot(d, d) * 650.25)
      sum = vec3(sum + n * w)
      weight = weight + w
    }
  }
  const avg = vec3(sum / weight)
  const lift = dot(c, vec3(0.2126, 0.7152, 0.0722)) - dot(avg, vec3(0.2126, 0.7152, 0.0722))
  return vec4(clamp(vec3(avg + lift), vec3(0), vec3(1)), 1)
})

/** Catmull-Rom weights at `f`, 0 to 1 past the texel before: w0, w1 + w2, w3, and where the middle pair is read. */
function weights(f: vec2): vec4 {
  const w0 = vec2(f * (f * (1 - f * 0.5) - 0.5))
  const w1 = vec2(f * f * (f * 1.5 - 2.5) + 1)
  const w2 = vec2(f * (f * (2 - f * 1.5) + 0.5))
  const w3 = vec2(f * f * (f * 0.5 - 0.5))
  return vec4(w0, vec2(w1 + w2))
}

/** The photo, smoothed back from the cells and its detail added: Catmull-Rom in nine bilinear reads each. */
const photo: Buffer = buffer({ once: true }, p => {
  const at = vec2((p.point - size * 0.5) / cellPoints() + vec2(W, H) * 0.5)
  let t1 = vec2(floor(at - 0.5) + 0.5)
  let f = vec2(at - t1)
  let w = weights(f)
  let w3 = vec2(f * f * (f * 0.5 - 0.5))
  let w2 = vec2(f * (f * (2 - f * 1.5) + 0.5))
  let a = vec2((t1 - 1) / vec2(W, H))
  let b = vec2((t1 + w2 / vec2(w.zw)) / vec2(W, H))
  let c = vec2((t1 + 2) / vec2(W, H))
  let s = vec3(tone.sample(vec2(a.x, a.y)).rgb * (w.x * w.y))
  s = vec3(s + tone.sample(vec2(b.x, a.y)).rgb * (w.z * w.y))
  s = vec3(s + tone.sample(vec2(c.x, a.y)).rgb * (w3.x * w.y))
  s = vec3(s + tone.sample(vec2(a.x, b.y)).rgb * (w.x * w.w))
  s = vec3(s + tone.sample(vec2(b.x, b.y)).rgb * (w.z * w.w))
  s = vec3(s + tone.sample(vec2(c.x, b.y)).rgb * (w3.x * w.w))
  s = vec3(s + tone.sample(vec2(a.x, c.y)).rgb * (w.x * w3.y))
  s = vec3(s + tone.sample(vec2(b.x, c.y)).rgb * (w.z * w3.y))
  s = vec3(s + tone.sample(vec2(c.x, c.y)).rgb * (w3.x * w3.y))
  // The detail, on its grid of five times the cells.
  const d = vec2(at * (DW / W))
  t1 = vec2(floor(d - 0.5) + 0.5)
  f = vec2(d - t1)
  w = weights(f)
  w3 = vec2(f * f * (f * 0.5 - 0.5))
  w2 = vec2(f * (f * (2 - f * 1.5) + 0.5))
  a = vec2((t1 - 1) / vec2(DW, DH))
  b = vec2((t1 + w2 / vec2(w.zw)) / vec2(DW, DH))
  c = vec2((t1 + 2) / vec2(DW, DH))
  let e = detail.sample(vec2(a.x, a.y)).r * (w.x * w.y)
  e = e + detail.sample(vec2(b.x, a.y)).r * (w.z * w.y)
  e = e + detail.sample(vec2(c.x, a.y)).r * (w3.x * w.y)
  e = e + detail.sample(vec2(a.x, b.y)).r * (w.x * w.w)
  e = e + detail.sample(vec2(b.x, b.y)).r * (w.z * w.w)
  e = e + detail.sample(vec2(c.x, b.y)).r * (w3.x * w.w)
  e = e + detail.sample(vec2(a.x, c.y)).r * (w.x * w3.y)
  e = e + detail.sample(vec2(b.x, c.y)).r * (w.z * w3.y)
  e = e + detail.sample(vec2(c.x, c.y)).r * (w3.x * w3.y)
  return vec4(clamp(vec3(s + e), vec3(0), vec3(1)), 1)
})

/**
 * Star i (across): where its centre is, in texels of the detail from the top left (x, y); its colour, 0 to 31 a
 * channel, packed r * 1024 + g * 32 + b, and 0 where its bits did not read back (z); its spread, in texels (w).
 * Each is x and y in quarter texels (12 and 11 bits), r, g and b (5 bits each), and its spread (2 bits).
 */
const starList: Buffer = buffer({ size: [256, 1], float: 32, filter: 'nearest', once: true }, p => {
  const pos = END - (p.cell.x + 1) * STAR_BITS
  const x = bitsAt(pos, 8) * 16 + bitsAt(pos + 8, 4)
  const y = bitsAt(pos + 12, 8) * 8 + bitsAt(pos + 20, 3)
  const r = bitsAt(pos + 23, 5)
  const g = bitsAt(pos + 28, 5)
  const b = bitsAt(pos + 33, 5)
  const real = step(p.cell.x + 0.5, bitsAt(16, 8)) * fine(pos) * fine(pos + STAR_BITS - 1) * trusted.at(vec2(0)).r
  return vec4((x + 0.5) / 4, (y + 0.5) / 4, (r * 1024 + g * 32 + b) * real, 0.2 + 0.15 * bitsAt(pos + 38, 2))
})

/** For each texel of the detail (y up): 1 + the star whose centre is in it, else 0. The converter keeps one a texel. */
const starGrid: Buffer = buffer({ size: [DW, DH], float: 32, filter: 'nearest', once: true }, p => {
  const n = bitsAt(16, 8)
  const row = DH - 1 - p.cell.y
  let found = 0
  // Up to 255 stars, as 4 x 64: a loop runs at most 64 turns.
  for (let a = 0; a < 4; a++) {
    for (let k = 0; k < 64; k++) {
      const i = a * 64 + k
      const s = starList.at(vec2(i, 0))
      const here = step(i + 0.5, n) * (1 - step(0.5, abs(floor(s.x) - p.cell.x))) * (1 - step(0.5, abs(floor(s.y) - row)))
      found = max(found, here * (i + 1))
    }
  }
  return vec4(found, 0, 0, 1)
})

/**
 * The photo sharpened (an unsharp mask a detail texel wide), as an editor sharpens an enlargement: the edges the
 * detail carries read crisp instead of soft. Then the stars, each a small round glow drawn at the screen's own
 * sharpness, from the texels around (5 x 5: a star has faded to nothing two texels out). Once, so it costs nothing a
 * frame.
 */
const crisp: Buffer = buffer({ once: true }, p => {
  const t = vec2(vec2(cellPoints() / (DW / W)) / size)
  const c = vec3(photo.sample(p.uv).rgb)
  const near = vec3(photo.sample(vec2(p.uv + vec2(t.x, 0))).rgb + photo.sample(vec2(p.uv - vec2(t.x, 0))).rgb + photo.sample(vec2(p.uv + vec2(0, t.y))).rgb + photo.sample(vec2(p.uv - vec2(0, t.y))).rgb)
  // Where this point is in texels of the detail: y up (d), and from the top as the stars are kept (here).
  const d = vec2(vec2((p.point - size * 0.5) / cellPoints() + vec2(W, H) * 0.5) * (DW / W))
  const here = vec2(d.x, DH - d.y)
  let light = vec3(0)
  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < 5; i++) {
      const id = starGrid.at(vec2(floor(d) + vec2(i - 2, j - 2))).r
      const s = starList.at(vec2(max(id - 1, 0), 0))
      const off = vec2(vec2(s.xy) - here)
      const r = over(s.z, 1024)
      const g = over(s.z - r * 1024, 32)
      const b = s.z - r * 1024 - g * 32
      light = vec3(light + vec3(r, g, b) * ((8 / 255) * exp(-dot(off, off) / (2 * s.w * s.w)) * step(0.5, id)))
    }
  }
  return vec4(clamp(vec3(c * 1.4 - near * 0.1 + light), vec3(0), vec3(1)), 1)
})

// xy: where the pointer is, eased, in points; z: how present it is, 0 to 1, eased in and out; w: how far the clouds
// have drifted, faster while busy, kept small so it stays exact over long sessions (one read a frame for both).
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
  const drift = fract(((first ? 0 : last.w) + dt * (0.006 + 0.012 * v.busy)) / 64) * 64
  return vec4(vec2(mix(from, target, 1 - exp(-dt * 2.5))), mix(was, here, 1 - exp(-dt * 3)), drift)
})

// The latest press: xy where, z how long ago, w 1 if there is one. Its ripple alone is drawn, so the picture works out
// one ripple a pixel rather than one for every pointer, which slower graphics cards paid for in resolution.
const press: Buffer = buffer({ size: [1, 1], float: 32 }, () => {
  let r = vec4(0, 0, 9, 0)
  for (const q of pointers) {
    if (q.down > 0.5 && q.age < r.z) r = vec4(vec2(q.at), q.age, 1)
  }
  return r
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
    raw,
    good,
    trusted,
    widths,
    rowBits,
    blocks,
    coef,
    across,
    blocky,
    across2,
    detail,
    cells,
    tone,
    photo,
    starList,
    starGrid,
    crisp,
    aim,
    press,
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
      // A ripple from the latest press.
      const r = press.at(vec2(0))
      const away = vec2(at - vec2(r.xy))
      const edge = length(away) - r.z * 380
      const wave = sin(edge * 0.05) * exp(-(edge * edge) / 2000) * exp(-r.z * 2.5) * (1 - smoothstep(0.8, 1.2, r.z)) * r.w
      push = vec2(push + vec2(normalize(vec2(away + 0.001))) * (wave * 12))
      const uv = vec2(vec2(u - 0.5) / ZOOM + 0.5 + push / size)
      let c = vec3(crisp.sample(uv).rgb)
      const lum = dot(c, vec3(0.2126, 0.7152, 0.0722))
      // Cloud shadows drifting over the land (Medium up), lightest on what is already bright.
      const drift = a.w
      const cloud = noise(vec2(u * vec2(2.3, 3.1) + vec2(drift * 3, drift))) * 0.65 + noise(vec2(u * vec2(5.1, 6.7) - vec2(drift * 5, 0))) * 0.35
      const shade = smoothstep(0.5, 0.78, cloud) * smoothstep(0.92, 0.35, lum) * 0.14 * step(1.5, v.q)
      c = vec3(c * (1 - shade))
      // The brightest parts brighten and breathe, in place (High up): a glow spread wide would haze the photo.
      c = vec3(c * (1 + smoothstep(0.78, 1, lum) * (0.06 + 0.04 * sin(time * 0.5)) * step(2.5, v.q)))
      // A soft light where the pointer is.
      const d = vec2(at - vec2(a.xy))
      const lit = exp(-dot(d, d) / (2 * 170 * 170)) * a.z * 0.08 * step(2.5, v.q)
      c = vec3(c * (1 + lit))
      return vec4(c, 1)
    }),
  ],
})
