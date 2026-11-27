export const MAX_SVG = 131_072

// Slow scenes: cycles of 20 s or more, nothing that flashes, a finished look when held still
// (reduced motion), subjects kept off the centre and the foot where the words and message box sit.
const AURORA = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="s0"/><stop offset="1" class="s1"/></linearGradient>
<linearGradient id="bandA" x1="0" y1="0" x2="1" y2="0"><stop offset="0" class="a0"/><stop offset="0.5" class="a1"/><stop offset="1" class="a2"/></linearGradient>
<linearGradient id="bandB" x1="0" y1="0" x2="1" y2="0"><stop offset="0" class="b0"/><stop offset="0.6" class="b1"/><stop offset="1" class="b2"/></linearGradient>
<filter id="soft" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="30"/></filter>
</defs>
<style>
.s0{stop-color:#0b1026}.s1{stop-color:#1a2340}
.a0{stop-color:#3ee8b5;stop-opacity:0}.a1{stop-color:#3ee8b5;stop-opacity:0.5}.a2{stop-color:#7b6cff;stop-opacity:0}
.b0{stop-color:#7b6cff;stop-opacity:0}.b1{stop-color:#57c7ff;stop-opacity:0.4}.b2{stop-color:#3ee8b5;stop-opacity:0}
.star{fill:#e8ecff;opacity:0.55}
.drift1{animation:sway1 46s ease-in-out infinite alternate}
.drift2{animation:sway2 61s ease-in-out infinite alternate}
.twinkle{animation:glow 23s ease-in-out infinite alternate}
@keyframes sway1{from{transform:translateX(-60px)}to{transform:translateX(80px)}}
@keyframes sway2{from{transform:translateX(70px)}to{transform:translateX(-90px)}}
@keyframes glow{from{opacity:0.35}to{opacity:0.75}}
@media (prefers-color-scheme: light){
.s0{stop-color:#dfe6f5}.s1{stop-color:#f2f4fb}
.a1{stop-color:#2fbf93;stop-opacity:0.28}.b1{stop-color:#4a8ff0;stop-opacity:0.22}
.star{fill:#8a94c0;opacity:0.35}
}
</style>
<rect width="1600" height="1000" fill="url(#sky)"/>
<g class="twinkle">
<circle class="star" cx="120" cy="90" r="2"/><circle class="star" cx="260" cy="210" r="1.5"/><circle class="star" cx="420" cy="60" r="2"/>
<circle class="star" cx="1180" cy="80" r="1.5"/><circle class="star" cx="1330" cy="190" r="2"/><circle class="star" cx="1500" cy="110" r="1.5"/>
<circle class="star" cx="90" cy="420" r="1.5"/><circle class="star" cx="1540" cy="460" r="1.5"/>
</g>
<g filter="url(#soft)">
<path class="drift1" d="M-100 260 C 200 120, 420 330, 700 210 S 1200 120, 1700 260 L 1700 330 C 1300 220, 1000 380, 700 300 S 200 230, -100 340 Z" fill="url(#bandA)"/>
<path class="drift2" d="M-100 150 C 260 60, 520 220, 820 140 S 1320 40, 1700 160 L 1700 210 C 1320 110, 1000 260, 760 200 S 260 130, -100 220 Z" fill="url(#bandB)"/>
</g>
</svg>`

const TIDE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="w0"/><stop offset="1" class="w1"/></linearGradient>
</defs>
<style>
.w0{stop-color:#0c1d2a}.w1{stop-color:#12303f}
.line{fill:none;stroke:#7fd3e6;stroke-width:2;stroke-linecap:round;opacity:0.22}
.deep{stroke:#4aa6c4;opacity:0.18}
.roll1{animation:roll1 38s ease-in-out infinite alternate}
.roll2{animation:roll2 52s ease-in-out infinite alternate}
.roll3{animation:roll1 67s ease-in-out infinite alternate}
@keyframes roll1{from{transform:translateX(-80px)}to{transform:translateX(60px)}}
@keyframes roll2{from{transform:translateX(70px)}to{transform:translateX(-70px)}}
@media (prefers-color-scheme: light){
.w0{stop-color:#e4f0f4}.w1{stop-color:#f4f9fb}
.line{stroke:#3c8fab;opacity:0.18}.deep{stroke:#5aa9c2;opacity:0.14}
}
</style>
<rect width="1600" height="1000" fill="url(#water)"/>
<g class="roll1">
<path class="line" d="M-100 120 Q 100 90 300 120 T 700 120 T 1100 120 T 1500 120 T 1900 120"/>
<path class="line deep" d="M-100 170 Q 100 140 300 170 T 700 170 T 1100 170 T 1500 170 T 1900 170"/>
</g>
<g class="roll2">
<path class="line" d="M-100 230 Q 120 200 340 230 T 780 230 T 1220 230 T 1660 230 T 2100 230"/>
<path class="line deep" d="M-100 290 Q 120 260 340 290 T 780 290 T 1220 290 T 1660 290 T 2100 290"/>
</g>
<g class="roll3">
<path class="line deep" d="M-100 60 Q 140 35 380 60 T 860 60 T 1340 60 T 1820 60"/>
</g>
</svg>`

const DRIFT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<defs>
<radialGradient id="glow"><stop offset="0" class="g0"/><stop offset="1" class="g1"/></radialGradient>
<linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="d0"/><stop offset="1" class="d1"/></linearGradient>
</defs>
<style>
.d0{stop-color:#1a1424}.d1{stop-color:#241a2e}
.g0{stop-color:#ffb38a;stop-opacity:0.45}.g1{stop-color:#ffb38a;stop-opacity:0}
.rise1{animation:rise 41s ease-in-out infinite alternate}
.rise2{animation:rise 57s ease-in-out infinite alternate-reverse}
.rise3{animation:rise 73s ease-in-out infinite alternate}
@keyframes rise{from{transform:translateY(40px)}to{transform:translateY(-60px)}}
@media (prefers-color-scheme: light){
.d0{stop-color:#f6ece6}.d1{stop-color:#fbf5f1}
.g0{stop-color:#f08a5d;stop-opacity:0.25}
}
</style>
<rect width="1600" height="1000" fill="url(#dusk)"/>
<g class="rise1"><circle cx="140" cy="300" r="90" fill="url(#glow)"/><circle cx="1460" cy="220" r="70" fill="url(#glow)"/></g>
<g class="rise2"><circle cx="260" cy="620" r="60" fill="url(#glow)"/><circle cx="1380" cy="560" r="110" fill="url(#glow)"/></g>
<g class="rise3"><circle cx="70" cy="140" r="40" fill="url(#glow)"/><circle cx="1530" cy="760" r="50" fill="url(#glow)"/><circle cx="1240" cy="110" r="35" fill="url(#glow)"/></g>
</svg>`

export const SCENES: Record<'ccc-aurora' | 'ccc-tide' | 'ccc-drift', string> = {
  'ccc-aurora': AURORA,
  'ccc-tide': TIDE,
  'ccc-drift': DRIFT,
}

export const SCENE_ALT: Record<string, string> = {
  'ccc-aurora': 'Slow northern lights over a starry sky',
  'ccc-tide': 'Slow wave lines rolling across calm water',
  'ccc-drift': 'Soft warm lights drifting slowly upward',
  'ccc-custom': 'A custom background',
}

// Our pre-check, so a caller gets a clear message. The engine's own Backdrop check is the real gate.
const REFUSED: [RegExp, string][] = [
  [/<image\b/i, '<image>'],
  [/<script\b/i, '<script>'],
  [/foreignObject/i, 'foreignObject'],
  [/feImage/i, 'feImage'],
  [/href/i, 'href (links of any kind)'],
  [/url\(\s*(?!#)/i, 'url() other than url(#id)'],
  [/@import/i, '@import'],
  [/@font-face/i, '@font-face'],
  [/image-set\(|cross-fade\(|src\(/i, 'image-set(), cross-fade() or src()'],
  [/data:/i, 'data: URLs'],
  [/<!\[CDATA\[/i, 'CDATA'],
  [/<!DOCTYPE|<!ENTITY/i, 'DOCTYPE or ENTITY'],
  [/<\?/, '<? processing instructions'],
  [/\\/, 'backslashes'],
  [/&(?!(amp|lt|gt|quot|apos);)/, 'character references other than &amp; &lt; &gt; &quot; &apos;'],
  [/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/, 'control characters'],
]

/** Null when the svg may be a scene, else what to take out. */
export function checkSceneSvg(svg: string): string | null {
  if (svg.length > MAX_SVG) return `at most ${MAX_SVG} characters`
  if (!/^\s*<svg[\s>/]/i.test(svg)) return 'must be one <svg> element'
  for (const [pattern, what] of REFUSED) if (pattern.test(svg)) return `pure vector only: remove ${what}`
  return null
}
