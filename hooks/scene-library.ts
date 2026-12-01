// cccustomized ccc43086532dc64
import type { BgGroup, LookBackdrop } from '../types'
import { type Kit, sceneKit, twice } from './scene-kit'

// The background library: slow scenes the person browses in the studio, plus two still grounds the app draws
// itself in the theme's colours. Rules every scene keeps (tests hold them): slow (10 s a cycle or more), nothing
// flashing, a light version, finished when held still, seamless loops, names prefixed with the scene's id, and
// subjects kept off the centre and the foot, where the words and the message box sit.

/** `shader`: a Live background's file in hooks/shaders (without .ts), which the Backdrop hook names. */
export type BgEntry = { id: string; name: string; group: BgGroup; alt: string; backdrop: LookBackdrop; svg: string; shader?: string }

export const BG_GROUPS: [BgGroup, string][] = [
  ['live', 'Live'],
  ['nature', 'Nature'],
  ['space', 'Space'],
  ['cozy', 'Cozy'],
  ['abstract', 'Abstract'],
  ['retro', 'Retro'],
  ['still', 'Still'],
]

// ── Shared parts ────────────────────────────────────────────────────────────────────────────────────

const ALT = 'ease-in-out infinite alternate'

/** A top-to-bottom sky gradient and the rect it fills. */
const sky = (k: Kit, top = 'sky0', bottom = 'sky1') => ({
  defs: `<linearGradient ${k.id('sky')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" ${k.s(top)}/><stop offset="1" ${k.s(bottom)}/></linearGradient>`,
  body: `<rect width="1600" height="1000" fill="${k.url('sky')}"/>`,
})

/** A soft round glow in one colour: strong in the middle, gone at the edge. */
const glow = (k: Kit, name: string, role: string, strength: number, mid?: number) =>
  `<radialGradient ${k.id(name)}><stop offset="0" ${k.s(role)} stop-opacity="${strength}"/>` +
  (mid === undefined ? '' : `<stop offset="0.6" ${k.s(role)} stop-opacity="${mid}"/>`) +
  `<stop offset="1" ${k.s(role)} stop-opacity="0"/></radialGradient>`

/** Rules that let a class turn about its own middle. */
const ownMiddle = (k: Kit, ...classes: string[]) => `${classes.map(c => `.${k.n(c)}`).join(',')}{transform-box:fill-box;transform-origin:center}`

/** A sprinkling of small static stars in one role. */
const starDots = (k: Kit, count: number, area: [number, number, number, number], size: [number, number]) => {
  let out = ''
  for (let i = 0; i < count; i++) out += `<circle cx="${k.between(area[0], area[2])}" cy="${k.between(area[1], area[3])}" r="${k.between(size[0], size[1])}"/>`
  return out
}

// ── Nature ──────────────────────────────────────────────────────────────────────────────────────────

function aurora(id = 'aurora'): string {
  const k = sceneKit(
    id,
    {
      dark: { sky0: '#0b1026', sky1: '#1a2340', a: '#3ee8b5', b: '#57c7ff', c: '#7b6cff', star: '#e8ecff' },
      light: { sky0: '#dfe6f5', sky1: '#f2f4fb', a: '#2fbf93', b: '#4a8ff0', c: '#8a7cf0', star: '#8a94c0' },
    },
    11,
  )
  const s = sky(k)
  const stars = [[120, 90, 2], [260, 210, 1.5], [420, 60, 2], [1180, 80, 1.5], [1330, 190, 2], [1500, 110, 1.5], [90, 420, 1.5], [1540, 460, 1.5]]
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`)
    .join('')
  const defs =
    s.defs +
    `<linearGradient ${k.id('band-a')} x1="0" y1="0" x2="1" y2="0"><stop offset="0" ${k.s('a')} stop-opacity="0"/><stop offset="0.5" ${k.s('a')} stop-opacity="0.5"/><stop offset="1" ${k.s('c')} stop-opacity="0"/></linearGradient>` +
    `<linearGradient ${k.id('band-b')} x1="0" y1="0" x2="1" y2="0"><stop offset="0" ${k.s('c')} stop-opacity="0"/><stop offset="0.6" ${k.s('b')} stop-opacity="0.4"/><stop offset="1" ${k.s('a')} stop-opacity="0"/></linearGradient>` +
    `<filter ${k.id('soft')} x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="30"/></filter>`
  const rules =
    k.move('sway-a', 'translateX(-60px)', 'translateX(80px)') +
    k.move('sway-b', 'translateX(70px)', 'translateX(-90px)') +
    k.fade('glow', 0.35, 0.75) +
    k.play('drift-a', 'sway-a', 46, ALT) +
    k.play('drift-b', 'sway-b', 61, ALT) +
    k.play('twinkle', 'glow', 23, ALT) +
    `.${k.n('stars')}{opacity:0.55}@media (prefers-color-scheme: light){.${k.n('bands')}{opacity:0.6}.${k.n('stars')}{opacity:0.35}}`
  const body =
    s.body +
    `<g ${k.c('stars')}><g ${k.f('star', 'twinkle')}>${stars}</g></g>` +
    `<g ${k.c('bands')} filter="${k.url('soft')}">` +
    `<path ${k.c('drift-a')} fill="${k.url('band-a')}" d="M-100 260 C 200 120, 420 330, 700 210 S 1200 120, 1700 260 L 1700 330 C 1300 220, 1000 380, 700 300 S 200 230, -100 340 Z"/>` +
    `<path ${k.c('drift-b')} fill="${k.url('band-b')}" d="M-100 150 C 260 60, 520 220, 820 140 S 1320 40, 1700 160 L 1700 210 C 1320 110, 1000 260, 760 200 S 260 130, -100 220 Z"/>` +
    `</g>`
  return k.svg(rules, defs, body)
}

/** `more` adds to the drawing, in this scene's colours (a live tide's frozen ripple). */
function tide(id = 'tide', more: (k: Kit) => string = () => ''): string {
  const k = sceneKit(
    id,
    {
      dark: { sky0: '#0c1d2a', sky1: '#12303f', line: '#7fd3e6', deep: '#4aa6c4' },
      light: { sky0: '#e4f0f4', sky1: '#f4f9fb', line: '#3c8fab', deep: '#5aa9c2' },
    },
    12,
  )
  const s = sky(k)
  const wave = (role: string, d: string) => `<path ${k.k(role, 'line', ...(role === 'deep' ? ['deep'] : []))} d="${d}"/>`
  const rules =
    `.${k.n('line')}{fill:none;stroke-width:2;stroke-linecap:round;opacity:0.3}.${k.n('deep')}{opacity:0.24}` +
    `@media (prefers-color-scheme: light){.${k.n('line')}{opacity:0.26}.${k.n('deep')}{opacity:0.2}}` +
    k.move('roll-a', 'translateX(-80px)', 'translateX(60px)') +
    k.move('roll-b', 'translateX(70px)', 'translateX(-70px)') +
    k.play('roll-1', 'roll-a', 38, ALT) +
    k.play('roll-2', 'roll-b', 52, ALT) +
    k.play('roll-3', 'roll-a', 67, ALT)
  const body =
    s.body +
    `<g ${k.c('roll-1')}>${wave('line', 'M-100 120 Q 100 90 300 120 T 700 120 T 1100 120 T 1500 120 T 1900 120')}${wave('deep', 'M-100 170 Q 100 140 300 170 T 700 170 T 1100 170 T 1500 170 T 1900 170')}</g>` +
    `<g ${k.c('roll-2')}>${wave('line', 'M-100 230 Q 120 200 340 230 T 780 230 T 1220 230 T 1660 230 T 2100 230')}${wave('deep', 'M-100 290 Q 120 260 340 290 T 780 290 T 1220 290 T 1660 290 T 2100 290')}</g>` +
    `<g ${k.c('roll-3')}>${wave('deep', 'M-100 60 Q 140 35 380 60 T 860 60 T 1340 60 T 1820 60')}</g>` +
    more(k)
  return k.svg(rules, s.defs, body)
}

function rain(): string {
  const k = sceneKit(
    'rain',
    { dark: { sky0: '#0f151e', sky1: '#1c2634', drop: '#a9c1da' }, light: { sky0: '#dce4ec', sky1: '#eef2f6', drop: '#4a6a8e' } },
    21,
  )
  const s = sky(k)
  const layer = (count: number, length: [number, number], width: number, opacity: number, n: number) => {
    let lines = ''
    for (let i = 0; i < count; i++) {
      const x = k.int(0, 1600)
      const y = k.int(0, 1000)
      lines += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + k.int(length[0], length[1])}"/>`
    }
    return `<g ${k.k('drop', `fall-${n}`)} stroke-width="${width}" stroke-linecap="round" opacity="${opacity}">${twice(lines, 0, -1000)}</g>`
  }
  const rules = k.move('fall', 'translateY(0px)', 'translateY(1000px)') + k.play('fall-1', 'fall', 30) + k.play('fall-2', 'fall', 20) + k.play('fall-3', 'fall', 13)
  return k.svg(rules, s.defs, s.body + layer(46, [16, 26], 1.2, 0.3, 1) + layer(30, [26, 40], 1.6, 0.42, 2) + layer(16, [40, 62], 2.2, 0.55, 3))
}

function snow(id = 'snow'): string {
  const k = sceneKit(
    id,
    {
      dark: { sky0: '#0c1525', sky1: '#1b2a40', flake: '#eef4ff', moon: '#dfe8ff' },
      light: { sky0: '#e3ecf6', sky1: '#f5f8fc', flake: '#7d97b8', moon: '#ffffff' },
    },
    22,
  )
  const s = sky(k)
  const layer = (count: number, size: [number, number], opacity: number, n: number) => {
    let flakes = ''
    for (let i = 0; i < count; i++) flakes += `<g ${k.c(`sw-${k.int(1, 3)}`)}><circle cx="${k.int(0, 1600)}" cy="${k.int(0, 1000)}" r="${k.between(size[0], size[1])}"/></g>`
    return `<g ${k.f('flake', `fall-${n}`)} opacity="${opacity}">${twice(flakes, 0, -1000)}</g>`
  }
  const rules =
    k.move('fall', 'translateY(0px)', 'translateY(1000px)') +
    k.move('sway', 'translateX(-14px)', 'translateX(14px)') +
    k.play('fall-1', 'fall', 80) +
    k.play('fall-2', 'fall', 55) +
    k.play('fall-3', 'fall', 36) +
    k.play('sw-1', 'sway', 11, ALT) +
    k.play('sw-2', 'sway', 14, ALT) +
    k.play('sw-3', 'sway', 17, ALT)
  const body = s.body + `<circle cx="220" cy="160" r="240" fill="${k.url('moon')}"/>` + layer(34, [1.4, 2.4], 0.55, 1) + layer(22, [2.4, 3.6], 0.75, 2) + layer(12, [3.6, 5], 0.9, 3)
  return k.svg(rules, s.defs + glow(k, 'moon', 'moon', 0.35), body)
}

function fireflies(id = 'fireflies'): string {
  const k = sceneKit(
    id,
    {
      dark: { sky0: '#06110b', sky1: '#0f2117', glow: '#f6e27a', grass: '#123a22' },
      light: { sky0: '#e8f2e3', sky1: '#f4f9f0', glow: '#c98a00', grass: '#9fc191' },
    },
    23,
  )
  const s = sky(k)
  let flies = ''
  for (let i = 0; i < 28; i++) {
    flies +=
      `<g transform="translate(${k.int(40, 1560)} ${k.int(80, 900)})"><g ${k.c(`w-${k.int(1, 4)}`)}>` +
      `<g ${k.c(`b-${k.int(1, 3)}`)}><circle r="${k.between(12, 20)}" fill="${k.url('dot')}"/><circle ${k.f('glow')} r="2.2"/></g></g></g>`
  }
  const blades = (from: number, to: number) => {
    let out = ''
    for (let i = 0; i < 14; i++) {
      const x = k.int(from, to)
      const h = k.int(80, 220)
      out += `<path d="M${x} 1000 Q${x + k.int(-20, 20)} ${1000 - h / 2} ${x + k.int(-30, 30)} ${1000 - h} L${x + 7} 1000 Z"/>`
    }
    return out
  }
  const rules =
    k.move('wander-a', 'translate(0px,0px)', 'translate(40px,-30px)') +
    k.move('wander-b', 'translate(0px,0px)', 'translate(-35px,25px)') +
    k.move('wander-c', 'translate(0px,0px)', 'translate(25px,35px)') +
    k.move('wander-d', 'translate(0px,0px)', 'translate(-30px,-40px)') +
    k.fade('blink', 0.15, 1) +
    k.play('w-1', 'wander-a', 19, ALT) +
    k.play('w-2', 'wander-b', 23, ALT) +
    k.play('w-3', 'wander-c', 29, ALT) +
    k.play('w-4', 'wander-d', 17, ALT) +
    k.play('b-1', 'blink', 10, ALT) +
    k.play('b-2', 'blink', 13, ALT) +
    k.play('b-3', 'blink', 17, ALT)
  return k.svg(rules, s.defs + glow(k, 'dot', 'glow', 1), s.body + flies + `<g ${k.f('grass')}>${blades(0, 260)}${blades(1340, 1600)}</g>`)
}

function clouds(): string {
  const k = sceneKit(
    'clouds',
    {
      dark: { sky0: '#0e1730', sky1: '#26365c', cloud: '#3b4c74', moon: '#f1eedc' },
      light: { sky0: '#8cc4ef', sky1: '#d9edfb', cloud: '#ffffff', moon: '#fff3c0' },
    },
    24,
  )
  const s = sky(k)
  const puff = (x: number, y: number, scale: number) =>
    `<g transform="translate(${x} ${y}) scale(${scale})"><rect x="-90" y="0" width="200" height="40" rx="20"/><circle cx="-40" cy="0" r="38"/><circle cx="10" cy="-18" r="50"/><circle cx="62" cy="2" r="34"/></g>`
  const layer = (count: number, rows: [number, number], scale: [number, number], opacity: number, n: number) => {
    let items = ''
    for (let i = 0; i < count; i++) items += puff(Math.round((i + 0.5) * (1600 / count) + k.int(-60, 60)), k.int(rows[0], rows[1]), k.between(scale[0], scale[1]))
    return `<g ${k.f('cloud', `pan-${n}`)} opacity="${opacity}">${twice(items, -1600, 0)}</g>`
  }
  const rules = k.move('pan', 'translateX(0px)', 'translateX(1600px)') + k.play('pan-1', 'pan', 170) + k.play('pan-2', 'pan', 115)
  const body =
    s.body +
    `<circle cx="1380" cy="150" r="160" fill="${k.url('halo')}"/><circle ${k.f('moon')} cx="1380" cy="150" r="46"/>` +
    layer(6, [60, 260], [0.5, 0.8], 0.45, 1) +
    layer(5, [150, 420], [0.9, 1.3], 0.75, 2)
  return k.svg(rules, s.defs + glow(k, 'halo', 'moon', 0.4), body)
}

function dunes(): string {
  const k = sceneKit(
    'dunes',
    {
      dark: { sky0: '#1c1430', sky1: '#4b2f50', sun: '#f6c28b', d1: '#3b2541', d2: '#2a1931', d3: '#1b1023' },
      light: { sky0: '#f6d7ae', sky1: '#fbeedc', sun: '#fff3d6', d1: '#e6b789', d2: '#d49b69', d3: '#bf8150' },
    },
    25,
  )
  const s = sky(k)
  // A ridge that repeats every `period`, so moving it one period loops with no seam.
  const ridge = (base: number, amp: number, period: number, role: string, n: number) => {
    const points: string[] = []
    for (let x = 0; x <= 1600 + 2 * period; x += 40) {
      const t = (2 * Math.PI * x) / period
      points.push(`${x} ${Math.round(base - amp * (0.55 + 0.35 * Math.sin(t) + 0.1 * Math.sin(2 * t + 1)))}`)
    }
    return `<path ${k.f(role, `pan-${n}`)} d="M0 1000 L${points.join(' L')} L${1600 + 2 * period} 1000 Z"/>`
  }
  const rules =
    k.move('step-800', 'translateX(0px)', 'translateX(-800px)') +
    k.move('step-1000', 'translateX(0px)', 'translateX(-1000px)') +
    k.play('pan-1', 'step-800', 160) +
    k.play('pan-2', 'step-1000', 110) +
    k.play('pan-3', 'step-800', 75)
  const body =
    s.body +
    `<circle cx="300" cy="250" r="210" fill="${k.url('halo')}"/><circle ${k.f('sun')} cx="300" cy="250" r="70"/>` +
    ridge(600, 60, 800, 'd1', 1) +
    ridge(720, 70, 1000, 'd2', 2) +
    ridge(860, 60, 800, 'd3', 3)
  return k.svg(rules, s.defs + glow(k, 'halo', 'sun', 0.45), body)
}

/** Shapes that fall, sway and turn: petals, leaves. */
function fallers(
  id: string,
  palette: { dark: Record<string, string>; light: Record<string, string> },
  seed: number,
  shape: string,
  colours: string[],
  layers: { count: number; scale: [number, number]; opacity: number; seconds: number }[],
): string {
  const k = sceneKit(id, palette, seed)
  const s = sky(k)
  const body = layers
    .map(({ count, scale, opacity, seconds }, i) => {
      let items = ''
      for (let j = 0; j < count; j++) {
        items +=
          `<g transform="translate(${k.int(0, 1600)} ${k.int(0, 1000)}) scale(${k.between(scale[0], scale[1])})">` +
          `<g ${k.c(`sw-${k.int(1, 3)}`)}><path d="${shape}" ${k.f(k.pick(colours), `sp-${k.int(1, 3)}`)}/></g></g>`
      }
      return `<g ${k.c(`fall-${i + 1}`)} opacity="${opacity}">${twice(items, 0, -1000)}</g>`
    })
    .join('')
  const rules =
    ownMiddle(k, 'sp-1', 'sp-2', 'sp-3') +
    k.move('fall', 'translateY(0px)', 'translateY(1000px)') +
    k.move('sway', 'translateX(-26px)', 'translateX(26px)') +
    k.move('spin', 'rotate(0deg)', 'rotate(360deg)') +
    layers.map(({ seconds }, i) => k.play(`fall-${i + 1}`, 'fall', seconds)).join('') +
    k.play('sw-1', 'sway', 13, ALT) +
    k.play('sw-2', 'sway', 17, ALT) +
    k.play('sw-3', 'sway', 21, ALT) +
    k.play('sp-1', 'spin', 14) +
    k.play('sp-2', 'spin', 19) +
    k.play('sp-3', 'spin', 26)
  return k.svg(rules, s.defs, s.body + body)
}

const petals = () =>
  fallers(
    'petals',
    {
      dark: { sky0: '#1e1426', sky1: '#3a2238', p1: '#f7b6cf', p2: '#f39bbf' },
      light: { sky0: '#fbeef3', sky1: '#fff7fa', p1: '#e889ad', p2: '#f2a7c4' },
    },
    26,
    'M0 0C6 -8 16 -7 20 0C16 7 6 8 0 0Z',
    ['p1', 'p2'],
    [
      { count: 22, scale: [0.9, 1.3], opacity: 0.6, seconds: 60 },
      { count: 14, scale: [1.6, 2.2], opacity: 0.9, seconds: 40 },
    ],
  )

const leaves = () =>
  fallers(
    'leaves',
    {
      dark: { sky0: '#1a120c', sky1: '#33231a', l1: '#d9772b', l2: '#c2452d', l3: '#e3a33a' },
      light: { sky0: '#f6ead9', sky1: '#fbf4ea', l1: '#d9772b', l2: '#c2452d', l3: '#e0a030' },
    },
    27,
    'M0 0C7 -11 24 -11 32 0C24 11 7 11 0 0Z',
    ['l1', 'l2', 'l3'],
    [
      { count: 16, scale: [0.6, 0.9], opacity: 0.55, seconds: 66 },
      { count: 10, scale: [1.1, 1.5], opacity: 0.85, seconds: 44 },
    ],
  )

// ── Space ───────────────────────────────────────────────────────────────────────────────────────────

const NIGHT = {
  dark: { sky0: '#04060e', sky1: '#0f1529', star: '#ffffff', warm: '#ffd9a8', cool: '#b3cdff' },
  light: { sky0: '#c5d3ec', sky1: '#edf1f9', star: '#3e4a72', warm: '#94612a', cool: '#3a5699' },
}

/** Stars in three groups that brighten and dim slowly, out of step. */
const twinkling = (k: Kit, perGroup: number, area: [number, number, number, number]) => {
  let out = ''
  for (let g = 1; g <= 3; g++) {
    let dots = ''
    for (let i = 0; i < perGroup; i++) dots += `<circle ${k.f(k.pick(['star', 'star', 'warm', 'cool']))} cx="${k.int(area[0], area[2])}" cy="${k.int(area[1], area[3])}" r="${k.between(0.9, 2.4)}"/>`
    out += `<g ${k.c(`tw-${g}`)}>${dots}</g>`
  }
  return out
}
const twinkleRules = (k: Kit) => k.fade('twinkle', 0.3, 1) + k.play('tw-1', 'twinkle', 13, ALT) + k.play('tw-2', 'twinkle', 19, ALT) + k.play('tw-3', 'twinkle', 27, ALT)

/** `more` adds to the drawing, in this scene's colours (hyperspace's streaks). */
function stars(id = 'stars', more: (k: Kit) => string = () => ''): string {
  const k = sceneKit(id, NIGHT, 31)
  const s = sky(k)
  let bright = ''
  for (let i = 0; i < 6; i++) {
    const x = k.int(-200, 1800)
    const y = k.int(-100, 1100)
    bright += `<circle cx="${x}" cy="${y}" r="14" fill="${k.url('halo')}"/><circle ${k.f('star')} cx="${x}" cy="${y}" r="2.2"/>`
  }
  const rules =
    twinkleRules(k) +
    k.move('turn', 'rotate(-4deg)', 'rotate(4deg)') +
    `.${k.n('field')}{transform-origin:800px 500px}` +
    k.play('field', 'turn', 260, ALT) +
    `@media (prefers-color-scheme: light){.${k.n('field')}{opacity:0.85}}`
  return k.svg(rules, s.defs + glow(k, 'halo', 'star', 0.5), s.body + `<g ${k.c('field')}>${twinkling(k, 75, [-350, -250, 1950, 1250])}${bright}</g>` + more(k))
}

function nebula(): string {
  const k = sceneKit(
    'nebula',
    {
      dark: { sky0: '#06050f', sky1: '#110b22', n1: '#7b3fe4', n2: '#e0478f', n3: '#28b6c9', star: '#ffffff', warm: '#ffd9a8', cool: '#b3cdff' },
      light: { sky0: '#efeaf8', sky1: '#faf7fd', n1: '#b59cf0', n2: '#f3a5c7', n3: '#9adbe5', star: '#8c80b2', warm: '#b08a6a', cool: '#7a8fc4' },
    },
    32,
  )
  const s = sky(k)
  const clouds =
    `<ellipse ${k.c('cl-1')} cx="330" cy="260" rx="520" ry="300" fill="${k.url('n1')}"/>` +
    `<ellipse ${k.c('cl-2')} cx="1300" cy="420" rx="480" ry="340" fill="${k.url('n2')}"/>` +
    `<ellipse ${k.c('cl-3')} cx="600" cy="880" rx="600" ry="260" fill="${k.url('n3')}"/>`
  const rules =
    ownMiddle(k, 'cl-1', 'cl-2', 'cl-3') +
    k.move('drift-a', 'translate(0px,0px) scale(1)', 'translate(60px,-30px) scale(1.15)') +
    k.move('drift-b', 'translate(0px,0px) scale(1.1)', 'translate(-50px,40px) scale(0.95)') +
    k.move('drift-c', 'translate(0px,0px) scale(1)', 'translate(40px,-40px) scale(1.12)') +
    k.play('cl-1', 'drift-a', 47, ALT) +
    k.play('cl-2', 'drift-b', 61, ALT) +
    k.play('cl-3', 'drift-c', 79, ALT) +
    twinkleRules(k)
  const defs = s.defs + glow(k, 'n1', 'n1', 0.55, 0.2) + glow(k, 'n2', 'n2', 0.5, 0.18) + glow(k, 'n3', 'n3', 0.45, 0.16)
  return k.svg(rules, defs, s.body + clouds + `<g ${k.f('star')} opacity="0.6">${starDots(k, 70, [0, 0, 1600, 1000], [0.5, 1.2])}</g>` + twinkling(k, 10, [0, 0, 1600, 1000]))
}

function orbits(): string {
  const k = sceneKit(
    'orbits',
    {
      dark: { sky0: '#060912', sky1: '#0f1628', ring: '#5b6b94', sun: '#ffcf7a', p1: '#7fd3ff', p2: '#ff9d7a', p3: '#b9a3ff', star: '#ffffff', warm: '#ffd9a8', cool: '#b3cdff' },
      light: { sky0: '#e9eef8', sky1: '#f6f8fc', ring: '#9aa8c8', sun: '#f0a830', p1: '#3c9bd6', p2: '#e0704a', p3: '#8a6ee0', star: '#9aa3c0', warm: '#b08a6a', cool: '#7a8fc4' },
    },
    33,
  )
  const s = sky(k)
  const [cx, cy] = [1320, 240]
  const rings = [120, 200, 300, 420]
  const planets = rings
    .map(
      (r, i) =>
        `<g ${k.c(`o-${i + 1}`)}><g transform="rotate(${k.int(0, 359)} ${cx} ${cy})">` +
        `<circle ${k.f(k.pick(['p1', 'p2', 'p3']))} cx="${cx + r}" cy="${cy}" r="${[7, 11, 14, 9][i]}"/></g></g>`,
    )
    .join('')
  const rules =
    k.move('spin', 'rotate(0deg)', 'rotate(360deg)') +
    rings.map((_, i) => `.${k.n(`o-${i + 1}`)}{transform-origin:${cx}px ${cy}px}`).join('') +
    rings.map((_, i) => k.play(`o-${i + 1}`, 'spin', [70, 120, 190, 300][i]!)).join('') +
    twinkleRules(k)
  const body =
    s.body +
    `<g ${k.f('star')} opacity="0.6">${starDots(k, 80, [0, 0, 1600, 1000], [0.5, 1.3])}</g>` +
    twinkling(k, 10, [0, 0, 1600, 1000]) +
    `<g ${k.k('ring')} fill="none" stroke-width="1.2" opacity="0.35">${rings.map(r => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`).join('')}</g>` +
    `<circle cx="${cx}" cy="${cy}" r="120" fill="${k.url('halo')}"/><circle ${k.f('sun')} cx="${cx}" cy="${cy}" r="30"/>` +
    planets
  return k.svg(rules, s.defs + glow(k, 'halo', 'sun', 0.6), body)
}

function meteors(): string {
  const k = sceneKit('meteors', NIGHT, 34)
  const s = sky(k)
  let streaks = ''
  const seconds = [29, 37, 43, 53, 61]
  seconds.forEach((_, i) => {
    const x = k.int(700, 1700)
    const y = k.int(-40, 300)
    streaks += `<line ${k.c('m', `m-${i + 1}`)} x1="${x}" y1="${y}" x2="${x + 180}" y2="${y - 110}" stroke="${k.url('trail')}" stroke-width="2.5" stroke-linecap="round"/>`
  })
  const rules =
    `.${k.n('m')}{opacity:0}` +
    `@keyframes ${k.n('shoot')}{0%{transform:translate(0px,0px);opacity:0}2%{opacity:1}7%{transform:translate(-520px,330px);opacity:0}100%{transform:translate(-520px,330px);opacity:0}}` +
    seconds.map((sec, i) => k.play(`m-${i + 1}`, 'shoot', sec, 'linear infinite', `;animation-delay:-${i * 7}s`)).join('') +
    twinkleRules(k)
  const defs = s.defs + `<linearGradient ${k.id('trail')} x1="0" y1="1" x2="1" y2="0"><stop offset="0" ${k.s('star')} stop-opacity="1"/><stop offset="1" ${k.s('star')} stop-opacity="0"/></linearGradient>`
  return k.svg(rules, defs, s.body + `<g ${k.f('star')} opacity="0.8">${starDots(k, 140, [0, 0, 1600, 1000], [0.6, 1.6])}</g>` + twinkling(k, 25, [0, 0, 1600, 1000]) + streaks)
}

// ── Cozy ────────────────────────────────────────────────────────────────────────────────────────────

function drift(id = 'drift'): string {
  const k = sceneKit(id, { dark: { sky0: '#1a1424', sky1: '#241a2e', glow: '#ffb38a' }, light: { sky0: '#f6ece6', sky1: '#fbf5f1', glow: '#f08a5d' } }, 41)
  const s = sky(k)
  const dot = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${k.url('light')}"/>`
  const rules =
    k.move('rise', 'translateY(40px)', 'translateY(-60px)') +
    k.play('rise-1', 'rise', 41, ALT) +
    k.play('rise-2', 'rise', 57, 'ease-in-out infinite alternate-reverse') +
    k.play('rise-3', 'rise', 73, ALT) +
    `@media (prefers-color-scheme: light){.${k.n('lights')}{opacity:0.55}}`
  const body =
    s.body +
    `<g ${k.c('lights')}>` +
    `<g ${k.c('rise-1')}>${dot(140, 300, 90)}${dot(1460, 220, 70)}</g>` +
    `<g ${k.c('rise-2')}>${dot(260, 620, 60)}${dot(1380, 560, 110)}</g>` +
    `<g ${k.c('rise-3')}>${dot(70, 140, 40)}${dot(1530, 760, 50)}${dot(1240, 110, 35)}</g>` +
    `</g>`
  return k.svg(rules, s.defs + glow(k, 'light', 'glow', 0.45), body)
}

function lanterns(): string {
  const k = sceneKit(
    'lanterns',
    {
      dark: { sky0: '#140b1c', sky1: '#2b1731', body: '#ff9a48', glow: '#ffb36b', cap: '#7a3a1a' },
      light: { sky0: '#fbe8da', sky1: '#fff6ee', body: '#ee8434', glow: '#ffbf85', cap: '#a2532a' },
    },
    42,
  )
  const s = sky(k)
  const layer = (count: number, scale: [number, number], opacity: number, n: number) => {
    let items = ''
    for (let i = 0; i < count; i++) {
      items +=
        `<g transform="translate(${k.int(60, 1540)} ${k.int(0, 1000)}) scale(${k.between(scale[0], scale[1])})"><g ${k.c(`sw-${k.int(1, 3)}`)}>` +
        `<circle r="46" fill="${k.url('glow')}"/><rect ${k.f('body')} x="-11" y="-15" width="22" height="30" rx="7"/><rect ${k.f('cap')} x="-7" y="-19" width="14" height="5" rx="2"/></g></g>`
    }
    return `<g ${k.c(`rise-${n}`)} opacity="${opacity}">${twice(items, 0, 1000)}</g>`
  }
  const rules =
    k.move('up', 'translateY(0px)', 'translateY(-1000px)') +
    k.move('sway', 'translateX(-12px)', 'translateX(12px)') +
    k.play('rise-1', 'up', 130) +
    k.play('rise-2', 'up', 85) +
    k.play('sw-1', 'sway', 12, ALT) +
    k.play('sw-2', 'sway', 16, ALT) +
    k.play('sw-3', 'sway', 21, ALT)
  return k.svg(rules, s.defs + glow(k, 'glow', 'glow', 0.5), s.body + layer(9, [0.5, 0.7], 0.55, 1) + layer(6, [0.9, 1.2], 0.9, 2))
}

function bokeh(): string {
  const k = sceneKit(
    'bokeh',
    {
      dark: { sky0: '#0a0c19', sky1: '#1a1430', c1: '#ffb547', c2: '#ff6f91', c3: '#4fd1c5', c4: '#8f7bff' },
      light: { sky0: '#f4f0e9', sky1: '#fbf9f5', c1: '#f3ad45', c2: '#f08aa3', c3: '#62cbbf', c4: '#a796f0' },
    },
    43,
  )
  const s = sky(k)
  const layer = (count: number, size: [number, number], n: number) => {
    let items = ''
    for (let i = 0; i < count; i++) items += `<circle cx="${k.int(0, 1600)}" cy="${k.int(0, 1000)}" r="${k.int(size[0], size[1])}" fill="${k.url(k.pick(['c1', 'c2', 'c3', 'c4']))}"/>`
    return `<g ${k.c(`rise-${n}`)}><g ${k.c('pulse')}>${twice(items, 0, 1000)}</g></g>`
  }
  const rules =
    k.move('up', 'translateY(0px)', 'translateY(-1000px)') +
    k.fade('breathe', 0.7, 1) +
    k.play('rise-1', 'up', 160) +
    k.play('rise-2', 'up', 120) +
    k.play('rise-3', 'up', 90) +
    k.play('pulse', 'breathe', 17, ALT)
  const defs = s.defs + ['c1', 'c2', 'c3', 'c4'].map(c => glow(k, c, c, 0.55, 0.35)).join('')
  return k.svg(rules, defs, s.body + layer(14, [20, 40], 1) + layer(10, [40, 70], 2) + layer(6, [70, 110], 3))
}

/** `drops`: the drawn raindrops; rain on glass leaves them to its shader. */
function rainyWindow(id = 'window', drops = true): string {
  const k = sceneKit(
    id,
    {
      dark: { sky0: '#0d1220', sky1: '#1a2134', l1: '#f2b35b', l2: '#e86a7a', l3: '#5fb3e8', drop: '#d6e6ff' },
      light: { sky0: '#c6d0dc', sky1: '#e3e8ee', l1: '#efad5a', l2: '#e27b88', l3: '#73b2dc', drop: '#ffffff' },
    },
    44,
  )
  const s = sky(k)
  let lights = ''
  for (let i = 0; i < 22; i++) lights += `<circle cx="${k.int(0, 1600)}" cy="${k.int(380, 900)}" r="${k.int(40, 110)}" fill="${k.url(k.pick(['l1', 'l2', 'l3']))}"/>`
  let still = ''
  for (let i = 0; i < 70; i++) {
    const rx = k.between(2.5, 5)
    still += `<ellipse cx="${k.int(0, 1600)}" cy="${k.int(0, 1000)}" rx="${rx}" ry="${Math.round(rx * 12.5) / 10}"/>`
  }
  const sliding = (count: number, n: number) => {
    let items = ''
    for (let i = 0; i < count; i++) {
      const x = k.int(0, 1600)
      const y = k.int(0, 1000)
      items += `<line x1="${x}" y1="${y - k.int(40, 90)}" x2="${x}" y2="${y - 8}" stroke-width="2" opacity="0.25"/><ellipse cx="${x}" cy="${y}" rx="4" ry="5.5"/>`
    }
    return `<g ${k.c('f-drop', 'k-drop', `fall-${n}`)} opacity="0.5">${twice(items, 0, -1000)}</g>`
  }
  const rules = k.move('fall', 'translateY(0px)', 'translateY(1000px)') + k.play('fall-1', 'fall', 70) + k.play('fall-2', 'fall', 46)
  const defs = s.defs + ['l1', 'l2', 'l3'].map(c => glow(k, c, c, 0.5)).join('')
  return k.svg(rules, defs, s.body + lights + (drops ? `<g ${k.f('drop')} opacity="0.3">${still}</g>` + sliding(12, 1) + sliding(8, 2) : ''))
}

// ── Abstract ────────────────────────────────────────────────────────────────────────────────────────

const MESH = {
  dark: { bg: '#0c0a16', m1: '#6a4cff', m2: '#ff4f8b', m3: '#00c2b2', m4: '#ffb34d' },
  light: { bg: '#f7f4fb', m1: '#b3a3ff', m2: '#ffadc8', m3: '#8be3d9', m4: '#ffd59a' },
}

/** `more` adds to the drawing, in this scene's colours (a follow light's resting glow); `palette` recolours it. */
function mesh(id = 'mesh', more: (k: Kit) => string = () => '', palette = MESH): string {
  const k = sceneKit(id, palette, 51)
  const spots: [number, number, number, string, string, number][] = [
    [250, 200, 560, 'm1', 'translate(220px,140px)', 37],
    [1380, 260, 600, 'm2', 'translate(-200px,160px)', 53],
    [1250, 880, 620, 'm3', 'translate(-180px,-150px)', 71],
    [300, 900, 540, 'm4', 'translate(210px,-130px)', 89],
  ]
  const rules = spots.map(([, , , , to, sec], i) => k.move(`go-${i + 1}`, 'translate(0px,0px)', to) + k.play(`mv-${i + 1}`, `go-${i + 1}`, sec, ALT)).join('')
  const body = `<rect ${k.f('bg')} width="1600" height="1000"/>` + spots.map(([x, y, r, role], i) => `<circle ${k.c(`mv-${i + 1}`)} cx="${x}" cy="${y}" r="${r}" fill="${k.url(role)}"/>`).join('') + more(k)
  return k.svg(rules, spots.map(([, , , role]) => glow(k, role, role, 0.6)).join(''), body)
}

function lava(id = 'lava'): string {
  const k = sceneKit(
    id,
    {
      dark: { sky0: '#1b0b25', sky1: '#2c0f2f', b1: '#ff5f6d', b2: '#ffc371', b3: '#ff8a5c' },
      light: { sky0: '#fff0e6', sky1: '#ffe3d3', b1: '#ff7b86', b2: '#ffc887', b3: '#ff9f7b' },
    },
    52,
  )
  const s = sky(k)
  let blobs = ''
  for (let i = 0; i < 8; i++) {
    const x = i % 2 === 0 ? k.int(80, 480) : k.int(1120, 1520)
    blobs += `<circle ${k.c(`up-${k.int(1, 4)}`)} cx="${x}" cy="${k.int(100, 900)}" r="${k.int(60, 150)}" fill="${k.url(k.pick(['b1', 'b2', 'b3']))}"/>`
  }
  const moves: [string, number][] = [['translateY(-260px)', 41], ['translateY(220px)', 53], ['translateY(-180px)', 67], ['translateY(200px)', 79]]
  const rules = moves.map(([to, sec], i) => k.move(`go-${i + 1}`, 'translateY(0px)', to) + k.play(`up-${i + 1}`, `go-${i + 1}`, sec, ALT)).join('')
  const defs = s.defs + ['b1', 'b2', 'b3'].map(c => glow(k, c, c, 0.95, 0.75)).join('')
  return k.svg(rules, defs, s.body + blobs)
}

function silk(id = 'silk'): string {
  const k = sceneKit(
    id,
    {
      dark: { sky0: '#0b0e1b', sky1: '#161b31', r1: '#6c7bff', r2: '#c46cff', r3: '#3fd0ff' },
      light: { sky0: '#f2f4fd', sky1: '#fafbff', r1: '#99a4ff', r2: '#d7a4ff', r3: '#8edbff' },
    },
    53,
  )
  const s = sky(k)
  const ribbon = (y: number, height: number, wave: number, phase: number, role: string, n: number) => {
    const top: string[] = []
    const bottom: string[] = []
    for (let x = -300; x <= 1900; x += 50) {
      top.push(`${x} ${Math.round(y + wave * Math.sin(x / 260 + phase))}`)
      bottom.unshift(`${x} ${Math.round(y + height + wave * 0.8 * Math.sin(x / 300 + phase + 1))}`)
    }
    return `<path ${k.c(`fl-${n}`)} fill="${k.url(`band-${role}`)}" d="M${top.join(' L')} L${bottom.join(' L')} Z"/>`
  }
  const band = (role: string) =>
    `<linearGradient ${k.id(`band-${role}`)} x1="0" y1="0" x2="1" y2="0"><stop offset="0" ${k.s(role)} stop-opacity="0"/><stop offset="0.5" ${k.s(role)} stop-opacity="0.45"/><stop offset="1" ${k.s(role)} stop-opacity="0"/></linearGradient>`
  const rules =
    k.move('flow-a', 'translate(-120px,-20px)', 'translate(120px,30px)') +
    k.move('flow-b', 'translate(110px,-35px)', 'translate(-130px,25px)') +
    k.move('flow-c', 'translate(-90px,20px)', 'translate(100px,-25px)') +
    k.play('fl-1', 'flow-a', 43, ALT) +
    k.play('fl-2', 'flow-b', 59, ALT) +
    k.play('fl-3', 'flow-c', 77, ALT)
  return k.svg(rules, s.defs + band('r1') + band('r2') + band('r3'), s.body + ribbon(180, 120, 60, 0, 'r1', 1) + ribbon(330, 90, 70, 2, 'r2', 2) + ribbon(700, 110, 55, 4, 'r3', 3))
}

function shapes(): string {
  const k = sceneKit(
    'shapes',
    {
      dark: { sky0: '#10131c', sky1: '#1a1f2c', s1: '#7aa2ff', s2: '#ff8fab', s3: '#7ee0b5', s4: '#ffd166' },
      light: { sky0: '#f4f6fa', sky1: '#fbfcfe', s1: '#5b82e8', s2: '#e8708f', s3: '#4cc392', s4: '#e8b33a' },
    },
    54,
  )
  const s = sky(k)
  const outline = (size: number) =>
    k.pick([
      `<path d="M0 ${-size} L${Math.round(size * 0.87)} ${Math.round(size / 2)} L${-Math.round(size * 0.87)} ${Math.round(size / 2)} Z"/>`,
      `<rect x="${-size}" y="${-size}" width="${2 * size}" height="${2 * size}" rx="3"/>`,
      `<circle r="${size}"/>`,
      `<path d="M${-size} 0 H${size} M0 ${-size} V${size}"/>`,
    ])
  let items = ''
  for (let i = 0; i < 18; i++) {
    let [x, y] = [k.int(40, 1560), k.int(40, 960)]
    // Keep the middle, where the words sit, clear.
    while (x > 420 && x < 1180 && y > 260 && y < 740) [x, y] = [k.int(40, 1560), k.int(40, 960)]
    items +=
      `<g transform="translate(${x} ${y})"><g ${k.c(`bob-${k.int(1, 3)}`)}>` +
      `<g ${k.k(k.pick(['s1', 's2', 's3', 's4']), 'shape', `spin-${k.int(1, 3)}`)}>${outline(k.int(16, 42))}</g></g></g>`
  }
  const rules =
    `.${k.n('shape')}{fill:none;stroke-width:3;opacity:0.75}` +
    ownMiddle(k, 'spin-1', 'spin-2', 'spin-3') +
    k.move('bob', 'translateY(-16px)', 'translateY(16px)') +
    k.move('turn', 'rotate(0deg)', 'rotate(360deg)') +
    k.play('bob-1', 'bob', 13, ALT) +
    k.play('bob-2', 'bob', 17, ALT) +
    k.play('bob-3', 'bob', 23, ALT) +
    k.play('spin-1', 'turn', 50) +
    k.play('spin-2', 'turn', 70) +
    k.play('spin-3', 'turn', 95)
  return k.svg(rules, s.defs, s.body + items)
}

// ── Retro ───────────────────────────────────────────────────────────────────────────────────────────

function synthwave(): string {
  const k = sceneKit(
    'synthwave',
    {
      dark: { sky0: '#160830', sky1: '#5b1b5f', sun0: '#ffd36b', sun1: '#ff4f8b', mount: '#2a0c46', floor: '#120620', grid: '#ff4fd8', star: '#ffffff' },
      light: { sky0: '#efd8ff', sky1: '#ffd4e6', sun0: '#ffe08a', sun1: '#ff8fb8', mount: '#dcb3ef', floor: '#f6e5ff', grid: '#cf55bb', star: '#b48ad3' },
    },
    61,
  )
  const horizon = 600
  // The sun's lower half is cut into bars, wider toward the horizon.
  const bars = [[300, 470], [478, 492], [500, 512], [521, 531], [541, 549], [559, 566], [576, 581]]
  const defs =
    `<linearGradient ${k.id('sky')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" ${k.s('sky0')}/><stop offset="1" ${k.s('sky1')}/></linearGradient>` +
    `<linearGradient ${k.id('sun')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" ${k.s('sun0')}/><stop offset="1" ${k.s('sun1')}/></linearGradient>` +
    `<clipPath ${k.id('cut')}>${bars.map(([a, b]) => `<rect x="1000" y="${a}" width="360" height="${b! - a!}"/>`).join('')}</clipPath>` +
    `<clipPath ${k.id('floor')}><rect x="0" y="${horizon}" width="1600" height="${1000 - horizon}"/></clipPath>`
  let verticals = ''
  for (let i = -14; i <= 14; i++) verticals += `<line x1="800" y1="${horizon}" x2="${800 + i * 170}" y2="1000"/>`
  let horizontals = ''
  for (let y = horizon - 40; y <= 1000; y += 40) horizontals += `<line x1="0" y1="${y}" x2="1600" y2="${y}"/>`
  const rules = k.move('come', 'translateY(0px)', 'translateY(40px)') + k.play('rows', 'come', 10)
  const body =
    `<rect width="1600" height="${horizon}" fill="${k.url('sky')}"/>` +
    `<g ${k.f('star')} opacity="0.7">${starDots(k, 40, [0, 0, 1600, 520], [0.6, 1.6])}</g>` +
    `<circle cx="1180" cy="460" r="150" fill="${k.url('sun')}" clip-path="${k.url('cut')}"/>` +
    `<path ${k.f('mount')} d="M0 600 L0 520 L80 470 L150 520 L230 440 L320 515 L400 480 L480 540 L560 505 L640 600 Z"/>` +
    `<path ${k.f('mount')} d="M1450 600 L1500 560 L1560 580 L1600 540 L1600 600 Z"/>` +
    `<rect ${k.f('floor')} x="0" y="${horizon}" width="1600" height="${1000 - horizon}"/>` +
    `<g clip-path="${k.url('floor')}"><g ${k.k('grid')} stroke-width="1.6" opacity="0.6">${verticals}<g ${k.c('rows')}>${horizontals}</g></g></g>`
  return k.svg(rules, defs, body)
}

function codeRain(): string {
  const k = sceneKit('code', { dark: { bg: '#020805', glyph: '#3dff8b', head: '#d4ffe6' }, light: { bg: '#eaf6ee', glyph: '#2f9a5b', head: '#0f5a30' } }, 62)
  let columns = ''
  const playRules: string[] = []
  for (let i = 0; i < 16; i++) {
    const x = Math.round(30 + i * (1540 / 15) + k.int(-12, 12))
    const length = k.int(7, 13)
    const head = k.int(80, 1000)
    let glyphs = `<rect ${k.f('head')} x="${x}" y="${head}" width="${k.int(7, 11)}" height="14"/>`
    for (let j = 1; j < length; j++) glyphs += `<rect x="${x}" y="${head - j * 22}" width="${k.int(6, 12)}" height="14" opacity="${Math.round((0.85 * (1 - j / length) + 0.08) * 100) / 100}"/>`
    columns += `<g ${k.f('glyph', `col-${i}`)}>${twice(glyphs, 0, -1000)}</g>`
    playRules.push(k.play(`col-${i}`, 'fall', k.int(22, 48)))
  }
  const rules = k.move('fall', 'translateY(0px)', 'translateY(1000px)') + playRules.join('') + `.${k.n('cols')}{opacity:0.55}`
  return k.svg(rules, '', `<rect ${k.f('bg')} width="1600" height="1000"/><g ${k.c('cols')}>${columns}</g>`)
}

function pixels(): string {
  const k = sceneKit(
    'pixels',
    {
      dark: { b0: '#121838', b1: '#18204a', b2: '#1f2a5c', b3: '#28366e', b4: '#324382', cloud: '#46579c', star: '#ffffff', moon: '#f4efc4' },
      light: { b0: '#5fb8f2', b1: '#76c4f5', b2: '#8fd0f8', b3: '#a9dcfa', b4: '#c4e8fc', cloud: '#ffffff', star: '#ffffff', moon: '#ffe066' },
    },
    63,
  )
  /** A blocky shape from rows of [offset, width], in blocks of `size` pixels. */
  const blocks = (x: number, y: number, rows: [number, number][], size: number) =>
    rows.map(([off, w], r) => `M${x + off * size} ${y + r * size}h${w * size}v${size}h-${w * size}z`).join('')
  const shapes: [number, number][][] = [
    [[2, 6], [0, 10], [1, 12], [3, 7]],
    [[1, 4], [0, 8], [2, 9]],
    [[3, 5], [1, 10], [0, 13], [2, 8]],
  ]
  let clouds = ''
  for (let i = 0; i < 7; i++) clouds += blocks(Math.round((i + 0.5) * (1600 / 7) + k.int(-80, 40)), k.int(4, 26) * 16, k.pick(shapes), 16)
  let twinkles = ''
  for (let i = 0; i < 30; i++) twinkles += `M${k.int(0, 159) * 10} ${k.int(0, 50) * 10}h4v4h-4z`
  const moon: [number, number][] = [[2, 4], [1, 6], [0, 8], [0, 8], [0, 8], [0, 8], [1, 6], [2, 4]]
  const rules =
    k.move('pan', 'translateX(0px)', 'translateX(1600px)') +
    k.fade('blink', 0.3, 1) +
    k.play('drift', 'pan', 140) +
    k.play('twinkle', 'blink', 14, ALT)
  const body =
    `<g shape-rendering="crispEdges">` +
    ['b0', 'b1', 'b2', 'b3', 'b4'].map((role, i) => `<rect ${k.f(role)} y="${i * 200}" width="1600" height="200"/>`).join('') +
    `<path ${k.f('star', 'twinkle')} d="${twinkles}"/>` +
    `<path ${k.f('moon')} d="${blocks(1320, 100, moon, 14)}"/>` +
    `<g ${k.f('cloud', 'drift')} opacity="0.85">${twice(`<path d="${clouds}"/>`, -1600, 0)}</g>` +
    `</g>`
  return k.svg(rules, '', body)
}

// ── Drawings made for a Live background ─────────────────────────────────────────────────────────────

/** A pool: tiles under clear water, soft light drifting over them. */
/**
 * Spider lilies at night, the still drawing under the GPU scene (and the phone's picture): crowns of curled petals
 * with long whiskers arching up, in white, pink and crimson, swaying slowly, petals drifting down. Clusters keep
 * to the sides, clear of the middle and the foot.
 */
function lilies(id: string): string {
  const k = sceneKit(
    id,
    {
      dark: { sky0: '#1c0c10', sky1: '#070304', stem: '#3c4a35', white: '#efe8e3', pink: '#e2a7ab', red: '#c0121f', stamen: '#e9ddd8', anther: '#a30f1b', mist: '#a40d1a' },
      light: { sky0: '#faf5f1', sky1: '#ebe1da', stem: '#6f7f61', white: '#ffffff', pink: '#e9a3a8', red: '#c0121f', stamen: '#b9a49c', anther: '#b3121e', mist: '#e5b9bc' },
    },
    319,
  )
  const s = sky(k)
  const r = (v: number) => Math.round(v)
  // A petal along +x and a stamen arching up, turned and placed by hand: no <use>, which a background can't hold.
  const petal = (x: number, y: number, deg: number, len: number, tilt: number) => {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a)
    const pt = (px: number, py: number) => `${r(x + (px * c - py * sn) * len)},${r(y + (px * sn + py * c) * len * tilt)}`
    return `M${pt(2, -4)}C${pt(16, -13)} ${pt(32, -14)} ${pt(46, -19)}C${pt(57, -24)} ${pt(62, -10)} ${pt(51, -7)}C${pt(37, -1)} ${pt(19, 6)} ${pt(3, 5)}Z`
  }
  const blooms: [number, number, number][] = [
    [170, 420, 1.2], [300, 310, 1], [100, 600, 1.05], [390, 480, 0.8],
    [1420, 370, 1.15], [1300, 480, 0.9], [1530, 570, 1], [1240, 310, 0.75],
  ]
  const shades = ['white', 'pink', 'red', 'white', 'pink', 'red', 'red', 'white']
  let stems = '', heads = '', stamens = '', anthers = ''
  blooms.forEach(([x, y, sc], i) => {
    const bend = k.between(-30, 30)
    stems += `M${x},${r(y + 6 * sc)}C${r(x + bend)},${r(y + 200)} ${r(x - bend * 0.6)},860 ${r(x + bend * 0.3)},1020`
    const tilt = k.between(0.6, 0.75)
    let d = ''
    for (let f = 0; f < 3; f++) {
      const fa = f * 120 + k.between(0, 30)
      const fx = Math.cos((fa * Math.PI) / 180) * 12 * sc, fy = Math.sin((fa * Math.PI) / 180) * 12 * sc * tilt
      for (let j = 0; j < 6; j++) d += petal(x + fx, y + fy, fa + (j - 2.5) * 34 + k.between(-7, 7), sc * k.between(0.8, 1.05), tilt)
    }
    for (let j = 0; j < 12; j++) {
      const deg = -40 - k.between(0, 100)
      const len = sc * k.between(95, 140)
      const a = (deg * Math.PI) / 180
      const ex = r(x + Math.cos(a) * len), ey = r(y + Math.sin(a) * len)
      const cx = r(x + Math.cos(a) * len * 0.3), cy = r(y + Math.sin(a) * len * 0.9)
      stamens += `M${x},${y}Q${cx},${cy} ${ex},${ey}`
      anthers += `M${ex - 3},${ey}a3,1.8 0 1,0 6,0a3,1.8 0 1,0 -6,0`
    }
    heads += `<g ${k.c('sway')} style="animation-delay:-${i * 2.3}s"><path ${k.f(shades[i]!)} d="${d}"/></g>`
  })
  let drifts = ''
  for (let i = 0; i < 14; i++) {
    const x = k.int(80, 1520), sc = k.between(0.35, 0.6)
    drifts += `<g ${k.c('fall')} style="animation-duration:${k.int(18, 30)}s;animation-delay:-${k.int(0, 29)}s"><path ${k.f(i % 3 ? 'white' : 'red')} opacity="0.8" d="${petal(x, -40, k.int(0, 359), sc, 1)}"/></g>`
  }
  const rules =
    ownMiddle(k, 'sway') +
    k.move('lean', 'rotate(-1.8deg)', 'rotate(1.8deg)') +
    k.play('sway', 'lean', 16, ALT) +
    k.move('drop', 'translate(0px,0px)', 'translate(-120px,1080px)') +
    `.${k.n('fall')}{animation-name:${k.n('drop')};animation-timing-function:linear;animation-iteration-count:infinite}` +
    k.fade('breathe', 0.55, 1) +
    k.play('mist', 'breathe', 26, ALT)
  const defs = s.defs + glow(k, 'glow', 'mist', 0.32)
  const body =
    s.body +
    `<g ${k.c('mist')}><ellipse cx="230" cy="470" rx="420" ry="360" fill="${k.url('glow')}"/><ellipse cx="1400" cy="450" rx="430" ry="360" fill="${k.url('glow')}"/></g>` +
    `<path ${k.k('stem')} fill="none" stroke-width="2.2" stroke-linecap="round" d="${stems}"/>` +
    `<path ${k.k('stamen')} fill="none" stroke-width="1.1" stroke-linecap="round" opacity="0.9" d="${stamens}"/>` +
    `<path ${k.f('anther')} d="${anthers}"/>` +
    heads +
    drifts
  return k.svg(rules, defs, body)
}

function pool(id: string): string {
  const k = sceneKit(
    id,
    {
      dark: { sky0: '#062a35', sky1: '#0b4252', tile: '#5fd0e0', glint: '#bff4ff' },
      light: { sky0: '#bfeef5', sky1: '#e3f8fb', tile: '#2a8fa3', glint: '#ffffff' },
    },
    81,
  )
  const s = sky(k)
  let tiles = ''
  for (let x = 0; x <= 1600; x += 80) tiles += `<line x1="${x}" y1="0" x2="${x}" y2="1000"/>`
  for (let y = 0; y <= 1000; y += 80) tiles += `<line x1="0" y1="${y}" x2="1600" y2="${y}"/>`
  const rules =
    k.move('drift-a', 'translateX(-120px)', 'translateX(140px)') +
    k.move('drift-b', 'translateX(130px)', 'translateX(-110px)') +
    k.play('band-1', 'drift-a', 23, ALT) +
    k.play('band-2', 'drift-b', 31, ALT)
  const body =
    s.body +
    `<g ${k.k('tile')} stroke-width="2" opacity="0.25">${tiles}</g>` +
    `<ellipse ${k.f('glint', 'band-1')} cx="500" cy="300" rx="520" ry="70" opacity="0.12"/>` +
    `<ellipse ${k.f('glint', 'band-2')} cx="1100" cy="680" rx="560" ry="60" opacity="0.1"/>`
  return k.svg(rules, s.defs, body)
}

/** A grid of dots that drifts up slowly; the magnetic shader pulls it around the pointer. */
function dotGrid(id: string): string {
  const k = sceneKit(id, { dark: { sky0: '#0c0f1a', sky1: '#141a2c', dot: '#8ea2ff' }, light: { sky0: '#f3f5fb', sky1: '#fbfcff', dot: '#5868c8' } }, 82)
  const s = sky(k)
  const defs = s.defs + `<pattern ${k.id('dots')} width="56" height="56" patternUnits="userSpaceOnUse"><circle ${k.f('dot')} cx="28" cy="28" r="5"/></pattern>`
  const rules = k.move('up', 'translateY(0px)', 'translateY(-56px)') + k.play('grid', 'up', 24)
  return k.svg(rules, defs, s.body + `<rect ${k.c('grid')} width="1600" height="1056" fill="${k.url('dots')}" opacity="0.7"/>`)
}

const LIQUID = {
  dark: { bg: '#08121a', m1: '#00b3a4', m2: '#ff5c8a', m3: '#4d7cff', m4: '#ffd23f' },
  light: { bg: '#f4f8fa', m1: '#8fe0d8', m2: '#ffb3c8', m3: '#a9bcff', m4: '#ffe79a' },
}

/** A black hole up and right of the middle: its glowing disk, the far side bent up over the shadow and under it, a
 * thin ring at the shadow's edge, a nebula and stars behind; the shader ray traces all of it over this drawing. */
function horizon(id: string): string {
  const k = sceneKit(
    id,
    {
      dark: { sky0: '#05060f', sky1: '#0b0712', neb1: '#5a1d74', neb2: '#0f4a66', star: '#dfe7ff', warm: '#ffd9b0', hole: '#000000', hot: '#fff4e2', disk: '#ff9a3c', deep: '#a8200c', blue: '#fff8ee', ring: '#ffe2b8', glow: '#ff7a2a' },
      light: { sky0: '#f3efe9', sky1: '#f8f5f0', neb1: '#e9c3cf', neb2: '#c3d6e8', star: '#3a3d52', warm: '#6b5146', hole: '#0b0a0e', hot: '#fff1cf', disk: '#e39a2c', deep: '#b8541a', blue: '#fbe7b5', ring: '#c97a1a', glow: '#f0b04a' },
    },
    523,
  )
  const s = sky(k)
  const cx = 1300, cy = 370, sh = 75
  // Stars, kept off the hole and its disk; a few brighter ones with a soft glow.
  let dim = '', bright = ''
  for (let i = 0; i < 190; i++) {
    const x = k.between(0, 1600), y = k.between(0, 1000)
    if (Math.hypot((x - cx) / 300, (y - cy) / 170) < 1) continue
    dim += `<circle cx="${Math.round(x)}" cy="${Math.round(y)}" r="${k.between(0.5, 1.3)}"/>`
  }
  for (let i = 0; i < 14; i++) {
    const x = Math.round(k.between(40, 1560)), y = Math.round(k.between(30, 970))
    if (Math.hypot((x - cx) / 320, (y - cy) / 190) < 1) continue
    bright += `<circle cx="${x}" cy="${y}" r="7" fill="${k.url('spark')}"/><circle ${k.f('star')} cx="${x}" cy="${y}" r="1.7"/>`
  }
  const disk = (rx: number, ry: number) =>
    `M${cx - rx},${cy}A${rx},${ry} 0 1 0 ${cx + rx},${cy}A${rx},${ry} 0 1 0 ${cx - rx},${cy}Z` +
    `M${cx - 87},${cy}A87,15 0 1 1 ${cx + 87},${cy}A87,15 0 1 1 ${cx - 87},${cy}Z`
  const defs =
    s.defs +
    glow(k, 'neb-a', 'neb1', 0.55, 0.22) +
    glow(k, 'neb-b', 'neb2', 0.5, 0.2) +
    glow(k, 'spark', 'star', 0.35) +
    glow(k, 'aura', 'glow', 0.32, 0.1) +
    `<radialGradient ${k.id('disk')} gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="262" gradientTransform="translate(0 ${cy}) scale(1 0.17) translate(0 -${cy})">` +
    `<stop offset="0.32" ${k.s('hot')} stop-opacity="0"/><stop offset="0.335" ${k.s('hot')}/><stop offset="0.45" ${k.s('disk')}/>` +
    `<stop offset="0.75" ${k.s('deep')} stop-opacity="0.75"/><stop offset="1" ${k.s('deep')} stop-opacity="0"/></radialGradient>` +
    `<linearGradient ${k.id('near')} x1="0" y1="0" x2="1" y2="0"><stop offset="0" ${k.s('blue')} stop-opacity="0.45"/><stop offset="0.5" ${k.s('hot')} stop-opacity="0.12"/><stop offset="1" ${k.s('deep')} stop-opacity="0"/></linearGradient>` +
    `<linearGradient ${k.id('arc')} x1="0" y1="0" x2="1" y2="0"><stop offset="0" ${k.s('hot')} stop-opacity="0.9"/><stop offset="0.35" ${k.s('disk')}/><stop offset="1" ${k.s('deep')} stop-opacity="0.6"/></linearGradient>` +
    `<clipPath ${k.id('front')}><rect x="900" y="${cy}" width="800" height="300"/></clipPath>`
  const rules =
    ownMiddle(k, 'twinkle', 'drift') +
    k.fade('tw', 1, 0.45) + k.play('twinkle', 'tw', 14, 'ease-in-out infinite alternate') +
    k.move('dr', 'translate(0px,0px)', 'translate(-26px,14px)') + k.play('drift', 'dr', 70, 'ease-in-out infinite alternate') +
    k.fade('pulse', 0.75, 1) + k.play('inner', 'pulse', 12, 'ease-in-out infinite alternate')
  const flat = disk(262, 45)
  const body =
    s.body +
    `<g ${k.c('drift')}><ellipse cx="380" cy="300" rx="520" ry="330" fill="${k.url('neb-a')}"/><ellipse cx="760" cy="760" rx="560" ry="300" fill="${k.url('neb-b')}"/>` +
    `<ellipse cx="1460" cy="820" rx="380" ry="240" fill="${k.url('neb-a')}" opacity="0.7"/></g>` +
    `<g ${k.f('star')} opacity="0.7">${dim}</g><g ${k.c('twinkle')}>${bright}</g>` +
    `<ellipse cx="${cx}" cy="${cy}" rx="420" ry="300" fill="${k.url('aura')}"/>` +
    `<g transform="rotate(-7.4 ${cx} ${cy})">` +
    // The far side of the disk, bent up over the shadow and, thinner, under it; then the disk's flat image.
    `<path d="M${cx - 178},${cy - 4}C${cx - 170},${cy - 150} ${cx + 170},${cy - 150} ${cx + 178},${cy - 4}" fill="none" stroke="${k.url('arc')}" stroke-width="30" stroke-linecap="round" opacity="0.85"/>` +
    `<path d="M${cx - 96},${cy + 6}C${cx - 92},${cy + 118} ${cx + 92},${cy + 118} ${cx + 96},${cy + 6}" fill="none" stroke="${k.url('arc')}" stroke-width="7" stroke-linecap="round" opacity="0.7"/>` +
    `<path d="${flat}" fill="${k.url('disk')}" fill-rule="evenodd"/>` +
    `<circle ${k.f('hole')} cx="${cx}" cy="${cy}" r="${sh}"/>` +
    `<circle ${k.k('ring', 'inner')} cx="${cx}" cy="${cy}" r="${sh + 2}" fill="none" stroke-width="2.4"/>` +
    // The near half of the disk passes in front of the shadow, its approaching side brighter.
    `<g clip-path="${k.url('front')}"><path d="${flat}" fill="${k.url('disk')}" fill-rule="evenodd"/>` +
    `<path d="${flat}" fill="${k.url('near')}" fill-rule="evenodd" opacity="0.8"/></g>` +
    `</g>`
  return k.svg(rules, defs, body)
}

// ── Still: grounds the app draws itself, in the theme's colours ─────────────────────────────────────

/** A still card picture for a ground: a neutral stand-in, since a ground follows whatever theme is on. */
const stillPicture = (id: string, radial: boolean): string => {
  const k = sceneKit(id, { dark: { a: '#3a3550', b: '#1d1b26' }, light: { a: '#e6e1f5', b: '#f8f7fb' } }, 71)
  const paint = radial
    ? `<radialGradient ${k.id('paint')} cx="0.5" cy="0.5" r="0.75"><stop offset="0" ${k.s('a')}/><stop offset="1" ${k.s('b')}/></radialGradient>`
    : `<linearGradient ${k.id('paint')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" ${k.s('b')}/><stop offset="1" ${k.s('a')}/></linearGradient>`
  return k.svg('', paint, `<rect width="1600" height="1000" fill="${k.url('paint')}"/>`)
}

// ── The library ─────────────────────────────────────────────────────────────────────────────────────

const scene = (id: string, name: string, group: BgGroup, alt: string, svg: string): BgEntry => ({ id, name, group, alt, backdrop: { scene: `ccc-${id}` }, svg })
/** A Live background: its drawing, and the shader that plays over it (hooks/shaders/<shader>.ts). */
const live = (id: string, shader: string, name: string, alt: string, svg: string): BgEntry => ({ ...scene(`live-${id}`, name, 'live', alt, svg), shader })

export const BACKGROUNDS: BgEntry[] = [
  // Live: a shader on the graphics card (hooks/shaders) plays over these drawings on the desktop; anywhere it
  // cannot (the phone, Reduce Motion, a shader that fails or runs slow) the drawing shows alone, finished.
  live(
    'tide',
    'tide',
    'Rippling tide',
    'Water that ripples where you click and parts around your pointer',
    tide('live-tide', k => `<g ${k.k('line')} fill="none" stroke-width="2">${[50, 110, 180].map((r, i) => `<circle cx="1220" cy="300" r="${r}" opacity="${0.4 - i * 0.12}"/>`).join('')}</g>`),
  ),
  live('light', 'light', 'Follow light', 'A pool of light that follows your pointer, with dust that glitters in it and swirls as you move', mesh('live-light', k => `<circle cx="420" cy="320" r="340" fill="${k.url('m4')}" opacity="0.6"/>`)),
  live('aurora', 'aurora', 'Live aurora', 'Curtains of northern light that ripple when your pointer passes; a click sends a surge along them', aurora('live-aurora')),
  live('liquid', 'liquid', 'Liquid colour', 'Marbled ink that your pointer combs through; a click drops new ink that pushes the colours outward', mesh('live-liquid', () => '', LIQUID)),
  live(
    'hyperspace',
    'hyperspace',
    'Hyperspace',
    'Stars streaming past in depth; hold a click to jump to warp speed',
    stars('live-hyperspace', k =>
      `<g ${k.k('star')} stroke-width="1.5" stroke-linecap="round" opacity="0.25">${Array.from({ length: 24 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2
        return `<line x1="${Math.round(800 + Math.cos(a) * 90)}" y1="${Math.round(450 + Math.sin(a) * 90)}" x2="${Math.round(800 + Math.cos(a) * 700)}" y2="${Math.round(450 + Math.sin(a) * 700)}"/>`
      }).join('')}</g>`,
    ),
  ),
  live('rainglass', 'rainglass', 'Rain on glass', 'Misted glass over city lights that your pointer wipes clear, with drops sliding down it', rainyWindow('live-rainglass', false)),
  live('swarm', 'swarm', 'Swarm', 'Fireflies that follow your pointer over a dark meadow and scatter when you click', fireflies('live-swarm')),
  live('caustics', 'caustics', 'Pool', 'Light dancing across the tiles of a pool; a click ripples the water', pool('live-caustics')),
  live('metaballs', 'metaballs', 'Metaballs', 'A lava lamp: warm wax rises, cools and sinks; your pointer warms and pushes it', lava('live-metaballs')),
  live('blizzard', 'blizzard', 'Blizzard', 'Snow falling in layers; moving your pointer blows it like wind, a click puffs it away', snow('live-blizzard')),
  live('embers', 'embers', 'Embers', 'Sparks rising from a fire and cooling as they climb; your pointer fans them, a click throws more', drift('live-embers')),
  live('smoke', 'smoke', 'Smoke', 'Smoke rising and curling like real smoke; your pointer pushes the air, a click blows a puff', silk('live-smoke')),
  live('dots', 'dots', 'Magnetic dots', 'A grid of dots on springs that your pointer pulls like a magnet; a click sends a wave through them', dotGrid('live-dots')),
  live('lilies', 'lilies', 'Spider lilies', 'Spider lilies in the dark, bleeding slowly from white to crimson; your pointer blows through them like wind, a click scatters their petals', lilies('live-lilies')),
  live('horizon', 'horizon', 'Event horizon', 'A black hole, ray traced: its glowing disk bent up over the shadow, stars pulled into arcs round it; your pointer carries a small lens of its own, a click ripples space', horizon('live-horizon')),
  scene('aurora', 'Northern lights', 'nature', 'Slow northern lights over a starry sky', aurora()),
  scene('tide', 'Tide', 'nature', 'Slow wave lines rolling across calm water', tide()),
  scene('rain', 'Soft rain', 'nature', 'Thin lines of rain falling softly', rain()),
  scene('snow', 'Snowfall', 'nature', 'Snowflakes drifting down under a moonlit sky', snow()),
  scene('fireflies', 'Fireflies', 'nature', 'Fireflies glowing and wandering over tall grass', fireflies()),
  scene('clouds', 'Drifting clouds', 'nature', 'Soft clouds crossing the sky slowly', clouds()),
  scene('dunes', 'Dunes', 'nature', 'Layered sand dunes drifting under a low sun', dunes()),
  scene('petals', 'Falling petals', 'nature', 'Pink petals turning as they fall', petals()),
  scene('leaves', 'Autumn leaves', 'nature', 'Orange and red leaves turning as they fall', leaves()),
  scene('stars', 'Starfield', 'space', 'A field of stars that slowly turns and twinkles', stars()),
  scene('nebula', 'Nebula', 'space', 'Soft clouds of colour among the stars', nebula()),
  scene('orbits', 'Orbits', 'space', 'Small planets circling a sun in the corner', orbits()),
  scene('meteors', 'Meteor shower', 'space', 'Now and then a meteor streaks across the stars', meteors()),
  scene('drift', 'Warm lights', 'cozy', 'Soft warm lights drifting slowly upward', drift()),
  scene('lanterns', 'Lanterns', 'cozy', 'Paper lanterns rising into the evening', lanterns()),
  scene('bokeh', 'City bokeh', 'cozy', 'Blurred city lights floating upward', bokeh()),
  scene('window', 'Rainy window', 'cozy', 'Raindrops sliding down a window over blurred lights', rainyWindow()),
  scene('mesh', 'Glow mesh', 'abstract', 'Large soft glows of colour drifting into each other', mesh()),
  scene('lava', 'Lava lamp', 'abstract', 'Warm blobs rising and sinking at the sides', lava()),
  scene('silk', 'Silk', 'abstract', 'Ribbons of light flowing like silk', silk()),
  scene('shapes', 'Floating shapes', 'abstract', 'Outlined shapes bobbing and turning around the edges', shapes()),
  scene('synthwave', 'Synthwave', 'retro', 'A striped sun over a moving neon grid', synthwave()),
  scene('code', 'Code rain', 'retro', 'Columns of green glyphs falling slowly', codeRain()),
  scene('pixels', 'Pixel sky', 'retro', 'Blocky clouds drifting past a pixel moon', pixels()),
  {
    id: 'wash',
    name: 'Soft wash',
    group: 'still',
    alt: 'A still gradient in your theme colours',
    backdrop: { gradient: { stops: ['surface-0', 'surface-2'], angle: 180 } },
    svg: stillPicture('wash', false),
  },
  {
    id: 'glow',
    name: 'Accent glow',
    group: 'still',
    alt: "A still glow in your theme's accent colour",
    backdrop: { gradient: { stops: ['bg-accent', 'surface-0'], shape: 'radial' } },
    svg: stillPicture('glow', true),
  },
]

export const backgroundById = (id: string): BgEntry | undefined => BACKGROUNDS.find(b => b.id === id)
