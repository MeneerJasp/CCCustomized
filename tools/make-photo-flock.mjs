// Writes hooks/shaders/photo-flock.ts: hooks/shaders/photo.ts with FLOCK 1, the photo shader that also draws a flock
// of gulls (a shader file can import nothing of its own, and the gulls cost every pixel something, so photos without
// them keep the plain one). Run after any change to photo.ts: node tools/make-photo-flock.mjs. With --check it only
// says whether photo-flock.ts is up to date (exit 1 if not).
import { readFileSync, writeFileSync } from 'node:fs'

const dir = new URL('../hooks/shaders/', import.meta.url)
const source = readFileSync(new URL('photo.ts', dir), 'utf8')
const flag = /^const FLOCK = 0(?=\r?$)/m
if (!flag.test(source)) throw new Error('photo.ts has no line "const FLOCK = 0"')
const made = source.replace(flag, 'const FLOCK = 1')
const target = new URL('photo-flock.ts', dir)
if (process.argv.includes('--check')) {
  let now = ''
  try { now = readFileSync(target, 'utf8') } catch {}
  if (now !== made) { console.error('photo-flock.ts is out of date: run node tools/make-photo-flock.mjs'); process.exit(1) }
  console.log('photo-flock.ts is up to date')
} else {
  writeFileSync(target, made)
  console.log('wrote hooks/shaders/photo-flock.ts')
}
