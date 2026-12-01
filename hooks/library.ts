import type { Family, LookColors } from '../types'
import { type Tuning, themeFromColor } from './palette'

// The theme library: 34 themes, every one made by themeFromColor so they share one ladder.
// Three are hand-tuned where hand-picked colours read better: Paper, Phosphor and High contrast.
// Ids of the first version (paper, midnight, forest, ocean, sunset, contrast) are kept, so stored looks still apply.

export type ThemeEntry = { id: string; name: string; family: Family; seed: string; tuning?: Tuning }

export const FAMILIES: readonly Family[] = ['warm', 'cool', 'neutral', 'pastel', 'vivid', 'retro', 'contrast']

export const FAMILY_NAMES: Record<Family, string> = {
  warm: 'Warm',
  cool: 'Cool',
  neutral: 'Neutral',
  pastel: 'Pastel',
  vivid: 'Vivid',
  retro: 'Retro',
  contrast: 'High contrast',
}

// depth (how light the dark page is) and greySat (how tinted) give each theme its character. Each depth sits
// at least 0.02 under the deepest page that still passes the app's readability check, measured per theme.
const theme = (id: string, name: string, family: Family, seed: string, tuning?: Tuning): ThemeEntry => ({ id, name, family, seed, tuning })

export const THEMES: readonly ThemeEntry[] = [
  theme('fjord', 'Fjord', 'cool', '#88c0d0', { depth: 0.14, greySat: 0.16 }),
  theme('midnight', 'Midnight', 'cool', '#6f7ff0', { depth: 0.1, greySat: 0.45 }),
  theme('ember', 'Ember', 'warm', '#e0784a', { depth: 0.11, greySat: 0.25 }),
  theme('phosphor', 'Phosphor', 'retro', '#3fb950', {
    only: 'dark',
    roles: { danger: '#f85149', success: '#3fb950', warning: '#d29922', pro: '#a371f7' },
    anchors: {
      dark: {
        'surface-0': '#0b0f0c',
        'surface-1': '#101611',
        'surface-2': '#141c16',
        'surface-3': '#18211a',
        'text-primary': '#d7f5dc',
        'text-secondary': '#a9d8b1',
        'text-muted': '#86b48f',
      },
    },
  }),
  theme('petal', 'Petal', 'pastel', '#e7a3c5', { depth: 0.14, greySat: 0.18 }),
  theme('moss', 'Moss', 'cool', '#7fb069', { depth: 0.12, greySat: 0.2 }),
  theme('ocean', 'Ocean', 'cool', '#1f7fa6', { depth: 0.11, greySat: 0.45 }),
  theme('sunset', 'Sunset', 'warm', '#c75a2a', { depth: 0.12, greySat: 0.3 }),
  theme('paper', 'Paper', 'neutral', '#2f5d8c', {
    roles: { danger: '#b3392f', success: '#4e7d3a', warning: '#a86f14', pro: '#6d4f94' },
    anchors: {
      light: {
        'surface-0': '#efe6d3',
        'surface-1': '#f4ecdc',
        'surface-2': '#faf5e9',
        'text-primary': '#2a241d',
        'text-secondary': '#544a3d',
        'text-muted': '#6a5f50',
      },
      dark: {
        'surface-0': '#1f1a15',
        'surface-1': '#28221b',
        'surface-2': '#312a22',
        'surface-3': '#3a3229',
        'text-primary': '#f0e7d7',
        'text-secondary': '#cfc4b2',
        'text-muted': '#aca08d',
      },
    },
  }),
  theme('forest', 'Forest', 'cool', '#3f7d5a', { depth: 0.1, greySat: 0.3 }),
  theme('lavender', 'Lavender', 'pastel', '#9d8df1', { depth: 0.15, greySat: 0.22 }),
  theme('citrus', 'Citrus', 'vivid', '#e5b93c', { depth: 0.1, greySat: 0.12 }),
  theme('rosewood', 'Rosewood', 'warm', '#b5485d', { depth: 0.11, greySat: 0.28 }),
  theme('sakura', 'Sakura', 'pastel', '#f19fb8', { depth: 0.16, greySat: 0.16 }),
  theme('slate', 'Slate', 'neutral', '#64748b', { depth: 0.16, greySat: 0.14 }),
  theme('graphite', 'Graphite', 'neutral', '#7d8590', { depth: 0.14, greySat: 0.06 }),
  theme('aurora', 'Aurora', 'vivid', '#3ee8b5', { depth: 0.09, greySat: 0.35 }),
  theme('cobalt', 'Cobalt', 'vivid', '#2f6fed', { depth: 0.1, greySat: 0.5 }),
  theme('saffron', 'Saffron', 'warm', '#f0a202', { depth: 0.1, greySat: 0.2 }),
  theme('terracotta', 'Terracotta', 'warm', '#c8553d', { depth: 0.12, greySat: 0.26 }),
  theme('lagoon', 'Lagoon', 'cool', '#14b8a6', { depth: 0.1, greySat: 0.4 }),
  theme('plum', 'Plum', 'warm', '#8e4585', { depth: 0.12, greySat: 0.3 }),
  theme('sand', 'Sand', 'retro', '#c2a878', { depth: 0.14, greySat: 0.2 }),
  theme('ice', 'Ice', 'pastel', '#7dd3fc', { depth: 0.14, greySat: 0.3 }),
  theme('coral', 'Coral', 'vivid', '#ff6f61', { depth: 0.11, greySat: 0.2 }),
  theme('mint', 'Mint', 'pastel', '#5ccfa0', { depth: 0.12, greySat: 0.22 }),
  theme('grape', 'Grape', 'vivid', '#7c3aed', { depth: 0.1, greySat: 0.4 }),
  theme('rust', 'Rust', 'warm', '#b7410e', { depth: 0.1, greySat: 0.3 }),
  theme('denim', 'Denim', 'cool', '#3b5b92', { depth: 0.14, greySat: 0.35 }),
  theme('olive', 'Olive', 'neutral', '#8a9a3b', { depth: 0.12, greySat: 0.2 }),
  theme('peach', 'Peach', 'pastel', '#ffb38a', { depth: 0.14, greySat: 0.2 }),
  theme('cherry', 'Cherry', 'vivid', '#d2042d', { depth: 0.07, greySat: 0.25 }),
  theme('mono', 'Mono', 'neutral', '#a3a3a3', { depth: 0.12, greySat: 0 }),
  theme('contrast', 'High contrast', 'contrast', '#0a5fd6', {
    contrast: 'more',
    roles: { danger: '#c4001a', success: '#0a7a2f', warning: '#9a5600', pro: '#6b2fb8' },
    anchors: {
      light: {
        'surface-0': '#ffffff',
        'surface-1': '#ffffff',
        'surface-2': '#ffffff',
        'text-primary': '#000000',
        'text-secondary': '#1a1a1a',
        'text-muted': '#333333',
      },
      dark: {
        'surface-0': '#000000',
        'surface-1': '#0a0a0a',
        'surface-2': '#111111',
        'surface-3': '#141414',
        'text-primary': '#ffffff',
        'text-secondary': '#e6e6e6',
        'text-muted': '#cccccc',
      },
    },
  }),
]

export const themeById = (id: string): ThemeEntry | undefined => THEMES.find(t => t.id === id)

const cache = new Map<string, LookColors>()

/** A library theme's colours, made once and kept. */
export function themeColors(entry: ThemeEntry): LookColors {
  let colors = cache.get(entry.id)
  if (colors === undefined) {
    colors = themeFromColor(entry.seed, { label: entry.name, ...entry.tuning })
    cache.set(entry.id, colors)
  }
  return colors
}
