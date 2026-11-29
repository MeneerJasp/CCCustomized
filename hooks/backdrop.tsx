import { atom, read } from 'claude-code'
import type { On } from 'claude-code'

import type { Look } from '../types'
import { fullPhotoOf } from './photo-pack'
import { isPhoto, plainPhoto, SCENE_ALT, SCENES } from './scenes'

// The engine reads atoms from a const in the file that uses them, so each file declares its own (same ref and shape).
const lookAtom = atom({ plugin: 'cccustomized', key: 'look' } as const, null as Look | null, { shape: 'look-1' })
const qualityAtom = atom({ plugin: 'cccustomized', key: 'bgQuality' } as const, {} as Record<string, number>)
const busyAtom = atom({ plugin: 'cccustomized', key: 'busy' } as const, 0)

/** A Live background's quality when none is chosen: High. */
export const DEFAULT_QUALITY = 3

/** The drawing with its motion taken out: Ultra low's still picture. */
const still = (svg: string): string => svg.replace('<style>', '<style>*{animation:none!important}')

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
    // A photo converted at full quality: on the desktop its own drawings, pixel for pixel, a band of rows each,
    // stacked across the window. They hold still, so no quality level or shader applies.
    const full = scene === 'ccc-custom' && e.surface === 'desktop' && isPhoto(svg) ? await fullPhotoOf($, svg) : null
    if (full) {
      const { Box, Svg } = $.ui.resolve(e)
      return (
        <Box width="100%" height="100%" flexDirection="column" justifyContent="center" overflow="hidden" backgroundColor={full.ground}>
          {full.tiles.map((tile, i) => (
            <Svg source={tile} alt={i === 0 ? 'Your photo' : 'Your photo, continued'} />
          ))}
        </Box>
      )
    }
    // A Live background's quality: 0 Ultra low (a still picture), 1 Low (the moving drawing alone), 2 Medium to
    // 4 Ultra high (the shader, told the level as `q`).
    // Your own background is live too: a layer that reacts to the pointer and to Claude working (shaders/custom.ts).
    const isLive = scene.startsWith('ccc-live-') || scene === 'ccc-custom'
    const q = isLive ? ((await read($, qualityAtom))[scene.slice(4)] ?? DEFAULT_QUALITY) : DEFAULT_QUALITY
    const { Svg } = $.ui.resolve(e)
    // A converted photo's strip of packed detail is for its shader alone: anywhere it doesn't play, the photo alone.
    const photo = scene === 'ccc-custom' && isPhoto(svg)
    if (photo && !(e.surface === 'desktop' && q >= 2)) svg = plainPhoto(svg)
    const picture = <Svg source={isLive && q === 0 ? still(svg) : svg} alt={SCENE_ALT[scene] ?? 'A background'} />
    // A live background plays its shader on the desktop. The engine reads each file off the element itself, so
    // every one is written out here; anywhere else, the picture shows alone.
    if (e.surface === 'desktop' && isLive && q >= 2) {
      const { Shader } = $.ui.resolve(e)
      // `busy` is 1 while Claude works on a turn: the app eases the shader to it, so the scene livens and settles.
      const values = { q, busy: await read($, busyAtom) }
      if (scene === 'ccc-live-tide') return <Shader module="./shaders/tide.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-light') return <Shader module="./shaders/light.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-aurora') return <Shader module="./shaders/aurora.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-liquid') return <Shader module="./shaders/liquid.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-hyperspace') return <Shader module="./shaders/hyperspace.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-rainglass') return <Shader module="./shaders/rainglass.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-swarm') return <Shader module="./shaders/swarm.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-caustics') return <Shader module="./shaders/caustics.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-metaballs') return <Shader module="./shaders/metaballs.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-blizzard') return <Shader module="./shaders/blizzard.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-embers') return <Shader module="./shaders/embers.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-smoke') return <Shader module="./shaders/smoke.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-dots') return <Shader module="./shaders/dots.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-lilies') return <Shader module="./shaders/lilies.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-live-horizon') return <Shader module="./shaders/horizon.ts" values={values}>{picture}</Shader>
      // A photo the converter (tools/photo-to-background.html) redrew is read back into a sharp photo.
      if (photo) return <Shader module="./shaders/photo.ts" values={values}>{picture}</Shader>
      if (scene === 'ccc-custom') return <Shader module="./shaders/custom.ts" values={values}>{picture}</Shader>
    }
    return picture
  })
}
