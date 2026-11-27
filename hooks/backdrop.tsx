import { atom, read } from 'claude-code'
import type { On } from 'claude-code'

import type { Look } from '../types'
import { SCENE_ALT, SCENES } from './scenes'

// The engine reads atoms from a const in the file that uses them, so each file declares its own (same ref and shape).
const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })

/**
 * Draws our scenes. A scene named ccc-* is ours even when another mod's theme call carries it
 * (our look filled their gap), so e.props.plugin is not checked; every other scene is left to its owner.
 */
export function registerBackdrop(on: On): void {
  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    const scene = e.props.scene
    if (!scene.startsWith('ccc-')) return next(e)
    let svg: string | undefined = (SCENES as Record<string, string>)[scene]
    if (scene === 'ccc-custom') {
      const backdrop = (await read($, lookAtom))?.backdrop
      svg = backdrop && 'scene' in backdrop ? backdrop.svg : undefined
    }
    // Backdrops are drawn by the desktop and phone apps alone; narrowing the surface narrows the element table.
    if (svg === undefined || (e.surface !== 'desktop' && e.surface !== 'mobile')) return next(e)
    const { Svg } = $.ui.resolve(e)
    const picture = <Svg source={svg} alt={SCENE_ALT[scene] ?? 'A background'} />
    // A live background plays its shader on the desktop. The engine reads each file off the element itself, so
    // every one is written out here; anywhere else, the picture shows alone.
    if (e.surface === 'desktop') {
      const { Shader } = $.ui.resolve(e)
      if (scene === 'ccc-live-tide') return <Shader module="./shaders/tide.ts">{picture}</Shader>
      if (scene === 'ccc-live-light') return <Shader module="./shaders/light.ts">{picture}</Shader>
      if (scene === 'ccc-live-aurora') return <Shader module="./shaders/aurora.ts">{picture}</Shader>
    }
    return picture
  })
}
