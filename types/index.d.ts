// Self-contained: the engine refuses imports here. style, sound and theme args are
// plain records in this contract; hooks/look.ts validates them before they reach $.theme.
export type JsonRecord = Record<string, unknown>

export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

export type RoleName = 'accent' | 'danger' | 'success' | 'warning' | 'pro'

export type LookMode = { anchors?: Record<string, string>; git?: Record<string, string> }

export type LookColors = {
  label?: string
  roles?: Partial<Record<RoleName, string>>
  light?: LookMode
  dark?: LookMode
  only?: 'light' | 'dark'
  codeTheme?: { light?: string; dark?: string }
  contrast?: 'more'
}

export type LookGlass = { blur?: number; tint?: string; opacity?: number } | false

export type LookBackdrop =
  | { color: string }
  | { gradient: unknown }
  | { vector: unknown }
  /** phone: a converted photo's drawing for phones, sharper there than the photo's own cells. */
  | { scene: string; svg?: string; name?: string; glass?: LookGlass; phone?: string }

export type Look = {
  v: 1
  /** A library theme by id. At most one of preset and seed. */
  preset?: string
  /** A whole theme made from this colour (#rrggbb). */
  seed?: string
  colors?: LookColors
  backdrop?: LookBackdrop
  style?: JsonRecord
  sound?: JsonRecord
  overrideColorScheme?: 'light' | 'dark'
}

export type Family = 'warm' | 'cool' | 'neutral' | 'pastel' | 'vivid' | 'retro' | 'contrast'

export type ThemeRef = { kind: 'library'; id: string } | { kind: 'seed'; seed: string; name?: string }
export type MineEntry = { id: string; name: string; seed: string }
export type StudioTab = 'all' | 'fav' | 'recent' | 'mine'
export type StudioView = 'themes' | 'backgrounds' | 'looks'
export type BgGroup = 'live' | 'nature' | 'space' | 'cozy' | 'abstract' | 'retro' | 'still'
/** A background Claude drew for the person, kept in My backgrounds. */
export type MyScene = { id: string; name: string; svg: string; phone?: string }

export type Place = 'dashboard' | 'float' | 'band' | 'status'
export type BlockLayoutKind = 'stat' | 'list' | 'progress' | 'text'
export type Source = 'context' | 'limits' | 'cost' | 'model' | 'branch' | 'turns' | 'tools' | 'clock' | 'weather' | 'manual'

export type BlockData = { value?: string; label?: string; items?: string[]; progress?: number; text?: string }

export type Block = {
  id: string
  title: string
  layout: BlockLayoutKind
  source: Source
  data?: BlockData
  perProject: boolean
  owner: string
  updatedAt: number
}

export type Arrangement = 'col1' | 'col2' | 'col3' | 'list' | 'free'
export type Size = 'S' | 'M' | 'Wide'
export type FreePos = { x: number; y: number; w: number }

export type Layout = {
  v: 1
  arrangement: Arrangement
  order: string[]
  place: Record<string, Place>
  size: Record<string, Size>
  free: Record<string, FreePos>
}

export type LayoutAction =
  | { kind: 'arrange'; arrangement: Arrangement }
  | { kind: 'place'; id: string; place: Place }
  | { kind: 'move'; id: string; x: number; y: number }
  | { kind: 'reorder'; id: string; index: number }
  | { kind: 'size'; id: string; size: Size }
  | { kind: 'remove'; id: string }

/** Running totals after each refresh, newest last, the last 13: the dashboard draws what each turn added. */
export type Trends = { cost: number[]; tools: number[] }

/** The weather now and today in the weather block's town (°C, percent chance of rain), from Open-Meteo. */
export type WeatherNow = { place: string; temp: number; code: number; day: boolean; high?: number; low?: number; rain?: number }

/** A git copy's state: files changed (modified, added or deleted), new files git doesn't know yet, files in conflict, commits not pushed. */
export type GitNow = { changed: number; untracked: number; conflicts: number; unpushed: number }

export type SourceValues = {
  context?: { percent?: number; tokens?: number; window: number }
  limits?: { kind: string; percentUsed: number; resetsAt?: string }[]
  cost?: number
  model?: string
  branch?: string | null
  /** The git copy's state, read only while a branch block exists. */
  git?: GitNow
  turns?: number
  tools: number
  clock: number
  /** Null: no town is set for it. */
  weather?: WeatherNow | null
}

export type Others = { plugin: string; args: JsonRecord } | null

declare module 'claude-code' {
  interface PluginState {
    cccustomized: {
      look: Shaped<Look | null>
      blocks: Shaped<Block[]>
      layout: Shaped<Layout>
      values: SourceValues
      seenUpTo: string | null
      projectData: Record<string, BlockData>
      others: Others
      editing: boolean
      selected: string | null
      notice: string | null
      undo: Shaped<(Look | null)[]>
      query: string
      tab: StudioTab
      family: Family | null
      draft: string
      studioRows: { open: string | null; count: number }
      sections: Record<string, { all: boolean; filter: boolean; more: boolean }>
      stripOn: boolean
      stripOffset: number
      pending: boolean
      studioView: StudioView
      bgGroup: BgGroup | 'mine' | null
      /** Which style each block draws in (the context card has three), by block id. */
      blockStyles: Record<string, number>
      /** The context window's percent after each reply, newest last, the last 12. */
      contextHistory: number[]
      /** The session cost and the tool count after each refresh, for the cards' per-turn bars. */
      trends: Trends
      /** Each Live background's quality, 0 (Ultra low) to 4 (Ultra high), by background id; High when absent. */
      bgQuality: Record<string, number>
      /** 1 while Claude works on a turn of this session, 0 otherwise: Live backgrounds liven with it. */
      busy: number
      /** True while Claude waits for the person to answer (a question, a permission prompt): backgrounds glow. */
      waiting: boolean
      /** Whether the person turned that glow off; null until the session's start reads it. */
      glowOff: boolean | null
      /** True while a celebration plays (tests passed, a commit, a push): backgrounds roll out rings of light. */
      cheer: boolean
      /** Whether the person turned celebrations off; null until the session's start reads it. */
      cheerOff: boolean | null
      /** The weather outside as the photo shader numbers it, shown on photos in place of their own; null: off. */
      outside: number | null
      /** How high the sun is where the person lives, -1 (night) to 1 (day), while day and night is on; null while it is off. */
      sun: number | null
      /** The folder (auto.ts folderKey) whose own look this session shows, if it has one. */
      lookFrom: string | null
      /** Whether shuffle already put on a background this session (a reload must not shuffle again). */
      shuffledNow: boolean
    }
  }
}
