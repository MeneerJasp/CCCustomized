import type { Look, Place } from '../types'

// Ready-made examples the tools hand to Claude on `get`, so "make it look like..." and
// "add a block that..." have a worked starting point. The README shows the same as JSON for people.

export const EXAMPLE_LOOKS: Record<'rainy-evening' | 'terminal-green', Look> = {
  'rainy-evening': {
    v: 1,
    preset: 'ocean',
    colors: { label: 'Rainy evening' },
    backdrop: { scene: 'ccc-tide', glass: { blur: 18, opacity: 0.7 } },
    style: {
      Text: { fontFamily: ['serif'], fontSize: 16, lineHeight: 24 },
      UserMessage: { backgroundColor: 'surface-2', radius: 14, paddingX: 14, paddingY: 10 },
    },
  },
  'terminal-green': {
    v: 1,
    colors: {
      label: 'Terminal green',
      roles: { accent: '#3fb950', danger: '#f85149', success: '#3fb950', warning: '#d29922', pro: '#a371f7' },
      dark: {
        anchors: {
          'surface-0': '#0b0f0c',
          'surface-1': '#101611',
          'surface-2': '#141c16',
          'surface-3': '#18211a',
          'text-primary': '#d7f5dc',
          'text-secondary': '#a9d8b1',
          'text-muted': '#86b48f',
        },
      },
      only: 'dark',
    },
    style: { Text: { fontFamily: ['mono'], fontSize: 14, lineHeight: 21 }, Heading: { fontFamily: ['mono'] } },
  },
}

export const EXAMPLE_BLOCKS: Record<'open-prs' | 'weather' | 'usage', { block: Record<string, unknown>; place: Place }> = {
  'open-prs': { block: { id: 'open-prs', title: 'Open PRs', layout: 'list', source: 'manual', perProject: true }, place: 'dashboard' },
  weather: { block: { id: 'weather', title: 'Weather', layout: 'stat', source: 'manual' }, place: 'band' },
  usage: { block: { id: 'usage', title: 'Usage limits', layout: 'progress', source: 'limits' }, place: 'dashboard' },
}
