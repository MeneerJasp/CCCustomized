// cccustomized ccc6c6dd5f062a9
import { abs, buffer, clamp, cos, dot, dt, exp, first, floor, fract, int, length, max, min, mix, normalize, picture, PI, pointers, scene, shader, signed, sin, size, smoothstep, step, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Your photo, live. The app takes no pictures, so tools/photo-to-background.html redraws a photo as a grid of
// 128 x 72 coloured cells (16:9) over the window, and packs what the cells miss into a thin strip along its bottom,
// drawn as bytes of colour: the brightness at 1024 x 576 and the colour at 256 x 144, each as 8 x 8 blocks of cosines
// (as JPEG keeps a photo), coded as runs of zeros and levels in Huffman codes made for the photo; and its stars.
// Here it is all read back once, when the window opens or changes size. A code's length is known only from the codes
// before it, so every bit is first read as if a code started there, and those reads are chained to jump 2, 4, 8 and
// 16 codes at a time: any cosine is then a few jumps from its block's start, and any block's start a walk of jumps
// along its row. The cells are smoothed into a photo again (Catmull-Rom, the way photo editors enlarge), the cosines
// turned back into detail, their block seams smoothed, and both added, then sharpened a little as a photo editor
// would (no grain: it read as noise). It covers the whole window. A row of the strip that did not read back (its check
// fails, in a very small window) adds nothing of its blocks; the photo stays, softer.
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
/** The brightness's detail: eight texels a cell, in 8 x 8 blocks (each lies on one cell). */
const F = 8
const DW = W * F
const DH = H * F
const BW = DW / 8
const BH = DH / 8
/** The colour's: two texels a cell, two planes (blue and red against the brightness). */
const FC = 2
const CW = W * FC
const CH = H * FC
const CBW = CW / 8
const CBH = CH / 8
/** The planes' buffers: the brightness on top, the blue and the red side by side under it. */
const HT = DH + CH
/** The grid the stars are placed on (in quarter texels of it). */
const SW = 640
const SH = 360
/** The strip: 28 rows of 3 segments, each 85 cells of three bytes, its last byte a check on the rest. */
const ROWS = 28
const COLS = 3
const SEGS = ROWS * COLS
/** The strip's share of the window's height, along its bottom (0.45% a row); the photo covers the rest. */
const STRIP = ROWS * 0.0045
const CELLS = 85
const PAYLOAD = CELLS * 3 - 1
const NBYTES = SEGS * PAYLOAD
const NBITS = NBYTES * 8
/**
 * Stars, which the converter takes out of the photo and the shader draws back sharp: their count is in the head (11
 * bits). They sit at the end of the bytes in order along the rows of the stars' grid, the first star last, 28 bits
 * each: x in quarter texels (12), where in its row in quarter texels (2), its colour (r, g and b, 4 bits each, a level
 * L meaning L * L / 225 of full), its spread (2). Before them (going back), each row's star count (4 bits), at most 15.
 */
const STAR_BITS = 28
const ROW_STARS = 15
const END = NBITS
/**
 * The layout's mark, in the head. A drawing made by an older converter has another there, and gets no detail rather
 * than the wrong bits read as detail.
 */
const FORMAT = 167
/** Rows of blocks in the order packed: the brightness's (BH of BW blocks), the blue's, the red's (CBH of CBW). */
const LINES = BH + 2 * CBH
/**
 * Bit offsets in the head: the brightness's step and the colour's (16 bits each, in 256ths), 8 spare, the mark (8),
 * the star count (11), 5 spare, where each row of blocks starts (18 bits each), then the two code tables (brightness,
 * colour): how many codes of each length 1 to 12 (8 bits each), then their symbols (run * 16 + size) in code order (8
 * bits each).
 */
const STAR_COUNT = 48
const START_BITS = 18
const STARTS = 64
const TABLES = STARTS + LINES * START_BITS
const MAXLEN = 12
/** The buffers that hold a texel a byte (WW x WH) and a texel a bit (PW x PH), each exactly as many. */
const WW = 2 * SEGS
const WH = PAYLOAD / 2
const PW = 4 * SEGS
const PH = 2 * PAYLOAD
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

/** Byte p of the packed bytes, 0 to 255. */
function byteAt(p: number): number {
  const s = over(p, PAYLOAD)
  const n = p - s * PAYLOAD
  const i = over(n, 3)
  const lane = n - i * 3
  return dot(bytesAt(vec2(i, s)), vec3(1 - step(0.5, lane), step(0.5, lane) - step(1.5, lane), step(1.5, lane)))
}

/**
 * For each byte (across, then up): it and the three after it, as two 16-bit halves (x, y), so any 25 bits are one
 * read; z is 1 where all four read back, else 0.
 */
const words: Buffer = buffer({ size: [WW, WH], float: 32, filter: 'nearest', once: true }, p => {
  const i = p.cell.y * WW + p.cell.x
  const last = NBYTES - 1
  const ok = good.at(vec2(over(min(i, last), PAYLOAD), 0)).r * good.at(vec2(over(min(i + 3, last), PAYLOAD), 0)).r
  return vec4(byteAt(min(i, last)) * 256 + byteAt(min(i + 1, last)), byteAt(min(i + 2, last)) * 256 + byteAt(min(i + 3, last)), ok, 1)
})

/** The window of byte i (past the last byte, the last one's). */
function wordAt(i: number): vec4 {
  const j = min(i, NBYTES - 1)
  return words.at(vec2(j - over(j, WW) * WW, over(j, WW)))
}

/** `w` bits (1 to 24) from bit `pos`, most significant first. */
function bitsAt(pos: number, w: number): number {
  const i = over(pos, 8)
  const t = wordAt(i)
  const word = int((int(t.x) << 16) | int(t.y))
  return signed((word << int(pos - i * 8)) >>> int(32 - w))
}

/** 1 where the bytes around bit `pos` read back, else 0. */
function fineAt(pos: number): number {
  return wordAt(over(pos, 8)).z
}

/**
 * The code tables' look-up: for table t (0 the brightness's, rows 0 to 63; 1 the colour's, rows 64 up) and the 12
 * bits i that start a code (64 across), the symbol (x) and the code's length (y), 0 where no code starts so. And in
 * every texel (z): 1 when every segment of the head and the tables read back and the layout is this one, else 0: no
 * detail at all without them.
 */
const lut: Buffer = buffer({ size: [64, 128], float: 32, filter: 'nearest', once: true }, p => {
  const t = step(63.5, p.cell.y)
  const i = (p.cell.y - t * 64) * 64 + p.cell.x
  let n0 = 0
  for (let l = 0; l < MAXLEN; l++) n0 = n0 + bitsAt(TABLES + l * 8, 8)
  const at = TABLES + t * (MAXLEN * 8 + n0 * 8)
  let first = 0
  let seen = 0
  let sym = 0
  let len = 0
  for (let l = 1; l < MAXLEN + 1; l++) {
    const count = bitsAt(at + (l - 1) * 8, 8)
    const c = signed(int(i) >> int(MAXLEN - l))
    const hit = step(c - first, count - 0.5) * (1 - step(0.5, len))
    sym = sym + hit * bitsAt(at + MAXLEN * 8 + (seen + c - first) * 8, 8)
    len = len + hit * l
    seen = seen + count
    first = (first + count) * 2
  }
  let n1 = 0
  for (let l = 0; l < MAXLEN; l++) n1 = n1 + bitsAt(TABLES + MAXLEN * 8 + n0 * 8 + l * 8, 8)
  const end = TABLES + 2 * MAXLEN * 8 + (n0 + n1) * 8
  let all = 1 - step(0.5, abs(bitsAt(40, 8) - FORMAT))
  for (let s = 0; s < 4; s++) all = all * mix(1, good.at(vec2(s, 0)).r, step(s * PAYLOAD * 8 + 0.5, end))
  return vec4(sym, len, all, 1)
})

/** 1 when the head read back (see lut), else 0. */
function trusted(): number {
  return lut.at(vec2(0)).z
}

/**
 * For each bit (across, then up), the code that would start there: where the next one starts (x), how many cosines
 * it covers (y: its run of zeros and its level; the end of a block covers 64), its run (z) and its level (w). The
 * colour's rows of blocks come after the brightness's, so a bit at or past the first of them is read with its table.
 */
const steps: Buffer = buffer({ size: [PW, PH], float: 32, filter: 'nearest', once: true }, p => {
  const pos = p.cell.y * PW + p.cell.x
  const t = step(bitsAt(STARTS + BH * START_BITS, START_BITS) - 0.5, pos)
  const peek = bitsAt(pos, MAXLEN)
  const e = lut.at(vec2(peek - over(peek, 64) * 64, over(peek, 64) + t * 64))
  const run = over(e.x, 16)
  const s = e.x - run * 16
  const bits = bitsAt(pos + e.y, max(s, 1)) * step(0.5, s)
  const half = signed(int(1) << int(max(s, 1) - 1))
  const level = step(0.5, s) * (bits > half - 0.5 ? bits : bits - half * 2 + 1)
  const cover = e.y < 0.5 || e.x < 0.5 ? 64 : run + 1
  return vec4(min(pos + e.y + s, NBITS - 1), cover, run, level)
})

/** Bit `pos`'s texel in a buffer of a texel a bit. */
function jumpFrom(b: Buffer, pos: number): vec4 {
  return b.at(vec2(pos - over(pos, PW) * PW, over(pos, PW)))
}

/** Four codes on from each bit: where the fifth starts (x), the cosines the four cover (y). */
const jump4: Buffer = buffer({ size: [PW, PH], float: 32, filter: 'nearest', once: true }, p => {
  const a = steps.at(p.cell)
  const b = jumpFrom(steps, a.x)
  const c = jumpFrom(steps, b.x)
  const d = jumpFrom(steps, c.x)
  return vec4(d.x, a.y + b.y + c.y + d.y, 0, 1)
})

/** Sixteen codes on. */
const jump16: Buffer = buffer({ size: [PW, PH], float: 32, filter: 'nearest', once: true }, p => {
  const a = jump4.at(p.cell)
  const b = jumpFrom(jump4, a.x)
  const c = jumpFrom(jump4, b.x)
  const d = jumpFrom(jump4, c.x)
  return vec4(d.x, a.y + b.y + c.y + d.y, 0, 1)
})

/** One jump of a block's walk: taken while the cosines it passes stay at or before cosine k. */
function hop(b: Buffer, w: vec2, k: number): vec2 {
  const j = jumpFrom(b, w.x)
  const take = step(w.y + j.y, k + 0.5)
  return vec2(mix(w.x, j.x, take), w.y + j.y * take)
}

/**
 * From a block's start, past every code that ends at or before cosine k: where the code that holds cosine k starts
 * (x), and the cosines before it (y). A block has at most 64 codes: up to three jumps each of 16, 4 and 1.
 */
function lift(start: number, k: number): vec2 {
  let w = vec2(start, 0)
  w = hop(jump16, w, k)
  w = hop(jump16, w, k)
  w = hop(jump16, w, k)
  w = hop(jump4, w, k)
  w = hop(jump4, w, k)
  w = hop(jump4, w, k)
  w = hop(steps, w, k)
  w = hop(steps, w, k)
  return hop(steps, w, k)
}

/** For each bit, where a block starting there would end (x): past the code that holds its last cosine. */
const ends: Buffer = buffer({ size: [PW, PH], float: 32, filter: 'nearest', once: true }, p => {
  return vec4(jumpFrom(steps, lift(p.cell.y * PW + p.cell.x, 63).x).x, 0, 0, 1)
})

/** Where each block's codes start (x): row of blocks `line` up, block across; the blocks before it walked over. */
const starts: Buffer = buffer({ size: [BW, LINES], float: 32, filter: 'nearest', once: true }, p => {
  let at = bitsAt(STARTS + p.cell.y * START_BITS, START_BITS)
  // up to 127 blocks before it, as 2 x 64: a loop runs at most 64 turns.
  for (let a = 0; a < 2; a++) {
    for (let b = 0; b < 64; b++) {
      if (a * 64 + b + 0.5 < p.cell.x) at = jumpFrom(ends, at).x
    }
  }
  return vec4(at, 0, 0, 1)
})

/** One code on from `w` (where a code starts, the cosines before it) when the one there ends before cosine k. */
function onTo(w: vec2, k: number): vec2 {
  const e = jumpFrom(steps, w.x)
  const take = step(w.y + e.y, k + 0.5)
  return vec2(mix(w.x, e.x, take), w.y + e.y * take)
}

/** Cosine k's level times its step, for `w` the code that holds it: 0 in a run of zeros, past the block's end, or where its bits did not read back. */
function levelOf(w: vec2, k: number, q: number): number {
  const e = jumpFrom(steps, w.x)
  return e.w * q * (1 - step(0.5, abs(w.y + e.z - k))) * (1 - step(63.5, e.y)) * fineAt(w.x)
}

/**
 * Each block's cosines in the order sent, four a texel: block across (16 texels each), row of blocks `line` up.
 * The first is found by jumping from the block's start, the next three at most a code on each.
 */
const coef: Buffer = buffer({ size: [16 * BW, LINES], float: 16, filter: 'nearest', once: true }, p => {
  const bx = over(p.cell.x, 16)
  const k = (p.cell.x - bx * 16) * 4
  const chroma = step(BH - 0.5, p.cell.y)
  let out = vec4(0)
  if (bx < mix(BW, CW / 8, chroma) - 0.5) {
    const q = (mix(bitsAt(0, 16), bitsAt(16, 16), chroma) / 256) * trusted()
    let w = lift(starts.at(vec2(bx, p.cell.y)).x, k)
    out.x = levelOf(w, k, q)
    w = onTo(w, k + 1)
    out.y = levelOf(w, k + 1, q)
    w = onTo(w, k + 2)
    out.z = levelOf(w, k + 2, q)
    w = onTo(w, k + 3)
    out.w = levelOf(w, k + 3, q)
  }
  return out
})

/** Cosine (u across, w down) of block bx in row of blocks `line`: where JPEG's order sends it, diagonal by diagonal, back and forth. */
function cosineOf(bx: number, line: number, u: number, w: number): number {
  const d = u + w
  const along = d - over(d, 2) * 2 > 0.5 ? w : u
  const k = d < 7.5 ? (d * (d + 1)) / 2 + along : 36 + ((d - 8) * (23 - d)) / 2 + along - (d - 7)
  const j = over(k, 4)
  const lane = k - j * 4
  return dot(coef.at(vec2(bx * 16 + j, line)), vec4(1 - step(0.5, lane), step(0.5, lane) - step(1.5, lane), step(1.5, lane) - step(2.5, lane), step(2.5, lane)))
}

/** A cosine of the 8 x 8 transform: frequency u at place x. */
function basis(u: number, x: number): number {
  return mix(0.5, 0.35355339, 1 - step(0.5, u)) * cos(((2 * x + 1) * u * PI) / 16)
}

/**
 * Each block undone across: t(x, v) = sum over u of basis(u, x) cosine(u, v). Laid out as the planes, y up: the
 * brightness's DW x DH on top, the blue's and the red's CW x CH side by side under it.
 */
const across: Buffer = buffer({ size: [DW, HT], float: 16, filter: 'nearest', once: true }, p => {
  const y = HT - 1 - p.cell.y
  const chroma = step(DH - 0.5, y)
  const red = chroma * step(CW - 0.5, p.cell.x)
  const x = p.cell.x - red * CW
  const yy = y - chroma * DH
  const bx = over(x, 8)
  const by = over(yy, 8)
  const line = by + chroma * (BH + red * CBH)
  let t = 0
  for (let u = 0; u < 8; u++) t = t + basis(u, x - bx * 8) * cosineOf(bx, line, u, yy - by * 8)
  return vec4(t * (1 - chroma * step(2 * CW - 0.5, p.cell.x)), 0, 0, 1)
})

/** The planes: what the cells miss, 0 to 1 a step, y up. */
const blocky: Buffer = buffer({ size: [DW, HT], float: 16, filter: 'nearest', once: true }, p => {
  const y = HT - 1 - p.cell.y
  const y0 = over(y, 8) * 8
  let r = 0
  for (let k = 0; k < 8; k++) r = r + basis(k, y - y0) * across.at(vec2(p.cell.x, HT - 1 - y0 - k)).r
  return vec4(r / 255, 0, 0, 1)
})

/** The lowest texel (y up) of the plane `cell` is in: the brightness on top, the blue and the red under it. */
function planeLo(cell: vec2): vec2 {
  const chroma = 1 - step(CH - 0.5, cell.y)
  return vec2(chroma * step(CW - 0.5, cell.x) * CW, (1 - chroma) * CH)
}

/** And its highest. */
function planeHi(cell: vec2): vec2 {
  const chroma = 1 - step(CH - 0.5, cell.y)
  return vec2(mix(DW - 1, CW - 1 + step(CW - 0.5, cell.x) * CW, chroma), mix(HT - 1, CH - 1, chroma))
}

/**
 * A texel moved toward its neighbour across the nearest block seam: `k` is its place in its block, 0 to 7, counted
 * the way the blocks are packed, and `step0` the step across the seam. Where the step is under three steps q (its
 * plane's: the codec's) the two texels either side move toward each other, and a real edge stays.
 */
function pulled(here: number, step0: number, k: number, cell: vec2): number {
  const q = max(mix(bitsAt(0, 16), bitsAt(16, 16), 1 - step(CH - 0.5, cell.y)) / 256 / 255, 1e-6)
  const pull = k > 6.5 ? 0.375 : k < 0.5 ? -0.375 : k > 5.5 ? 0.125 : k < 1.5 ? -0.125 : 0
  return here + step0 * pull * max(0, 1 - abs(step0) / (3 * q))
}

/** Where the texels either side of the seam nearest `cell` along `dir` are: `k` its place in its block. A plane's own edge is no seam: both are kept inside the plane. */
function seamSides(cell: vec2, k: number, dir: vec2): vec4 {
  const toP0 = k < 3.5 ? -1 - k : 7 - k
  return vec4(clamp(vec2(cell + dir * (toP0 + 1)), planeLo(cell), planeHi(cell)), clamp(vec2(cell + dir * toP0), planeLo(cell), planeHi(cell)))
}

/** A texel of the planes with the seam across nearest it smoothed. */
function smoothAcross(cell: vec2): number {
  const k = cell.x - over(cell.x, 8) * 8
  const sides = seamSides(cell, k, vec2(1, 0))
  return pulled(blocky.at(cell).r, blocky.at(vec2(sides.xy)).r - blocky.at(vec2(sides.zw)).r, k, cell)
}

/** And then down: the planes as they are added. */
const detail: Buffer = buffer({ size: [DW, HT], float: 16, filter: 'linear', once: true }, p => {
  const y = HT - 1 - p.cell.y
  const k = y - over(y, 8) * 8
  const sides = seamSides(p.cell, k, vec2(0, -1))
  return vec4(pulled(smoothAcross(p.cell), smoothAcross(vec2(sides.xy)) - smoothAcross(vec2(sides.zw)), k, p.cell), 0, 0, 1)
})

/**
 * A cell's colour (`n` its texel, y up). The drawing is softened a little (a blur of 0.3 cells, so it looks like a
 * photo where shaders don't play), which mixes a little of each neighbour into a cell's centre; this takes it back out
 * (the strength measured on Chromium's blur).
 */
function cellAt(n: vec2): vec3 {
  const c = vec2(n + 0.5)
  const side = vec3(read(vec2(c + vec2(1, 0))) + read(vec2(c - vec2(1, 0))) + read(vec2(c + vec2(0, 1))) + read(vec2(c - vec2(0, 1))))
  return vec3(clamp(vec3(read(c) * 1.15 - side * 0.0375), vec3(0), vec3(1)))
}

/**
 * The cells' colours, each averaged with the cells around it (5 x 5) of nearly the same colour, keeping its own
 * brightness: a palette of a few dozen colours draws a flat dark sky as blotches of its nearest darks, and their
 * average is the sky's own colour, while a real change of colour stays. The detail was worked out against these.
 */
const tone: Buffer = buffer({ size: [W, H], filter: 'linear', once: true }, p => {
  const c = cellAt(p.cell)
  let sum = vec3(0)
  let weight = 0
  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < 5; i++) {
      const n = cellAt(vec2(clamp(vec2(p.cell + vec2(i - 2, j - 2)), vec2(0), vec2(W - 1, H - 1))))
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

/** Where a texel of the brightness (y up, 0 to DH) is read in the planes' buffer: kept inside its plane. */
function brightAt(t: vec2): vec2 {
  return vec2(t.x / DW, (clamp(t.y, 0.5, DH - 0.5) + CH) / HT)
}

/**
 * The photo, smoothed back from the cells, the brightness's detail added (Catmull-Rom in nine bilinear reads each),
 * and the colour's (a bilinear read of each plane: blue and red move with it, green keeps the brightness).
 */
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
  // The brightness's detail, on its grid of eight texels a cell.
  const d = vec2(at * F)
  t1 = vec2(floor(d - 0.5) + 0.5)
  f = vec2(d - t1)
  w = weights(f)
  w3 = vec2(f * f * (f * 0.5 - 0.5))
  w2 = vec2(f * (f * (2 - f * 1.5) + 0.5))
  a = vec2(t1 - 1)
  b = vec2(t1 + w2 / vec2(w.zw))
  c = vec2(t1 + 2)
  let e = detail.sample(brightAt(vec2(a.x, a.y))).r * (w.x * w.y)
  e = e + detail.sample(brightAt(vec2(b.x, a.y))).r * (w.z * w.y)
  e = e + detail.sample(brightAt(vec2(c.x, a.y))).r * (w3.x * w.y)
  e = e + detail.sample(brightAt(vec2(a.x, b.y))).r * (w.x * w.w)
  e = e + detail.sample(brightAt(vec2(b.x, b.y))).r * (w.z * w.w)
  e = e + detail.sample(brightAt(vec2(c.x, b.y))).r * (w3.x * w.w)
  e = e + detail.sample(brightAt(vec2(a.x, c.y))).r * (w.x * w3.y)
  e = e + detail.sample(brightAt(vec2(b.x, c.y))).r * (w.z * w3.y)
  e = e + detail.sample(brightAt(vec2(c.x, c.y))).r * (w3.x * w3.y)
  // The colour's, on its grid of two texels a cell, kept inside each plane.
  const k = clamp(vec2(at * FC), vec2(0.5), vec2(CW - 0.5, CH - 0.5))
  const blue = detail.sample(vec2(k.x / DW, k.y / HT)).r
  const red = detail.sample(vec2((k.x + CW) / DW, k.y / HT)).r
  return vec4(clamp(vec3(s + vec3(e + red, e - (0.2126 * red + 0.0722 * blue) / 0.7152, e + blue)), vec3(0), vec3(1)), 1)
})

/** For each row of the stars' grid (across, from the top): its first star (x) and how many it has (y). */
const starRows: Buffer = buffer({ size: [SH, 1], float: 32, filter: 'nearest', once: true }, p => {
  const counts = END - bitsAt(STAR_COUNT, 11) * STAR_BITS - SH * 4
  let first = 0
  // up to 359 rows before it, as 6 x 64: a loop runs at most 64 turns.
  for (let a = 0; a < 6; a++) {
    for (let k = 0; k < 64; k++) {
      if (a * 64 + k + 0.5 < p.cell.x) first = first + bitsAt(counts + (a * 64 + k) * 4, 4)
    }
  }
  return vec4(first, bitsAt(counts + p.cell.x * 4, 4), 0, 1)
})

/**
 * Star i (across): where its centre is, in texels of the stars' grid from the top left (x, y); its colour, a level 0
 * to 15 a channel, packed r * 256 + g * 16 + b, and 0 where its bits did not read back (z); its spread, in texels (w).
 * Its row is the last whose first star is at or before it.
 */
const starList: Buffer = buffer({ size: [2048, 1], float: 32, filter: 'nearest', once: true }, p => {
  let row = 0
  for (let k = 0; k < 9; k++) {
    const next = row + signed(int(256) >> int(k))
    if (next < SH - 0.5 && starRows.at(vec2(min(next, SH - 1), 0)).x < p.cell.x + 0.5) row = next
  }
  const pos = END - (p.cell.x + 1) * STAR_BITS
  const r = bitsAt(pos + 14, 4)
  const g = bitsAt(pos + 18, 4)
  const b = bitsAt(pos + 22, 4)
  const real = step(p.cell.x + 0.5, bitsAt(STAR_COUNT, 11)) * fineAt(pos) * fineAt(pos + STAR_BITS - 1) * trusted()
  return vec4((bitsAt(pos, 12) + 0.5) / 4, (row * 4 + bitsAt(pos + 12, 2) + 0.5) / 4, (r * 256 + g * 16 + b) * real, 0.2 + 0.15 * bitsAt(pos + 26, 2))
})

/** For each texel of the stars' grid (y up): 1 + the star whose centre is in it, else 0. The converter keeps one a texel. */
const starGrid: Buffer = buffer({ size: [SW, SH], float: 32, filter: 'nearest', once: true }, p => {
  const row = starRows.at(vec2(SH - 1 - p.cell.y, 0))
  let found = 0
  for (let k = 0; k < ROW_STARS; k++) {
    const s = starList.at(vec2(row.x + k, 0))
    found = max(found, step(k + 0.5, row.y) * (1 - step(0.5, abs(floor(s.x) - p.cell.x))) * (row.x + k + 1))
  }
  return vec4(found, 0, 0, 1)
})

/**
 * The photo sharpened (an unsharp mask a texel of the brightness wide), as an editor sharpens an enlargement: the
 * edges the detail carries read crisp instead of soft. Then the stars, each a small round glow drawn at the screen's
 * own sharpness, from the texels around (5 x 5: a star has faded to nothing two texels out). Once, so it costs nothing
 * a frame.
 */
const crisp: Buffer = buffer({ once: true }, p => {
  const t = vec2(vec2(cellPoints() / F) / size)
  const c = vec3(photo.sample(p.uv).rgb)
  const near = vec3(photo.sample(vec2(p.uv + vec2(t.x, 0))).rgb + photo.sample(vec2(p.uv - vec2(t.x, 0))).rgb + photo.sample(vec2(p.uv + vec2(0, t.y))).rgb + photo.sample(vec2(p.uv - vec2(0, t.y))).rgb)
  // Where this point is in texels of the stars' grid: y up (d), and from the top as the stars are kept (here).
  const d = vec2(vec2((p.point - size * 0.5) / cellPoints() + vec2(W, H) * 0.5) * (SW / W))
  const here = vec2(d.x, SH - d.y)
  let light = vec3(0)
  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < 5; i++) {
      const id = starGrid.at(vec2(floor(d) + vec2(i - 2, j - 2))).r
      const s = starList.at(vec2(max(id - 1, 0), 0))
      const off = vec2(vec2(s.xy) - here)
      const r = over(s.z, 256)
      const g = over(s.z - r * 256, 16)
      const b = s.z - r * 256 - g * 16
      light = vec3(light + vec3(r * r, g * g, b * b) * ((1 / 225) * exp(-dot(off, off) / (2 * s.w * s.w)) * step(0.5, id)))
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
    words,
    lut,
    steps,
    jump4,
    jump16,
    ends,
    starts,
    coef,
    across,
    blocky,
    detail,
    tone,
    photo,
    starRows,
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
