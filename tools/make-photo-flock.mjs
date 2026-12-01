// Writes hooks/shaders/photo-flock.ts (hooks/shaders/photo.ts with FLOCK 1, the photo shader that also draws a flock
// of gulls), hooks/shaders/photo-weather.ts (WEATHER 1: weather) and hooks/shaders/photo-sky.ts (FLOCK 1 and WEATHER
// 1: both). A shader file can import nothing of its own, and each extra costs every pixel something, so a photo gets
// the plain one or the one with just what it shows. Run after any change to photo.ts: node tools/make-photo-flock.mjs.
// With --check it only says whether all three are up to date (exit 1 if not).
import { readFileSync, writeFileSync } from 'node:fs'

const dir = new URL('../hooks/shaders/', import.meta.url)
const source = readFileSync(new URL('photo.ts', dir), 'utf8')
const flag = name => new RegExp(`^const ${name} = 0(?=\\r?$)`, 'm')
for (const name of ['FLOCK', 'WEATHER']) if (!flag(name).test(source)) throw new Error(`photo.ts has no line "const ${name} = 0"`)
const flock = source.replace(flag('FLOCK'), 'const FLOCK = 1')
const made = {
  'photo-flock.ts': flock,
  'photo-weather.ts': source.replace(flag('WEATHER'), 'const WEATHER = 1'),
  'photo-sky.ts': flock.replace(flag('WEATHER'), 'const WEATHER = 1'),
}
let stale = false
for (const [file, text] of Object.entries(made)) {
  const target = new URL(file, dir)
  if (process.argv.includes('--check')) {
    let now = ''
    try { now = readFileSync(target, 'utf8') } catch {}
    if (now !== text) { console.error(`${file} is out of date: run node tools/make-photo-flock.mjs`); stale = true }
    else console.log(`${file} is up to date`)
  } else {
    writeFileSync(target, text)
    console.log(`wrote hooks/shaders/${file}`)
  }
}
if (stale) process.exit(1)
