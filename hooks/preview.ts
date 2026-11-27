import type { LookColors } from '../types'

// A theme card's picture: a 160 by 90 mini app in the theme's own colours. The first mode's colours are
// painted on the shapes themselves, and a prefers-color-scheme block swaps in the light colours where the
// app shows light. That block's class names carry this palette's own key: previews drawn in one page
// (the phone app's web view) would otherwise restyle each other.

type Paint = { page: string; side: string; panel: string; text: string; soft: string }
type Part = keyof Paint

const paintOf = (anchors: Record<string, string> | undefined): Paint | undefined =>
  anchors === undefined
    ? undefined
    : {
        // surface-0 and text-primary are the two anchors a mode always has (makeColors requires them).
        page: anchors['surface-0'] ?? '#000000',
        side: anchors['surface-1'] ?? anchors['surface-0'] ?? '#000000',
        panel: anchors['surface-2'] ?? anchors['surface-1'] ?? anchors['surface-0'] ?? '#000000',
        text: anchors['text-primary'] ?? '#ffffff',
        soft: anchors['text-secondary'] ?? anchors['text-primary'] ?? '#ffffff',
      }

/** The card picture for a theme, as SVG text. */
export function previewSvg(colors: LookColors): string {
  const dark = paintOf(colors.dark?.anchors)
  const light = paintOf(colors.light?.anchors)
  const first = dark ?? light!
  const accent = colors.roles?.accent ?? first.text
  const key = `${accent}${first.page}${first.text}`.replace(/#/g, '')
  const swap = dark !== undefined && light !== undefined
  // One shape: painted in the first mode, and named for the light swap when there is one.
  const shape = (part: Part, attrs: string) => `<rect fill="${first[part]}"${swap ? ` class="${part}-${key}"` : ''} ${attrs}/>`
  const lightRules = swap
    ? `<style>@media (prefers-color-scheme: light){${(Object.keys(light) as Part[]).map(part => `.${part}-${key}{fill:${light[part]}}`).join('')}}</style>`
    : ''
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice">` +
    lightRules +
    shape('page', 'width="160" height="90" rx="6"') +
    // sidebar: a session list with the current one marked in the accent
    shape('side', 'width="40" height="90"') +
    `<rect x="6" y="10" width="26" height="5" rx="2.5" fill="${accent}" fill-opacity="0.45"/>` +
    shape('soft', 'x="6" y="22" width="22" height="3" rx="1.5" opacity="0.7"') +
    shape('soft', 'x="6" y="30" width="18" height="3" rx="1.5" opacity="0.7"') +
    shape('soft', 'x="6" y="38" width="24" height="3" rx="1.5" opacity="0.7"') +
    // your message, in the accent
    `<rect x="96" y="9" width="56" height="13" rx="6.5" fill="${accent}" fill-opacity="0.32"/>` +
    shape('text', 'x="103" y="14" width="40" height="3" rx="1.5"') +
    // the reply
    shape('text', 'x="48" y="30" width="92" height="3" rx="1.5"') +
    shape('soft', 'x="48" y="37" width="70" height="3" rx="1.5"') +
    // a code block with a highlighted keyword
    shape('panel', 'x="48" y="46" width="104" height="22" rx="3"') +
    `<rect x="54" y="52" width="16" height="3" rx="1.5" fill="${accent}"/>` +
    shape('text', 'x="73" y="52" width="34" height="3" rx="1.5" opacity="0.85"') +
    shape('soft', 'x="54" y="60" width="44" height="3" rx="1.5"') +
    // an accent button
    `<rect x="48" y="75" width="30" height="9" rx="4.5" fill="${accent}"/>` +
    `</svg>`
  )
}

/** Four colours for surfaces that draw no pictures: page, panel, accent and text. */
export function swatches(colors: LookColors): string[] {
  const p = paintOf(colors.dark?.anchors) ?? paintOf(colors.light?.anchors)!
  return [p.page, p.panel, colors.roles?.accent ?? p.text, p.text]
}

/** Text for inside a drawing: markup characters escaped, control characters dropped, kept short. */
const xmlText = (text: string): string =>
  text
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .slice(0, 80)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

/** A colour part-way from one #rrggbb to another. */
const mix = (from: string, to: string, amount: number): string => {
  const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16)
  const parts = [1, 3, 5].map(at => Math.round(channel(from, at) + (channel(to, at) - channel(from, at)) * amount))
  return `#${parts.map(p => p.toString(16).padStart(2, '0')).join('')}`
}

/**
 * The studio's banner: a gradient from the theme's page colour to its accent, a few soft circles, and the
 * title and subtitle on the dark end so they stay readable whatever the accent is.
 */
export function bannerSvg(opts: { title: string; subtitle: string; colors: LookColors | null }): string {
  const paint = paintOf(opts.colors?.dark?.anchors) ?? paintOf(opts.colors?.light?.anchors)
  const page = paint?.page ?? '#17161c'
  const accent = opts.colors?.roles?.accent ?? '#7c7cf0'
  // Unique per palette: banners drawn in one page must not share a gradient id.
  const id = `ccc-banner-${`${page}${accent}`.replace(/#/g, '')}`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 96" preserveAspectRatio="xMinYMid slice">` +
    `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${page}"/><stop offset="0.55" stop-color="${mix(page, accent, 0.35)}"/><stop offset="1" stop-color="${mix(page, accent, 0.7)}"/>` +
    `</linearGradient></defs>` +
    `<rect width="800" height="96" fill="url(#${id})"/>` +
    `<circle cx="690" cy="8" r="72" fill="${accent}" fill-opacity="0.32"/>` +
    `<circle cx="588" cy="76" r="30" fill="${accent}" fill-opacity="0.5"/>` +
    `<circle cx="762" cy="82" r="17" fill="#ffffff" fill-opacity="0.16"/>` +
    `<text x="24" y="44" font-family="system-ui, sans-serif" font-size="30" font-weight="700" fill="#f5f6f8">${xmlText(opts.title)}</text>` +
    `<text x="24" y="72" font-family="system-ui, sans-serif" font-size="15" fill="#e4e7ec" fill-opacity="0.92">${xmlText(opts.subtitle)}</text>` +
    `</svg>`
  )
}
