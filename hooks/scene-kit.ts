// The kit every library scene is built from: one 1600 by 1000 frame, cropped to fill any window; colours named
// by role, with a light-mode swap; seamless loops; and a seeded random source, so a scene is the same every time.
// Every class name, id and keyframe carries the scene's id: the phone app draws previews in one web view.

export type Roles = Record<string, string>
export type Palette = { dark: Roles; light: Roles }

/** A seeded random source (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Kit = ReturnType<typeof sceneKit>

/** The tools for one scene: its names, colours by role, random numbers, motion and the finished svg. */
export function sceneKit(id: string, palette: Palette, seed: number) {
  const n = (name: string) => `${id}-${name}`
  const random = rng(seed)
  const colours = (roles: Roles) =>
    Object.entries(roles)
      .map(([role, c]) => `.${n(`f-${role}`)}{fill:${c}}.${n(`s-${role}`)}{stop-color:${c}}.${n(`k-${role}`)}{stroke:${c}}`)
      .join('')
  const css = `${colours(palette.dark)}@media (prefers-color-scheme: light){${colours(palette.light)}}`
  return {
    n,
    /** A number from lo to hi, one decimal. */
    between: (lo: number, hi: number) => Math.round((lo + (hi - lo) * random()) * 10) / 10,
    /** A whole number from lo to hi. */
    int: (lo: number, hi: number) => Math.floor(lo + (hi - lo + 1) * random()),
    pick: <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!,
    /** class="…": a fill by role, then any of this scene's other classes. */
    f: (role: string, ...more: string[]) => `class="${[`f-${role}`, ...more].map(n).join(' ')}"`,
    /** class="…": a stroke by role, then any of this scene's other classes. */
    k: (role: string, ...more: string[]) => `class="${[`k-${role}`, ...more].map(n).join(' ')}"`,
    /** class="…" for a gradient stop by role. */
    s: (role: string) => `class="${n(`s-${role}`)}"`,
    /** class="…" from this scene's own class names. */
    c: (...names: string[]) => `class="${names.map(n).join(' ')}"`,
    /** A local paint or filter reference: url(#<scene>-<name>). */
    url: (name: string) => `url(#${n(name)})`,
    /** id="<scene>-<name>". */
    id: (name: string) => `id="${n(name)}"`,
    /** Keyframes from one transform to another. */
    move: (name: string, from: string, to: string) => `@keyframes ${n(name)}{from{transform:${from}}to{transform:${to}}}`,
    /** Keyframes from one opacity to another. */
    fade: (name: string, from: number, to: number) => `@keyframes ${n(name)}{from{opacity:${from}}to{opacity:${to}}}`,
    /** A class that plays keyframes: at least 10 seconds a cycle, so nothing hurries or flashes. */
    play: (cls: string, keys: string, seconds: number, how = 'linear infinite', extra = '') =>
      `.${n(cls)}{animation:${n(keys)} ${Math.max(10, seconds)}s ${how}${extra}}`,
    /** The finished scene: its colours, its own rules, defs and body. */
    svg: (rules: string, defs: string, body: string) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">` +
      `<defs>${defs}</defs><style>${css}${rules}</style>${body}</svg>`,
  }
}

/**
 * A layer drawn twice, the copy one step away, so moving it by exactly that step loops with no seam. Held still
 * (reduced motion), the first copy fills the screen.
 */
export const twice = (items: string, dx: number, dy: number): string => `${items}<g transform="translate(${dx} ${dy})">${items}</g>`
