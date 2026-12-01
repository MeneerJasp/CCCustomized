// cccustomized ccc6c6dd5f062a9
import { abs, buffer, clamp, cos, dot, dt, exp, first, floor, fract, int, length, max, min, mix, normalize, PI, picture, pointers, scene, shader, signed, sin, size, smoothstep, sqrt, step, still, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Your photo, live. The app takes no pictures, so tools/photo-to-background.html redraws a photo as a grid of
// 128 x 72 coloured cells (16:9), and packs what the cells miss into bytes drawn as Braille text, a character a byte
// (its eight dots its eight bits), in three layers (red, green, blue) over each other, in rows across the window: the
// brightness at 1536 x 864 and the colour at 512 x 288, each as 8 x 8 blocks of cosines (as JPEG keeps a photo),
// coded as runs of zeros and levels in Huffman codes made for the photo; and its stars. Here the drawing is read as
// XML, so the cells sit small in its top right corner with the Braille around them (an HTML parse, where no shader
// plays, shows the cells over the whole window instead). It is all read back once, when the window opens or changes
// size. A code's length is known only from the codes before it, so every bit is first read as if a code started
// there, and those reads are chained to jump 4 and 16 codes at a time: any cosine is then a few jumps from its block's
// start, and any block's start a walk of jumps along its row. The cells are smoothed into a photo again (Catmull-Rom,
// the way photo editors enlarge), the cosines turned back into detail, the blocks' overlap undone (see unlap), and both added,
// then sharpened as a photo editor would, as hard as the converter found matches the photo (no grain: it read as
// noise). It covers the whole window. A row of Braille that did not read back (its check fails: a window under about
// 1440 x 810, or no Segoe UI Symbol) adds nothing of its blocks; the photo stays, softer.
// A drawing made for one window (1920 x 1040 pixels: the app maximised on a 1080p screen) carries its bytes as 7 px
// Korean letters instead, 13 bits a letter, nearly half again as many bytes (see GW). They read only once the scene is exactly
// that size: the app starts a shader at its weak-GPU sharpness and raises it to the window's own within a second or
// two (it stays down while the display sleeps), and until then such a photo shows from its cells.
// Then it is brought to life: it sits a little deeper than the window and shifts with the pointer, the lower part
// (nearer) more than the top (farther), as if seen through glass; a soft light follows the pointer (High up); a press
// sends a ripple through it, gone within a second. While Claude works (busy) a breeze sways the lower part. Each frame
// reads the photo once, so slower graphics cards can still draw it at full resolution. Nothing else darkens, hazes or
// brightens it, so it looks like the photo: drifting cloud shadows and breathing highlights cost it 5.7 dB against
// the original on screen (39 to 33 dB, measured). Shader space is y up; the drawing's is y down.
// A photo can also have a flock of gulls flying across it (see flight): the app plays a shader only with nothing
// beside it, so anything moving over the photo has to be drawn here. They cost every pixel something, so they are drawn
// by photo-flock.ts alone: tools/make-photo-flock.mjs writes it from this file with FLOCK 1, and backdrop.tsx gives it
// to a photo with a flock. Weather (rain, snow, petals, fireflies, embers or mist, see weather) is drawn the same way,
// by photo-weather.ts (WEATHER 1), or photo-sky.ts with gulls too (FLOCK 1 and WEATHER 1), which that script writes
// too. Edit this file, then run that.

/** 1 in photo-flock.ts: the gulls are drawn. The compiler folds it, so here they cost nothing. */
const FLOCK = 1
/** 1 in photo-weather.ts and photo-sky.ts: the weather is drawn (see weather). Folded away here too. */
const WEATHER = 0
/** The most gulls a flock has, in three groups (see flight). */
const MAX_BIRDS = 16
/** The flock's tiles, in photo pixels (see aim): a whole number of them across and down. */
const TILE = 30
/** The texel of aim that holds no gull. */
const NONE = 2 + 2 * MAX_BIRDS
/** aim's first texel of the weather's numbers this frame (see sky). */
const SKY = NONE + 1
// The flock (backdrop.tsx reads it off the drawing): how many birds; the middle of the band they fly in and its half
// height, as fractions of the photo's height from the top; the largest wingspan, as a fraction of its width; their
// colour in 10 bits, red 3, green 4, blue 3 (the app rounds a value to about 1024 steps of its range, so 0xRRGGBB came
// out as 0xRR0000). None for any other photo. Then its weather, fx (see sort). Eight values, the most a shader has, so
// day and night rides in q's fraction (see sun).
const v = values({ q: [0, 4], busy: [0, 3], birds: [0, MAX_BIRDS], flockY: [0, 1], flockH: [0, 0.5], flockW: [0, 0.2], ink: [0, 1023], fx: [0, 63] })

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

// Must match tools/photo-to-background.html: the literals below. Everything else is worked out from them, as the
// converter does, so a change of grid cannot leave a stale offset behind (one did: the coefficients read from the
// wrong bits showed as striped blocks).
/** The converter's grid of cells. */
const W = 128
const H = 72
/** The brightness's detail: twelve texels a cell, in 8 x 8 blocks. */
const F = 12
const DW = W * F
const DH = H * F
const BW = DW / 8
const BH = DH / 8
/** The colour's: four texels a cell, two planes (blue and red against the brightness). */
const FC = 4
const CW = W * FC
const CH = H * FC
const CBW = CW / 8
const CBH = CH / 8
/** The planes' buffers: the brightness on top, the blue and the red side by side under it. */
const HT = DH + CH
/** The grid the stars are placed on (in quarter texels of it). */
const SW = 640
const SH = 360
/**
 * The Braille: a drawing VW x VH units stretched over the window, in Segoe UI Symbol at size 1000 under a scale (its
 * outline unhinted). In the drawing's units: its two columns of dots, the cells' pitch (drawn closer than the font
 * sets them, so every column of dots is as far from the next), the dots' pitch down, how far under a row's top its
 * first dots sit; a row's height, a quarter of a pitch more than its dots (rows land on whole pixels, so two can come
 * a pixel closer than drawn: without the room one row's dots ran into the next's).
 */
const VW = 1920
const VH = 1080
const EM = 10
const COL0 = 0.24004 * EM
const COL1 = 0.51374 * EM
const ADV = 2 * (COL1 - COL0)
const PITCH = 0.266645 * EM
const PAD = 0.14 * EM
const ROW_H = 4.25 * PITCH
/**
 * Rows of each layer (as many as fit down), from the top. The cells sit in the top right corner, a share PF of the
 * drawing each way, and the first SHORT rows stop short of them. A row: a full cell, the byte the row is XORed with (no cell may be blank: a blank one is narrower), its bytes (DATA, SDATA in a short
 * row), a check on them.
 */
const ROWS = 95
const PF = 0.3
const SHORT = 29
const DATA = 347
const SDATA = 241
const LAYER = SHORT * SDATA + (ROWS - SHORT) * DATA
const SEGS = 3 * ROWS
const NBYTES = 3 * LAYER
const NBITS = NBYTES * 8
/**
 * The other way a drawing can carry its bytes, made for one window: a picture of exactly GW x GH pixels (a 1080p
 * screen with the app filling it), where 7 px Hangul in Malgun Gothic land on whole pixels and each draws the same
 * pixels wherever it is. A glyph is a 13-bit symbol: its place in the one alphabet of TABLE glyphs, which the green
 * layer holds first, sorted by each glyph's fingerprint (a weighted sum of its pixels in the window GX0..GX1 x
 * GY0..GY1 of its 7 x 7 cell, each pixel counted 0, 1 or 2 by the two cuts), so a glyph is found by binary search.
 * Cells run across from the top left; the first GSR rows stop GSC cells across, short of the photo's cells in the
 * corner. Each layer holds GSL symbols from cell D0 on: nearly half again as many bytes as the Braille (131,040 to
 * 89,673). At any other size nothing reads, so the photo shows from its
 * cells alone. Must match tools/photo-to-background.html.
 */
const GW = 1920
const GH = 1040
const GP = 7
const GX0 = 1
const GX1 = 5
const GY0 = 0
const GY1 = 5
const GNC = 274
const GSC = 192
const GSR = 45
/** Bits a glyph: its place in the one alphabet of TABLE glyphs, drawn in the green layer alone. */
const SB = 13
const TABLE = 8192
const GSL = 26880
const GSYMS = 3 * GSL
const GBYTES = (GSYMS * SB) / 8
const GBITS = GSYMS * SB
/**
 * The layers draw a glyph at different levels (text is drawn with a gamma that goes by its colour), so a glyph is
 * read as three levels a pixel, split at two cuts that fall between the same coverages in every layer. Cells 0 and 1
 * of every layer hold a glyph whose pixel (RX, RY) is exactly at a cut: the cuts come from the drawing, not from here.
 * The alphabet follows (green only), and the data starts on the next whole row, at cell D0.
 */
const REFS = 2
const RX = 3
const RY = 3
const D0 = 8256
/** The alphabets' fingerprints (all three layers' of an entry in one texel): TW a row of `rise`, after its five columns. */
const TW = 10
/** Cells a row of `glyphs` (each texel the three layers' symbols of one cell), and the rows they fill. */
const SROW = DATA + 2
const GROWS = 78
/** A dot counts as there from this much of full colour (measured down to 1440 x 810, each height found: a dot gives 0.30 or more, a gap 0.16 or less). */
const ON = 0.22
/**
 * More rows than this failing their check means the drawing's picture is too small to read: the app starts a shader
 * at a lower resolution than it settles at (0.78 pixels a point measured, against 1.05 a second later) and lowers it
 * when frames run late, and below about 1.7 pixels between dots the font's hinting runs them together. A photo softer
 * everywhere for that moment beats one with soft stripes through it, so then no row adds its detail.
 */
const LOST = 16
/**
 * Stars, which the converter takes out of the photo and the shader draws back sharp: their count is in the head (11
 * bits). They sit at the end of the bytes in order along the rows of the stars' grid, the first star last, 28 bits
 * each: x in quarter texels (12), where in its row in quarter texels (2), its colour (r, g and b, 4 bits each, a level
 * L meaning L * L / 225 of full), its spread (2). Before them (going back), each row's star count (4 bits), at most 15.
 */
const STAR_BITS = 28
const ROW_STARS = 15
/**
 * The layout's mark, in the head. A drawing made by an older converter has another there, and gets no detail rather
 * than the wrong bits read as detail.
 */
const FORMAT = 172
const GFORMAT = 174
/** Rows of blocks in the order packed: the brightness's (BH of BW blocks), the blue's, the red's (CBH of CBW). */
const LINES = BH + 2 * CBH
/**
 * Bit offsets in the head: the brightness's step and the colour's (16 bits each, in 256ths), the sharpening (8, in
 * 128ths: see crisp), the mark (8), the star count (11), 5 spare, where each row of blocks starts (20 bits each), then
 * the two code tables (brightness, colour): how many codes of each length 1 to 12 (8 bits each), then their symbols
 * (run * 16 + size) in code order (8 bits each).
 */
const SHARP = 32
const STAR_COUNT = 48
const START_BITS = 20
const STARTS = 64
const TABLES = STARTS + LINES * START_BITS
const MAXLEN = 12
/** The buffers that hold a texel a byte (WW x WH) and a texel a bit (PW x PH): enough for the longer of the two ways. */
const WW = 2048
const WH = 64
const PW = 2048
const PH = 512
const MAXBYTES = GBYTES
const MAXBITS = GBITS
/** The rows of `words` the Braille's bytes reach. */
const BROWS = 44
/** Blocks a row of `coef` holds: a row of the brightness's blocks takes two. */
const HALF = BW / 2
/** How much deeper than the window the photo sits, so it can shift without showing an edge. */
const ZOOM = 1.035

/** Points a cell on screen: the photo covering the whole window. */
function cellPoints(): number {
  return max(size.x / W, size.y / H)
}

/**
 * The drawing's colour at a point of the cells (`cell` counts cells, y up), kept to the cells' centres. The blur the
 * cells have where no shader plays is off in this copy, so a cell's centre is its own colour, as the converter takes it.
 */
function read(cell: vec2): vec3 {
  const c = vec2(clamp(cell, vec2(0.5), vec2(W - 0.5, H - 0.5)))
  return vec3(scene.sample(vec2(vec2(c / vec2(W, H)) * PF + (1 - PF))).rgb)
}

/** `floor(a / b)` for whole numbers, safe from a division that lands a hair under. */
function over(a: number, b: number): number {
  return floor((a + 0.5) / b)
}

/** How much of layer `layer`'s colour (0 red, 1 green, 2 blue) is at dot (`cx` across the cell, `i` down) of cell `g` of row `r`, `o` lower. */
function ink(layer: number, g: number, r: number, cx: number, i: number, o: number): number {
  const x = g * ADV + cx
  const y = r * ROW_H + PAD + i * PITCH + o
  const lane = vec3(1 - step(0.5, layer), step(0.5, layer) - step(1.5, layer), step(1.5, layer))
  return dot(vec3(scene.sample(vec2(x / VW, 1 - y / VH)).rgb), lane)
}

/** Where cell j of a layer of glyphs is: its top left, in pixels of the GW x GH picture. */
function glyphCell(j: number): vec2 {
  const shortCells = GSR * GSC
  const r = j < shortCells ? over(j, GSC) : GSR + over(j - shortCells, GNC)
  const c = j < shortCells ? j - r * GSC : j - shortCells - (r - GSR) * GNC
  return vec2(c * GP, r * GP)
}

/** Cut c (0 or 1) in each layer: the level of pixel (RX, RY) of the reference glyph in cell c. */
function cutOf(c: number): vec3 {
  return vec3(floor(vec3(scene.sample(vec2((c * GP + RX + 0.5) / GW, 1 - (RY + 0.5) / GH)).rgb) * 255 + 0.5))
}

/**
 * The fingerprints of the glyphs in cell j, one a layer (the red one's in x): each pixel of the window counted 0, 1
 * or 2 (how many of its layer's two cuts it reaches) times its weight (1000 + (12289 i i + 40961 i) mod 262139 for
 * the i-th pixel, across then down), summed: under 2^24, so a float holds it exactly. The three layers share their cells, so one read of a pixel serves all three.
 */
function fingerprints(j: number): vec3 {
  const at = glyphCell(j)
  const c0 = vec3(cutOf(0) - 0.5)
  const c1 = vec3(cutOf(1) - 0.5)
  let h = vec3(0)
  for (let y = GY0; y <= GY1; y++) {
    for (let x = GX0; x <= GX1; x++) {
      const i = (y - GY0) * (GX1 - GX0 + 1) + x - GX0
      const m = i * i * 12289 + i * 40961
      const w = 1000 + m - over(m, 262139) * 262139
      const v = vec3(floor(vec3(scene.sample(vec2((at.x + x + 0.5) / GW, 1 - (at.y + y + 0.5) / GH)).rgb) * 255 + 0.5))
      h = vec3(h + vec3(step(c0, v) + step(c1, v)) * w)
    }
  }
  return h
}

/**
 * A row of text lands on a whole pixel, and at some sizes the font draws its dots a little off where they should be,
 * each of a row's four heights of dots its own way. This finds each (x 0 to 3: which of the four; y: the row, layer *
 * ROWS + row), in the drawing's units: where the row's dots differ most from cell to cell (every third cell, at 21
 * heights up to half a dot's pitch either way), which is where the dots are rather than between them. And (x 4) one
 * shift for all four, at which the row's full first cell is brightest: in a small window, where the dots run into
 * each other, rows read best so. Each row is read both ways, and keeps the one its check passes. Past those five
 * columns (x 5 on): the alphabet's fingerprints, three a texel, TW texels a row (see tableAt).
 */
const rise: Buffer = buffer({ size: [5 + TW, SEGS], float: 32, filter: 'nearest', once: true }, p => {
  const layer = over(p.cell.y, ROWS)
  const r = p.cell.y - layer * ROWS
  const len = SDATA + (DATA - SDATA) * step(SHORT - 0.5, r)
  let best = -1
  let at = 0
  let table = vec3(0)
  if (p.cell.x > 4.5) {
    const u = p.cell.y * TW + p.cell.x - 5
    if (u * 3 < TABLE - 0.5) table = vec3(fingerprints(REFS + u * 3).y, fingerprints(REFS + u * 3 + 1).y, fingerprints(REFS + u * 3 + 2).y)
  } else if (p.cell.x > 3.5) {
    for (let k = 0; k < 7; k++) {
      const o = (k - 3) * 0.1 * PITCH
      let sum = 0
      for (let i = 0; i < 4; i++) {
        sum = sum + ink(layer, 0, r, COL0, i, o) + ink(layer, 0, r, COL1, i, o)
      }
      if (sum > best) {
        best = sum
        at = o
      }
    }
  } else {
    for (let k = 0; k < 21; k++) {
      const o = (k - 10) * 0.05 * PITCH
      let sum = 0
      let sq = 0
      let n = 0
      // every third cell from the XOR byte to the check, up to 117 of them, as 2 x 59: a loop runs at most 64 turns.
      for (let a = 0; a < 2; a++) {
        for (let m = 0; m < 59; m++) {
          const g = 1 + (a * 59 + m) * 3
          const there = step(g + 0.5, len + 3)
          const v0 = ink(layer, g, r, COL0, p.cell.x, o)
          const v1 = ink(layer, g, r, COL1, p.cell.x, o)
          sum = sum + (v0 + v1) * there
          sq = sq + (v0 * v0 + v1 * v1) * there
          n = n + 2 * there
        }
      }
      const spread = sq / n - (sum / n) * (sum / n)
      if (spread > best) {
        best = spread
        at = o
      }
    }
  }
  return vec4(vec3(table + vec3(at, 0, 0)), 1)
})

/** Entry t of the alphabet: its fingerprint (three entries a texel of rise, TW texels a row: its texels cost what the Braille's search does on a weak GPU, so few of them). */
function tableAt(t: number): number {
  const u = over(t, 3)
  const c = t - u * 3
  const row = over(u, TW)
  return dot(vec3(rise.at(vec2(5 + u - row * TW, row)).xyz), vec3(1 - step(0.5, c), step(0.5, c) - step(1.5, c), step(1.5, c)))
}

/**
 * The three symbols in data cell k (0 to GSL - 1) of the layers: each glyph's place in the alphabet, found by
 * binary search on its fingerprint (x, y, z); w: 1 + 2 + 4 for each that is there.
 */
function symbolsOf(k: number): vec4 {
  const h = fingerprints(D0 + k)
  let at = vec3(0)
  for (let s = 0; s < SB; s++) {
    const half = signed(int(4096) >> int(s))
    const v = vec3(tableAt(at.x + half - 1), tableAt(at.y + half - 1), tableAt(at.z + half - 1))
    at = vec3(at + vec3(1 - step(h.x, v.x), 1 - step(h.y, v.y), 1 - step(h.z, v.z)) * half)
  }
  const last = vec3(min(at, vec3(TABLE - 1)))
  const there = vec3(tableAt(last.x), tableAt(last.y), tableAt(last.z))
  const found = vec3(1 - step(vec3(0.5), abs(vec3(there - h))))
  return vec4(at, found.x + 2 * found.y + 4 * found.z)
}

/** Cell g of row r's byte, its four heights of dots `h` (Unicode's order: dots 1, 2, 3 down the left, 4, 5, 6 down the right, then 7 and 8 under them). */
function cellByte(layer: number, g: number, r: number, h: vec4): number {
  const bit = (cx: number, i: number, o: number): number => step(ON, ink(layer, g, r, cx, i, o))
  return bit(COL0, 0, h.x) + 2 * bit(COL0, 1, h.y) + 4 * bit(COL0, 2, h.z) + 8 * bit(COL1, 0, h.x) + 16 * bit(COL1, 1, h.y) + 32 * bit(COL1, 2, h.z) + 64 * bit(COL0, 3, h.w) + 128 * bit(COL1, 3, h.w)
}

/**
 * Every cell of every row after its full one, its byte read at the row's four heights + 256 times its byte read at
 * its one shift (r): x the cell - 1 (0 the row's XOR byte), y the row (layer * ROWS + row). And the glyphs of data
 * cell y * SROW + x: the red's symbol (g), the green's (b), the blue's + 8192 times which were found (a).
 */
const glyphs: Buffer = buffer({ size: [SROW, SEGS], float: 32, filter: 'nearest', once: true }, p => {
  const layer = over(p.cell.y, ROWS)
  const r = p.cell.y - layer * ROWS
  const g = p.cell.x + 1
  const heights = vec4(rise.at(vec2(0, p.cell.y)).x, rise.at(vec2(1, p.cell.y)).x, rise.at(vec2(2, p.cell.y)).x, rise.at(vec2(3, p.cell.y)).x)
  const k = p.cell.y * SROW + p.cell.x
  let sym = vec4(0)
  // whole rows, so only they are paid for (past GSL the reads are clamped and go unread)
  if (p.cell.y < GROWS - 0.5) sym = symbolsOf(k)
  return vec4(cellByte(layer, g, r, heights) + 256 * cellByte(layer, g, r, vec4(rise.at(vec2(4, p.cell.y)).x)), sym.x, sym.y, sym.z + 8192 * sym.w)
})

/** Cell x + 1 of row s both ways (as drawn, before its row's XOR): at its four heights (x), at its one shift (y). */
function bothAt(x: number, s: number): vec2 {
  const t = glyphs.at(vec2(x, s)).r
  const shifted = over(t, 256)
  return vec2(t - shifted * 256, shifted)
}

/**
 * Each row's check, both ways: 1 where its bytes, weighed by place, match its last byte, else 0 (x: either way; y:
 * at its four heights, the way it is then read). Texel SEGS: 1 when the drawing carries glyphs (see glyphMode).
 */
const good: Buffer = buffer({ size: [SEGS + 1, 1], filter: 'nearest', once: true }, p => {
  const s = p.cell.x
  // Glyphs, read at their size: each alphabet rising all the way. Sampled at 16 places each; Braille or a picture at
  // another size passes by chance about once in 2^48.
  let sorted = 1
  if (s > SEGS - 0.5) {
    for (let m = 0; m < 48; m++) {
      const t = m * 170 + 7
      sorted = sorted * step(tableAt(t) + 0.5, tableAt(t + 1))
    }
  }
  const len = SDATA + (DATA - SDATA) * step(SHORT - 0.5, s - over(s, ROWS) * ROWS)
  const masks = bothAt(0, s)
  let sum = vec2(0)
  // up to 347 bytes, as 6 x 58: a loop runs at most 64 turns.
  for (let a = 0; a < 6; a++) {
    for (let k = 0; k < 58; k++) {
      const n = a * 58 + k
      const t = bothAt(n + 1, s)
      sum = vec2(sum + vec2(signed(int(t.x) ^ int(masks.x)), signed(int(t.y) ^ int(masks.y))) * ((n + 1) * step(n + 0.5, len)))
      sum = vec2(sum - floor(vec2(sum + 0.5) / 251) * 251)
    }
  }
  const last = bothAt(len + 1, s)
  const heights = 1 - step(0.5, abs(sum.x - signed(int(last.x) ^ int(masks.x))))
  const shifted = 1 - step(0.5, abs(sum.y - signed(int(last.y) ^ int(masks.y))))
  return vec4(mix(vec2(max(heights, shifted), heights), vec2(sorted), step(SEGS - 0.5, s)), 0, 1)
})

/** 1 when the drawing carries its bytes as glyphs (and the picture is their size), else 0: Braille. */
function glyphMode(): number {
  return good.at(vec2(SEGS, 0)).r
}

/** Glyph symbol k (layer k / GSL, data cell k % GSL): its SB bits (x), 1 if it was found (y). */
function symAt(k: number): vec2 {
  const n = min(k, GSYMS - 1)
  const layer = over(n, GSL)
  const j = n - layer * GSL
  const row = over(j, SROW)
  const t = vec4(glyphs.at(vec2(j - row * SROW, row)))
  const flags = over(t.w, 8192)
  const sym = layer < 0.5 ? t.y : layer < 1.5 ? t.z : t.w - flags * 8192
  return vec2(sym, signed((int(flags) >> int(layer)) & 1))
}

/** The 16 bits from bit p of the symbols (x), and 1 if the three symbols they can span were found (y). */
function bits16(p: number): vec2 {
  const k = over(p, SB)
  const o = p - k * SB
  const a = symAt(k)
  const b = symAt(k + 1)
  const c = symAt(k + 2)
  // symbol k's last 13 - o bits, then the top o + 3 of the next two symbols' 26
  const head = signed((int(a.x) & (int(8191) >> int(o))) << int(o + 3))
  const tail = signed(((int(b.x) << 13) | int(c.x)) >> int(23 - o))
  return vec2(head + tail, a.y * b.y * c.y)
}

/** From glyphs: byte i and the three after it, as two 16-bit halves (x, y), and 1 if every symbol they span was found (z). */
function glyphWord(i: number): vec3 {
  const hi = bits16(i * 8)
  const lo = bits16(i * 8 + 16)
  return vec3(hi.x, lo.x, hi.y * lo.y)
}

/** Cell x + 1 of row s, as drawn (before its row's XOR), read the way its check passed. */
function glyphAt(x: number, s: number): number {
  const t = bothAt(x, s)
  return mix(t.y, t.x, good.at(vec2(s, 0)).g)
}

/** Where byte p of the packed bytes is drawn: its row (x: layer * ROWS + row; each layer's short rows, then its full ones) and its place in the row (y). */
function placeOf(p: number): vec2 {
  const layer = over(p, LAYER)
  const q = p - layer * LAYER
  const full = step(SHORT * SDATA - 0.5, q)
  const r = mix(over(q, SDATA), SHORT + over(q - SHORT * SDATA, DATA), full)
  return vec2(layer * ROWS + r, q - mix(r * SDATA, SHORT * SDATA + (r - SHORT) * DATA, full))
}

/** Byte p of the packed bytes, 0 to 255. */
function byteAt(p: number): number {
  const at = placeOf(p)
  return signed(int(glyphAt(at.y + 1, at.x)) ^ int(glyphAt(0, at.x)))
}

/**
 * For each byte (across, then up): it and the two after it, a byte each (r, g, b), so any 24 bits from a byte's start
 * are one read (no read here takes more: a 20-bit start begins 0 or 4 bits in, a code's 12 or its level's 15 at most 7);
 * a is 1 where it and the three after it read back, else 0. From the glyphs or from the Braille, whichever the drawing
 * holds. Four bytes a texel, not 32-bit floats: a quarter of the memory, and under 512 KB a read of it costs little.
 */
const words: Buffer = buffer({ size: [WW, WH], filter: 'nearest', once: true }, p => {
  const i = p.cell.y * WW + p.cell.x
  const last = NBYTES - 1
  let braille = vec3(0)
  if (p.cell.y < BROWS - 0.5) {
    const ok = good.at(vec2(placeOf(min(i, last)).x, 0)).r * good.at(vec2(placeOf(min(i + 3, last)).x, 0)).r
    braille = vec3(byteAt(min(i, last)) * 256 + byteAt(min(i + 1, last)), byteAt(min(i + 2, last)) * 256 + byteAt(min(i + 3, last)), ok)
  }
  const t = vec3(mix(braille, glyphWord(min(i, GBYTES - 1)), glyphMode()))
  const b0 = over(t.x, 256)
  return vec4(vec3(b0, t.x - b0 * 256, over(t.y, 256)) / 255, t.z)
})

/** The window of byte i (past the last byte, the last one's). */
function wordAt(i: number): vec4 {
  const j = min(i, MAXBYTES - 1)
  return words.at(vec2(j - over(j, WW) * WW, over(j, WW)))
}

/** `w` bits from bit `pos`, most significant first: `w` and the bits `pos` is into its byte come to 24 at most. */
function bitsAt(pos: number, w: number): number {
  const i = over(pos, 8)
  const t = vec3(floor(vec3(wordAt(i).xyz) * 255 + 0.5))
  const word = int((int(t.x) << 24) | (int(t.y) << 16) | (int(t.z) << 8))
  return signed((word << int(pos - i * 8)) >>> int(32 - w))
}

/** Where row of blocks `line` starts: START_BITS bits read in two parts, as one read holds 24 bits from its byte's start. */
function startAt(line: number): number {
  const p = STARTS + line * START_BITS
  return bitsAt(p, START_BITS - 12) * 4096 + bitsAt(p + START_BITS - 12, 12)
}

/** 1 where the bytes around bit `pos` read back, else 0. */
function fineAt(pos: number): number {
  return wordAt(over(pos, 8)).w
}

/**
 * The code tables' look-up: for table t (0 the brightness's, rows 0 to 63; 1 the colour's, rows 64 up) and the 12
 * bits i that start a code (64 across), the symbol (x) and the code's length (y), 0 where no code starts so. And in
 * every texel (z): 1 when every segment of the head and the tables read back and the layout is this one, else 0: no
 * detail at all without them. In texel 0 (w): 0 when more than LOST rows failed their check, else 1.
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
  // Counted in texel 0 alone, the one read.
  let all = 1
  let fine = 1
  if (p.cell.x + p.cell.y < 0.5) {
    const glyph = glyphMode()
    all = 1 - step(0.5, abs(bitsAt(40, 8) - mix(FORMAT, GFORMAT, glyph)))
    // Braille: the head sits in the first (short) rows of the red layer. Glyphs: every symbol up to the tables' end.
    let rows = 1
    for (let s = 0; s < 8; s++) rows = rows * mix(1, good.at(vec2(s, 0)).r, step(s * SDATA * 8 + 0.5, end))
    let held = 1
    for (let a = 0; a < 4; a++) {
      for (let b = 0; b < 64; b++) {
        const byte = (a * 64 + b) * 4
        held = held * mix(1, wordAt(byte).w, step(byte * 8 + 0.5, end))
      }
    }
    all = all * mix(rows, held, glyph)
    let bad = 0
    for (let a = 0; a < 5; a++) {
      for (let b = 0; b < 64; b++) {
        if (a * 64 + b < SEGS) bad = bad + 1 - good.at(vec2(a * 64 + b, 0)).r
      }
    }
    // Glyphs either all read (the picture their size) or none do, and then the head fails: no count needed.
    fine = max(step(bad, LOST + 0.5), glyph)
  }
  return vec4(sym, len, all, fine)
})

/** 1 when the head read back (see lut), else 0. */
function trusted(): number {
  return lut.at(vec2(0)).z
}

/**
 * The code that would start at bit `pos`: where the next one starts (x); y packs how many cosines it covers (its run of
 * zeros and its level, 1 to 16; the end of a block covers 64) plus 128 times its level + 1024. The colour's rows of
 * blocks come after the brightness's, so a bit at or past the first of them is read with its table.
 */
function stepOf(pos: number): vec2 {
  const t = step(startAt(BH) - 0.5, pos)
  const peek = bitsAt(pos, MAXLEN)
  const e = lut.at(vec2(peek - over(peek, 64) * 64, over(peek, 64) + t * 64))
  const run = over(e.x, 16)
  const s = e.x - run * 16
  const bits = bitsAt(pos + e.y, max(s, 1)) * step(0.5, s)
  const half = signed(int(1) << int(max(s, 1) - 1))
  const level = step(0.5, s) * (bits > half - 0.5 ? bits : bits - half * 2 + 1)
  const cover = e.y < 0.5 || e.x < 0.5 ? 64 : run + 1
  return vec2(min(pos + e.y + s, MAXBITS - 1), cover + 128 * (level + 32768))
}

/** For each bit (across, then up), the code that would start there, in a texel's four bytes (half the memory of two bits a 32-bit float texel). */
const steps: Buffer = buffer({ size: [PW, PH], filter: 'nearest', once: true }, p => {
  const pos = p.cell.y * PW + p.cell.x
  const t = stepOf(pos)
  const level = over(t.y, 128)
  const cover = t.y - level * 128
  // r: how far on (0 to 27); g: the cosines covered (1 to 16, 0 for 64), and 32 more where the code's bytes read back (coef then need not
  // read words for it); b, a: the level + 32768, high and low byte.
  return vec4(vec4(max(t.x - pos, 0), (cover > 63.5 ? 0 : cover) + 32 * fineAt(pos), over(level, 256), level - over(level, 256) * 256) / 255)
})

/** Bit `pos`'s jump in a buffer of two bits a texel (the even bit's in x and y, the odd one's in z and w). */
function pairAt(b: Buffer, pos: number): vec2 {
  const h = over(pos, 2)
  const t = vec4(floor(vec4(b.at(vec2(h - over(h, PW) * PW, over(h, PW)))) * 255 + 0.5))
  // picked, not mixed: the coster then sees a jump lands near where it left
  const two = pos - h * 2 > 0.5 ? vec2(t.zw) : vec2(t.xy)
  const high = step(127.5, two.y)
  return vec2(two.x + high * 256, two.y - high * 128)
}

/** A jump as its two bytes: how far (up to 511: the low byte, and a ninth bit atop the second), and the cosines covered, which past 64 count as 64 (a jump over 64 or more is never taken, nor is a sum with one in it). */
function packed(j: vec2, pos: number): vec2 {
  const far = max(j.x - pos, 0)
  const high = over(far, 256)
  return vec2(far - high * 256, high * 128 + min(j.y, 64))
}

/** Bit `pos`'s jump in a buffer that keeps how far it goes rather than where (`jump4`, `jump16`): where it lands. */
function jumpAt(b: Buffer, pos: number): vec2 {
  const t = pairAt(b, pos)
  return vec2(min(pos + t.x, MAXBITS - 1), t.y)
}

/** The code at bit `pos`: where the next one starts (x), the cosines it covers (y: its run of zeros and its level), 1 if its bytes read back (z), its level (w). */
function stepAt(pos: number): vec4 {
  const t = vec4(floor(vec4(steps.at(vec2(pos - over(pos, PW) * PW, over(pos, PW)))) * 255 + 0.5))
  const fine = step(31.5, t.y)
  const cover = t.y - fine * 32 < 0.5 ? 64 : t.y - fine * 32
  return vec4(min(pos + t.x, MAXBITS - 1), cover, fine, t.z * 256 + t.w - 32768)
}

/** Four codes on from bit `pos`: where the fifth starts (x), the cosines the four cover (y). */
function four(pos: number): vec2 {
  const a = stepAt(pos)
  const b = stepAt(a.x)
  const c = stepAt(b.x)
  const d = stepAt(c.x)
  return vec2(d.x, a.y + b.y + c.y + d.y)
}

/**
 * Four codes on from each bit, two bits a texel, each as two bytes (see packed): how far they go (at most 4 x 27
 * bits) and the cosines they cover. Half the memory of 16-bit floats.
 */
const jump4: Buffer = buffer({ size: [PW, PH / 2], filter: 'nearest', once: true }, p => {
  const pos = (p.cell.y * PW + p.cell.x) * 2
  return vec4(vec4(packed(four(pos), pos), packed(four(pos + 1), pos + 1)) / 255)
})

/** Sixteen codes on from bit `pos`. */
function sixteen(pos: number): vec2 {
  const a = jumpAt(jump4, pos)
  const b = jumpAt(jump4, a.x)
  const c = jumpAt(jump4, b.x)
  const d = jumpAt(jump4, c.x)
  return vec2(d.x, a.y + b.y + c.y + d.y)
}

/** Sixteen codes on, two bits a texel, as how far (at most 16 x 27 bits: nine bits) and the cosines covered. */
const jump16: Buffer = buffer({ size: [PW, PH / 2], filter: 'nearest', once: true }, p => {
  const pos = (p.cell.y * PW + p.cell.x) * 2
  return vec4(vec4(packed(sixteen(pos), pos), packed(sixteen(pos + 1), pos + 1)) / 255)
})

/** One jump `j` of a block's walk `w`: taken while the cosines it passes stay at or before cosine k. */
function hop(j: vec2, w: vec2, k: number): vec2 {
  const take = step(w.y + j.y, k + 0.5)
  return vec2(mix(w.x, j.x, take), w.y + j.y * take)
}

/**
 * From a block's start, past every code that ends at or before cosine k: where the code that holds cosine k starts
 * (x), and the cosines before it (y). A block has at most 64 codes: up to three jumps each of 16, 4 and 1.
 */
function lift(start: number, k: number): vec2 {
  let w = vec2(start, 0)
  w = hop(jumpAt(jump16, w.x), w, k)
  w = hop(jumpAt(jump16, w.x), w, k)
  w = hop(jumpAt(jump16, w.x), w, k)
  w = hop(jumpAt(jump4, w.x), w, k)
  w = hop(jumpAt(jump4, w.x), w, k)
  w = hop(jumpAt(jump4, w.x), w, k)
  w = hop(vec2(stepAt(w.x).xy), w, k)
  w = hop(vec2(stepAt(w.x).xy), w, k)
  return hop(vec2(stepAt(w.x).xy), w, k)
}

/** Where a block starting at bit `pos` would end: past the code that holds its last cosine. */
function endOf(pos: number): number {
  return stepAt(lift(pos, 63).x).x
}

/** A lane of a vec4: 0 x, 1 y, 2 z, 3 w. */
function lane4(t: vec4, l: number): number {
  return dot(t, vec4(1 - step(0.5, l), step(0.5, l) - step(1.5, l), step(1.5, l) - step(2.5, l), step(2.5, l)))
}

/** Where the block whose codes start at bit `at` ends: where the next block's start. */
function nextBlock(at: number): number {
  return endOf(at)
}

/**
 * Where every 64th block's codes start (x): row of blocks `line` up, 64 * x blocks across; the blocks before it walked
 * over from the row's start. Then every 16th block's from these, every 4th's, every block's: four short walks, each
 * block's end found as it is reached (a table of where a block would end from every bit cost more than all four).
 */
const far: Buffer = buffer({ size: [BW / 64, LINES], float: 32, filter: 'nearest', once: true }, p => {
  let at = startAt(p.cell.y)
  // up to 128 blocks before it, as 2 x 64: a loop runs at most 64 turns.
  for (let a = 0; a < 2; a++) {
    for (let b = 0; b < 64; b++) {
      if (a * 64 + b + 0.5 < p.cell.x * 64) at = nextBlock(at)
    }
  }
  return vec4(at, 0, 0, 1)
})

/** Where every 16th block's codes start (x): walked on from the 64th before it. */
const mid: Buffer = buffer({ size: [BW / 16, LINES], float: 32, filter: 'nearest', once: true }, p => {
  const from = over(p.cell.x, 4)
  let at = far.at(vec2(from, p.cell.y)).x
  for (let b = 0; b < 3; b++) {
    for (let c = 0; c < 16; c++) {
      if (from * 4 + b + 0.5 < p.cell.x) at = nextBlock(at)
    }
  }
  return vec4(at, 0, 0, 1)
})

/** Where every 4th block's codes start (x): walked on from the 16th before it. */
const anchors: Buffer = buffer({ size: [BW / 4, LINES], float: 32, filter: 'nearest', once: true }, p => {
  const from = over(p.cell.x, 4)
  let at = mid.at(vec2(from, p.cell.y)).x
  for (let b = 0; b < 3; b++) {
    for (let c = 0; c < 4; c++) {
      if (from * 4 + b + 0.5 < p.cell.x) at = nextBlock(at)
    }
  }
  return vec4(at, 0, 0, 1)
})

/** Where each block's codes start (x): row of blocks `line` up, block across; walked on from the anchor before it. */
const starts: Buffer = buffer({ size: [BW, LINES], float: 32, filter: 'nearest', once: true }, p => {
  const from = over(p.cell.x, 4)
  let at = anchors.at(vec2(from, p.cell.y)).x
  for (let b = 0; b < 3; b++) {
    if (from * 4 + b + 0.5 < p.cell.x) at = nextBlock(at)
  }
  return vec4(at, 0, 0, 1)
})

/** One code on from `w` (where a code starts, the cosines before it) when the one there ends before cosine k. */
function onTo(w: vec2, k: number): vec2 {
  const e = stepAt(w.x)
  const take = step(w.y + e.y, k + 0.5)
  return vec2(mix(w.x, e.x, take), w.y + e.y * take)
}

/** Cosine k's level times its step, for `w` the code that holds it: 0 in a run of zeros, past the block's end, or where its bits did not read back. */
function levelOf(w: vec2, k: number, q: number): number {
  const e = stepAt(w.x)
  return e.w * q * (1 - step(0.5, abs(w.y + e.y - 1 - k))) * (1 - step(63.5, e.y)) * e.z
}

/**
 * Each block's cosines in the order sent, four a texel: block across (16 texels each, HALF blocks a row), row of
 * blocks `line` two rows up. The first is found by jumping from the block's start, the next three at most a code on each.
 */
const coef: Buffer = buffer({ size: [16 * HALF, 2 * BH + 2 * CBH], float: 16, filter: 'nearest', once: true }, p => {
  const chroma = step(2 * BH - 0.5, p.cell.y)
  const line = mix(over(p.cell.y, 2), p.cell.y - BH, chroma)
  const bx = over(p.cell.x, 16) + (1 - chroma) * (p.cell.y - line * 2) * HALF
  const k = (p.cell.x - over(p.cell.x, 16) * 16) * 4
  let out = vec4(0)
  if (bx < mix(BW, CBW, chroma) - 0.5) {
    // No detail at all where the head did not read back (z) or too many rows did not (w).
    const head = lut.at(vec2(0))
    const q = (mix(bitsAt(0, 16), bitsAt(16, 16), chroma) / 256) * head.z * head.w
    let w = lift(starts.at(vec2(bx, line)).x, k)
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
  const h = step(HALF - 0.5, bx)
  return dot(coef.at(vec2((bx - h * HALF) * 16 + j, mix(line * 2 + h, line + BH, step(BH - 0.5, line)))), vec4(1 - step(0.5, lane), step(0.5, lane) - step(1.5, lane), step(1.5, lane) - step(2.5, lane), step(2.5, lane)))
}

/** A cosine of the 8 x 8 transform: frequency u at place x. */
function basis(u: number, x: number): number {
  return mix(0.5, 0.35355339, 1 - step(0.5, u)) * cos(((2 * x + 1) * u * PI) / 16)
}

/**
 * Each block undone across: t(x, v) = sum over u of basis(u, x) cosine(u, v), four texels across a texel (they lie in
 * one block, so they share its cosines). Laid out as the planes, y up: the brightness's DW x DH on top, the blue's and
 * the red's CW x CH side by side under it.
 */
const across: Buffer = buffer({ size: [DW / 4, HT], float: 16, filter: 'nearest', once: true }, p => {
  const y = HT - 1 - p.cell.y
  const chroma = step(DH - 0.5, y)
  const red = chroma * step(CW - 0.5, p.cell.x * 4)
  const x = p.cell.x * 4 - red * CW
  const yy = y - chroma * DH
  const bx = over(x, 8)
  const by = over(yy, 8)
  const line = by + chroma * (BH + red * CBH)
  const x0 = x - bx * 8
  let t = vec4(0)
  for (let u = 0; u < 8; u++) {
    t = vec4(t + vec4(basis(u, x0), basis(u, x0 + 1), basis(u, x0 + 2), basis(u, x0 + 3)) * cosineOf(bx, line, u, yy - by * 8))
  }
  return vec4(t * (1 - chroma * step(2 * CW - 0.5, p.cell.x * 4)))
})

/** The rows of the seam filter's undoing (the converter's V for s = 1.25, inverted). */
function unmix(v: vec4): vec4 {
  return vec4(dot(v, vec4(0.793454, -0.585549, 0.107971, -0.095156)), dot(v, vec4(0.520083, 0.659918, -0.48359, -0.067855)), dot(v, vec4(0.084839, 0.362624, 0.801246, -0.308009)), dot(v, vec4(0.052414, 0.012009, 0.149959, 0.89525)))
}

/** A vec4 back to front. */
function rev(v: vec4): vec4 {
  return vec4(v.w, v.z, v.y, v.x)
}

/**
 * The four texels before a block seam (a) and the four after it (b) as they were before the converter filtered across
 * the seam (a lapped transform: the blocks overlap, so they show no seams and hold more per bit): the first four when
 * `second` is 0, the last four when 1.
 */
function unlap(a: vec4, b: vec4, second: number): vec4 {
  const u = vec4(a + rev(b))
  const w = unmix(vec4(rev(a) - b))
  return vec4(mix(vec4(u + rev(w)), vec4(rev(u) - w), second) * 0.5)
}

/** Four texels of `across` undone down: packed texel qx of row y (y down). */
function column(qx: number, y: number): vec4 {
  const y0 = over(y, 8) * 8
  let r = vec4(0)
  for (let k = 0; k < 8; k++) r = vec4(r + across.at(vec2(qx, HT - 1 - y0 - k)) * basis(k, y - y0))
  return r
}

/** The planes with the seams across undone: what the cells miss, 0 to 1 a step, y up, four texels across a texel. */
const blocky: Buffer = buffer({ size: [DW / 4, HT], float: 16, filter: 'nearest', once: true }, p => {
  const y = HT - 1 - p.cell.y
  const chroma = step(DH - 0.5, y)
  const x = p.cell.x * 4
  const px = x - chroma * step(CW - 0.5, x) * CW
  const pw = mix(DW, CW, chroma)
  const half = over(px, 4) - over(px, 8) * 2
  // A plane's own edge is no seam.
  const seam = mix(step(0.5, px), 1 - step(pw - 4.5, px), half) * (1 - step(pw - 0.5, px))
  const here = column(p.cell.x, y)
  const other = column(clamp(p.cell.x + half * 2 - 1, 0, DW / 4 - 1), y)
  return vec4(mix(here, unlap(mix(other, here, half), mix(here, other, half), 1 - half), seam) / 255)
})

/** A texel of the planes (y up). */
function planeAt(cell: vec2): number {
  const q = over(cell.x, 4)
  return lane4(blocky.at(vec2(q, cell.y)), cell.x - q * 4)
}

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

/** Texel x of row `row` (y down) of the planes. */
function rowAt(x: number, row: number): number {
  return planeAt(vec2(x, HT - 1 - clamp(row, 0, HT - 1)))
}

/**
 * And the seams down undone: the planes as they are added, -1 to 1 kept as 0 to 1 in two bytes, the coarse (r) and
 * what it misses (g), so a bilinear read of both is still exact (see `added`). Half the memory of 16-bit floats: it
 * lets the app draw the photo at a 1.2x window's full resolution instead of stretching it from 0.88 of it.
 */
const detail: Buffer = buffer({ size: [DW, HT], filter: 'linear', once: true }, p => {
  const y = HT - 1 - p.cell.y
  const chroma = step(DH - 0.5, y)
  const py = y - chroma * DH
  const k = py - over(py, 8) * 8
  const first = 1 - step(3.5, k)
  // The seam's first row after it; a plane's own edge is no seam.
  const s0 = y - k + (1 - first) * 8
  const seam = mix(1 - step(mix(DH, CH, chroma) - 0.5, py - k + 8), step(0.5, py - k), first)
  const x = p.cell.x
  const a = vec4(rowAt(x, s0 - 4), rowAt(x, s0 - 3), rowAt(x, s0 - 2), rowAt(x, s0 - 1))
  const b = vec4(rowAt(x, s0), rowAt(x, s0 + 1), rowAt(x, s0 + 2), rowAt(x, s0 + 3))
  const v = mix(planeAt(p.cell), lane4(unlap(a, b, first), k - (1 - first) * 4), seam)
  const t = clamp(v * 0.5 + 0.5, 0, 1)
  const hi = floor(t * 255) / 255
  return vec4(hi, (t - hi) * 255, 0, 1)
})

/** A read of `detail` (r and g, or a weighted sum of reads whose weights add to 1) back to -1 to 1. */
function added(t: vec2): number {
  return (t.x + t.y / 255) * 2 - 1
}

/**
 * The cells' colours, each averaged with the cells around it (5 x 5) of nearly the same colour, keeping its own
 * brightness: a palette of a few dozen colours draws a flat dark sky as blotches of its nearest darks, and their
 * average is the sky's own colour, while a real change of colour stays. The detail was worked out against these.
 */
const tone: Buffer = buffer({ size: [W, H], filter: 'linear', once: true }, p => {
  const c = read(vec2(p.cell + 0.5))
  let sum = vec3(0)
  let weight = 0
  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < 5; i++) {
      const n = read(vec2(p.cell + vec2(i - 1.5, j - 1.5)))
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
  let sum = vec2(detail.sample(brightAt(vec2(a.x, a.y))).rg * (w.x * w.y))
  sum = vec2(sum + detail.sample(brightAt(vec2(b.x, a.y))).rg * (w.z * w.y))
  sum = vec2(sum + detail.sample(brightAt(vec2(c.x, a.y))).rg * (w3.x * w.y))
  sum = vec2(sum + detail.sample(brightAt(vec2(a.x, b.y))).rg * (w.x * w.w))
  sum = vec2(sum + detail.sample(brightAt(vec2(b.x, b.y))).rg * (w.z * w.w))
  sum = vec2(sum + detail.sample(brightAt(vec2(c.x, b.y))).rg * (w3.x * w.w))
  sum = vec2(sum + detail.sample(brightAt(vec2(a.x, c.y))).rg * (w.x * w3.y))
  sum = vec2(sum + detail.sample(brightAt(vec2(b.x, c.y))).rg * (w.z * w3.y))
  sum = vec2(sum + detail.sample(brightAt(vec2(c.x, c.y))).rg * (w3.x * w3.y))
  const e = added(sum)
  // The colour's, on its grid of two texels a cell, kept inside each plane.
  const k = clamp(vec2(at * FC), vec2(0.5), vec2(CW - 0.5, CH - 0.5))
  const blue = added(vec2(detail.sample(vec2(k.x / DW, k.y / HT)).rg))
  const red = added(vec2(detail.sample(vec2((k.x + CW) / DW, k.y / HT)).rg))
  return vec4(clamp(vec3(s + vec3(e + red, e - (0.2126 * red + 0.0722 * blue) / 0.7152, e + blue)), vec3(0), vec3(1)), 1)
})

/** Where the bytes end (the stars sit at the end): the glyphs' or the Braille's. */
function endBits(): number {
  return mix(NBITS, GBITS, glyphMode())
}

/** For each row of the stars' grid (across, from the top): its first star (x) and how many it has (y). */
const starRows: Buffer = buffer({ size: [SH, 1], float: 32, filter: 'nearest', once: true }, p => {
  const counts = endBits() - bitsAt(STAR_COUNT, 11) * STAR_BITS - SH * 4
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
  const pos = endBits() - (p.cell.x + 1) * STAR_BITS
  const r = bitsAt(pos + 14, 4)
  const g = bitsAt(pos + 18, 4)
  const b = bitsAt(pos + 22, 4)
  const real = step(p.cell.x + 0.5, bitsAt(STAR_COUNT, 11)) * fineAt(pos) * fineAt(pos + STAR_BITS - 1) * trusted()
  return vec4((bitsAt(pos, 12) + 0.5) / 4, (row * 4 + bitsAt(pos + 12, 2) + 0.5) / 4, (r * 256 + g * 16 + b) * real, 0.2 + 0.15 * bitsAt(pos + 26, 2))
})

/** For each texel of the stars' grid (y up): 1 + the star whose centre is in it, else 0, as two bytes (r the high one). The converter keeps one a texel. */
const starGrid: Buffer = buffer({ size: [SW, SH], filter: 'nearest', once: true }, p => {
  const row = starRows.at(vec2(SH - 1 - p.cell.y, 0))
  let found = 0
  for (let k = 0; k < ROW_STARS; k++) {
    const s = starList.at(vec2(row.x + k, 0))
    found = max(found, step(k + 0.5, row.y) * (1 - step(0.5, abs(floor(s.x) - p.cell.x))) * (row.x + k + 1))
  }
  return vec4(over(found, 256) / 255, (found - over(found, 256) * 256) / 255, 0, 1)
})

/**
 * The photo sharpened (an unsharp mask a texel of the brightness wide), as an editor sharpens an enlargement: the
 * edges the detail carries read crisp instead of soft. How hard is the converter's fit to the photo, as the screen
 * shows it (0.05 for a space photo, 0.4 for a landscape photo); a drawing made before it holds 0, and a head that did
 * not read back counts as one: those get 0.4. Then the stars, each a small round glow drawn at the screen's own
 * sharpness, from the texels around (5 x 5: a star has faded to nothing two texels out). Once, so it costs nothing a
 * frame. Its alpha keeps the brightness's fine detail (less its neighbours', a half for none), for sharpAt.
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
      const cell = vec2(floor(vec2(starGrid.at(vec2(floor(d) + vec2(i - 2, j - 2))).rg) * 255 + 0.5))
      const id = cell.x * 256 + cell.y
      const s = starList.at(vec2(max(id - 1, 0), 0))
      const off = vec2(vec2(s.xy) - here)
      const r = over(s.z, 256)
      const g = over(s.z - r * 256, 16)
      const b = s.z - r * 256 - g * 16
      light = vec3(light + vec3(r * r, g * g, b * b) * ((1 / 225) * exp(-dot(off, off) / (2 * s.w * s.w)) * step(0.5, id)))
    }
  }
  const fine = dot(vec3(c - near * 0.25), vec3(0.2126, 0.7152, 0.0722))
  const fit = bitsAt(SHARP, 8) * trusted()
  const k = fit < 0.5 ? 0.4 : fit / 128
  return vec4(clamp(vec3(c * (1 + k) - near * (k * 0.25) + light), vec3(0), vec3(1)), clamp(fine + 0.5, 0, 1))
})

/** A number from 0 to 1 for n, the same every frame. */
const hash = (n: number): number => fract(sin(n * 91.73 + 7.1) * 43758.5453)

/** The eased pointer, or the latest press (aim's texel 0 or 1, in points, y up), in photo pixels, y down. */
function photoPoint(p: vec2): vec2 {
  const u = vec2(vec2(p / size - 0.5) / ZOOM + 0.5)
  return vec2(u.x * 1920, (1 - u.y) * 1080)
}

/**
 * Gull i this frame, in photo pixels (1920 x 1080, y down). `at`: xy its body, z half its wingspan, w how faint it
 * is (far gulls take on the sky's colour a little). `pose`: its arm's and hand's slopes (up positive, in half spans),
 * how far out its wrist is, and how far it banks. They fly right to left in three loose groups, near, middle and far:
 * the nearer bigger, darker and faster, each gull trailing its group at its own place and wandering a little. Each
 * flaps in bursts and glides between them; its wrists lead the upstroke and its hands fold, its wings straighten and
 * curve down on the downstroke, its body bobbing against them, gaining height while it flaps and losing it gliding.
 * They veer away from the pointer and flap past it; a press startles those near it into a climb. Still under Reduce
 * Motion. One beyond the flock is far off the photo. Every caller works it out inside a loop over i, so the compiler
 * folds the same numbers for all of them (with i read at run time the hash came out otherwise on the graphics card).
 */
function flight(i: number): { at: vec4; pose: vec4 } {
  const t = time * (1 - still)
  const g = i % 3
  const r = floor(i / 3)
  const near = g < 0.5 ? 0.92 : g < 1.5 ? 0.58 : 0.22
  const depth = clamp(near + (hash(i + 5.3) - 0.5) * 0.16, 0, 1)
  const big = 960 * v.flockW
  const s = big * (0.35 + 0.65 * depth)
  const sg = big * (0.35 + 0.65 * near)
  const lead = (1 - fract(t / (g < 0.5 ? 38 : g < 1.5 ? 47 : 58) + (g < 0.5 ? 0.12 : g < 1.5 ? 0.47 : 0.81))) * 2820 - 450
  let x = lead + r * 2.8 * sg + (hash(i + 11.7) - 0.5) * 1.6 * sg + 0.35 * sg * sin(t * 0.37 * (1 + hash(i + 2.9)) + 6.28 * hash(i + 3.1))
  let y = 1080 * (v.flockY + v.flockH * (g < 0.5 ? -0.55 : g < 1.5 ? 0.55 : -0.05)) + (hash(i + 17.3) * 2 - 1) * 1.3 * sg + 0.3 * sg * sin(t * 0.29 * (1 + hash(i + 4.4)) + 6.28 * hash(i + 6.6))
  // Bursts of flapping (the first 40% of its own cycle of 4.5 to 7.5 s), then a glide.
  const u = fract(t / (4.5 + 3 * hash(i + 8.8)) + hash(i + 9.9))
  let flap = smoothstep(0, 0.06, u) * (1 - smoothstep(0.39, 0.45, u))
  // The pointer, eased, pushes them aside (mostly up or down, so they keep their course) and sets them flapping.
  const a = aim.at(vec2(0))
  const away = vec2(vec2(x, y) - photoPoint(vec2(a.xy)))
  const far = length(away) + 0.001
  const nearPointer = a.z * exp(-(far * far) / 36100)
  x = x + (away.x / far) * 50 * nearPointer
  y = y + (away.y / far) * 120 * nearPointer
  flap = max(flap, nearPointer)
  // A press within about 300 px startles them: they climb and hurry, flapping, and settle over two seconds or so.
  const press = aim.at(vec2(1, 0))
  const fright = press.w * exp(-press.z * 0.9) * (1 - smoothstep(120, 380, length(vec2(vec2(x, y) - photoPoint(vec2(press.xy))))))
  y = y - fright * 90
  x = x - fright * 40
  flap = max(flap, fright)
  // The wing beat, 1.5 (near) to 2 (far) a second, a little quicker when startled: under 3 flashes a second, the
  // app's limit. The downstroke takes 42% of it.
  const w = fract(t * (2 - 0.5 * depth) * (1 + 0.25 * fright) + hash(i + 12.1))
  const beat = w < 0.42 ? (w / 0.42) * 0.5 : 0.5 + ((w - 0.42) / 0.58) * 0.5
  const high = cos(6.2832 * beat)
  const fold = max(0, -sin(6.2832 * beat))
  const arm = mix(-0.5, 0.95, (high + 1) / 2)
  const glide = 0.05 * sin(t * 1.3 + 6.28 * hash(i + 13.3))
  const pose = vec4(mix(0.36 + glide, arm, flap), mix(-0.27, arm * 0.35 - 0.25 - 0.75 * fold, flap), mix(0.42, 0.42 - 0.06 * fold, flap), 0.1 * sin(t * 0.5 * (1 + hash(i + 14.4)) + 6.28 * hash(i + 15.5)))
  y = y + s * (0.07 * high * flap + 0.25 * cos(6.2832 * u))
  const here = i < v.birds - 0.5
  return { at: here ? vec4(x, y, max(s, 1), 0.45 * (1 - depth)) : vec4(-1e5, 0, 1, 0), pose: here ? pose : vec4(0, 0, 0.42, 0) }
}

/**
 * The weather, from fx (backdrop.tsx weatherOf): its kind, 1 rain, 2 snow, 3 petals, 4 fireflies, 5 embers or 6 mist,
 * plus 6 for a light amount or 12 for a heavy one, plus 18 if it comes only while Claude works. sort is the kind, how
 * the amount (0 as usual, 1 light, 2 heavy) and working 1 for only while Claude works.
 */
const sort = (): number => v.fx - 6 * floor((v.fx - 0.5) / 6)
const how = (): number => floor((v.fx - 0.5) / 6) - 3 * floor((v.fx - 0.5) / 18)
const working = (): number => floor((v.fx - 0.5) / 18)

/** For the weather (see weather): rain's number, snow's, petals', fireflies' or embers'. */
const pick = (rain: number, snow: number, petals: number, fireflies: number, embers: number): number =>
  sort() < 1.5 ? rain : sort() < 2.5 ? snow : sort() < 3.5 ? petals : sort() < 4.5 ? fireflies : embers

/**
 * The weather's numbers this frame, aim's texel SKY + `k`, worked out once here rather than at every pixel (see fall):
 * 0 a near cell's width and height and a near one's half width and half height (photo pixels); 1 its speed across and
 * down (pixels a second), how far it sways and how many cells hold one (none for mist); 2 how far past its size it
 * reaches (its glow), how opaque it is, how bright it glows and how soft its edge is; 3 1 for rain, petals, fireflies or
 * embers; 4 its colour, and how thick the mist is (none but for mist); 5 to 7 where each layer's grid has drifted (near
 * to far), wrapped after 256 cells so the numbers stay small. More comes while Claude works; weather that comes only
 * while Claude works follows `busy`, which the app eases, so it sets in and clears gently.
 */
function sky(k: number): vec4 {
  const size = vec4(pick(30, 70, 150, 150, 90), pick(170, 70, 150, 150, 90), pick(0.9, 3.2, 9, 3.4, 2.6), pick(30, 3.2, 5.5, 3.4, 2.6))
  const amount = how() < 0.5 ? 1 : how() < 1.5 ? 0.45 : 1.9
  const shown = working() > 0.5 ? work() : 1
  const share = min(0.95, pick(0.5, 0.5, 0.35, 0.5, 0.45) * amount * (1 + 0.35 * work())) * shown * (sort() < 5.5 ? 1 : 0)
  const move = vec4(pick(-90, 16, 55, 0, 8), pick(1500, 65, 70, 0, -60), pick(0, 13, 30, 24, 12), share)
  const depth = k < 5.5 ? 1 : k < 6.5 ? 0.62 : 0.38
  const span = vec2(vec2(size.xy) * (depth * 256))
  const drift = vec2(vec2(fract(vec2(vec2(move.xy) * (depth * time * (1 - still))) / span)) * span - (k - 5) * 41)
  const kind = vec4(pick(1, 1, 1, 4, 4), pick(0.3, 0.9, 0.95, 0, 0), pick(0, 0, 0, 1.3, 1.5), pick(1, 2, 1, 1, 1))
  const is = vec4(sort() < 1.5 ? 1 : 0, sort() > 2.5 && sort() < 3.5 ? 1 : 0, sort() > 3.5 && sort() < 4.5 ? 1 : 0, sort() > 4.5 && sort() < 5.5 ? 1 : 0)
  const mist = sort() > 5.5 ? 0.5 * (how() < 0.5 ? 1 : how() < 1.5 ? 0.6 : 1.5) * (1 + 0.2 * work()) * shown : 0
  const col = vec4(pick(0.8, 1, 1, 0.86, 1), pick(0.86, 1, 0.8, 1, 0.62), pick(0.95, 1, 0.88, 0.42, 0.26), mist)
  return k < 0.5 ? size : k < 1.5 ? move : k < 2.5 ? kind : k < 3.5 ? is : k < 4.5 ? col : vec4(drift, 0, 0)
}

/**
 * The pointer, in two texels (one pass, so the decoding can have another). Texel 0: xy where the pointer is, eased, in
 * points; z how present it is, 0 to 1, eased in and out. Texel 1, the latest press: xy where, z how long ago, w 1 if
 * there is one. Its ripple alone is drawn, so the picture works out one ripple a pixel rather than one for every
 * pointer, which slower graphics cards paid for in resolution. With FLOCK, the rest of the row holds each gull (see
 * flight), its `at` and then its `pose`, and NONE onward none. Under that row the photo in tiles of TILE pixels,
 * each holding the texels of the first four gulls whose box this frame reaches into it, the near group first (NONE
 * for none): a pixel draws those alone, not the whole flock. With WEATHER, the row from SKY on holds the weather's numbers
 * (see sky). A fifth loses its part there: in 400 frames of 15 gulls,
 * 22 pixels in two frames, a far gull's behind nearer ones.
 */
const aim: Buffer = buffer({ size: [2 + (FLOCK + WEATHER > 0.5 ? 1 : 0) * (1920 / TILE - 2), 1 + FLOCK * (1080 / TILE)], float: 32 }, p => {
  let out = vec4(0, 0, 9, 0)
  if (FLOCK > 0.5 && p.cell.y > 0.5) {
    const mid = vec2(vec2(p.cell.x, p.cell.y - 1) * TILE + TILE / 2)
    out = vec4(NONE)
    for (let j = 0; j < MAX_BIRDS; j++) {
      const i = j < 6 ? j * 3 : j < 11 ? (j - 6) * 3 + 1 : (j - 11) * 3 + 2
      const { at, pose } = flight(i)
      // Its box: the wingtips (the far wing shorter), the head, and up and down its wrists' and tips' heights and
      // the wings' thickness, tilted by the bank.
      const wrist = pose.x * pose.z
      const tip = wrist + pose.y * (1 - pose.z)
      const up = max(max(wrist, tip), 0) + 0.12 + abs(pose.w)
      const down = max(max(-wrist, -tip), 0.07) + 0.12 + abs(pose.w)
      if (abs(mid.x - at.x + 0.1 * at.z) < TILE / 2 + 0.92 * at.z + 1.5 && abs(mid.y - at.y + ((up - down) / 2) * at.z) < TILE / 2 + ((up + down) / 2) * at.z + 1.5) {
        if (out.x > NONE - 0.5) out = vec4(i + 2, NONE, NONE, NONE)
        else if (out.y > NONE - 0.5) out = vec4(out.x, i + 2, NONE, NONE)
        else if (out.z > NONE - 0.5) out = vec4(out.x, out.y, i + 2, NONE)
        else if (out.w > NONE - 0.5) out = vec4(out.x, out.y, out.z, i + 2)
      }
    }
  } else if (p.cell.x < 0.5) {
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
    out = vec4(vec2(mix(from, target, 1 - exp(-dt * 2.5))), mix(was, here, 1 - exp(-dt * 3)), 0)
  } else if (p.cell.x < 1.5) {
    for (const q of pointers) {
      if (q.down > 0.5 && q.age < out.z) out = vec4(vec2(q.at), q.age, 1)
    }
  } else if (WEATHER > 0.5 && p.cell.x > SKY - 0.5) {
    out = sky(p.cell.x - SKY)
  } else if (FLOCK > 0.5) {
    out = vec4(-1e5, 0, 1, 0)
    for (let i = 0; i < MAX_BIRDS; i++) {
      const { at, pose } = flight(i)
      if (abs(p.cell.x - 2 - i) < 0.5) out = at
      if (abs(p.cell.x - 2 - MAX_BIRDS - i) < 0.5) out = pose
    }
  }
  return out
})

/**
 * The finished photo at `uv`. The zoom and the pointer move it by a fraction of a texel, and a bilinear read softens
 * it more the nearer that fraction is to a half: across the zoom the softening came and went every 30 pixels or so,
 * as soft bands down and across the photo. What the read loses is about its fractions' f * (1 - f) of the brightness's
 * fine detail, which crisp keeps in its alpha (measured: 1.5 to 2.2 dB, nearly what a Catmull-Rom read in five gets).
 */
function sharpAt(uv: vec2): vec3 {
  const t = vec2(uv * crisp.size - 0.5)
  const f = vec2(t - floor(t))
  const c = vec4(crisp.sample(uv))
  return vec3(clamp(vec3(c.rgb + (c.a - 0.5) * (f.x * (1 - f.x) + f.y * (1 - f.y))), vec3(0), vec3(1)))
}

/**
 * How much of the pixel at `at` (photo pixels, y down) the gull in aim's texel `texel` covers (see flight), less
 * how faint it is. Seen a little from the side as it flies left: a body with a head forward, and two wings, each an arm
 * out to the wrist and a hand on to the tip, joined in a soft bend, thinning to the tip, the far (right) one shorter.
 * Its edge is drawn a pixel soft.
 */
function gull(at: vec2, texel: number): number {
  const b = aim.at(vec2(texel, 0))
  const c = aim.at(vec2(texel + MAX_BIRDS, 0))
  const inv = 1 / b.z
  const dx = (at.x - b.x) * inv
  const dy = (at.y - b.y) * inv - c.w * dx
  const out = dx > 0 ? dx * 1.25 : -dx
  const k = out - c.z
  const bend = 0.5 * (k + sqrt(k * k + 0.0025))
  const middle = -(c.x * out + (c.y - c.x) * bend)
  const slope = mix(c.x, c.y, clamp(k * 20 + 0.5, 0, 1))
  // Thicker where it slopes, as a vertical cut through it is (1 + 0.4 s^2 for sqrt(1 + s^2), within 2% to s = 1).
  const half = (0.075 - 0.07 * out) * (1 + 0.4 * slope * slope)
  const wing = min((half - abs(dy - middle)) * b.z + 0.5, (1 - out) * b.z + 0.5)
  // The body and head by their squared distance, which near the edge is twice the distance less one (no root).
  const e = vec2((dx + 0.03) * 4.762, (dy - 0.005) * 16.67)
  const body = (1 - dot(e, e)) * 0.03 * b.z + 0.5
  const h = vec2(dx + 0.2, dy + 0.03)
  const head = (0.0023 - dot(h, h)) * 10.4 * b.z + 0.5
  return clamp(max(wing, max(body, head)), 0, 1) * (1 - b.w)
}

/** The flock over the photo at `uv`: the gulls its tile holds (see aim). */
function flock(uv: vec2, base: vec3): vec3 {
  const at = vec2(uv.x * 1920, (1 - uv.y) * 1080)
  const r = floor(v.ink / 128)
  const g = floor((v.ink - r * 128) / 8)
  const ink = vec3(r / 7, g / 15, (v.ink - r * 128 - g * 8) / 7)
  const tile = aim.at(vec2(floor(at.x / TILE), max(floor(at.y / TILE), 0) + 1))
  const cover = max(max(gull(at, tile.x), gull(at, tile.y)), max(gull(at, tile.z), gull(at, tile.w)))
  return vec3(mix(base, ink, cover))
}

/**
 * One layer of the weather at `at` (photo pixels, y down) at time `t`, `depth` 1 near to 0.38 far (smaller, slower,
 * fainter): how much a drop, flake or petal covers the pixel (x), and how bright a firefly's or ember's glow is (y).
 * Each cell of a grid that drifts with the weather (`drift`, see sky) holds one or none, somewhere of its own in the
 * cell, swaying, and stays inside it, so no neighbour need be looked at. `size`, `move`, `kind` and `is` are sky's
 * texels 0 to 3. Worked out cheaply: a slower graphics card pays for every pixel of it.
 */
function fall(at: vec2, depth: number, seed: number, t: number, size: vec4, move: vec4, kind: vec4, is: vec4, drift: vec4): vec2 {
  const cell = vec2(vec2(size.xy) * depth)
  const q = vec2(at - vec2(drift.xy))
  const n = vec2(floor(q / cell))
  const c = vec2(n - floor(n / 256) * 256)
  const h = hash(c.x * 0.618 + c.y * 7.31 + seed * 3.97)
  const h2 = fract(h * 37.3)
  const h3 = fract(h * 91.7)
  const r = vec2(vec2(size.zw) * depth)
  const reach = vec2(r * kind.x + move.z * depth + 2)
  const mid = vec2(vec2(n + 0.5) * cell + vec2(vec2(h2, h3) - 0.5) * vec2(cell - reach * 2))
  // It sways (a firefly wanders up and down too); a petal turns edge on at the end of each sway.
  const sway = sin(t * (0.5 + 0.6 * h3) + 6.2832 * h2)
  const wander = abs(fract(t * (0.3 + 0.3 * h2) + h3) * 2 - 1) * 2 - 1
  const local = vec2(q - vec2(mid.x + move.z * depth * sway, mid.y + is.z * move.z * depth * wander))
  // Rain slants with its wind; each petal lies at its own angle.
  const tilt = vec2(mix(vec2(1, 0), normalize(vec2(h2 - 0.5, h3 - 0.5 + 0.001)), is.y))
  const lx = local.x + local.y * 0.06 * is.x
  const e = vec2((lx * tilt.x + local.y * tilt.y) / r.x, (local.y * tilt.x - lx * tilt.y) / (r.y * (1 - 0.55 * is.y * abs(sway))))
  const d2 = dot(e, e)
  const solid = clamp(0.5 + (1 - d2) * (0.5 * min(r.x, r.y) / kind.w), 0, 1)
  const glow = max(1 / (1 + 2 * d2) - 0.03, 0)
  const on = h < move.w ? 1 : 0
  // Fireflies blink, low over the ground; embers flicker, thick near the bottom and thinning as they rise.
  const f = sin(t * (0.7 + 8 * is.w) * (1 + 0.6 * h3) + 6.2832 * h2)
  const down = at.y / 1080
  const blink = is.z * smoothstep(-0.3, 0.8, f) * smoothstep(0.15, 0.55, down) + is.w * (0.65 + 0.35 * f) * smoothstep(0.05, 0.85, down)
  return vec2(solid * kind.y * (0.5 + 0.5 * depth) * on, glow * blink * kind.z * (0.45 + 0.55 * depth) * on)
}

/** 0 to 1, smooth, for `p` (y down), the same every frame; it repeats every 64 across, so it can drift forever. */
function smooth(p: vec2): number {
  const i = vec2(floor(p))
  const f = vec2(p - i)
  const u = vec2(f * f * (vec2(3) - f * 2))
  const x0 = i.x - floor(i.x / 64) * 64
  const x1 = x0 + 1 - floor((x0 + 1) / 64) * 64
  const y = i.y * 57
  return mix(mix(hash(x0 + y), hash(x1 + y), u.x), mix(hash(x0 + y + 57), hash(x1 + y + 57), u.x), u.y)
}

/**
 * The weather over the photo at `uv`, from the drawing's data-weather (backdrop.tsx weatherOf passes it as fx): 1
 * rain, 2 snow, 3 petals, 4 fireflies, 5 embers, 6 mist (see sort for its amount, and weather only while Claude works).
 * Three layers of falling things, near to far, or mist drifting low over the ground. The pointer (`a`, aim's texel 0)
 * parts it, and it moves with the photo's own ripple. More falls while Claude works. Still under Reduce Motion. Drawn
 * over the photo and its gulls.
 */
function weather(uv: vec2, base: vec3, a: vec4): vec3 {
  const t = time * (1 - still)
  const plain = vec2(uv.x * 1920, (1 - uv.y) * 1080)
  const away = vec2(plain - photoPoint(vec2(a.xy)))
  const at = vec2(plain - away * (0.35 * a.z * exp(-dot(away, away) / 22500)))
  const size = aim.at(vec2(SKY, 0))
  const move = aim.at(vec2(SKY + 1, 0))
  const kind = aim.at(vec2(SKY + 2, 0))
  const is = aim.at(vec2(SKY + 3, 0))
  const tint = aim.at(vec2(SKY + 4, 0))
  const col = vec3(tint.rgb)
  const near = fall(at, 1, 0, t, size, move, kind, is, aim.at(vec2(SKY + 5, 0)))
  const middle = fall(at, 0.62, 1, t, size, move, kind, is, aim.at(vec2(SKY + 6, 0)))
  const far = fall(at, 0.38, 2, t, size, move, kind, is, aim.at(vec2(SKY + 7, 0)))
  const cover = 1 - (1 - near.x) * (1 - middle.x) * (1 - far.x)
  const lit = vec3(mix(base, col, cover) + col * (near.y + middle.y + far.y))
  // Mist: one smooth noise drifting across, warped by a slow wave so it doesn't look like a grid.
  const p = vec2(at.x / 420 + fract((t * 0.02) / 64) * 64, at.y / 230 + 0.6 * sin(at.x / 300 + t * 0.07))
  const fog = smoothstep(0.3, 0.85, smooth(p)) * smoothstep(0.2, 0.95, at.y / 1080) * tint.w
  return vec3(clamp(vec3(mix(lit, vec3(0.78, 0.8, 0.84), fog)), vec3(0), vec3(1)))
}

/** The quality as the whole number it is (2 to 4 here): the sun rides in q's fraction. */
const level = (): number => floor(v.q + 0.01)

/**
 * How high the sun is where the person lives, 1 by day (12° or more up) to -1 by night (12° or more down): backdrop.tsx
 * adds 0.45 x (1 - sun) to q while day and night is on (sun.ts withSun), and nothing while it is off.
 */
const sun = (): number => clamp(1 - (v.q - level()) / 0.45, -1, 1)

/**
 * The photo at the time of day: warmer while the sun is low (the sky most), then cooler, darker and paler into the night,
 * its bright parts (lit windows, a moon) keeping more of their light, with a few stars twinkling where the sky is dark
 * and blue; the same back at dawn. By day nothing is worked out, so the photo stays exactly as it is. u is the place in
 * the window, y up; at in pixels.
 */
const daylight = (c: vec3, u: vec2, at: vec2): vec3 => {
  const s = sun()
  let out = c
  if (s < 0.99) {
    const night = 1 - smoothstep(-0.9, 0.1, s)
    const gold = smoothstep(-0.4, 0.05, s) * (1 - smoothstep(0.2, 0.9, s))
    const lum = dot(c, vec3(0.2126, 0.7152, 0.0722))
    const warm = vec3(mix(c, c * vec3(1.14, 0.93, 0.74) + vec3(0.035, 0.01, 0), gold * (0.6 + 0.4 * u.y)))
    const dim = vec3(vec3(mix(vec3(lum), warm, 0.55)) * vec3(0.72, 0.84, 1.12) * (0.36 + 0.22 * lum))
    out = vec3(mix(warm, dim, night))
    if (night > 0.05 && u.y > 0.45) {
      // One star at most in each 26-pixel cell, in one cell of ten, where the night sky is dark and blue.
      const cell = vec2(floor(at / 26))
      const h = hash(cell.x * 0.37 + cell.y * 1.91)
      const spot = vec2(vec2(cell + vec2(0.2 + 0.6 * fract(h * 13.1), 0.2 + 0.6 * fract(h * 29.7))) * 26)
      const twinkle = 0.55 + 0.45 * sin(time * (1.3 + 2.1 * h) + 40 * h)
      const sky = smoothstep(0.45, 0.7, u.y) * step(out.r, out.b + 0.02) * (1 - smoothstep(0.18, 0.38, dot(out, vec3(0.2126, 0.7152, 0.0722))))
      const star = step(0.9, h) * smoothstep(1.6, 0.3, length(at - spot)) * twinkle * sky * night
      out = vec3(out + vec3(0.85, 0.9, 1) * star)
    }
  }
  return out
}

export default shader({
  fps: 30,
  passes: [
    rise,
    glyphs,
    good,
    words,
    lut,
    steps,
    jump4,
    jump16,
    far,
    mid,
    anchors,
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
    picture(p => {
      const at = p.point
      const a = aim.at(vec2(0))
      const u = vec2(at / size)
      // Seen through glass: the pointer's offset from the middle shifts the photo, the near (lower) part most.
      const off = vec2(vec2(vec2(a.xy) - size * 0.5) / size) * a.z
      const near = mix(1, 0.35, u.y)
      let push = vec2(off * (-18 * near))
      // A breeze through the lower part while Claude works.
      push = vec2(push + vec2(sin(at.y / 37 + time * 1.7) + 0.5 * sin(at.x / 83 + time * 1.1), 0) * (2.2 * work() * smoothstep(0.75, 0.1, u.y)))
      // A ripple from the latest press.
      const r = aim.at(vec2(1, 0))
      const away = vec2(at - vec2(r.xy))
      const edge = length(away) - r.z * 380
      const wave = sin(edge * 0.05) * exp(-(edge * edge) / 2000) * exp(-r.z * 2.5) * (1 - smoothstep(0.8, 1.2, r.z)) * r.w
      push = vec2(push + vec2(normalize(vec2(away + 0.001))) * (wave * 12))
      push = vec2(clamp(push, vec2(-25), vec2(25)))
      const uv = vec2(vec2(u - 0.5) / ZOOM + 0.5 + push / size)
      // A soft light where the pointer is (High up).
      const d = vec2(at - vec2(a.xy))
      const lit = exp(-dot(d, d) / (2 * 170 * 170)) * a.z * 0.08 * step(2.5, level())
      const lens = vec3(sharpAt(uv) * (1 + lit))
      const birds = vec3(FLOCK > 0.5 && v.birds > 0.5 ? flock(uv, lens) : lens)
      return vec4(needs(daylight(vec3(WEATHER > 0.5 && v.fx > 0.5 ? weather(uv, birds, a) : birds), u, at), p.uv), 1)
    }),
  ],
})
