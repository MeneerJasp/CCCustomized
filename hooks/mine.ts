import type { EngineInterface } from 'claude-code'

import type { LookBackdrop, MyScene } from '../types'
import { checkSceneSvg } from './scenes'

// My backgrounds: the scenes Claude drew for the person and the photos they converted, kept in the store.

export const MAX_MY = 12
const MY_ID = /^my-\d{1,6}$/

/** My backgrounds from the store: well-formed entries only, so a hand-edited store cannot break the studio. */
export async function readMyScenes($: EngineInterface): Promise<MyScene[]> {
  const raw = await $.store.get('myScenes')
  return (Array.isArray(raw) ? raw : []).filter(
    (m): m is MyScene =>
      typeof m === 'object' &&
      m !== null &&
      typeof m.id === 'string' &&
      MY_ID.test(m.id) &&
      typeof m.name === 'string' &&
      m.name.length > 0 &&
      m.name.length <= 40 &&
      typeof m.svg === 'string' &&
      checkSceneSvg(m.svg) === null &&
      (m.phone === undefined || (typeof m.phone === 'string' && checkSceneSvg(m.phone) === null)),
  )
}

/**
 * Keeps a scene Claude drew: the same drawing once (under its newest name), at most 12, the oldest giving way. A photo
 * keeps its phone drawing with it, the one given or the one it had.
 */
export async function keepMyScene($: EngineInterface, name: string, svg: string, phone?: string): Promise<void> {
  const mine = await readMyScenes($)
  const same = mine.find(m => m.svg === svg)
  const id = same?.id ?? `my-${Math.max(0, ...mine.map(m => Number(m.id.slice(3)))) + 1}`
  const kept = phone ?? same?.phone
  await $.store.set('myScenes', [...mine.filter(m => m !== same), { id, name, svg, ...(kept !== undefined ? { phone: kept } : {}) }].slice(-MAX_MY))
}

export async function removeMyScene($: EngineInterface, id: string): Promise<void> {
  await $.store.set('myScenes', (await readMyScenes($)).filter(m => m.id !== id))
}

/** A background of My backgrounds as the look's backdrop: a photo with its phone drawing, when it has one. */
export const sceneOf = (m: MyScene): LookBackdrop => ({ scene: 'ccc-custom', name: m.name, svg: m.svg, ...(m.phone !== undefined ? { phone: m.phone } : {}) })
