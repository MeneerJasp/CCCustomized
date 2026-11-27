import type { Look } from '../types'

// Six palettes, both modes each. Grays are tinted from each look's own hue; roles keep their meaning
// (danger red, success green, warning amber). Spirit of a place or a time of day, no brands.
export const PRESETS: Record<'paper' | 'midnight' | 'forest' | 'ocean' | 'sunset' | 'contrast', Look> = {
  paper: {
    v: 1,
    colors: {
      label: 'Paper',
      roles: { accent: '#2f5d8c', danger: '#b3392f', success: '#4e7d3a', warning: '#a86f14', pro: '#6d4f94' },
      light: { anchors: { 'surface-0': '#efe6d3', 'surface-1': '#f4ecdc', 'surface-2': '#faf5e9', 'text-primary': '#2a241d', 'text-secondary': '#544a3d', 'text-muted': '#6a5f50' } },
      dark: { anchors: { 'surface-0': '#1f1a15', 'surface-1': '#28221b', 'surface-2': '#312a22', 'surface-3': '#3a3229', 'text-primary': '#f0e7d7', 'text-secondary': '#cfc4b2', 'text-muted': '#aca08d' } },
    },
  },
  midnight: {
    v: 1,
    colors: {
      label: 'Midnight',
      roles: { accent: '#6f7ff0', danger: '#d9474c', success: '#35a273', warning: '#d0962e', pro: '#a57ef0' },
      light: { anchors: { 'surface-0': '#e9ebf5', 'surface-1': '#f0f1f9', 'surface-2': '#f7f8fd', 'text-primary': '#1a1c2e', 'text-secondary': '#3c4060', 'text-muted': '#555a7a' } },
      dark: { anchors: { 'surface-0': '#0e1020', 'surface-1': '#14172b', 'surface-2': '#1a1e36', 'surface-3': '#1f2440', 'text-primary': '#e8eaff', 'text-secondary': '#c2c6e6', 'text-muted': '#9a9fc4' } },
      codeTheme: { dark: 'nord' },
    },
  },
  forest: {
    v: 1,
    colors: {
      label: 'Forest',
      roles: { accent: '#3f7d5a', danger: '#b4443a', success: '#4f8a3c', warning: '#a8741a', pro: '#7a5a92' },
      light: { anchors: { 'surface-0': '#e6ebe2', 'surface-1': '#edf1ea', 'surface-2': '#f5f8f2', 'text-primary': '#1d261f', 'text-secondary': '#3d4a40', 'text-muted': '#536157' } },
      dark: { anchors: { 'surface-0': '#121a15', 'surface-1': '#18211b', 'surface-2': '#1e2822', 'surface-3': '#232e27', 'text-primary': '#e4ede6', 'text-secondary': '#c2cec5', 'text-muted': '#9aa89e' } },
    },
  },
  ocean: {
    v: 1,
    colors: {
      label: 'Ocean',
      roles: { accent: '#1f7fa6', danger: '#c2423c', success: '#2f8f6f', warning: '#ad7a14', pro: '#6a5fb0' },
      light: { anchors: { 'surface-0': '#e3edf2', 'surface-1': '#eaf2f6', 'surface-2': '#f3f8fb', 'text-primary': '#12232d', 'text-secondary': '#33495a', 'text-muted': '#4a6274' } },
      dark: { anchors: { 'surface-0': '#0b1820', 'surface-1': '#102029', 'surface-2': '#152832', 'surface-3': '#1a2f3a', 'text-primary': '#e2eef4', 'text-secondary': '#bdd0da', 'text-muted': '#93aab8' } },
    },
  },
  sunset: {
    v: 1,
    colors: {
      label: 'Sunset',
      roles: { accent: '#c75a2a', danger: '#c2364a', success: '#5a8a3a', warning: '#b97f10', pro: '#9a4f9e' },
      light: { anchors: { 'surface-0': '#f4e7df', 'surface-1': '#f8eee8', 'surface-2': '#fcf6f2', 'text-primary': '#2e1d17', 'text-secondary': '#573f35', 'text-muted': '#6b5348' } },
      dark: { anchors: { 'surface-0': '#1d1416', 'surface-1': '#261a1c', 'surface-2': '#2f2023', 'surface-3': '#372629', 'text-primary': '#f6e8e2', 'text-secondary': '#d8c4bc', 'text-muted': '#b39d95' } },
    },
  },
  contrast: {
    v: 1,
    colors: {
      label: 'High contrast',
      roles: { accent: '#0a5fd6', danger: '#c4001a', success: '#0a7a2f', warning: '#9a5600', pro: '#6b2fb8' },
      light: { anchors: { 'surface-0': '#ffffff', 'surface-1': '#ffffff', 'surface-2': '#ffffff', 'text-primary': '#000000', 'text-secondary': '#1a1a1a', 'text-muted': '#333333' } },
      dark: { anchors: { 'surface-0': '#000000', 'surface-1': '#0a0a0a', 'surface-2': '#111111', 'surface-3': '#141414', 'text-primary': '#ffffff', 'text-secondary': '#e6e6e6', 'text-muted': '#cccccc' } },
      contrast: 'more',
    },
  },
}
